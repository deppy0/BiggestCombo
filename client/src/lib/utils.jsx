export class Beam {
  constructor(
    tile,
    parent,
    action,
    rem,
    score,
    moves,
    upper_bound,
    min_moves,
    heuristic,
    low_hash,
    high_hash
  ) {
    this.tile = tile;
    this.parent = parent;
    this.action = action;
    this.rem = rem;
    this.score = score;
    this.moves = moves;
    this.upper_bound = upper_bound;
    this.min_moves = min_moves;
    this.heuristic = heuristic;
    this.low_hash = low_hash;
    this.high_hash = high_hash;
  }
}

export function better(sa, ma, sb, mb) {
  if (sa !== sb)
    return sa > sb;
  return ma < mb;
}
