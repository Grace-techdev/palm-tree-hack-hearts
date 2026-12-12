// Signal -> double check -> act. Pure functions over one month of aggregates.
import { count, monthLabel, program, type MonthRow, type Signal } from './data/program';

export type Choice = 'act' | 'skip';

export interface Decision {
  choice: Choice;
  by: string;
  at: number;
  note?: string;
}

export interface Line {
  text: string;
  source: string;
}

const params = new URLSearchParams(location.search);
const rawScope = (params.get('scope') ?? 'ALL').toUpperCase();
const known = new Set<string>();
for (const m of program.months) for (const s of m.signals) known.add(s.community).add(s.region);
/** ALL, a community id (C010) or a region id (R03), as passed by the dashboard. */
export const SCOPE = /^[CR]\d+$/.test(rawScope) ? rawScope : 'ALL';

export function inScope(s: Signal): boolean {
  return SCOPE === 'ALL' || s.community === SCOPE || s.region === SCOPE;
}

/** Signals that survived both checks: these need a decision from a person. */
export function realSignals(m: MonthRow): Signal[] {
  return m.signals.filter((s) => s.real && inScope(s));
}

/** Signals the double check explained away: shown as a small "checked" mark only. */
export function artefacts(m: MonthRow): Signal[] {
  return m.signals.filter((s) => !s.real && inScope(s));
}

/** The month to open on: the latest full month with something that needs a person. */
export function latestMonthWithSignals(): number {
  for (let i = program.months.length - 1; i >= 0; i--) {
    const m = program.months[i];
    if (!m.partial && realSignals(m).length > 0) return i;
  }
  return Math.max(0, program.months.length - 2);
}

export const suggested = (s: Signal): Choice => (s.kind === 'poctgap' ? 'skip' : 'act');

/** Data-level fixes the machine makes on its own. Never a task for the manager. */
export function autoMarks(m: MonthRow): Line[] {
  const lines: Line[] = [
    {
      text: `${count(m.runs)} analyser runs each match their clinic record.${m.resent > 0 ? ` ${cap(count(m.resent))} resent messages were merged and counted once.` : ''}`,
      source: 'HL7 messages against gas_poct_runs.csv',
    },
  ];
  if (m.utcShift > 0) {
    lines.push({
      text: `${cap(count(m.utcShift))} runs moved from the UTC day to the clinic's local day.`,
      source: 'analysis_datetime_utc to analysis_date_local',
    });
  }
  if (m.firstFailed > 0) {
    lines.push({
      text: `${cap(count(m.firstFailed))} first runs with no valid result were repeated.${m.stillInvalid > 0 ? ` ${cap(count(m.stillInvalid))} still had none: those samples went to the lab and stay out of positivity.` : ''}`,
      source: 'gas_poct_runs.csv run_sequence',
    });
  }
  if (m.cultured > 0) {
    const dis = m.poctPosLabNeg + m.poctNegLabPos;
    lines.push({
      text: `${cap(count(m.cultured))} samples were tested on the analyser and in the lab. ${dis === 0 ? 'All agreed' : `${cap(count(dis))} did not agree; the lab result is on file`}.`,
      source: 'gas_tests.csv final_result against lab_culture_result',
    });
  }
  if (m.duplicateVisits > 0) {
    lines.push({ text: `${cap(count(m.duplicateVisits))} same-day duplicate visits were left out of counts.`, source: 'gas_visits.csv exclude_from_counts' });
  }
  if (m.partial) {
    lines.push({ text: 'Part month: the data stops on 15 December 2025, so no clinic is called quiet.', source: 'gas_visits.csv latest visit_date' });
  }
  return lines;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function noteTitle(m: MonthRow): string {
  return `This month's actions, ${monthLabel(m.month)}`;
}

/** The note a named person may approve. Aggregates and decisions only. */
export function noteLines(m: MonthRow, decisions: Record<string, Decision | undefined>): Line[] {
  const real = realSignals(m);
  const gone = artefacts(m);
  const lines: Line[] = [
    {
      text: `${count(m.allTests)} Strep A tests this month${m.positivityPct !== null ? `, ${m.positivityPct}% positive` : ''}${m.partial ? ' (part month)' : ''}. ${
        real.length === 0 ? 'No signal needed a person.' : `${real.length} ${real.length === 1 ? 'signal' : 'signals'} needed a person, each judged against that clinic's or analyser's own history.`
      }${gone.length ? ` ${gone.length} more ${gone.length === 1 ? 'was' : 'were'} checked and set aside as a seasonal dip.` : ''}`,
      source: 'gas_tests.csv, same rules as the dashboard',
    },
  ];
  for (const s of real) {
    const d = decisions[s.id];
    const note = d?.note ? ` Note: “${d.note}”` : '';
    lines.push({
      text:
        d?.choice === 'act'
          ? `${s.clinic}: ${s.title.toLowerCase()}. ${s.verdict} Action: ${s.action}${note}`
          : `${s.clinic}: ${s.title.toLowerCase()}. ${s.verdict} Checked, no action needed.${note}`,
      source: s.source,
    });
  }
  return lines;
}
