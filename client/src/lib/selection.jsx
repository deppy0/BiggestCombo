export default function selection(states, width) {
  if (states.length <= width)
    return { kept: states, trimmed: false, max_trimmed_ub: null };

  states.sort((a, b) => {
    if (a.heuristic !== b.heuristic)
      return a.heuristic > b.heuristic ? -1 : 1;
    if (a.upper_bound !== b.upper_bound)
      return a.upper_bound > b.upper_bound ? -1 : 1;
    if (a.score !== b.score)
      return a.score > b.score ? -1 : 1;
    if (a.moves !== b.moves)
      return a.moves < b.moves ? -1 : 1;
    return 0;
  });

  const kept = states.slice(0, width);
  let max_trimmed_ub = null;
  for (let i = width; i < states.length; i++) {
    const ub = states[i].upper_bound;
    if (max_trimmed_ub === null || ub > max_trimmed_ub)
      max_trimmed_ub = ub;
    states[i].rem = null;
  }

  return { kept, trimmed: true, max_trimmed_ub };
}
