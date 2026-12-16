import { better, normalize } from "./utils";

export function ucb(node, exploration, current_best, counters) {
  let active_count = 0;
  let only_active = null;
  let local_min = null;
  let local_max = null;
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.done)
      continue;
    if (current_best && child.upper_bound !== null && !better(
      child.upper_bound, child.moves, current_best.score, current_best.moves
    )) {
      child.done = true;
      counters.pruned++;
      continue;
    }
    if (child.visits === 0)
      return child;
    active_count++;
    only_active = child;
    const avg_score = child.rollout_scores.length > 0
      ? child.rollout_sum / BigInt(child.rollout_scores.length)
      : child.score;
    const best_score = child.best_score !== null ? child.best_score : avg_score;
    if (local_min === null || avg_score < local_min) local_min = avg_score;
    if (best_score < local_min) local_min = best_score;
    if (local_max === null || avg_score > local_max) local_max = avg_score;
    if (best_score > local_max) local_max = best_score;
  }
  if (active_count === 0)
    return null;
  if (active_count === 1)
    return only_active;
  const log_parent = Math.log(Math.max(1, node.visits));
  let best_child = null;
  let best_value = -Infinity;
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.done)
      continue;
    const avg_score = child.rollout_scores.length > 0
      ? child.rollout_sum / BigInt(child.rollout_scores.length)
      : child.score;
    const avg = normalize(avg_score, local_min, local_max);
    const max_norm = child.best_score !== null
      ? normalize(child.best_score, local_min, local_max)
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
