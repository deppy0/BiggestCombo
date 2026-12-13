import { isValidElement, useEffect, useState } from "react";
import {
  TileType,
  isBigIntString,
  randomTileValue,
  randomTileExtraSteps,
} from "../utils/mapUtils";

const Editable = [
  { type: TileType.OPEN, label: 'Open' },
  { type: TileType.CLOSED, label: 'Closed' },
  { type: TileType.WALL, label: 'Wall' },
]

const WIDTH = 275;
const HEIGHT = 275;
const VP_MARGIN = 12;
const ANCHOR_GAP = 8;

function getPos(rect) {
  const max_left = Math.max(VP_MARGIN, window.innerWidth - WIDTH - VP_MARGIN);
  const ctr_left = rect.left + rect.width / 2 - WIDTH / 2;
  const left = Math.min(Math.max(VP_MARGIN, ctr_left), max_left);
  const top = rect.bottom + ANCHOR_GAP + HEIGHT <= window.innerHeight - VP_MARGIN
    ? rect.bottom + ANCHOR_GAP
    : Math.max(VP_MARGIN, rect.top - HEIGHT - ANCHOR_GAP);
  return { top, left };
}

export default function TilePopover({ tile, index, cols, rect, onSave, onClose }) {
  const [tileType, setTileType] = useState(tile.type);
  const [value, setValue] = useState(tile.value ?? '0');
  const [extraSteps, setExtraSteps] = useState(
    tile.type === TileType.OPEN
      ? tile.extraSteps ?? 0
      : '0'
  );
  const [error, setError] = useState('');
  const row = Math.floor(index / cols);
  const col = index % cols;
  const { top, left } = getPos(rect);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape')
        onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);
  const handleSelectType = (next) => {
    setTileType(next);
    setError('');
    if (next === TileType.OPEN && (!isBigIntString(extraSteps) || BigInt(extraSteps.trim()) < 0n))
      setExtraSteps('0');
  };
  const handleRandomize = () => {
    setValue(randomTileValue());
    if (tileType === TileType.OPEN)
      setExtraSteps(randomTileExtraSteps());
    setError('');
  }
  const handleSubmit = (e) => {
    e.preventDefault();
    if (tileType === TileType.WALL) {
      onSave(index, { type: TileType.WALL });
      return;
    }
    if (!isBigIntString(value)) {
      setError('Value must be a valid integer.');
      return;
    }
    if (tileType === TileType.CLOSED) {
      onSave(index, { type: TileType.CLOSED, value });
      return;
    }
    if (!isBigIntString(extraSteps)) {
      setError('Extra steps must be a valid integer.');
      return;
    }
    if (BigInt(extraSteps.trim()) < -1n) {
      setError('Extra steps must be at least -1.');
      return;
    }
    onSave(index, { type: TileType.OPEN, value, extraSteps });
  }
  return (<>
    <form onSubmit={handleSubmit} style={{ top, left, width: WIDTH  }}
      className='fixed z-50 rounded-lg border-2 border-neutral-800 bg-white p-3.5 shadow-lg'>
      <div className='mb-3 flex items-center justify-between'>
        <span className='text-xs font-bold uppercase tracking-wide text-neutral-600'>
          ({row}, {col})
        </span>
        <button
          type='button'
          onClick={onClose}
          className='cursor-pointer rounded px-1.5 py-0.5 text-sm font-bold text-neutral-500
            hover:bg-neutral-100 hover:text-neutral-900'>
          &times;
        </button>
      </div>
      <div className='mb-3 grid grid-cols-3 gap-1 rounded-md bg-neutral-100 p-1'>{
        Editable.map(({ type, label }) => {
          const active = tileType === type;
          return (
            <button
              key={type}
              type='button'
              onClick={() => handleSelectType(type)}
              className={`
                cursor-pointer rounded py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-neutral-900 text-white shadow-xs'
                    : 'text-neutral-700 hover:bg-neutral-200'
                }
              `}
            >{label}</button>
          )
        })
      }</div>
      {tileType !== TileType.WALL ? (
        <div className='mb-2 space-y-2.5'>
          <label className='block text-xs font-medium text-neutral-700'>
            Value
            <input
              type='text'
              inputMode='numeric'
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError('');
              }}
              placeholder='Enter value...'
              className='mt-1 w-full rounded border border-neutral-400 px-2.5 py-1.5
                font-mono text-xs text-neutral-900 focus:border-black focus:outline-none'
            />
          </label>
          <label className='block text-xs font-medium text-neutral-700'>
            Extra Steps
            <input
              type='text'
              inputMode='numeric'
              disabled={tileType === TileType.CLOSED}
              value={tileType === TileType.CLOSED ? '-1' : extraSteps}
              onChange={(e) => {
                setExtraSteps(e.target.value);
                setError('');
              }}
              placeholder='Enter extra steps...'
              className='mt-1 w-full rounded border border-neutral-400 px-2.5 py-1.5
                font-mono text-xs text-neutral-900 focus:border-black focus:outline-none'
            />
          </label>
          {tileType === TileType.OPEN && (
            <p className='text-xs text-neutral-500'>
              Setting extra steps to&#32;
              <span className='font-mono font-semibold'>-1</span>
              &#32;sets this tile into a closed tile.
            </p>
          )}
        </div>
      ) : (
        <p className='mb-3 text-xs text-neutral-500'>
          Wall tiles can only block movements.
        </p>
      )}
      {error && (<p className='mb-2.5 text-xs font-medium text-red-600'>{error}</p>)}
      <div className='flex items-center justify-between gap-2'>
        {tileType !== TileType.WALL ? (
          <button
            type='button'
            onClick={handleRandomize}
            className='cursor-pointer rounded border border-neutral-300 px-2.5 py-1
              text-xs font-medium text-neutral-700 hover:bg-neutral-100'
          >Randomize</button>
        ) : (<span />)}
        <div className='flex items-center gap-1.5'>
          <button
            type='button'
            onClick={onClose}
            className='cursor-pointer rounded border border-neutral-300 px-2.5 py-1
              text-xs font-medium text-neutral-600 hover:bg-neutral-100'
          >Cancel</button>
          <button
            type='submit'
            className='cursor-pointer rounded bg-neutral-900 px-3 py-1 text-xs
              font-semibold text-white hover:bg-neutral-700'
          >Save</button>
        </div>
      </div>
    </form>
  </>);
}
