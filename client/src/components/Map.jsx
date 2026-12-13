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

export default function Map({ grid, rows, cols, selectedIndex, onTileClick, onTileDoubleClick, onTileRightClick }) {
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
                const locked = isBorder(index, rows, cols) || tile.type === TileType.START;
                const selected = selectedIndex === index;      
                const interact_style = locked
                  ? 'cursor-not-allowed'
                  : `cursor-pointer ${HoverStyle[tile.type] ?? ''}`;
                const has_stats = tile.value !== undefined && tile.extraSteps !== undefined;
                const stats = has_stats ? `${tile.value} : ${tile.extraSteps}` : tile.type;
                return (<button
                  key={index}
                  type='button'
                  disabled={locked}
                  onClick={(e) => handleClick(e, index, locked)}
                  onDoubleClick={() => handleDoubleClick(index, locked)}
                  onContextMenu={(e) => handleContextMenu(e, index, locked)}
                  className={`
                    flex items-center justify-center overflow-hidden aspect-square w-full px-0.5
                    transition-colors ${TileStyle[tile.type]} ${interact_style}
                    ${selected ? 'ring-2 ring-inset ring-blue-500' : ''}
                  `}
                >{has_stats && (
                    <span className='max-w-full select-none truncate text-xs font-semibold
                      leading-none tabular-nums'>{stats}</span>
                )}</button>);
            })}</div>
        </div>
    </div>
  );
}
