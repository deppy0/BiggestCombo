import { solve } from './solve';
self.onmessage = (ev) => {
  const { grid, rows, cols, options } = ev.data;
  try {
    const result = solve(grid, rows, cols, options);
    self.postMessage({ ok: true, result });
  } catch (ex) {
    self.postMessage({
      ok: false,
      error: ex?.message ?? 'An error occured whilst finding solution.',
    });
  }
}
