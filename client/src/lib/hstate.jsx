import { stamp } from "./stamping";
import { gain } from "./bounds";

const MAX_NEAR_DEPTH = 3;
export default function hstate(tile, score, ub_score, remaining_steps, values, neighbors, bfs) {
  const next = stamp(bfs);
  const { queue, depth, seen } = bfs;
  seen[tile] = next;
  queue[0] = tile;
  depth[0] = 0;
  let head = 0;
  let tail = 1;
  let exits = 0;
  let best_exit = null;
  while (head < tail) {
    const curr = queue[head];
    const d = depth[head];
    head++;
    if (d >= MAX_NEAR_DEPTH)
      continue;
    const next_d = d + 1;
    const adj = neighbors[curr];
    for (let i = 0; i < adj.length; i++) {
      const z = adj[i];
      if (seen[z] === next || remaining_steps[z] <= 0n)
        continue;
      if (d === 0) {
        exits++;
        if (best_exit === null || values[z] > best_exit)
          best_exit = values[z];
      }
      seen[z] = next;
      queue[tail] = z;
      depth[tail] = next_d;
      tail++;
    }
  }
  if (exits === 0)
    return score;
  const remaining_ub = ub_score > score ? ub_score - score : 0n;
  const global_est = score + ((remaining_ub * 7n) >> 3n);
  let near_bonus = 0n;
  if (remaining_ub > 0n) {
    const neg_costs = [0n, 0n, 0n, 0n];
    const neg_caps = [0n, 0n, 0n, 0n];
    for (let i = 1; i < tail; i++) {
      const z = queue[i];
      if (values[z] <= 0n)
        continue;
      const cap_z = remaining_steps[z];
      if (cap_z <= 0n)
        continue;
      const z_adj = neighbors[z];
      let count = 0;
      for (let j = 0; j < z_adj.length; j++) {
        const w = z_adj[j];
        if (remaining_steps[w] <= 0n)
          continue;
        neg_costs[count] = values[w] < 0n ? values[w] : 0n;
        neg_caps[count] = remaining_steps[w];
        count++;
      }
      const d = depth[i];
      const est = gain(values[z], cap_z, neg_costs, neg_caps, count, d === 1);
      if (est > 0n) {
        const shift = d === 1 ? 4n : d === 2 ? 5n : 6n;
        near_bonus += est >> shift;
      }
    }
  }
  const exit_penalty = best_exit < 0n ? best_exit / 2n : 0n;
  return global_est + near_bonus + exit_penalty;
}
