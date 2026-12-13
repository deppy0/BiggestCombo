import { useState, StrictMode, useCallback, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './App.css';
import Map from './components/Map';
import Menu from './components/Menu';
import {
  TileType,
  isBorder,
  makeGrid,
  updateTile,
} from './utils/mapUtils';
import TilePopover from './components/TilePopover';

const DEFAULT_ROWS = 10;
const DEFAULT_COLS = 10;
const MAX_HISTORY = 255;

function isSameTile(a, b) {
  return a.type === b.type && a.value === b.value && a.extraSteps === b.extraSteps;
}

function App() {
  const [mapState, setMapState] = useState(() => ({
    dimensions: { rows: DEFAULT_ROWS, cols: DEFAULT_COLS },
    grid: makeGrid(DEFAULT_ROWS, DEFAULT_COLS),
    history: [],
    future: [],
  }));
  const [selectedTile, setSelectedTile] = useState(null);
  const { dimensions, grid, history, future } = mapState;
  const HandleUndo = useCallback(() => {
    setSelectedTile(null);
    setMapState((prev) => {
      if (prev.history.length === 0)
        return prev;
      const previous = prev.history[prev.history.length - 1];
      return {
        dimensions: previous.dimensions,
        grid: previous.grid,
        history: prev.history.slice(0, -1),
        future: [
          ...prev.future.slice(-(MAX_HISTORY - 1)),
          { dimensions: prev.dimensions, grid: prev.grid },
        ],
      };
    });
  }, []);
  const HandleRedo = useCallback(() => {
    setSelectedTile(null);
    setMapState((prev) => {
      if (prev.future.length === 0)
        return prev;
      const next = prev.future[prev.future.length - 1];
      return {
        dimensions: next.dimensions,
        grid: next.grid,
        history: [
          ...prev.history.slice(-(MAX_HISTORY - 1)),
          { dimensions: prev.dimensions, grid: prev.grid },
        ],
        future: prev.future.slice(0, -1),
      };
    });
  }, []);
  useEffect(() => {
    const handleKeyDown = (e) => {
      const target = e.target;
      const typing = target instanceof HTMLElement && (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
      );
      if (typing || e.altKey)
        return;
      const hasModifier = e.ctrlKey || e.metaKey;
      if (!hasModifier)
        return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        HandleUndo();
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
        e.preventDefault();
        HandleRedo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [HandleUndo, HandleRedo]);
  const HandleMapSubmit = (rows, cols) => {
    setSelectedTile(null);
    setMapState((prev) => ({
      dimensions: { rows, cols },
      grid: makeGrid(rows, cols),
      history: [
        ...prev.history.slice(-(MAX_HISTORY - 1)),
        { dimensions: prev.dimensions, grid: prev.grid },
      ],
      future: [],
    }));
  };
  const CommitUpdate = (index, updates) => {
    setSelectedTile(null);
    setMapState((prev) => {
      if (isBorder(index, prev.dimensions.rows, prev.dimensions.cols))
        return prev;
      const curr = prev.grid[index];
      if (!curr || curr.type === TileType.START)
        return prev;
      const upd = updateTile(curr, updates);
      if (isSameTile(curr, upd))
        return prev;
      const next = [...prev.grid];
      next[index] = upd;
      return {
        dimensions: prev.dimensions,
        grid: next,
        history: [
          ...prev.history.slice(-(MAX_HISTORY - 1)),
          { dimensions: prev.dimensions, grid: prev.grid },
        ],
        future: [],
      };
    });
  };
  const HandleTileClick = (index, rect) => {
    if (isBorder(index, dimensions.rows, dimensions.cols))
      return;
    if (grid[index]?.type === TileType.START)
      return;
    setSelectedTile({ index, rect });
  };
  const HandleTileSave = (index, updates) => {
    CommitUpdate(index, updates);
  };
  const HandleTileDoubleClick = (index) => {
    CommitUpdate(index, { type: TileType.WALL });
  };
  const HandleTileRightClick = (index) => {
    CommitUpdate(index, { type: TileType.CLOSED });
  };
  return (
    <main className='flex min-h-screen flex-col items-center justify-center gap-6 bg-neutral-100 p-6'>
      <Map
        grid={grid}
        rows={dimensions.rows}
        cols={dimensions.cols}
        selectedIndex={selectedTile?.index ?? null}
        onTileClick={HandleTileClick}
        onTileDoubleClick={HandleTileDoubleClick}
        onTileRightClick={HandleTileRightClick}
      />
      <Menu
        initialRows={DEFAULT_ROWS}
        initialCols={DEFAULT_COLS}
        canUndo={history.length > 0}
        canRedo={future.length > 0}
        hasSelectedTile={selectedTile != null}
        onSubmit={HandleMapSubmit}
        onUndo={HandleUndo}
        onRedo={HandleRedo}
      />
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
