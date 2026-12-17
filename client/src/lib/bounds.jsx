import { stamp } from "./stamping";

function parity(items, cap) {
  items.sort((a, b) => (a.value === b.value ? 0 : a.value > b.value ? -1 : 1));
  let rem = cap;
  let total = 0n;
  let used = 0n;
  for (let i = 0; i < items.length && rem > 0n; i++) {
    const take = items[i].cap < rem ? items[i].cap : rem;
    total += items[i].value * take;
    used += take;
    rem -= take;
  }
  return { score: total, used };
}

function pgain(val_z, cap_z, neg_costs, neg_caps, count, free_first) {
  let rem_cap = cap_z;
  let total = 0n;
  let used = 0n;
  if (free_first && rem_cap > 0n) {
    total += val_z;
    used += 1n;
    rem_cap -= 1n;
  }
  if (rem_cap <= 0n || count === 0)
    return { score: total, used };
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
    used += take;
    rem_cap -= take;
  }
  return { score: total, used };
}

export function gain(val_z, cap_z, neg_costs, neg_caps, count, free_first) {
  return pgain(val_z, cap_z, neg_costs, neg_caps, count, free_first).score;
}

function bipartite(c0, u0, u1) {
  if (u0 === 0n && u1 === 0n)
    return 0n;
  if (c0 === 0) {
    const m0 = u0 * 2n;
    const m1 = u1 > 0n ? u1 * 2n - 1n : 0n;
    return m0 > m1 ? m0 : m1;
  }
  const m0 = u0 > 0n ? u0 * 2n - 1n : 0n;
  const m1 = u1 * 2n;
  return m0 > m1 ? m0 : m1;
}

export function ubound(tile, score, moves, remaining_steps, values, neighbors, colors, bfs) {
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
  if (tail === 1)
    return { score, min_moves: moves };
  const start_adj = neighbors[tile];
  let cap0 = 0n;
  let cap1 = 0n;
  let pcap0 = 0n;
  let pcap1 = 0n;
  let psum0 = 0n;
  let psum1 = 0n;
  let paired_u0 = 0n;
  let paired_u1 = 0n;
  let potential = 0n;
  let max_bonus = 0n;
  let min_bonus_moves = 0n;
  const neg_costs = [0n, 0n, 0n, 0n];
  const neg_caps = [0n, 0n, 0n, 0n];
  for (let i = 0; i < tail; i++) {
    const z = queue[i];
    const cap_z = remaining_steps[z];
    if (cap_z <= 0n)
      continue;
    if (colors[z] === 0)
      cap0 += cap_z;
    else
      cap1 += cap_z;
    if (values[z] <= 0n)
      continue;

    const z_adj = neighbors[z];
    let count = 0;
    let nb_cap_sum = 0n;
    for (let j = 0; j < z_adj.length; j++) {
      const w = z_adj[j];
      if (seen[w] !== next || remaining_steps[w] <= 0n)
        continue;
      neg_costs[count] = values[w] < 0n ? values[w] : 0n;
      neg_caps[count] = remaining_steps[w];
      nb_cap_sum += remaining_steps[w];
      count++;
    }
    let is_start_adj = false;
    for (let j = 0; j < start_adj.length; j++) {
      if (start_adj[j] === z) {
        is_start_adj = true;
        break;
      }
    }
    const base = pgain(values[z], cap_z, neg_costs, neg_caps, count, false);
    potential += base.score;
    if (colors[z] === 0)
      paired_u0 += base.used;
    else
      paired_u1 += base.used;

    if (is_start_adj) {
      const free = pgain(values[z], cap_z, neg_costs, neg_caps, count, true);
      const bonus = free.score - base.score;
      const delta_used = free.used - base.used;
      if (bonus > max_bonus) {
        max_bonus = bonus;
        min_bonus_moves = delta_used;
      } else if (bonus === max_bonus && delta_used < min_bonus_moves) {
        min_bonus_moves = delta_used;
      }
      nb_cap_sum += 1n;
    }

    const efficiency_cap = cap_z < nb_cap_sum ? cap_z : nb_cap_sum;
    if (efficiency_cap > 0n) {
      if (colors[z] === 0) {
        pcap0 += efficiency_cap;
        psum0 += values[z] * efficiency_cap;
      } else {
        pcap1 += efficiency_cap;
        psum1 += values[z] * efficiency_cap;
      }
    }
  }
  const c0 = colors[tile];
  const paired_potential = potential + max_bonus;
  if (max_bonus > 0n) {
    if (c0 === 0)
      paired_u1 += min_bonus_moves;
    else
      paired_u0 += min_bonus_moves;
  }
  let paired_min = bipartite(c0, paired_u0, paired_u1);
  if (paired_min === 0n)
    paired_min = 1n;
  const max_v0 = c0 === 0
    ? (cap0 < cap1 ? cap0 : cap1)
    : (cap0 < cap1 + 1n ? cap0 : cap1 + 1n);
  const max_v1 = c0 === 1
    ? (cap1 < cap0 ? cap1 : cap0)
    : (cap1 < cap0 + 1n ? cap1 : cap0 + 1n);
  if (pcap0 <= max_v0 && pcap1 <= max_v1)
    return { score: score + paired_potential, min_moves: moves + paired_min };
  const over0 = pcap0 > max_v0;
  const over1 = pcap1 > max_v1;
  const items0 = over0 ? [] : null;
  const items1 = over1 ? [] : null;
  for (let i = 0; i < tail; i++) {
    const z = queue[i];
    if (values[z] <= 0n || remaining_steps[z] <= 0n)
      continue;
    const is_c0 = colors[z] === 0;
    if (is_c0 ? !over0 : !over1)
      continue;
    const z_adj = neighbors[z];
    let nb_cap_sum = 0n;
    for (let j = 0; j < z_adj.length; j++) {
      const w = z_adj[j];
      if (seen[w] === next && remaining_steps[w] > 0n)
        nb_cap_sum += remaining_steps[w];
    }
    for (let j = 0; j < start_adj.length; j++) {
      if (start_adj[j] === z) {
        nb_cap_sum += 1n;
        break;
      }
    }
    const efficiency_cap = remaining_steps[z] < nb_cap_sum ? remaining_steps[z] : nb_cap_sum;
    if (efficiency_cap > 0n) {
      if (is_c0)
        items0.push({ value: values[z], cap: efficiency_cap });
      else
        items1.push({ value: values[z], cap: efficiency_cap });
    }
  }
  const res0 = over0 ? parity(items0, max_v0) : { score: psum0, used: pcap0 };
  const res1 = over1 ? parity(items1, max_v1) : { score: psum1, used: pcap1 };
  const parity_potential = res0.score + res1.score;
  let parity_min = bipartite(c0, res0.used, res1.used);
  if (parity_min === 0n)
    parity_min = 1n;

  if (parity_potential < paired_potential)
    return { score: score + parity_potential, min_moves: moves + parity_min };
  if (paired_potential < parity_potential)
    return { score: score + paired_potential, min_moves: moves + paired_min };
  return {
    score: score + paired_potential,
    min_moves: moves + (parity_min > paired_min ? parity_min : paired_min),
  };
}