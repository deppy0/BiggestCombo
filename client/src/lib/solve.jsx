import { Beam, better } from "./utils";
import { ubound } from "./bounds";
import { cbfs, csplice, stamp } from "./stamping";
import { applyh, hash, zobrist } from "./hashing";
import hstate from './hstate';
import legals from "./legals";
import parse from "./parse";
import selection from "./selection";

const DEFAULT_TOP_MOVES = 50;
const DEFAULT_START_WIDTH = 16;
const DEFAULT_MAX_WIDTH = 1048576;
const DEFAULT_EXPANSION = 1000000000n;
const MAX_TRANSPOSITION = 134217728;
export const DEFAULT_TIME_MS = 20000;

function expand(start, steps, total_moves, expansion) {
  if (total_moves > expansion)
    return null;
  const path = [start];
  for (let i = 0; i < steps.length; i++) {
    const { from, to, bounces } = steps[i];
    path.push(to);
    for (let j = 0n; j < bounces; j++)
      path.push(from, to);
  }
  return path;
}

function ptrace(trace, action, values) {
  if (action.returning) {
    const k = action.bounces;
    const u = action.from;
    const w = action.partner;
    trace.push({
      from: u,
      to: w,
      bounces: k - 1n,
      moves: k * 2n - 1n,
      gain: k * values[w] + (k - 1n) * values[u],
    });
    trace.push({
      from: w,
      to: u,
      bounces: 0n,
      moves: 1n,
      gain: values[u],
    });
  } else {
    trace.push({
      from: action.from,
      to: action.to,
      bounces: action.bounces,
      moves: action.moves,
      gain: action.gain,
    });
  }
}

function reconstruct(state, values) {
  const actions = [];
  let curr = state;
  while (curr.parent !== null) {
    actions.push(curr.action);
    curr = curr.parent;
  }
  const trace = [];
  for (let i = actions.length - 1; i >= 0; i--)
    ptrace(trace, actions[i], values);
  return trace;
}

function splice(steps, score, moves, rem, values, neighbors, context) {
  const length = steps.length;
  if (length === 0)
    return { score, moves, steps, spliced: false };
  const ctx_stamp = stamp(context);
  const { visited, prev } = context;
  const active = [];
  for (let i = 0; i < length; i++) {
    const u = steps[i].to;
    prev[u] = i;
    if (visited[u] !== ctx_stamp) {
      visited[u] = ctx_stamp;
      if (rem[u] > 0n)
        active.push(u);
    }
  }
  if (active.length === 0)
    return { score, moves, steps, spliced: false };
  const loops = new Map();
  const attach = (u, w, k) => {
    rem[u] -= k;
    rem[w] -= k;
    score += k * (values[u] + values[w]);
    moves += k * 2n;
    let list = loops.get(u);
    if (!list) {
      list = [];
      loops.set(u, list);
    }
    list.push({ to: w, count: k });
    if (visited[w] !== ctx_stamp) {
      visited[w] = ctx_stamp;
      prev[w] = -1;
      if (rem[w] > 0n)
        active.push(w);
    }
  };
  while (true) {
    let best_u = -1;
    let best_w = -1;
    let best_uw = 0n;
    for (let i = 0; i < active.length; i++) {
      const u = active[i];
      if (rem[u] <= 0n)
        continue;
      const nb_u = neighbors[u];
      const val_u = values[u];
      for (let j = 0; j < nb_u.length; j++) {
        const w = nb_u[j];
        if (rem[w] <= 0n)
          continue;
        const pv = val_u + values[w];
        if (pv > best_uw) {
          best_uw = pv;
          best_u = u;
          best_w = w;
        }
      }
    }
    if (best_u >= 0) {
      let k = rem[best_u] < rem[best_w] ? rem[best_u] : rem[best_w];
      if (k > 1n && visited[best_w] !== ctx_stamp) {
        const nb_w = neighbors[best_w];
        for (let j = 0; j < nb_w.length; j++) {
          const z = nb_w[j];
          if (z !== best_u && rem[z] > 0n && values[best_w] + values[z] > best_uw) {
            k = 1n;
            break;
          }
        }
      }
      attach(best_u, best_w, k);
      continue;
    }
    let bridges = [-1, -1, -1, 0n, 0n];
    for (let i = 0; i < active.length; i++) {
      const u = active[i];
      if (rem[u] <= 0n)
        continue;
      const nb_u = neighbors[u];
      for (let j = 0; j < nb_u.length; j++) {
        const b = nb_u[j];
        if (visited[b] === ctx_stamp || rem[b] < 2n)
          continue;
        const ub = values[u] + values[b];
        const nb_b = neighbors[b];
        const prev_b = rem[b] - 1n;
        for (let x = 0; x < nb_b.length; x++) {
          const c = nb_b[x];
          if (c === u || rem[c] <= 0n)
            continue;
          const bc = values[b] + values[c];
          if (bc <= 0n)
            continue;
          const m = prev_b < rem[c] ? prev_b : rem[c];
          const net = ub + m * bc;
          if (net > bridges[4]) {
            bridges[0] = u;
            bridges[1] = b;
            bridges[2] = c;
            bridges[3] = m;
            bridges[4] = net;
          }
        }
      }
    }
    if (bridges[0] >= 0) {
      let m = bridges[3];
      if (m > 1n && visited[bridges[2]] !== ctx_stamp) {
        const bc = values[bridges[1]] + values[bridges[2]];
        const net = (values[bridges[0]] + values[bridges[1]]) + bc;
        if (net > 0n) {
          const nb_c = neighbors[bridges[2]];
          for (let j = 0; j < nb_c.length; j++) {
            const d = nb_c[j];
            if (d !== bridges[1] && rem[d] > 0n && values[bridges[2]] + values[d] > bc) {
              m = 1n;
              break;
            }
          }
        }
      }
      attach(bridges[0], bridges[1], 1n);
      attach(bridges[1], bridges[2], m);
      continue;
    }
    break;
  }
  if (loops.size === 0)
    return { score, moves, steps, spliced: false };
  const emitted = new Uint8Array(values.length);
  const out = [];
  const emit = (u) => {
    if (emitted[u])
      return;
    emitted[u] = 1;
    const list = loops.get(u);
    if (!list)
      return;
    for (let i = 0; i < list.length; i++) {
      const { to: w, count: k } = list[i];
      out.push({
        from: u,
        to: w,
        bounces: k - 1n,
        moves: k * 2n - 1n,
        gain: k * values[w] + (k - 1n) * values[u],
      });
      emit(w);
      out.push({
        from: w,
        to: u,
        bounces: 0n,
        moves: 1n,
        gain: values[u],
      });
    }
  };
  for (let i = 0; i < length; i++) {
    const step = steps[i];
    out.push(step);
    if (i === prev[step.to])
      emit(step.to);
  }
  return { score, moves, steps: out, spliced: true };
}

export function solve(grid, rows, cols, options = {}) {
  const { start, values, remaining_steps, neighbors, colors } = parse(grid, rows, cols);
  const {
    n_top_moves = DEFAULT_TOP_MOVES,
    time_limit = DEFAULT_TIME_MS,
    start_width = DEFAULT_START_WIDTH,
    max_width = DEFAULT_MAX_WIDTH,
    max_expanded_moves = DEFAULT_EXPANSION,
  } = options;
  const top_moves = Math.max(1, Math.floor(n_top_moves));
  const base_width = Math.max(1, Math.floor(start_width));
  const width_cap = Math.max(base_width, Math.floor(max_width));
  const start_time = performance.now();
  const end_time = start_time + (
    time_limit > 0
      ? time_limit
      : DEFAULT_TIME_MS
  );
  if (neighbors[start].length === 0) {
    return {
      score: 0n,
      moves: 0n,
      end_tile: start,
      path: [start],
      steps: [],
      alternatives: [],
      stats: {
        iterations: 0,
        time_taken: performance.now() - start_time,
        top_moves,
        exhausted: true,
        upper_bound: 0n,
        pruned: 0,
        beam_width: 0,
        passes: 0,
      },
    };
  }
  const length = rows * cols;
  const ctx_bfs = cbfs(length);
  const ctx_splice = csplice(length);
  const zob = zobrist(length, remaining_steps);
  const root_low = zob.low;
  const root_high = zob.high;
  const root_ub = ubound(start, 0n, 0n, remaining_steps, values, neighbors, colors, ctx_bfs);
  const root_h = hstate(start, 0n, root_ub.score, remaining_steps, values, neighbors, ctx_bfs);
  const candidates = [];
  const explored = new Set();
  const counters = { pruned: 0 };
  let iterations = 0;
  let best_upper_bound = root_ub.score;
  let exhausted = false;
  let passes = 0;
  let last_width = 0;
  const onDeadEnd = (score, moves, end_tile, steps) => {
    const explore_code = `${score},${moves},${end_tile},${steps.length}`;
    if (explored.has(explore_code))
      return;
    explored.add(explore_code);
    candidates.push({ score, moves, end_tile, steps });
    candidates.sort((a, b) => {
      if (a.score === b.score && a.moves === b.moves)
        return 0;
      return better(a.score, a.moves, b.score, b.moves) ? -1 : 1;
    });
    if (candidates.length > top_moves)
      candidates.pop();
  };
  // show greed at W = 1 to rapidly explore then grow stricter over time
  let width = 1;
  while (width <= width_cap) {
    last_width = width;
    let beam = [
      new Beam(
        start,
        null,
        null,
        remaining_steps.slice(),
        0n,
        0n,
        root_ub.score,
        root_ub.min_moves,
        root_h,
        root_low,
        root_high
      ),
    ];
    const expanded_seen = new Set();
    let pass_trimmed = false;
    let pass_max_trimmed_ub = null;
    let timed_out = false;
    while (beam.length > 0) {
      const next_layer = [];
      const layer_seen = new Set();
      for (let i = 0; i < beam.length; i++) {
        const state = beam[i];
        if (candidates.length > 0 && performance.now() >= end_time) {
          timed_out = true;
          break;
        }
        const current_best = candidates[0] ?? null;
        if (
          current_best &&
          !better(state.upper_bound, state.min_moves, current_best.score, current_best.moves)
        ) {
          counters.pruned++;
          state.rem = null;
          continue;
        }
        zob.low = state.low_hash;
        zob.high = state.high_hash;
        const state_key = hash(zob, state.tile);
        if (expanded_seen.has(state_key)) {
          counters.pruned++;
          state.rem = null;
          continue;
        }
        if (expanded_seen.size < MAX_TRANSPOSITION)
          expanded_seen.add(state_key);
        iterations++;
        const actions = legals(state.tile, state.rem, values, neighbors);
        if (actions.length === 0) {
          const trace = reconstruct(state, values);
          const spliced = splice(
            trace,
            state.score,
            state.moves,
            state.rem,
            values,
            neighbors,
            ctx_splice
          );
          state.rem = null;
          onDeadEnd(spliced.score, spliced.moves, state.tile, spliced.steps);
          const best_now = candidates[0];
          if (
            best_now &&
            !better(root_ub.score, root_ub.min_moves, best_now.score, best_now.moves)
          ) {
            exhausted = true;
            best_upper_bound = best_now.score;
            break;
          }
          continue;
        }
        for (let j = 0; j < actions.length; j++) {
          const action = actions[j];
          const next_rem = state.rem.slice();
          zob.low = state.low_hash;
          zob.high = state.high_hash;
          applyh(action, next_rem, zob);
          const child_key = hash(zob, action.to);
          if (layer_seen.has(child_key) || expanded_seen.has(child_key)) {
            counters.pruned++;
            continue;
          }
          const next_score = state.score + action.gain;
          const next_moves = state.moves + action.moves;
          const ub = ubound(
            action.to,
            next_score,
            next_moves,
            next_rem,
            values,
            neighbors,
            colors,
            ctx_bfs
          );
          const best_ref = candidates[0] ?? null;
          if (
            best_ref &&
            !better(ub.score, ub.min_moves, best_ref.score, best_ref.moves)
          ) {
            counters.pruned++;
            continue;
          }
          layer_seen.add(child_key);
          const h = hstate(action.to, next_score, ub.score, next_rem, values, neighbors, ctx_bfs);
          next_layer.push(
            new Beam(
              action.to,
              state,
              action,
              next_rem,
              next_score,
              next_moves,
              ub.score,
              ub.min_moves,
              h,
              zob.low,
              zob.high
            )
          );
        }
        // Release remaining_steps array once all children are generated
        state.rem = null;
      }
      if (exhausted || timed_out)
        break;
      const { kept, trimmed, max_trimmed_ub } = selection(next_layer, width);
      if (trimmed) {
        pass_trimmed = true;
        if (
          max_trimmed_ub !== null &&
          (pass_max_trimmed_ub === null || max_trimmed_ub > pass_max_trimmed_ub)
        ) {
          pass_max_trimmed_ub = max_trimmed_ub;
        }
      }
      beam = kept;
    }
    if (!timed_out && !exhausted) {
      passes++;
      if (!pass_trimmed) {
        exhausted = true;
        best_upper_bound = candidates[0].score;
        break;
      }
      if (pass_max_trimmed_ub !== null) {
        const best_now = candidates[0];
        const pass_ub =
          best_now && best_now.score > pass_max_trimmed_ub
            ? best_now.score
            : pass_max_trimmed_ub;
        if (pass_ub < best_upper_bound)
          best_upper_bound = pass_ub;
      }
    }
    if (exhausted || timed_out || performance.now() >= end_time)
      break;
    width = width === 1 ? base_width : width * 2;
  }
  const best = candidates[0];
  const estimated_ubound = exhausted
    ? best.score
    : best_upper_bound > best.score
      ? best_upper_bound
      : best.score;
  const alternatives = candidates.slice(1).map((alt) => ({
    score: alt.score,
    moves: alt.moves,
    end_tile: alt.end_tile,
    steps: alt.steps,
  }));
  return {
    score: best.score,
    moves: best.moves,
    end_tile: best.end_tile,
    path: expand(start, best.steps, best.moves, max_expanded_moves),
    steps: best.steps,
    alternatives,
    stats: {
      iterations,
      time_taken: performance.now() - start_time,
      top_moves,
      exhausted,
      upper_bound: estimated_ubound,
      pruned: counters.pruned,
      beam_width: last_width,
      passes,
    },
  };
}
