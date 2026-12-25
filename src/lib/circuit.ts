import { ENGINE_DEFS } from './engine-defs';

export type CircuitStatus = 'closed' | 'open' | 'half_open';

export interface CircuitState {
  failures: number;
  status: CircuitStatus;
  openedAt: number | null;
  lastFailureAt: number | null;
  lastError: string | null;
}

export interface CircuitSnapshot extends CircuitState {
  engineId: string;
  retryAfterMs: number;
}

const FAILURE_THRESHOLD = Number(process.env.CIRCUIT_FAILURE_THRESHOLD || 3);
const OPEN_MS = Number(process.env.CIRCUIT_OPEN_MS || 30_000);

const globalStore = globalThis as unknown as {
  __workbenchCircuits?: Map<string, CircuitState>;
};

function store(): Map<string, CircuitState> {
  if (!globalStore.__workbenchCircuits) {
    globalStore.__workbenchCircuits = new Map();
  }
  return globalStore.__workbenchCircuits;
}

function emptyState(): CircuitState {
  return {
    failures: 0,
    status: 'closed',
    openedAt: null,
    lastFailureAt: null,
    lastError: null,
  };
}

function getState(engineId: string): CircuitState {
  const map = store();
  let state = map.get(engineId);
  if (!state) {
    state = emptyState();
    map.set(engineId, state);
  }
  return state;
}

export function isCircuitOpen(engineId: string): boolean {
  const state = getState(engineId);
  if (state.status === 'open' && state.openedAt && Date.now() - state.openedAt >= OPEN_MS) {
    state.status = 'half_open';
    return false;
  }
  return state.status === 'open';
}

export function recordSuccess(engineId: string): void {
  const state = getState(engineId);
  state.failures = 0;
  state.status = 'closed';
  state.openedAt = null;
  state.lastError = null;
}

export function recordFailure(engineId: string, error: string): void {
  const state = getState(engineId);
  state.failures += 1;
  state.lastFailureAt = Date.now();
  state.lastError = error;
  if (state.status === 'half_open' || state.failures >= FAILURE_THRESHOLD) {
    state.status = 'open';
    state.openedAt = Date.now();
  }
}

export function resetCircuit(engineId?: string): void {
  if (engineId) {
    store().set(engineId, emptyState());
    return;
  }
  store().clear();
}

export function getCircuitSnapshot(engineIds?: string[]): CircuitSnapshot[] {
  const ids = engineIds || ENGINE_DEFS.map((def) => def.id);
  return ids.map((engineId) => {
    const state = getState(engineId);
    const retryAfterMs =
      state.status === 'open' && state.openedAt
        ? Math.max(0, OPEN_MS - (Date.now() - state.openedAt))
        : 0;
    return { engineId, ...state, retryAfterMs };
  });
}
