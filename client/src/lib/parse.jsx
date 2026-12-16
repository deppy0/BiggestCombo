import { TileType, isBigIntString } from "../utils/mapUtils";
const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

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

export default function parse(grid, rows, cols) {
  const start = throwOnInvalidGrid(grid, rows, cols);
  const length = rows * cols;
  const values = new Array(length).fill(0n);
  const remaining_steps = new Array(length).fill(0n);
  const colors = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    colors[i] = (row + col) & 1;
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
  return { start, values, remaining_steps, neighbors, colors };
}
