export const TileType = {
  WALL: 'wall',
  START: 'start',
  OPEN: 'open',
  CLOSED: 'closed'
};

export function isBorder(index, rows, cols) {
  const row = Math.floor(index / cols);
  const col = index % cols;
  return row === 0 || row === rows - 1 || col === 0 || col === cols - 1;
}

export function makeGrid(rows, cols) {
  const tile_count = rows * cols;
  const grid = new Array(tile_count);
  for (let i = 0; i < tile_count; i++)
    grid[i] = isBorder(i, rows, cols)
      ? TileType.WALL
      : TileType.OPEN;
  const start_tile_row = Math.floor(Math.random() * (rows - 2)) + 1;
  const start_tile_col = Math.floor(Math.random() * (rows - 2)) + 1;
  grid[start_tile_row * cols + start_tile_col] = TileType.START;
  return grid;
}
