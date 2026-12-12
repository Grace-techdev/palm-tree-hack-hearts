// Shared state: which month is open, which checks a person has confirmed and
// which notes are approved. Saved on the device and, in a room, relayed to
// every other device in that room (the phone and the big screen).
import { useSyncExternalStore } from 'react';
import { DEMO_MONTH, MONTHS, monthLabel } from './data/program';
import { checksFor, type Confirmation } from './checks';

export interface Shared {
  rev: number;
  /** Index of the month the phone is looking at. */
  month: number;
  /** Keyed by "2025-03:resent". */
  checks: Record<string, Confirmation>;
  /** Keyed by month. Only a named person can approve. */
  approvals: Record<string, { by: string; at: number }>;
  log: { at: number; text: string }[];
}

const STORAGE_KEY = 'double-check-trust-v1';
const clientId = Math.random().toString(36).slice(2);
export const params = new URLSearchParams(location.search);
export const isWide = () =>
  window.matchMedia('(min-width: 1000px) and (min-height: 560px)').matches && !params.has('phone');

/** A room name means this device shares its state with the big screen. */
export const room: string | null = params.get('room') ?? (isWide() ? 'stage' : null);

function fresh(): Shared {
  return { rev: 0, month: DEMO_MONTH, checks: {}, approvals: {}, log: [] };
}

function load(): Shared {
  if (params.has('fresh')) return fresh();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...fresh(), ...(JSON.parse(raw) as Shared) };
  } catch {
    // fall through
  }
  return fresh();
}

let state: Shared = load();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage blocked: keep going in memory
  }
}

let pushTimer: number | undefined;
function push() {
  if (!room) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => {
    fetch(`/api/state?room=${encodeURIComponent(room)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev: state.rev, from: clientId, state }),
    }).catch(() => {
      // no relay (static hosting): the app still works on this device
    });
  }, 30);
}

const channel = room && 'BroadcastChannel' in window ? new BroadcastChannel(`double-check-trust-${room}`) : null;

function commit(next: Shared, opts: { remote?: boolean } = {}) {
  // Revisions are clock-based, so the newest change wins across devices.
  state = opts.remote ? next : { ...next, rev: Math.max(state.rev + 1, Date.now()) };
  persist();
  emit();
  if (!opts.remote) {
    push();
    channel?.postMessage({ from: clientId, state });
  }
}

if (channel) {
  channel.onmessage = (e: MessageEvent<{ from: string; state: Shared }>) => {
    if (e.data.from !== clientId && e.data.state.rev > state.rev) commit(e.data.state, { remote: true });
  };
}

export let relayOnline = false;
if (room) {
  try {
    const source = new EventSource(`/api/events?room=${encodeURIComponent(room)}`);
    source.onopen = () => {
      relayOnline = true;
      push();
      emit();
    };
    source.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data) as { rev: number; from: string; state: Shared };
        if (msg.from === clientId) return;
        if (msg.rev > state.rev) commit(msg.state, { remote: true });
        else if (msg.rev < state.rev) push();
      } catch {
        // ignore a malformed message
      }
    };
    source.onerror = () => {
      relayOnline = false;
    };
  } catch {
    // EventSource missing: stay local
  }
}

function withLog(next: Shared, text: string): Shared {
  return { ...next, log: [{ at: Date.now(), text }, ...next.log].slice(0, 30) };
}

const key = (month: number, id: string) => `${MONTHS[month].month}:${id}`;

export function confirmationsFor(s: Shared, month: number): Record<string, Confirmation | undefined> {
  const out: Record<string, Confirmation | undefined> = {};
  for (const c of checksFor(MONTHS[month])) out[c.id] = s.checks[key(month, c.id)];
  return out;
}

export function openChecks(s: Shared, month: number) {
  return checksFor(MONTHS[month]).filter((c) => !s.checks[key(month, c.id)]);
}

export const act = {
  setMonth(month: number) {
    const m = Math.max(0, Math.min(MONTHS.length - 1, month));
    if (m !== state.month) commit({ ...state, month: m });
  },
  confirm(month: number, id: string, by: string, note?: string) {
    const check = checksFor(MONTHS[month]).find((c) => c.id === id);
    if (!check) return;
    const who = by.trim() || 'A person at the clinic';
    const text = `${monthLabel(MONTHS[month].month)}: ${check.done.toLowerCase()}, confirmed by ${who}`;
    commit(
      withLog(
        { ...state, checks: { ...state.checks, [key(month, id)]: { by: who, at: Date.now(), note: note?.trim() || undefined } } },
        text,
      ),
    );
  },
  undo(month: number, id: string) {
    const checks = { ...state.checks };
    delete checks[key(month, id)];
    const approvals = { ...state.approvals };
    delete approvals[MONTHS[month].month];
    commit({ ...state, checks, approvals });
  },
  /** Only possible with a name, and only when every check has been confirmed. */
  approve(month: number, by: string): boolean {
    const who = by.trim();
    if (!who || openChecks(state, month).length > 0) return false;
    commit(
      withLog(
        { ...state, approvals: { ...state.approvals, [MONTHS[month].month]: { by: who, at: Date.now() } } },
        `${monthLabel(MONTHS[month].month)}: data-trust note approved for sharing by ${who}`,
      ),
    );
    return true;
  },
  withdraw(month: number) {
    const approvals = { ...state.approvals };
    delete approvals[MONTHS[month].month];
    commit(withLog({ ...state, approvals }, `${monthLabel(MONTHS[month].month)}: approval withdrawn`));
  },
  reset() {
    commit({ ...fresh(), month: state.month });
  },
};

// ?fresh starts again on this device and on every device in the room.
if (params.has('fresh')) commit(state);

export function getState(): Shared {
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useShared(): Shared {
  return useSyncExternalStore(subscribe, getState);
}
