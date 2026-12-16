import { useEffect, useState } from 'react';
import { DEFAULT_TIME_MS } from '../lib/solve';

const MIN_SIZE = 3;
const MAX_SIZE = 50;
const MIN_SECONDS = 0.5;
const MAX_SECONDS = 3600;
const DEFAULT_SECONDS = DEFAULT_TIME_MS / 1000;

export default function Menu({
  currentRows,
  currentCols,
  hasSelectedTile,
  canUndo,
  canRedo,
  isSolving,
  hasSolution,
  onSubmit,
  onUndo,
  onRedo,
  onSolve,
  onCancelSolve,
  onClearSolution,
}) {
  const [rows, setRows] = useState(currentRows);
  const [cols, setCols] = useState(currentCols);
  const [seconds, setSeconds] = useState(DEFAULT_SECONDS);
  useEffect(() => {
    setRows(currentRows);
    setCols(currentCols);
  }, [currentRows, currentCols]);
  const HandleSubmit = (e) => {
    e.preventDefault();
    const clamped_rows = Math.max(MIN_SIZE, Math.min(MAX_SIZE, parseInt(rows, 10) || MIN_SIZE));
    const clamped_cols = Math.max(MIN_SIZE, Math.min(MAX_SIZE, parseInt(cols, 10) || MIN_SIZE));
    setRows(clamped_rows);
    setCols(clamped_cols);
    onSubmit(clamped_rows, clamped_cols);
  };
  const HandleSolveClick = () => {
    if (isSolving) {
      onCancelSolve();
      return;
    }
    const parsed = parseFloat(seconds);
    const clamped = Number.isFinite(parsed)
      ? Math.max(MIN_SECONDS, Math.min(MAX_SECONDS, parsed))
      : DEFAULT_SECONDS;
    setSeconds(clamped);
    onSolve(Math.round(clamped * 1000));
  };
  const locked = hasSelectedTile || isSolving;
  return (
    <form onSubmit={HandleSubmit} className='flex w-full max-w-4xl flex-wrap items-center justify-center
      gap-4 rounded-lg border-2 border-neutral-800 bg-white px-6 py-4 shadow-sm'>
      <label className='flex items-center gap-2 text-sm font-medium text-neutral-800'>
        Rows
        <input type='number' min={MIN_SIZE} max={MAX_SIZE} value={rows} disabled={locked}
          onChange={(e) => setRows(e.target.value)} className='w-16 rounded border border-neutral-400
            px-2 py-1 text-center focus:border-black focus:outline-none disabled:opacity-50' />
      </label>
      <label className='flex items-center gap-2 text-sm font-medium text-neutral-800'>
        Columns
        <input type='number' min={MIN_SIZE} max={MAX_SIZE} value={cols} disabled={locked}
          onChange={(e) => setCols(e.target.value)} className='w-16 rounded border border-neutral-400
            px-2 py-1 text-center focus:border-black focus:outline-none disabled:opacity-50' />
      </label>
      <div className='flex items-center gap-1.5'>
        <button type='submit' disabled={locked} className='cursor-pointer rounded bg-neutral-900 px-5 py-1.5
        text-sm font-semibold text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed
        disabled:opacity-40'>Submit</button>
        <button type='button' disabled={!canUndo || isSolving} onClick={onUndo} className='cursor-pointer rounded
          border-neutral-400 px-4 py-1.5 text-sm font-semibold text-neutral-800 transition-colors
          hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40'>Undo</button>
        <button type='button' disabled={!canRedo || isSolving} onClick={onRedo} className='cursor-pointer rounded
          border-neutral-400 px-4 py-1.5 text-sm font-semibold text-neutral-800 transition-colors
          hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40'>Redo</button>
      </div>
      <div className='flex items-center gap-2 border-l border-neutral-300 pl-4'>
        <label className='flex items-center gap-1.5 text-sm font-medium text-neutral-800'>
          Time (s)
          <input
            type='number'
            min={MIN_SECONDS}
            max={MAX_SECONDS}
            step={0.5}
            value={seconds}
            disabled={locked}
            onChange={(e) => setSeconds(e.target.value)}
            className='w-16 rounded border border-neutral-400 px-2 py-1 text-center focus:border-black
              focus:outline-none disabled:opacity-50'
          />
        </label>
        <button type='button' disabled={hasSelectedTile} onClick={HandleSolveClick} className={`cursor-pointer rounded
          px-4 py-1.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            isSolving ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}>{isSolving ? 'Stop' : 'Solve'}</button>
        {hasSolution && !isSolving && (
          <button type='button' onClick={onClearSolution} className='cursor-pointer rounded border border-neutral-400 px-3
            py-1.5 text-sm font-semibold text-neutral-700 transition-colors hover:bg-neutral-100'>Clear</button>
        )}
      </div>
    </form>
  );
}
