import { TileType, isBigIntString } from "../utils/mapUtils";

const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DEFAULT_TOP_MOVES = 50;
const DEFAULT_SEED = 0x3ee83e43;
const DEFAULT_EPSILON = 0.15;
const DEFAULT_EXPLORING_FACTOR = 1.25;
const DEFAULT_EXPANSION = 100000n;
export const DEFAULT_TIME_MS = 20000;

const MAX_ROLLOUT = 32;
const MAX_BFS_TREE = 48;
const MAX_BFS_ROLLOUT = 12;
const MAX_TRANSPOSITION = 250000;

class Node {
  constructor(tile, parent, action, score, moves, open_actions, upper_bound) {
    this.tile = tile;
    this.parent = parent;
    this.action = action;
    this.score = score;
    this.moves = moves;
    this.open_actions = open_actions;
    this.upper_bound = upper_bound;
    this.done = open_actions.length === 0;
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

function cbfs(length) {
  return {
    queue: new Int32Array(length),
    depth: new Int32Array(length),
    seen: new Int32Array(length),
    stamp: 0,
  };
}

function stamp(bfs) {
  bfs.stamp++;
  if (bfs.stamp >= 0x7fffffff) {
    bfs.seen.fill(0);
    bfs.stamp = 1;
  }
  return bfs.stamp;
}

function csk(tile, remaining_steps, initial_remaining_steps) {
  let key = String(tile);
  for (let i = 0; i < remaining_steps.length; i++)
    if (remaining_steps[i] !== initial_remaining_steps[i])
      key += `|${i}:${remaining_steps[i].toString()}`;
  return key;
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
      if (max_bounces >= 2n) {
        const one = max_bounces - 1n;
        actions.push({
          from: tile,
          to: adj,
          bounces: one,
          moves: one * 2n + 1n,
          gain: (one + 1n) * values[adj]
            + one * values[tile],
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

function gain(val_z, cap_z, neg_costs, neg_caps, count, free_first) {
  let rem_cap = cap_z;
  let total = 0n;
  if (free_first && rem_cap > 0n) {
    total += val_z;
    rem_cap--;
  }
  if (rem_cap <= 0n || count === 0)
    return total;
  for (let i = 1; i < count; i++) {
    const c = neg_costs[i];
    const cap = neg_caps[i];
    let j = i - 1;
    while (j >= 0 && neg_costs[j] < c) {
      neg_costs[j + 1] = neg_costs[j];
      neg_caps[j + 1] = neg_caps[j];
      j--;
    }
    neg_costs[j + 1] = c;
    neg_caps[j + 1] = cap;
  }
  for (let i = 0; i < count && rem_cap > 0n; i++) {
    const net = val_z + neg_costs[i];
    if (net <= 0n)
      break;
    const take = neg_caps[i] < rem_cap ? neg_caps[i] : rem_cap;
    total += net * take;
    rem_cap -= take;
  }
  return total;
}

function ubound(tile, score, remaining_steps, values, neighbors, bfs) {
  const next = stamp(bfs);
  const { queue, seen } = bfs;
  seen[tile] = next;
  queue[0] = tile;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const curr = queue[head++];
    const next_adj = neighbors[curr];
    for (let i = 0; i < next_adj.length; i++) {
      const z = next_adj[i];
      if (seen[z] === next || remaining_steps[z] <= 0n)
        continue;
      seen[z] = next;
      queue[tail++] = z;
    }
  }
  const start_adj = neighbors[tile];
  let potential = 0n;
  let max_bonus = 0n;
  const neg_costs = [0n, 0n, 0n, 0n];
  const neg_caps = [0n, 0n, 0n, 0n];
  for (let i = 0; i < tail; i++) {
    const z = queue[i];
    if (values[z] <= 0n || remaining_steps[z] <= 0n)
      continue;
    const z_adj = neighbors[z];
    let count = 0;
    for (let j = 0; j < z_adj.length; j++) {
      const w = z_adj[j];
      if (seen[w] !== next || remaining_steps[w] <= 0n)
        continue;
      neg_costs[count] = values[w] < 0n ? values[w] : 0n;
      neg_caps[count] = remaining_steps[w];
      count++;
    }
    const base = gain(values[z], remaining_steps[z], neg_costs, neg_caps, count, false);
    potential += base;
    for (let j = 0; j < start_adj.length; j++) {
      if (start_adj[j] === z) {
        const free = gain(values[z], remaining_steps[z], neg_costs, neg_caps, count, true);
        const bonus = free - base;
        if (bonus > max_bonus)
          max_bonus = bonus;
        break;
      }
    }
  }
  return score + potential + max_bonus;
}

function heuristic(action, remaining_steps, values, neighbors, bfs, limit) {
  const adj = action.to;
  const steps_after_adj = remaining_steps[adj] - (action.bounces + 1n);
  const steps_after_origin = remaining_steps[action.from] - action.bounces;
  const next = stamp(bfs);
  const { queue, depth, seen } = bfs;
  seen[adj] = next;
  queue[0] = adj;
  depth[0] = 0;
  let head = 0;
  let tail = 1;
  let potential = 0n;
  let exits = 0;
  let best_exit = null;
  while (head < tail) {
    const curr = queue[head];
    const d = depth[head];
    head++;
    const next_d = d + 1;
    const next_adj = neighbors[curr];
    for (let i = 0; i < next_adj.length; i++) {
      const z = next_adj[i];
      if (seen[z] === next)
        continue;
      const z_steps = z === adj
        ? steps_after_adj
        : z === action.from
          ? steps_after_origin
          : remaining_steps[z];
      if (z_steps <= 0n)
        continue;
      if (d === 0) {
        exits++;
        if (best_exit === null || values[z] > best_exit)
          best_exit = values[z];
      }
      seen[z] = next;
      if (values[z] > 0n) {
        const shift = next_d <= 2 ? 2n : next_d <= 4 ? 3n : 4n;
        potential += (values[z] * z_steps) >> shift;
      }
      if (tail < limit) {
        queue[tail] = z;
        depth[tail] = next_d;
        tail++;
      }
    }
  }
  if (exits > 0 && steps_after_adj > 0n && values[adj] > 0n)
    potential += (values[adj] * steps_after_adj) >> 2n;
  const penalty = exits > 0 && best_exit < 0n ? best_exit / 2n : 0n;
  return action.gain + potential + penalty;
}

function rank(actions, remaining_steps, values, neighbors, n_top_moves, bfs, limit) {
  if (actions.length <= 1)
    return actions;
  const hs = actions.map((action) => ({
    action,
    heuristic: heuristic(action, remaining_steps, values, neighbors, bfs, limit)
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

function ucb(node, exploration, min, max, current_best, counters) {
  const log_parent = Math.log(Math.max(1, node.visits));
  let best_child = null;
  let best_value = -Infinity;
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.done)
      continue;
    if (current_best && child.upper_bound !== null &&
        !better(child.upper_bound, child.moves, current_best.score, current_best.moves)
    ) {
      child.done = true;
      counters.pruned++;
      continue;
    }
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
    const weight = 0.5 * avg + 0.5 * max_norm;
    const bonus = exploration * Math.sqrt(log_parent / child.visits);
    const final = weight + bonus;
    if (final > best_value) {
      best_value = final;
      best_child = child;
    }
  }
  return best_child;
}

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
  const bfs = cbfs(rows * cols);
  const upper_bound = ubound(start, 0n, remaining_steps, values, neighbors, bfs);
  const ranking = rank(
    legals(start, remaining_steps, values, neighbors),
    remaining_steps,
    values,
    neighbors,
    top_moves,
    bfs,
    MAX_BFS_TREE
  );
  const parent = new Node(start, null, null, 0n, 0n, ranking, upper_bound);
  const candidates = [];
  const explored = new Set();
  const transposition = new Map();
  transposition.set(csk(start, remaining_steps, remaining_steps), { score: 0n, moves: 0n, node: parent });
  const counters = { pruned: 0 };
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
    const current_best = candidates[0] ?? null;
    let node = parent;
    while (node.open_actions.length === 0 && node.children.length > 0 && !node.done) {
      const next = ucb(node, exploration, min_score ?? 0n, max_score ?? 0n, current_best, counters);
      if (!next) {
        sync(node);
        node = null;
        break;
      }
      node = next;
      apply(node.action, rem);
      trace.push(node.action);
    }
    if (!node) {
      if (parent.done)
        break;
      continue;
    }
    let pruned = false;
    if (node.open_actions.length > 0) {
      const action = node.open_actions.shift();
      apply(action, rem);
      trace.push(action);
      const next_score = node.score + action.gain;
      const next_moves = node.moves + action.moves;
      const ub = ubound(action.to, next_score, rem, values, neighbors, bfs);
      if (current_best && !better(ub, next_moves, current_best.score, current_best.moves)) {
        pruned = true;
        counters.pruned++;
      } else {
        const key = csk(action.to, rem, remaining_steps);
        const prev =  transposition.get(key);
        if (prev && !better(next_score, next_moves, prev.score, prev.moves)) {
          pruned = true;
          counters.pruned++;
        } else {
          const open_actions = rank(
            legals(action.to, rem, values, neighbors),
            rem,
            values,
            neighbors,
            top_moves,
            bfs,
            MAX_BFS_TREE
          );
          const child = new Node(
            action.to,
            node,
            action,
            next_score,
            next_moves,
            open_actions,
            ub
          );
          node.children.push(child);
          if (prev) {
            prev.node.done = true;
            counters.pruned++;
            sync(prev.node.parent);
            transposition.set(key, { score: next_score, moves: next_moves, node: child });
          } else if (transposition.size < MAX_TRANSPOSITION) {
            transposition.set(key, { score: next_score, moves: next_moves, node: child });
          }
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

    // trace until dead
    const rollout_epsilon = iterations === 1 ? 0 : epsilon;
    let sim_tile = node.tile;
    let sim_score = node.score;
    let sim_moves = node.moves;
    while (true) {
      const legal = legals(sim_tile, rem, values, neighbors);
      if (legal.length === 0)
        break;
      const ranked_actions = rank(legal, rem, values, neighbors, top_moves, bfs, MAX_BFS_ROLLOUT);
      const chosen = sample(ranked_actions, rng, rollout_epsilon);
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
      curr.visits++;
      if (curr.best_score === null ||
        better(sim_score, sim_moves, curr.best_score, curr.best_moves)) {
        curr.best_score = sim_score;
        curr.best_moves = sim_moves;
      }
      curr.rollout_scores.push(sim_score);
      if (curr.rollout_scores.length > MAX_ROLLOUT)
        curr.rollout_scores.shift();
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
      pruned: counters.pruned
    },
  };
}
