// The aggregates written by build_data.py. Counts only: no visit, test,
// participant or sample identifiers reach the browser.
import raw from './program.json';

export interface SignalCheck {
  q: string;
  a: string;
  /** true: the signal survives this check. false: this check explains it away. */
  ok: boolean;
}

/** Something that may need a person, judged only against its own history. */
export interface Signal {
  id: string;
  kind: 'treatment' | 'quiet' | 'analyser' | 'poctgap';
  community: string;
  clinic: string;
  region: string;
  /** false: the double check showed it is an artefact (for example a seasonal dip). */
  real: boolean;
  title: string;
  why: string;
  checks: [SignalCheck, SignalCheck];
  verdict: string;
  action: string;
  short: string;
  source: string;
}

export interface MonthRow {
  month: string;
  partial: boolean;
  /** Analyser (PoCT) tests. */
  tests: number;
  runs: number;
  resent: number;
  firstFailed: number;
  stillInvalid: number;
  utcShift: number;
  utcMonthShift: number;
  cultured: number;
  labAgree: number;
  poctPosLabNeg: number;
  poctNegLabPos: number;
  signals: Signal[];
  /** All Strep A tests and positivity, by the same rules as the dashboard. */
  allTests: number;
  positivityPct: number | null;
  duplicateVisits: number;
  /** [analyser result + lab result, first run failed, resent messages, count] */
  kinds: [string, number, number, number][];
}

export interface Program {
  source: string;
  smallCount: number;
  dataTo: string;
  months: MonthRow[];
  totals: Record<string, number>;
  outage: { community: string; clinic: string; region: string; months: string[]; visits: number; from: string; to: string; sentToLab: number };
}

export const program = raw as unknown as Program;
export const MONTHS = program.months;
export const DEMO_MONTH = Math.max(0, MONTHS.findIndex((m) => m.month === '2025-04'));

/** One capsule is one PoCT test. Drawn from counts, so it carries no identity. */
export interface Capsule {
  m: number;
  /** Analyser result: P detected, N not detected, X no valid result. */
  res: 'P' | 'N' | 'X';
  /** Lab culture: P, N, or - when the sample was not cultured. */
  lab: 'P' | 'N' | '-';
  /** First run gave no valid result and was repeated. */
  rep: boolean;
  /** Analyser messages for this test that arrived twice. */
  ghost: number;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every capsule in month order, shuffled inside its month (same order every load). */
export function buildCapsules(): Capsule[] {
  const out: Capsule[] = [];
  MONTHS.forEach((row, m) => {
    const list: Capsule[] = [];
    for (const [kind, rep, ghost, n] of row.kinds) {
      for (let i = 0; i < n; i++) {
        list.push({ m, res: kind[0] as Capsule['res'], lab: kind[1] as Capsule['lab'], rep: rep === 1, ghost });
      }
    }
    const rnd = mulberry(1000 + m);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    out.push(...list);
  });
  return out;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthLabel(key: string, short = false): string {
  const [y, m] = key.split('-').map(Number);
  const name = MONTH_NAMES[m - 1];
  return `${short ? name.slice(0, 3) : name} ${y}`;
}

/** Counts of 1 to 4 are never shown as a number. */
export function count(n: number): string {
  if (n === 0) return 'no';
  if (n < program.smallCount) return 'fewer than 5';
  return n.toLocaleString('en-AU');
}

/** Same rule, for a figure on its own: 0, "fewer than 5", or the number. */
export function figure(n: number): string {
  if (n === 0) return '0';
  if (n < program.smallCount) return 'fewer than 5';
  return n.toLocaleString('en-AU');
}
