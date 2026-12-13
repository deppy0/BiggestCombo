import { useState } from 'react';

const MIN_SIZE = 3;
const MAX_SIZE = 50;

export default function Menu({
  initialRows,
  initialCols,
  hasSelectedTile,
  canUndo,
  canRedo,
  onSubmit,
  onUndo,
  onRedo,
}) {
  const [rows, setRows] = useState(initialRows);
  const [cols, setCols] = useState(initialCols);
  const HandleSubmit = (e) => {
    e.preventDefault();
    const clamped_rows = Math.max(MIN_SIZE, Math.min(MAX_SIZE, parseInt(rows, 10) || MIN_SIZE));
    const clamped_cols = Math.max(MIN_SIZE, Math.min(MAX_SIZE, parseInt(cols, 10) || MIN_SIZE));
    setRows(clamped_rows);
    setCols(clamped_cols);
    onSubmit(clamped_rows, clamped_cols);
  };
  return (
    <form onSubmit={HandleSubmit} className='flex w-full max-w-3xl flex-wrap items-center justify-center
      gap-4 rounded-lg border-2 border-neutral-800 bg-white px-6 py-4 shadow-sm'>
      <label className='flex items-center gap-2 text-sm font-medium text-neutral-800'>
        Rows
        <input type='number' min={MIN_SIZE} max={MAX_SIZE} value={rows} disabled={hasSelectedTile}
          onChange={(e) => setRows(e.target.value)} className='w-20 rounded border border-neutral-400
            px-2 py-1 text-center focus:border-black focus:outline-none' />
      </label>
      <label className='flex items-center gap-2 text-sm font-medium text-neutral-800'>
        Columns
        <input type='number' min={MIN_SIZE} max={MAX_SIZE} value={cols} disabled={hasSelectedTile}
          onChange={(e) => setCols(e.target.value)} className='w-20 rounded border border-neutral-400
            px-2 py-1 text-center focus:border-black focus:outline-none' />
      </label>
      <button type='submit' className='cursor-pointer rounded bg-neutral-900 px-5 py-1.5 text-sm font-semibold
        text-white transition-colors hover:bg-neutral-700'>Submit</button>
      <button type='button' disabled={!canUndo} onClick={onUndo} className='cursor-pointer rounded
        border-neutral-400 px-4 py-1.5 text-sm font-semibold text-neutral-800 transition-colors
        hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40'>Undo</button>
      <button type='button' disabled={!canRedo} onClick={onRedo} className='cursor-pointer rounded
        border-neutral-400 px-4 py-1.5 text-sm font-semibold text-neutral-800 transition-colors
        hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40'>Redo</button>
    </form>
  );
}
