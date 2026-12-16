import { stamp } from "./stamping";
import { gain } from "./bounds";

export function hbfs(action, remaining_steps, values, neighbors, bfs, limit) {
  const { to, from, partner, returning } = action;
  const rem_from = remaining_steps[from] - action.bounces;
  const rem_partner = returning
    ? remaining_steps[partner] - action.bounces
    : remaining_steps[to] - (action.bounces + 1n);
  const rem = (index) => {
    if (index === from)
      return rem_from;
    if (index === partner)
      return rem_partner;
    return remaining_steps[index];
  };
  const next = stamp(bfs);
  const { queue, depth, seen } = bfs;
  seen[to] = next;
  queue[0] = to;
  depth[0] = 0;
  let head = 0;
  let tail = 1;
  let exits = 0;
  let best = null;
  while (head < tail) {
    const curr = queue[head];
    const d = depth[head];
    head++;
    const next_d = d + 1;
    const next_to = neighbors[curr];
    for (let i = 0; i < next_to.length; i++) {
      const z = next_to[i];
      if (seen[z] === next)
        continue;
      if (rem(z) <= 0n)
        continue;
      if (d === 0) {
        exits++;
        if (best === null || values[z] > best)
          best = values[z];
      }
      seen[z] = next;
      if (tail < limit) {
        queue[tail] = z;
        depth[tail] = next_d;
        tail++;
      }
    }
  }
  let potential = 0n;
  const neg_costs = [0n, 0n, 0n, 0n];
  const neg_caps = [0n, 0n, 0n, 0n];
  for (let i = 0; i < tail; i++) {
    const z = queue[i];
    if (values[z] <= 0n)
      continue;
    const cap_z = rem(z);
    if (cap_z <= 0n)
      continue;
    const d = depth[i];
    if (d === 0 && exits === 0)
      continue;
    const z_adj = neighbors[z];
    let count = 0;
    for (let j = 0; j < z_adj.length; j++) {
      const w = z_adj[j];
      if (seen[w] !== next)
        continue;
      const w_cap = rem(w);
      if (w_cap <= 0n)
        continue;
      neg_costs[count] = values[w] < 0n ? values[w] : 0n;
      neg_caps[count] = w_cap;
      count++;
    }
    const estimate = gain(values[z], cap_z, neg_costs, neg_caps, count, d === 1);
    if (estimate > 0n) {
      const shift = d <= 1 ? 1n : d <= 3 ? 2n : 3n;
      potential += estimate >> shift;
    }
  }
  const penalty = exits > 0 && best < 0n ? best / 2n : 0n;
  return action.gain + potential + penalty;
}

export function hroll(action, remaining_steps, values, neighbors) {
  const { to, from, partner, returning } = action;
  const rem_from = remaining_steps[from] - action.bounces;
  const rem_partner = returning
    ? remaining_steps[partner] - action.bounces
    : remaining_steps[to] - (action.bounces + 1n);
  const rem = (index) => {
    if (index === from)
      return rem_from;
    if (index === partner)
      return rem_partner;
    return remaining_steps[index];
  };
  const rem_to = rem(to);
  const val_to = values[to];
  const nb_to = neighbors[to];
  let exits = 0;
  let best_exit = null;
  let best_one = 0n;
  let best_two = 0n;
  let extra = 0n;
  for (let i = 0; i < nb_to.length; i++) {
    const w = nb_to[i];
    const rem_w = rem(w);
    if (rem_w <= 0n)
      continue;
    exits++;
    const val_w = values[w];
    if (best_exit === null || val_w > best_exit)
      best_exit = val_w;
    // 1 hop
    let score_w = val_w > 0n ? val_w : 0n;
    const tw = val_to + val_w;
    if (tw > 0n && rem_to > 0n && rem_w > 1n) {
      const k = rem_to < rem_w - 1n ? rem_to : rem_w - 1n;
      const bounce = k * tw + val_w;
      if (bounce > score_w)
        score_w = bounce;
    }
    if (score_w > best_one) {
      extra += best_one;
      best_one = score_w;
    } else {
      extra += score_w;
    }
    // 2 hops
    const nb_w = neighbors[w];
    const next_rem_w = rem_w - 1n;
    for (let j = 0; j < nb_w.length; j++) {
      const z = nb_w[j];
      if (z === to)
        continue;
      const rem_z = rem(z);
      if (rem_z <= 0n)
        continue;
      const val_z = values[z];
      let est = val_w + val_z;
      const wz = val_w + val_z;
      if (wz > 0n && next_rem_w > 0n && rem_z > 1n) {
        const k = next_rem_w < rem_z - 1n ? next_rem_w : rem_z - 1n;
        est += k * wz;
      }
      if (est > best_two)
        best_two = est;
    }
  }
  const potential = (best_one >> 1n) + (best_two >> 2n) + (extra >> 3n);
  const penalty = exits > 0 && best_exit < 0n ? best_exit / 2n : 0n;
  return action.gain + potential + penalty;
}
