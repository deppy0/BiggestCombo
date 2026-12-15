export const TileType = {
  WALL: 'wall',
  START: 'start',
  OPEN: 'open',
  CLOSED: 'closed'
};

const REGEX_BIGINT = /^[+-]?\d+$/;
export function isBigIntString(value) {
  return typeof value === 'string' && REGEX_BIGINT.test(value.trim());
}

export function randomTileValue() {
  return String(Math.floor(Math.random() * 2001) - 1000);
}

export function randomTileExtraSteps() {
  return String(Math.floor(Math.random() * 13));
}

export function makeWall() {
  return { type: TileType.WALL };
}

export function makeStart() {
  return { type: TileType.START };
}

export function makeOpen(value = null, extraSteps = null) {
  if (value !== null && !isBigIntString(value))
    throw new Error(`Invalid value for open tile.`);
  if (extraSteps !== null && !isBigIntString(extraSteps))
    throw new Error('Invalid extra steps for open tile.');
  return {
    type: TileType.OPEN,
    value: value === null ?
      randomTileValue() :
      value,
    extraSteps: extraSteps === null
      ? randomTileExtraSteps()
      : extraSteps
  };
}

export function makeClosed(value = null) {
  if (value !== null && !isBigIntString(value))
    throw new Error('Invalid value for closed tile.');
  return {
    type: TileType.CLOSED,
    value: value === null ? randomTileValue() : value,
    extraSteps: '-1'
  };
}

export function updateTile(tile, { type, value, extraSteps }) {
  if (tile.type === TileType.START)
    return tile;
  const target_type = type ?? tile.type;
  if (target_type === TileType.WALL)
    return makeWall();
  const new_value = value !== undefined ? value : (tile.value ?? null);
  if (target_type === TileType.CLOSED)
    return makeClosed(new_value);
  const new_extra_steps = extraSteps !== undefined ? extraSteps : (tile.extraSteps ?? null);
  if (new_extra_steps !== null) {
    if (!isBigIntString(new_extra_steps))
      throw new Error('Invalid value set for extra steps.');
    if (BigInt(new_extra_steps.trim()) <= -1n)
      return makeClosed(new_value);
    return makeOpen(new_value, new_extra_steps);
  }
  return makeOpen(new_value, null);
}

export function isBorder(index, rows, cols) {
  const row = Math.floor(index / cols);
  const col = index % cols;
  return row === 0 || row === rows - 1 || col === 0 || col === cols - 1;
}

export function makeGrid(rows, cols, defaultValue = null, defaultExtraSteps = null) {
  if (!Number.isInteger(rows) || !Number.isInteger(cols))
    throw new Error('Invalid rows or columns specified.');
  if (defaultValue !== null && !isBigIntString(defaultValue))
    throw new Error('Invalid default value specified for each tile.');
  if (defaultExtraSteps !== null && !isBigIntString(defaultExtraSteps))
    throw new Error('Invalid default extra steps specified for each tile.');
  const tile_count = rows * cols;
  const grid = new Array(tile_count);
  for (let i = 0; i < tile_count; i++)
    grid[i] = isBorder(i, rows, cols)
      ? makeWall()
      : makeOpen(
        defaultValue === null ? randomTileValue() : defaultValue,
        defaultExtraSteps === null ? randomTileExtraSteps() : defaultExtraSteps
      );
  const start_tile_row = Math.floor(Math.random() * (rows - 2)) + 1;
  const start_tile_col = Math.floor(Math.random() * (cols - 2)) + 1;
  grid[start_tile_row * cols + start_tile_col] = makeStart();
  return grid;
}
