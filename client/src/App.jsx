import { useState, StrictMode, useCallback, useEffect, useMemo, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import './App.css';
import GameMap from './components/GameMap';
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

function simulateStep(grid, steps, step) {
  const sim_grid = grid.map((t) => ({ ...t }));
  const start = sim_grid.findIndex((t) => t.type === TileType.START);
  const nVisits = new Map();
  let currentIndex = start;
  let score = 0n;
  let moves = 0n;
  const consume = (index, count) => {
    nVisits.set(index, (nVisits.get(index) ?? 0n) + count);
    const tile = sim_grid[index];
    if (!tile || tile.type !== TileType.OPEN)
      return;
    const next = BigInt(tile.extraSteps.trim()) - count;
    sim_grid[index] = next <= -1n
      ? { ...tile, type: TileType.CLOSED, extraSteps: '-1' }
      : { ...tile, extraSteps: next.toString() };
  };
  const limit = Math.min(step, steps.length);
  for (let i = 0; i < limit; i++) {
    const s = steps[i];
    if (s.bounces > 0n) {
      consume(s.from, s.bounces);
      consume(s.to, s.bounces + 1n);
    } else {
      consume(s.to, 1n);
    }
    score += s.gain;
    moves += s.moves;
    currentIndex = s.to;
  }
  return { sim_grid, nVisits, curr_index: currentIndex, score, moves };
}

function coord(index, cols) { return `(${Math.floor(index / cols)}, ${index % cols})`; }

function App() {
  const [mapState, setMapState] = useState(() => ({
    dimensions: { rows: DEFAULT_ROWS, cols: DEFAULT_COLS },
    grid: makeGrid(DEFAULT_ROWS, DEFAULT_COLS),
    history: [],
    future: [],
  }));
  const [selectedTile, setSelectedTile] = useState(null);
  const [isSolving, setIsSolving] = useState(false);
  const [solution, setSolution] = useState(null);
  const [solveError, setSolveError] = useState('');
  const [selectedCandidateIndex, setSelectedCandidateIndex] = useState(0);
  const [step, setStep] = useState(0);
  const workerRef = useRef(null);
  const { dimensions, grid, history, future } = mapState;
  const KillWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);
  useEffect(() => {
    return () => KillWorker();
  }, [KillWorker]);
  const ClearSolution = useCallback(() => {
    setSolution(null);
    setSolveError('');
    setSelectedCandidateIndex(0);
    setStep(0);
  }, []);
  const HandleUndo = useCallback(() => {
    if (isSolving)
      return;
    setSelectedTile(null);
    ClearSolution();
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
  }, [isSolving, ClearSolution]);
  const HandleRedo = useCallback(() => {
    if (isSolving)
      return;
    setSelectedTile(null);
    ClearSolution();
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
  }, [isSolving, ClearSolution]);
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
    ClearSolution();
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
    ClearSolution();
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
  const HandleSolve = (ms) => {
    KillWorker();
    setSelectedTile(null);
    setSolveError('');
    setIsSolving(true);
    const worker = new Worker(
      new URL('./lib/solveWorker.js', import.meta.url),
      { type: 'module' }
    );
    workerRef.current = worker;
    worker.onmessage = (e) => {
      const { ok, result, error } = e.data;
      KillWorker();
      setIsSolving(false);
      if (!ok) {
        setSolveError(error || 'An error has been encountered while solving.');
        return;
      }
      setSolution(result);
      setSelectedCandidateIndex(0);
      setStep(result.steps.length);
    };
    worker.onerror = (x) => {
      KillWorker();
      setIsSolving(false);
      setSolveError(x.message || 'Worker failed to run solver.');
    }
    worker.postMessage({
      grid,
      rows: dimensions.rows,
      cols: dimensions.cols,
      options: { time_limit: ms },
    });
  };
  const HandleCancelSolve = () => {
    KillWorker();
    setIsSolving(false);
  };
  const AllCandidates = useMemo(() => {
    if (!solution)
      return [];
    return [
      {
        score: solution.score,
        moves: solution.moves,
        end_tile: solution.end_tile,
        steps: solution.steps,
      },
      ...solution.alternatives,
    ];
  }, [solution]);
  const active_candidate = AllCandidates[selectedCandidateIndex] ?? null;
  const simulation = useMemo(() => {
    if (!active_candidate)
      return null;
    return simulateStep(grid, active_candidate.steps, step);
  }, [grid, active_candidate, step]);
  const HandleChangeCandidate = (index) => {
    setSelectedCandidateIndex(index);
    const next = AllCandidates[index];
    setStep(next ? next.steps.length : 0);
  };
  const last_step = active_candidate && step > 0
    ? active_candidate.steps[step - 1]
    : null;
  return (
    <main className='flex min-h-screen flex-col items-center justify-center gap-6 bg-neutral-100 p-6'>
      <GameMap
        grid={simulation ? simulation.sim_grid : grid}
        rows={dimensions.rows}
        cols={dimensions.cols}
        selectedIndex={selectedTile?.index ?? null}
        activeIndex={simulation ? simulation.curr_index : null}
        nVisits={simulation ? simulation.nVisits : null}
        readOnly={isSolving || solution != null}
        onTileClick={HandleTileClick}
        onTileDoubleClick={HandleTileDoubleClick}
        onTileRightClick={HandleTileRightClick}
      />
      {solveError && (
        <div className='w-full max-w-3xl rounded-lg border border-red-300 bg-red-50 px-4 py-2.5
          text-sm font-medium text-red-700'>
          {solveError}
        </div>
      )}
      {solution && active_candidate && simulation && (
        <section className='flex w-full max-w-6xl flex-col gap-3 rounded-lg border-2 border-neutral-800
          bg-white px-5 py-4 shadow-sm'>
          <div className='flex flex-wrap items-center justify-between gap-3 text-sm'>
            <div className='flex flex-wrap items-center gap-4 font-mono'>
              <span>
                <strong className='font-sans text-neutral-600'>Score:</strong>&#32;
                {simulation.score.toString()} / {active_candidate.score.toString()}
              </span>
              <span>
                <strong className='font-sans text-neutral-600'>Moves</strong>&#32;
                {simulation.moves.toString()} / {active_candidate.moves.toString()}
              </span>
              <span>
                <strong className='font-sans text-neutral-600'>Tile:</strong>&#32;
                {coord(simulation.curr_index, dimensions.cols)}
              </span>
            </div>
            <div className='flex items-center gap-3 text-xs text-neutral-500'>
              <div className='flex flex-col items-end justify-end gap-px text-xs text-neutral-500'>
                <span className={`rounded px-2 py-0.5 font-semibold text-right ${
                  solution.stats.exhausted
                    ? 'bg-green-100 text-green-800'
                    : 'bg-amber-100 text-amber-800'
                }`}>{
                  solution.stats.exhausted
                    ? 'Exhausted'
                    : `Ran out of time (max=${solution.stats.upper_bound.toString()})`
                }</span>
                <span>
                  {solution.stats.iterations.toLocaleString()} rollouts,&#32;
                  {solution.stats.pruned.toLocaleString()} pruned in&#32;
                  {(solution.stats.time_taken / 1000).toFixed(2)}s
                </span>
              </div>
              {AllCandidates.length > 1 && (
                <select
                  value={selectedCandidateIndex}
                  onChange={(e) => HandleChangeCandidate(Number(e.target.value))}
                  className='rounded border border-neutral-300 bg-white px-2 py-1 text-xs font-medium text-neutral-800'
                >{AllCandidates.map((c, i) => (
                  <option key={i} value={i}>
                    #{i + 1}: {c.score.toString()} pts, {c.moves.toString()} moves
                  </option>
                ))}</select>
              )}
            </div>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <button type='button' disabled={step <= 0} onClick={() => setStep(0)} className='cursor-pointer
              rounded border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100
              disabled:cursor-not-allowed disabled:opacity-40'>Start</button>
            <button type='button' disabled={step <= 0} onClick={() => setStep((s) => Math.max(0, s - 1))}
              className='cursor-pointer rounded border border-neutral-300 px-2.5 py-1 text-xs font-semibold
              hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40'>Prev</button>
            <input
              type='range'
              min={0}
              max={active_candidate.steps.length}
              value={step}
              onChange={(e) => setStep(Number(e.target.value))}
              className='flex-1 accent-blue-600'
            />
            <button type='button' disabled={step >= active_candidate.steps.length}
              onClick={() => setStep((s) => Math.min(active_candidate.steps.length, s + 1))}
              className='cursor-pointer rounded border border-neutral-300 px-2.5 py-1 text-xs font-semibold
              hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40'>Next</button>
            <button type='button' disabled={step >= active_candidate.steps.length}
              onClick={() => setStep(active_candidate.steps.length)}
              className='cursor-pointer rounded border border-neutral-300 px-2.5 py-1 text-xs font-semibold
              hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40'>End</button>
            <span className='min-w-18 text-right font-mono text-xs text-neutral-600'>
              Step {step}/{active_candidate.steps.length}
            </span>
          </div>
          <div className='text-xs text-neutral-800'>{
            last_step ? (
              <span>
                Last action: <strong>{coord(last_step.from, dimensions.cols)}</strong>&rarr;&#32;
                <strong>{coord(last_step.to, dimensions.cols)}</strong>
                {last_step.bounces > 0n
                  ? ` (bounced ${last_step.bounces.toString()}x for ${last_step.moves.toString()} moves, `
                  : ' (1 move, '}
                {last_step.gain >= 0n ? `+${last_step.gain.toString()}` : last_step.gain.toString()} pts)
              </span>
            ) : (
              <span>
                Start tile (0 : -1). Click&#32;
                <span className='font-bold'>Next</span>
                &#32; or drag the slider to replay.
              </span>
            )
          }</div>
        </section>
      )}
      <Menu
        currentRows={dimensions.rows}
        currentCols={dimensions.cols}
        canUndo={history.length > 0}
        canRedo={future.length > 0}
        hasSelectedTile={selectedTile != null}
        isSolving={isSolving}
        hasSolution={solution !== null}
        onSubmit={HandleMapSubmit}
        onUndo={HandleUndo}
        onRedo={HandleRedo}
        onSolve={HandleSolve}
        onCancelSolve={HandleCancelSolve}
        onClearSolution={ClearSolution}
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
