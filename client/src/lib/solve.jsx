import { TileType, isBigIntString } from "../utils/mapUtils";

const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DEFAULT_TOP_MOVES = 50;
const DEFAULT_TIME_MS = 5000;
const DEFAULT_EXPLORING_FACTOR = 1.25;
const DEFAULT_EXPANSION = 100000n;

class Node {
  constructor(tile, parent, action, score, moves, open_actions) {
    this.tile = tile;
    this.parent = parent;
    this.action = action;
    this.score = score;
    this.moves = moves;
    this.open_actions = open_actions;
    this.children = [];
    this.visits = 0;
    this.best_score = null;
    this.best_moves = null;
    this.rollout_scores = [];
  }
}

function throwOnInvalidGrid(grid, rows, cols) {
  if (!Array.isArray(grid))
    throw new Error('Grid must be an array of tiles.');
  if (grid.length !== rows * cols)
    throw new Error('Grid dimensions do not match.');
  let included_start = -1;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const t = grid[i * cols + j];
      if (!t || typeof t !== 'object')
        throw new Error('Grid must contain objects representing the tiles.');
      if (Object.keys(TileType).find((k) => TileType[k] === t.type) === undefined)
        throw new Error('Invalid tile type found in grid.');
      if (t.type === TileType.START) {
        if (included_start >= 0)
          throw new Error('More than one start tile found in grid.');
        included_start = i * cols + j;
      }
      if (t.type === TileType.OPEN || t.type === TileType.CLOSED) {
        if (!isBigIntString(t.value))
          throw new Error('Tile value must be a valid bigint value.');
        if (!isBigIntString(t.extraSteps))
          throw new Error('Tile extra step count must be a valid bigint value.');
      }
    }
  }
  if (included_start < 0)
    throw new Error('Grid must have a start tile.');
  return included_start;
}

function better(sa, ma, sb, mb) {
  if (sa !== sb)
    return sa > sb;
  return ma < mb;
}

function normalize(s, min, max) {
  const range = max - min;
  if (range <= 0n)
    return 0.5;
  const score = ((s - min) * 1000000n) / range;
  return Number(score) / 1000000;
}

function parse(grid, rows, cols) {
  const start = throwOnInvalidGrid(grid, rows, cols);
  const length = rows * cols;
  const values = new Array(length).fill(0n);
  const remaining_steps = new Array(length).fill(0n);
  for (let i = 0; i < length; i++) {
    const tile = grid[i];
    if (tile?.type === TileType.OPEN) {
      const s = BigInt(tile.extraSteps.trim());
      if (s >= 0n) {
        values[i] = BigInt(tile.value.trim());
        remaining_steps[i] = s + 1n;
      }
    }
  }
  const neighbors = Array.from({ length }, () => []);
  for (let i = 0; i < length; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    for (const [r, c] of DIRECTIONS) {
      const nr = row + r;
      const nc = col + c;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols)
        continue;
      const nidx = nr * cols + nc;
      if (remaining_steps[nidx] > 0n)
        neighbors[i].push(nidx);
    }
  }
  return { start, values, remaining_steps, neighbors };
}

function legals(tile, remaining_steps, values, neighbors) {
  const actions = [];
  const adjacents = neighbors[tile];
  for (let i = 0; i < adjacents.length; i++) {
    const adj = adjacents[i];
    if (remaining_steps[adj] <= 0n)
      continue;
    actions.push({
      from: tile,
      to: adj,
      bounces: 0n,
      moves: 1n,
      gain: values[adj],
    });
    if (remaining_steps[tile] > 0n && remaining_steps[adj] > 1n
        && values[tile] + values[adj] > 0n) {
      const max_bounces = remaining_steps[tile] < remaining_steps[adj] - 1n
        ? remaining_steps[tile]
        : remaining_steps[adj] - 1n;
      if (max_bounces >= 1n) {
        actions.push({
          from: tile,
          to: adj,
          bounces: max_bounces,
          moves: max_bounces * 2n + 1n,
          gain: (max_bounces + 1n) * values[adj]
            + max_bounces * values[tile],
        });
      }
    }
  }
  return actions;
}

function apply(action, remaining_steps) {
  if (action.bounces > 0n) {
    remaining_steps[action.from] -= action.bounces;
    remaining_steps[action.to] -= action.bounces + 1n;
  } else {
    remaining_steps[action.to]--;
  }
}

function heuristic(action, remaining_steps, values, neighbors) {
  const adj = action.to;
  const steps_after_adj = remaining_steps[adj] - (action.bounces + 1n);
  const steps_after_origin = remaining_steps[action.from] - action.bounces;
  let best_next = null;
  const next_adj = neighbors[adj];
  for (let i = 0; i < next_adj.length; i++) {
    const z = next_adj[i];
    const z_steps =
      z === adj
        ? steps_after_adj
        : z === action.from
          ? steps_after_origin
          : remaining_steps[z];
    if (z_steps > 0n && (best_next === null || values[z] > best_next))
      best_next = values[z];
  }
  const lookahead = best_next === null ? 0n : best_next / 2n;
  return action.gain + lookahead;
}

function rank(actions, remaining_steps, values, neighbors, n_top_moves) {
  if (actions.length <= 1)
    return actions;
  const hs = actions.map((action) => ({
    action,
    heuristic: heuristic(action, remaining_steps, values, neighbors)
  }));
  hs.sort((a, b) => {
    if (a.heuristic !== b.heuristic)
      return a.heuristic > b.heuristic ? -1 : 1;
    if (a.action.gain !== b.action.gain)
      return a.action.gain > b.action.gain ? -1 : 1;
    return a.action.moves < b.action.moves ? -1 : 1;
  });
  return hs.slice(0, n_top_moves).map((t) => t.action);
}

function ucb(node, exploration, min, max) {
  const log_parent = Math.log(Math.max(1, node.visits));
  let best_child = node.children[0];
  let best_value = -Infinity;
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.visits === 0)
      return child;
    let sum = 0;
    for (let j = 0; j < child.rollout_scores.length; j++)
      sum += normalize(child.rollout_scores[j], min, max);
    const avg = child.rollout_scores.length > 0
      ? sum / child.rollout_scores.length
      : 0.5;
    const max_norm = child.best_score !== null
      ? normalize(child.best_score, min, max)
      : avg;
    const weight = 0.65 * avg + 0.35 * max_norm;
    const bonus = exploration * Math.sqrt(log_parent / child.visits);
    const final = weight + bonus;
    if (final > best_value) {
      best_value = final;
      best_child = child;
    }
  }
  return best_child;
}

function sample(ranked_actions, rng) {
  if (ranked_actions.length === 1)
    return ranked_actions[0];
  let weight = 0;
  const weights = new Array(ranked_actions.length);
  for (let i = 0; i < ranked_actions.length; i++) {
    const w = 1 / (i + 1.5);
    weights[i] = w;
    weight += w;
  }
  let r = rng() * weight;
  for (let i = 0; i < ranked_actions.length; i++) {
    r -= weights[i];
    if (r <= 0)
      return ranked_actions[i];
  }
  return ranked_actions[0];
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

function mulberry32(s) {
  let t = s >>> 0;
  return () => {
    t = (t + 0xa3c59ac3) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function solve(grid, rows, cols, options = {}) {
  const { start, values, remaining_steps, neighbors } = parse(grid, rows, cols);
  const {
    n_top_moves = DEFAULT_TOP_MOVES,
    time_limit = DEFAULT_TIME_MS,
    exploration = DEFAULT_EXPLORING_FACTOR,
    max_expanded_moves = DEFAULT_EXPANSION,
  } = options;
  const rng = mulberry32(DEFAULT_TOP_MOVES); // could be any seed really, but yeah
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
      }
    };
  }
  const ranking = rank(
    legals(start, remaining_steps, values, neighbors),
    remaining_steps,
    values,
    neighbors,
    top_moves
  );
  const parent = new Node(start, null, null, 0n, 0n, ranking);
  const candidates = [];
  const explored = new Set();
  let min_score = null;
  let max_score = null;
  let iterations = 0;
  const onDeadEnd = (score, moves, end_tile, steps) => {
    if (min_score === null || score < min_score)
      min_score = score;
    if (max_score === null || score > max_score)
      max_score = score;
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
    let node = parent;
    while (node.open_actions.length === 0 && node.children.length > 0) {
      node = ucb(node, exploration, min_score ?? 0n, max_score ?? 0n);
      apply(node.action, rem);
      trace.push(node.action);
    }
    if (node.open_actions.length > 0) {
      const action = node.open_actions.shift();
      apply(action, rem);
      trace.push(action);
      const next_score = node.score + action.gain;
      const next_moves = node.moves + action.moves;
      const open_actions = rank(
        legals(action.to, rem, values, neighbors),
        rem,
        values,
        neighbors,
        top_moves
      );
      const child = new Node(action.to, node, action, next_score, next_moves, open_actions);
      node.children.push(child);
      node = child;
    }

    // trace until dead
    let sim_tile = node.tile;
    let sim_score = node.score;
    let sim_moves = node.moves;
    while (true) {
      const legal = legals(sim_tile, rem, values, neighbors);
      if (legal.length === 0)
        break;
      const ranked_actions = rank(legal, rem, values, neighbors, top_moves);
      const chosen = sample(ranked_actions, rng);
      apply(chosen, rem);
      trace.push(chosen);
      sim_tile = chosen.to;
      sim_score += chosen.gain;
      sim_moves += chosen.moves;
    }
    onDeadEnd(sim_score, sim_moves, sim_tile, trace);
    
    // backtracking
    let curr = node;
    while (curr != null) {
      curr.visits += 1;
      if (curr.best_score === null ||
        better(sim_score, sim_moves, curr.best_score, curr.best_moves)) {
        curr.best_score = sim_score;
        curr.best_moves = sim_moves;
      }
      curr.rollout_scores.push(sim_score);
      if (curr.rollout_scores.length > top_moves)
        curr.rollout_scores.shift();
      curr = curr.parent;
    }
    
    if (parent.open_actions.length === 0 && parent.children.length === 0)
      break;
  } while (performance.now() < end_time);
  
  // conclusion
  const best = candidates[0];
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
    },
  };
}
