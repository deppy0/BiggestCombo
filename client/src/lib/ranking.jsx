import { hbfs, hroll } from "./heuristics";

export function rank_tree(actions, remaining_steps, values, neighbors, n_top_moves, bfs, limit) {
  if (actions.length <= 1)
    return actions;
  const hs = actions.map((action) => ({
    action,
    heuristic: hbfs(action, remaining_steps, values, neighbors, bfs, limit),
  }));
  hs.sort((a, b) => {
    if (a.heuristic !== b.heuristic)
      return a.heuristic > b.heuristic ? -1 : 1;
    if (a.action.gain !== b.action.gain)
      return a.action.gain > b.action.gain ? -1 : 1;
    if (a.action.moves !== b.action.moves)
      return a.action.moves < b.action.moves ? -1 : 1;
    return 0;
  });
  return hs.slice(0, n_top_moves).map((t) => t.action);
}

export function rank_rollout(actions, remaining_steps, values, neighbors) {
  if (actions.length <= 1)
    return actions;
  const hs = actions.map((action) => ({
    action,
    heuristic: hroll(action, remaining_steps, values, neighbors),
  }));
  hs.sort((a, b) => {
    if (a.heuristic !== b.heuristic)
      return a.heuristic > b.heuristic ? -1 : 1;
    if (a.action.gain !== b.action.gain)
      return a.action.gain > b.action.gain ? -1 : 1;
    if (a.action.moves !== b.action.moves)
      return a.action.moves < b.action.moves ? -1 : 1;
    return 0;
  });
  return hs.map((t) => t.action);
}
