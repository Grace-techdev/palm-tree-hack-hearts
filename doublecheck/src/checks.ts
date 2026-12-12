// What the machine can settle on its own, what needs a person, and the
// data-trust note. Pure functions over one month of aggregates.
import { count, monthLabel, program, type MonthRow } from './data/program';

export type CheckId = 'resent' | 'lab' | 'repeat' | 'outage' | 'signal' | 'partial';

export interface Check {
  id: string;
  kind: CheckId;
  /** Which of the three double checks it belongs to. */
  pair: 'Machine and record' | 'Analyser and lab' | 'First run and repeat' | 'Reading the month';
  title: string;
  reason: string;
  action: string;
  done: string;
  source: string;
}

export interface Line {
  text: string;
  source: string;
}

const day = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
};

export function disagreements(m: MonthRow): number {
  return m.poctPosLabNeg + m.poctNegLabPos;
}

/** Checks the machine finished on its own: shown with a tick, nothing to do. */
export function autoLines(m: MonthRow): Line[] {
  const lines: Line[] = [
    {
      text: `${count(m.runs)} analyser runs came in. Each one matches its clinic record on sample, device, operator and result.`,
      source: 'HL7 messages against gas_poct_runs.csv, by message ID',
    },
  ];
  if (m.utcShift > 0) {
    lines.push({
      text: `${count(m.utcShift)} runs fall on the day before in UTC${m.utcMonthShift > 0 ? `, and ${count(m.utcMonthShift)} would land in the wrong month` : ''}. Every run is counted on the clinic's local date.`,
      source: 'analysis_datetime_utc against analysis_date_local',
    });
  }
  if (m.firstFailed > 0 && m.stillInvalid === 0) {
    lines.push({
      text: `${count(m.firstFailed)} first runs gave no valid result. Every repeat gave one.`,
      source: 'gas_poct_runs.csv, run_sequence 1 and 2',
    });
  }
  if (m.cultured > 0 && disagreements(m) === 0) {
    lines.push({
      text: `${count(m.cultured)} samples were tested on the analyser and by lab culture. All agreed.`,
      source: 'gas_tests.csv, final_result against lab_culture_result',
    });
  }
  return lines;
}

/** Checks that wait for a person. */
export function checksFor(m: MonthRow): Check[] {
  const list: Check[] = [];
  if (m.resent > 0) {
    list.push({
      id: 'resent',
      kind: 'resent',
      pair: 'Machine and record',
      title: 'Messages that arrived twice',
      reason: `${cap(count(m.resent))} analyser ${m.resent === 1 ? 'message' : 'messages'} this month arrived twice, byte for byte, with the same message ID and send time. Counting both would overstate the tests done.`,
      action: 'Yes, count each one once',
      done: 'Counted once',
      source: 'HL7 messages with a repeated MSH-10 message ID',
    });
  }
  const dis = disagreements(m);
  if (dis > 0) {
    list.push({
      id: 'lab',
      kind: 'lab',
      pair: 'Analyser and lab',
      title: 'Analyser and lab culture did not agree',
      reason: `Of ${count(m.cultured)} samples tested both ways this month, ${count(dis)} did not agree. Each one has its lab result on file. Lab culture is not perfect either, so this is a difference to know about, not a fault to fix.`,
      action: 'Seen, lab results are on file',
      done: 'Seen by a person',
      source: 'gas_tests.csv, final_result against lab_culture_result',
    });
  }
  if (m.stillInvalid > 0) {
    list.push({
      id: 'repeat',
      kind: 'repeat',
      pair: 'First run and repeat',
      title: 'No valid result, even after a repeat',
      reason: `${cap(count(m.firstFailed))} first runs gave no valid result and were repeated. ${cap(count(m.stillInvalid))} still had none. Those samples went to the lab, and they are left out of the positivity figure rather than counted as negative.`,
      action: 'Yes, leave them out of positivity',
      done: 'Left out of positivity',
      source: 'gas_poct_runs.csv run_sequence 2, gas_tests.csv sample_sent_to_lab',
    });
  }
  if (m.outage) {
    const o = program.outage;
    list.push({
      id: 'outage',
      kind: 'outage',
      pair: 'Reading the month',
      title: 'An analyser was not available',
      reason: `At ${o.clinic}, some visits between ${day(o.from)} and ${day(o.to)} are recorded as "PoCT not available", though its analyser has been running since 2023. Samples went to lab culture instead. The data cannot say why, but you may know.`,
      action: 'Note it as a short outage',
      done: 'Noted as an outage',
      source: 'gas_visits.csv poct_available after the clinic’s poct_start_date',
    });
  }
  m.signals.forEach((s, i) => {
    list.push({
      id: `signal${i}`,
      kind: 'signal',
      pair: 'First run and repeat',
      title: 'More failed runs than this analyser’s own usual',
      reason: `The analyser at ${s.clinic} had about ${s.ratePct}% of first runs fail this month. Its own usual over the ${s.historyMonths} months before is about ${Math.round(s.usualPct)}%. It is compared only with its own history, never with other clinics.`,
      action: 'Noted, we will look at the device',
      done: 'Noted for the device',
      source: 'gas_poct_runs.csv, first runs per analyser per month',
    });
  });
  if (m.partial) {
    list.push({
      id: 'partial',
      kind: 'partial',
      pair: 'Reading the month',
      title: 'This month is not complete',
      reason: `The data stops on ${day(program.dataTo)}. The month looks low only because it is about half a month.`,
      action: 'Label it as a part month',
      done: 'Labelled as a part month',
      source: 'gas_visits.csv, latest visit_date',
    });
  }
  return list;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface Confirmation {
  by: string;
  at: number;
  note?: string;
}

/** The note that may leave the clinic once a named person approves it. Aggregates only. */
export function noteLines(m: MonthRow, confirmed: Record<string, Confirmation | undefined>): Line[] {
  const lines: Line[] = [];
  const dis = disagreements(m);
  lines.push({
    text: `${count(m.runs)} analyser runs were received${m.partial ? ` (part month, to ${day(program.dataTo)})` : ''}. Every run matches its clinic record.${m.resent > 0 ? ` ${cap(count(m.resent))} ${m.resent === 1 ? 'message was' : 'messages were'} sent twice by an analyser and counted once.` : ''}`,
    source: 'HL7 messages against gas_poct_runs.csv',
  });
  if (m.cultured > 0) {
    lines.push({
      text:
        dis === 0
          ? `${cap(count(m.cultured))} samples were also cultured in the lab. The analyser and the lab agreed on all of them.`
          : `${cap(count(m.cultured))} samples were also cultured in the lab. The analyser and the lab agreed on all but ${count(dis)}, and each of those has its lab result on file. This is agreement between two tests, not a measure of accuracy: lab culture is not perfect either.`,
      source: 'gas_tests.csv, final_result against lab_culture_result',
    });
  }
  if (m.firstFailed > 0) {
    lines.push({
      text:
        m.stillInvalid === 0
          ? `${cap(count(m.firstFailed))} first runs gave no valid result and every repeat gave one.`
          : `${cap(count(m.firstFailed))} first runs gave no valid result and were repeated. ${cap(count(m.stillInvalid))} still had none: those samples went to the lab and are left out of positivity.`,
      source: 'gas_poct_runs.csv, run_sequence 1 and 2',
    });
  }
  if (m.outage) {
    const note = confirmed.outage?.note;
    lines.push({
      text: `One analyser was not available for part of the month and samples went to lab culture instead.${note ? ` Clinic note: “${note}”` : ''}`,
      source: 'gas_visits.csv poct_available',
    });
  }
  m.signals.forEach((s, i) => {
    const note = confirmed[`signal${i}`]?.note;
    lines.push({
      text: `One analyser had more failed first runs than its own usual (about ${s.ratePct}% against about ${Math.round(s.usualPct)}%). The clinic is looking at the device.${note ? ` Clinic note: “${note}”` : ''}`,
      source: 'gas_poct_runs.csv, first runs per analyser',
    });
  });
  if (m.utcShift > 0) {
    lines.push({
      text: `All dates are the clinic's local day. ${cap(count(m.utcShift))} runs would move a day if read in UTC.`,
      source: 'analysis_date_local',
    });
  }
  return lines;
}

export function noteTitle(m: MonthRow): string {
  return `Data-trust note, ${monthLabel(m.month)}`;
}
