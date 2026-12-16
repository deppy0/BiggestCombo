export class Node {
  constructor(tile, parent, action, score, moves, open_actions, upper_bound,
      trace_length, low_hash, high_hash) {
    this.tile = tile;
    this.parent = parent;
    this.action = action;
    this.score = score;
    this.moves = moves;
    this.open_actions = open_actions;
    this.upper_bound = upper_bound;
    this.trace_length = trace_length;
    this.low_hash = low_hash;
    this.high_hash = high_hash;
    this.done = open_actions.length === 0;
    this.children = [];
    this.visits = 0;
    this.best_score = null;
    this.best_moves = null;
    this.rollout_scores = [];
    this.rollout_sum = 0n;
  }
}

export function better(sa, ma, sb, mb) {
  if (sa !== sb)
    return sa > sb;
  return ma < mb;
}

export function normalize(s, min, max) {
  const range = max - min;
  if (range <= 0n)
    return 0.5;
  const score = ((s - min) * 1000000n) / range;
  return Number(score) / 1000000;
}
