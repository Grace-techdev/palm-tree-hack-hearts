// Shared state: which month is open, what a person decided for each signal
// and which notes are approved. Saved on the device and, in a room, relayed to
// every other device in that room (the phone and the big screen).
import { useSyncExternalStore } from 'react';
import { MONTHS, monthLabel } from './data/program';
import { latestMonthWithSignals, realSignals, type Choice, type Decision } from './signals';

export interface Shared {
  rev: number;
  /** Index of the month the phone is looking at. */
  month: number;
  /** Keyed by "2025-04:treatment-C002". */
  decisions: Record<string, Decision>;
  /** Keyed by month. Only a named person can approve. */
  approvals: Record<string, { by: string; at: number }>;
  log: { at: number; text: string }[];
}

const STORAGE_KEY = 'double-check-act-v1';
const clientId = Math.random().toString(36).slice(2);
export const params = new URLSearchParams(location.search);
export const isWide = () =>
  window.matchMedia('(min-width: 1000px) and (min-height: 560px)').matches && !params.has('phone');

/** A room name means this device shares its state with the big screen. */
export const room: string | null = params.get('room') ?? (isWide() ? 'stage' : null);

function fresh(): Shared {
  return { rev: 0, month: latestMonthWithSignals(), decisions: {}, approvals: {}, log: [] };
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

const channel = room && 'BroadcastChannel' in window ? new BroadcastChannel(`double-check-act-${room}`) : null;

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

export function decisionsFor(s: Shared, month: number): Record<string, Decision | undefined> {
  const out: Record<string, Decision | undefined> = {};
  for (const sig of realSignals(MONTHS[month])) out[sig.id] = s.decisions[key(month, sig.id)];
  return out;
}

/** Real signals in this month that nobody has decided on yet. */
export function openSignals(s: Shared, month: number) {
  return realSignals(MONTHS[month]).filter((sig) => !s.decisions[key(month, sig.id)]);
}

export const act = {
  setMonth(month: number) {
    const m = Math.max(0, Math.min(MONTHS.length - 1, month));
    if (m !== state.month) commit({ ...state, month: m });
  },
  decide(month: number, id: string, choice: Choice, by: string, note?: string) {
    const sig = realSignals(MONTHS[month]).find((x) => x.id === id);
    if (!sig) return;
    const who = by.trim() || 'A person at the clinic';
    const text = `${monthLabel(MONTHS[month].month)}, ${sig.clinic}: ${choice === 'act' ? `act (${sig.short.toLowerCase()})` : 'no action needed'}, decided by ${who}`;
    commit(
      withLog(
        { ...state, decisions: { ...state.decisions, [key(month, id)]: { choice, by: who, at: Date.now(), note: note?.trim() || undefined } } },
        text,
      ),
    );
  },
  undo(month: number, id: string) {
    const decisions = { ...state.decisions };
    delete decisions[key(month, id)];
    const approvals = { ...state.approvals };
    delete approvals[MONTHS[month].month];
    commit({ ...state, decisions, approvals });
  },
  /** Only possible with a name, and only when every signal has a decision. */
  approve(month: number, by: string): boolean {
    const who = by.trim();
    if (!who || openSignals(state, month).length > 0) return false;
    commit(
      withLog(
        { ...state, approvals: { ...state.approvals, [MONTHS[month].month]: { by: who, at: Date.now() } } },
        `${monthLabel(MONTHS[month].month)}: this month's actions approved for sharing by ${who}`,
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

/** Opened from the dashboard with ?period=2025-09_2025-11: show the last month of that period. */
const period = params.get('period');
if (period) {
  const end = period.split('_').pop() ?? '';
  const idx = MONTHS.findIndex((m) => m.month === end);
  if (idx >= 0 && idx !== state.month) commit({ ...state, month: idx });
}

/** The link back to the dashboard once the month is approved. */
export function dashboardLink(month: number, by: string, at: number): string {
  const ret = params.get('return') || 'http://localhost:8796/';
  const key2 = MONTHS[month].month;
  const q = new URLSearchParams({
    scope: params.get('scope') || 'ALL',
    period: period || `${key2}_${key2}`,
    trust: 'confirmed',
    trustBy: by,
    trustDate: new Date(at).toLocaleDateString('en-CA'),
  });
  return `${ret.split('#')[0]}${ret.includes('?') ? '&' : '?'}${q.toString()}`;
}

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
