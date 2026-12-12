import { TileType, isBorder } from '../utils/mapUtils';

const TileStyle = {
  [TileType.WALL]: 'bg-black',
  [TileType.START]: 'bg-green-500',
  [TileType.OPEN]: 'bg-white',
  [TileType.CLOSED]: 'bg-red-500',
};

export default function Map({ grid, rows, cols, onTileClick }) {
  return (
    <div className='w-full max-w-2xl rounded-lg border-2 border-neutral-800 bg-white p-4 shadow-sm'>
        <div className='max-h-[65vh] overflow-auto'>
            <div
              className='mx-auto grid gap-px border border-neutral-300 bg-neutral-300'
              style={{
                gridTemplateColumns: `repeat(${cols}, minmax(20px, 1fr))`,
              }}
            >{grid.map((tile, index) => {
                const locked = isBorder(index, rows, cols) ||
                  tile === TileType.START ||
                  tile === TileType.CLOSED
                const interact_style = locked
                  ? 'cursor-not-allowed'
                  : tile === TileType.OPEN
                    ? 'cursor-pointer hover:bg-neutral-200'
                    : 'cursor-pointer hover:bg-neutral-800';
                return (<button
                  key={index}
                  type='button'
                  disabled={locked}
                  onClick={() => onTileClick(index)}
                  className={`aspect-square w-full transition-colors ${TileStyle[tile]} ${interact_style}`}
                />);
            })}</div>
        </div>
    </div>
  )
}
