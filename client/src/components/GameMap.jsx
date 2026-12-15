import { useEffect, useRef } from 'react';
import { TileType, isBorder } from '../utils/mapUtils';

const TileStyle = {
  [TileType.WALL]: 'bg-black',
  [TileType.START]: 'bg-green-500 text-white',
  [TileType.OPEN]: 'bg-white text-neutral-900',
  [TileType.CLOSED]: 'bg-red-500 text-white',
};

const HoverStyle = {
  [TileType.WALL]: 'hover:bg-neutral-800',
  [TileType.OPEN]: 'hover:bg-neutral-200',
  [TileType.CLOSED]: 'hover:bg-red-600',
};

export default function GameMap({
  grid,
  rows,
  cols,
  selectedIndex,
  activeIndex = null,
  nVisits = null,
  readOnly = false,
  onTileClick,
  onTileDoubleClick,
  onTileRightClick
}) {
  const clickRef = useRef(null);
  useEffect(() => {
    return () => clearTimeout(clickRef.current);
  }, []);
  const handleClick = (e, index, locked) => {
    clearTimeout(clickRef.current);
    if (locked || e.detail >= 2)
      return;
    const rect = e.currentTarget.getBoundingClientRect();
    clickRef.current = setTimeout(() => onTileClick(index, rect), 150);
  };
  const handleDoubleClick = (index, locked) => {
    clearTimeout(clickRef.current)
    if (locked)
      return;
    onTileDoubleClick(index);
  };
  const handleContextMenu = (e, index, locked) => {
    e.preventDefault();
    clearTimeout(clickRef.current);
    if (locked)
      return;
    onTileRightClick(index);
  }
  return (
    <div className='w-full max-w-2xl rounded-lg border-2 border-neutral-800 bg-white p-4 shadow-sm'>
        <div className='max-h-[65vh] overflow-auto'>
            <div
              className='mx-auto grid gap-px border border-neutral-300 bg-neutral-300'
              style={{
                gridTemplateColumns: `repeat(${cols}, minmax(48px, 1fr))`,
              }}
            >{grid.map((tile, index) => {
                const locked = readOnly || isBorder(index, rows, cols) || tile.type === TileType.START;
                const selected = selectedIndex === index;   
                const current = activeIndex === index;
                const visits = nVisits?.get(index) ?? 0n;
                const interact_style = locked
                  ? 'cursor-not-allowed'
                  : `cursor-pointer ${HoverStyle[tile.type] ?? ''}`;
                const has_stats = tile.value !== undefined && tile.extraSteps !== undefined;
                const stats = has_stats ? `${tile.value} : ${tile.extraSteps}` : tile.type;
                const tooltip = visits > 0n ? `${stats} (visited ${visits.toString()}x)` : stats;
                return (<button
                  key={index}
                  type='button'
                  disabled={locked}
                  title={tooltip}
                  onClick={(e) => handleClick(e, index, locked)}
                  onDoubleClick={() => handleDoubleClick(index, locked)}
                  onContextMenu={(e) => handleContextMenu(e, index, locked)}
                  className={`
                    relative flex items-center justify-center overflow-hidden aspect-square w-full
                    px-0.5 transition-colors ${TileStyle[tile.type]} ${interact_style} ${
                      selected
                        ? 'ring-2 ring-inset ring-blue-500'
                        : current
                          ? `ring-3 ring-inset ring-amber-400 ${
                            tile.type !== TileType.START && tile.type !== TileType.CLOSED
                              ? 'bg-yellow-400' : ''
                          }` : !current && visits > 0n
                            ? 'ring-2 ring-inset ring-blue-400/70'
                            : ''
                    }
                  `}
                >
                  {has_stats && (
                    <span className='max-w-full select-none text-xs font-semibold leading-none tabular-nums'>
                      {stats}
                    </span>
                  )}
                  {visits > 0n && (
                    <span className='pointer-events-none absolute top-0.5 right-0.5 rounded bg-neutral-900/80 px-1
                      text-sm font-bold leading-tight text-white tabular-nums'>
                      {visits.toString()}x
                    </span>
                  )}
                </button>);
            })}</div>
        </div>
    </div>
  );
}
