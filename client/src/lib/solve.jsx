import { better, Node } from "./utils";
import { ubound } from "./bounds";
import { cbfs, csplice, stamp } from "./stamping";
import { apply, applyh, hash, mulberry32, zobrist } from "./hashing";
import { rank_rollout, rank_tree } from "./ranking";
import parse from "./parse";
import legals from "./legals";
import { ucb } from "./ucb";

const DEFAULT_TOP_MOVES = 50;
const DEFAULT_SEED = 0x3ee83e43;
const DEFAULT_EPSILON = 0.15;
const DEFAULT_EXPLORING_FACTOR = 1.25;
const DEFAULT_EXPANSION = 100000n;
export const DEFAULT_TIME_MS = 20000;

const MAX_ROLLOUT = 32;
const MAX_BFS_TREE = 48;
const MAX_TRANSPOSITION = 250000;

function sync(node) {
  let curr = node;
  while (curr != null) {
    if (curr.open_actions.length === 0) {
      let done = true;
      let max_ubound = curr.best_score;
      for (let i = 0; i < curr.children.length; i++) {
        const child = curr.children[i];
        if (!child.done) {
          done = false;
          if (child.upper_bound !== null && (max_ubound === null || child.upper_bound > max_ubound))
            max_ubound = child.upper_bound;
        }
      }
      if (done) {
        curr.done = true;
        curr.upper_bound = curr.best_score;
      } else if (max_ubound !== null && (curr.upper_bound === null || max_ubound < curr.upper_bound)) {
        curr.upper_bound = max_ubound;
      }
    }
    curr = curr.parent;
  }
}

function sample(ranked_actions, rng, epsilon) {
  if (ranked_actions.length === 1 || rng() >= epsilon)
    return ranked_actions[0];
  const alt_count = ranked_actions.length - 1;
  if (alt_count === 1)
    return ranked_actions[1];
  let weight = 0;
  const weights = new Array(alt_count);
  for (let i = 0; i < alt_count; i++) {
    const w = 1 / (i + 1);
    weights[i] = w;
    weight += w;
  }
  let r = rng() * weight;
  for (let i = 0; i < alt_count; i++) {
    r -= weights[i];
    if (r <= 0)
      return ranked_actions[i + 1];
  }
  return ranked_actions[1];
}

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

function splice(steps, score, moves, rem, values, neighbors, context) {
  const length = steps.length;
  if (length === 0)
    return { score, moves, steps, min_anchor: 0, spliced: false };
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
    return { score, moves, steps, min_anchor: length, spliced: false };
  const loops = new Map();
  let min_anchor = length;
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
    if (prev[u] >= 0 && prev[u] < min_anchor)
      min_anchor = prev[u];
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
    return { score, moves, steps, min_anchor: length, spliced: false };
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
  return { score, moves, steps: out, min_anchor, spliced: true };
}

export function solve(grid, rows, cols, options = {}) {
  const { start, values, remaining_steps, neighbors, colors } = parse(grid, rows, cols);
  const {
    n_top_moves = DEFAULT_TOP_MOVES,
    time_limit = DEFAULT_TIME_MS,
    exploration = DEFAULT_EXPLORING_FACTOR,
    max_expanded_moves = DEFAULT_EXPANSION,
    epsilon = DEFAULT_EPSILON,
    seed = DEFAULT_SEED,
  } = options;
  const rng = mulberry32(seed);
  const top_moves = Math.max(1, Math.floor(n_top_moves));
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
      },
    };
  }
  const length = rows * cols;
  const ctx_bfs = cbfs(length);
  const ctx_splice = csplice(length);
  const zob = zobrist(length, remaining_steps);
  const upper_bound = ubound(start, 0n, remaining_steps, values, neighbors, colors, ctx_bfs);
  const ranking = rank_tree(
    legals(start, remaining_steps, values, neighbors),
    remaining_steps,
    values,
    neighbors,
    top_moves,
    ctx_bfs,
    MAX_BFS_TREE
  );
  const parent = new Node(start, null, null, 0n, 0n, ranking, upper_bound, 0, zob.low, zob.high);
  const candidates = [];
  const explored = new Set();
  const transposition = new Set();
  transposition.add(hash(zob, start));
  const counters = { pruned: 0 };
  let iterations = 0;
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

  do {
    iterations++;
    const rem = remaining_steps.slice();
    const trace = [];
    const current_best = candidates[0] ?? null;
    let node = parent;
    while (node.open_actions.length === 0 && node.children.length > 0 && !node.done) {
      const next = ucb(node, exploration, current_best, counters);
      if (!next) {
        sync(node);
        node = null;
        break;
      }
      node = next;
      apply(node.action, rem);
      ptrace(trace, node.action, values);
    }
    if (!node) {
      if (parent.done)
        break;
      continue;
    }
    let pruned = false;
    if (node.open_actions.length > 0) {
      const action = node.open_actions.shift();
      zob.low = node.low_hash;
      zob.high = node.high_hash;
      applyh(action, rem, zob);
      ptrace(trace, action, values);
      const next_score = node.score + action.gain;
      const next_moves = node.moves + action.moves;
      const ub = ubound(action.to, next_score, rem, values, neighbors, colors, ctx_bfs);
      if (current_best && !better(ub, next_moves, current_best.score, current_best.moves)) {
        pruned = true;
        counters.pruned++;
      } else {
        const key = hash(zob, action.to);
        if (transposition.has(key)) {
          pruned = true;
          counters.pruned++;
        } else {
          const open_actions = rank_tree(
            legals(action.to, rem, values, neighbors),
            rem,
            values,
            neighbors,
            top_moves,
            ctx_bfs,
            MAX_BFS_TREE
          );
          const child = new Node(
            action.to,
            node,
            action,
            next_score,
            next_moves,
            open_actions,
            ub,
            trace.length,
            zob.low,
            zob.high
          );
          node.children.push(child);
          if (transposition.size < MAX_TRANSPOSITION)
            transposition.add(key);
          node = child;
        }
      }
    }

    if (pruned) {
      sync(node);
      if (parent.done)
        break;
      continue;
    }

    // trace until dead using fast O(1) rollout heuristic
    const rollout_epsilon = iterations === 1 ? 0 : epsilon;
    let sim_tile = node.tile;
    let sim_score = node.score;
    let sim_moves = node.moves;
    while (true) {
      const legal = legals(sim_tile, rem, values, neighbors);
      if (legal.length === 0)
        break;
      const ranked_actions = rank_rollout(legal, rem, values, neighbors);
      const chosen = sample(ranked_actions, rng, rollout_epsilon);
      apply(chosen, rem);
      ptrace(trace, chosen, values);
      sim_tile = chosen.to;
      sim_score += chosen.gain;
      sim_moves += chosen.moves;
    }
    const spliced = splice(trace, sim_score, sim_moves, rem, values, neighbors, ctx_splice);
    onDeadEnd(spliced.score, spliced.moves, sim_tile, spliced.steps);

    // backtracking
    let curr = node;
    while (curr != null) {
      const use_spliced = curr.trace_length <= spliced.min_anchor + 1;
      const bp_score = use_spliced ? spliced.score : sim_score;
      const bp_moves = use_spliced ? spliced.moves : sim_moves;
      curr.visits++;
      if (
        curr.best_score === null ||
        better(bp_score, bp_moves, curr.best_score, curr.best_moves)
      ) {
        curr.best_score = bp_score;
        curr.best_moves = bp_moves;
      }
      curr.rollout_scores.push(bp_score);
      curr.rollout_sum += bp_score;
      if (curr.rollout_scores.length > MAX_ROLLOUT)
        curr.rollout_sum -= curr.rollout_scores.shift();
      curr = curr.parent;
    }

    sync(node);
    if (parent.done)
      break;
  } while (performance.now() < end_time);

  // conclusion
  const best = candidates[0];
  const estimated_ubound = parent.done
    ? best.score
    : parent.upper_bound !== null && parent.upper_bound > best.score
      ? parent.upper_bound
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
      exhausted: parent.done,
      upper_bound: estimated_ubound,
      pruned: counters.pruned,
    },
  };
}
