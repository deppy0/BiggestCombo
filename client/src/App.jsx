import { useState, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './App.css';
import Map from './components/Map';
import Menu from './components/Menu';
import {
  TileType,
  makeWall,
  makeOpen,
  isBorder,
  makeGrid,
  updateTile,
} from './utils/mapUtils';
import TilePopover from './components/TilePopover';

const DEFAULT_ROWS = 10;
const DEFAULT_COLS = 10;

function App() {
  const [dimensions, setDimensions] = useState({ rows: DEFAULT_ROWS, cols: DEFAULT_COLS });
  const [grid, setGrid] = useState(() => makeGrid(DEFAULT_ROWS, DEFAULT_COLS));
  const [selectedTile, setSelectedTile] = useState(null);
  const HandleMapSubmit = (rows, cols) => {
    setDimensions({ rows, cols });
    setGrid(makeGrid(rows, cols));
  };
  const HandleTileClick = (index, rect) => {
    if (isBorder(index, dimensions.rows, dimensions.cols))
      return;
    if (grid[index]?.type === TileType.START)
      return;
    setSelectedTile({ index, rect });
  };
  const HandleTileSave = (index, updates) => {
    setGrid((prev) => {
      const next = [...prev];
      next[index] = updateTile(prev[index], updates);
      return next;
    });
    setSelectedTile(null);
  };
  return (
    <main className='flex min-h-screen flex-col items-center justify-center gap-6 bg-neutral-100 p-6'>
      <Map grid={grid} rows={dimensions.rows} cols={dimensions.cols} onTileClick={HandleTileClick} />
      <Menu initialRows={DEFAULT_ROWS} initialCols={DEFAULT_COLS} hasSelectedTile={selectedTile != null} onSubmit={HandleMapSubmit} />
      {selectedTile && (
        <TilePopover
          key={selectedTile.index}
          tile={grid[selectedTile.index]}
          index={selectedTile.index}
          cols={dimensions.cols}
          rect={selectedTile.rect}
          onSave={HandleTileSave}
          onClose={() => setSelectedTile(null)}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById('root'))
  .render(<StrictMode>
    <App />
  </StrictMode>);
