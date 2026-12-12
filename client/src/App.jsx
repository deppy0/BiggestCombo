import { useState, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './App.css';
import Map from './components/Map';
import Menu from './components/Menu';
import { TileType, makeGrid, isBorder } from './utils/mapUtils';

const DEFAULT_ROWS = 10;
const DEFAULT_COLS = 10;

function App() {
  const [dimensions, setDimensions] = useState({ rows: DEFAULT_ROWS, cols: DEFAULT_COLS });
  const [grid, setGrid] = useState(() => makeGrid(DEFAULT_ROWS, DEFAULT_COLS))
  const HandleMapSubmit = (rows, cols) => {
    setDimensions({ rows, cols });
    setGrid(makeGrid(rows, cols));
  };
  const HandleTileClick = (index) => {
    if (isBorder(index, dimensions.rows, dimensions.cols))
      return;
    setGrid((prev) => {
      const curr = prev[index];
      if (curr != TileType.OPEN && curr != TileType.WALL)
        return prev;
      const next = [...prev];
      next[index] = curr === TileType.OPEN
        ? TileType.WALL
        : TileType.OPEN;
      return next;
    });
  };
  return (
    <main className='flex min-h-screen flex-col items-center justify-center gap-6 bg-neutral-100 p-6'>
      <Map grid={grid} rows={dimensions.rows} cols={dimensions.cols} onTileClick={HandleTileClick} />
      <Menu initialRows={DEFAULT_ROWS} initialCols={DEFAULT_COLS} onSubmit={HandleMapSubmit} />
    </main>
  );
}

createRoot(document.getElementById('root'))
  .render(<StrictMode>
    <App />
  </StrictMode>);
