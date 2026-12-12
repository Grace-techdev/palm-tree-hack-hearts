import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { DEMO_MONTH, MONTHS, buildCapsules, figure, monthLabel, program } from '../data/program';
import { artefacts, latestMonthWithSignals, realSignals, suggested } from '../signals';
import { act, decisionsFor, openSignals, params, useShared } from '../store';
import { Wall, type ColumnMark, type Lens } from '../three/Wall';
import { Mark, Phone, SignalCard } from '../phone/Phone';

const STILL = params.has('still');
const FROM_DASH = params.has('period');
const LAST = MONTHS.length - 1;

function useViewport() {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

const PAIRS: { left: string; right: string }[] = [
  { left: 'Is it the season?', right: 'Did the feed stop?' },
  { left: 'Was the result slow?', right: 'A date artefact?' },
  { left: 'Counted twice?', right: 'Too few to tell?' },
];
const BEATS = ['A clinic goes quiet.', 'Treatment waits a day.', 'An analyser keeps failing.'];

/** Ten seconds: three signals, each checked twice, then the question a manager asks. */
function Opening({ onDone }: { onDone: () => void }) {
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => (beat >= 3 ? onDone() : setBeat(beat + 1)), beat === 3 ? 2600 : 2200);
    return () => window.clearTimeout(t);
  }, [beat, onDone]);
  const pair = PAIRS[Math.min(beat, 2)];
  return (
    <div className={`opening ${beat === 3 ? 'opening--yes' : ''}`} onClick={onDone}>
      <p className="o-k">Strep A point-of-care testing · synthetic data</p>
      <div className="o-capsule" key={Math.min(beat, 2)}>
        <span className="o-half o-half--l">
          <em>{pair.left}</em>
        </span>
        <span className="o-half o-half--r">
          <em>{pair.right}</em>
        </span>
      </div>
      <h1>{beat < 3 ? BEATS[beat] : 'What needs me this month?'}</h1>
      <p className="o-sub">
        {beat < 3 ? 'Real, or a trick of the data? Every signal is checked twice.' : 'Signal. Double check. Act. A named person approves what leaves the clinic.'}
      </p>
    </div>
  );
}

export function Board() {
  const shared = useShared();
  const { w, h } = useViewport();
  const [intro, setIntro] = useState(!STILL && !FROM_DASH && !params.has('skip'));
  const [revealed, setRevealed] = useState(STILL || FROM_DASH || params.has('skip') ? LAST : -1);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(params.has('zoom') || FROM_DASH);
  const [lens, setLens] = useState<Lens>(0);
  const [docked, setDocked] = useState(true);
  const [marks, setMarks] = useState<ColumnMark[]>([]);
  const [qr, setQr] = useState('');
  const [base, setBase] = useState(location.origin);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headRef = useRef<HTMLElement>(null);
  const [headBottom, setHeadBottom] = useState(Math.round(window.innerHeight * 0.3));
  const wallRef = useRef<Wall | null>(null);
  const capsules = useMemo(buildCapsules, []);
  const cur = shared.month;

  // --- the wall ---
  useEffect(() => {
    if (!canvasRef.current) return;
    const wall = new Wall(canvasRef.current, capsules, { still: STILL, onLayout: setMarks });
    wallRef.current = wall;
    return () => {
      wall.dispose();
      wallRef.current = null;
    };
  }, [capsules]);

  const scale = Math.min(1, (h - 48) / 844);
  const dockW = docked ? Math.round(390 * scale) + 48 : 0;
  useEffect(() => {
    wallRef.current?.setInsets({
      left: dockW + 44,
      right: 44,
      top: headBottom + 18,
      bottom: Math.max(118, Math.round(h * 0.15)),
    });
  }, [dockW, h, w, headBottom]);
  useEffect(() => {
    const el = headRef.current;
    if (!el) return;
    const measure = () => setHeadBottom(Math.round(el.getBoundingClientRect().bottom));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Opened without the replay: never land on a month with nothing to decide
  // (December 2025 is a part month). Go to the latest full month with signals.
  useEffect(() => {
    if (intro || FROM_DASH) return;
    const m = MONTHS[shared.month];
    if (m.partial || realSignals(m).length === 0) act.setMonth(latestMonthWithSignals());
    // Only on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const firstReveal = useRef(true);
  useEffect(() => {
    // Opened straight onto the full wall (?skip, ?still, from the dashboard): no rain of capsules.
    wallRef.current?.setRevealed(revealed, !(firstReveal.current && revealed === LAST));
    firstReveal.current = false;
  }, [revealed]);
  useEffect(() => {
    wallRef.current?.setLens(lens);
  }, [lens]);
  useEffect(() => {
    wallRef.current?.setFocus(zoom && revealed >= 0 ? cur : null);
  }, [zoom, cur, revealed]);
  useEffect(() => {
    wallRef.current?.setSignals(
      MONTHS.map((m, i) => {
        const real = realSignals(m);
        const open = openSignals(shared, i).length;
        const acted = real.filter((x) => shared.decisions[`${m.month}:${x.id}`]?.choice === 'act').length;
        return { open, acted };
      }),
    );
  }, [shared.decisions]);
  useEffect(() => {
    wallRef.current?.setApproved(MONTHS.map((m) => !!shared.approvals[m.month]));
  }, [shared.approvals]);

  // A fresh approval ripples through its month, then the month returns to the wall.
  const seen = useRef(shared.approvals);
  useEffect(() => {
    const before = seen.current;
    seen.current = shared.approvals;
    for (const key of Object.keys(shared.approvals)) {
      if (!before[key]) {
        const m = MONTHS.findIndex((r) => r.month === key);
        wallRef.current?.pulse(m);
        const t = window.setTimeout(() => setZoom(false), 1500);
        return () => window.clearTimeout(t);
      }
    }
  }, [shared.approvals]);

  // --- the replay ---
  useEffect(() => {
    if (!playing) return;
    if (revealed >= LAST) {
      // The replay ends on the demo month, opened: signal, double check, act.
      const t = window.setTimeout(() => {
        setPlaying(false);
        act.setMonth(DEMO_MONTH);
        setZoom(true);
      }, 1100);
      return () => window.clearTimeout(t);
    }
    const next = revealed + 1;
    const t = window.setTimeout(
      () => {
        setRevealed(next);
        act.setMonth(next);
      },
      revealed < 0 ? 200 : 260 + MONTHS[next].tests * 0.7,
    );
    return () => window.clearTimeout(t);
  }, [playing, revealed]);

  // The phone (or an arrow key) may open a month that is not on the wall yet.
  useEffect(() => {
    if (!intro && !playing && revealed >= 0 && cur > revealed) setRevealed(cur);
  }, [cur, revealed, playing, intro]);

  const start = () => {
    setIntro(false);
    if (revealed < LAST) {
      setZoom(false);
      setPlaying(true);
    }
  };

  const demo = () => {
    setIntro(false);
    setPlaying(false);
    setRevealed((r) => Math.max(r, DEMO_MONTH));
    act.setMonth(DEMO_MONTH);
    setZoom(true);
  };

  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyRef.current = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (intro) {
      if (k === 'd') demo();
      else start();
      return;
    }
    if (k === ' ') {
      e.preventDefault();
      if (revealed >= LAST) return;
      setZoom(false);
      setPlaying((p) => !p);
    } else if (k === 'arrowright' || k === 'arrowleft') {
      setPlaying(false);
      const next = Math.max(0, Math.min(LAST, cur + (k === 'arrowright' ? 1 : -1)));
      if (revealed < 0) setRevealed(next);
      act.setMonth(next);
    } else if (k === '0' || k === '1' || k === '2' || k === '3') {
      setLens(Number(k) as Lens);
    } else if (k === 'd') {
      demo();
    } else if (k === 'z' || k === 'enter') {
      if (revealed >= 0) setZoom((z) => !z);
    } else if (k === 'escape') {
      setZoom(false);
    } else if (k === 'e') {
      setPlaying(false);
      setRevealed(LAST);
    } else if (k === 'c') {
      const next = openSignals(shared, cur)[0];
      if (next) act.decide(cur, next.id, suggested(next), localStorage.getItem('dc-name') ?? '');
    } else if (k === 'p') {
      setDocked((d) => !d);
    } else if (k === 'r') {
      act.reset();
      setZoom(false);
      setLens(0);
      setRevealed(-1);
      setPlaying(true);
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // --- the QR code ---
  useEffect(() => {
    fetch('/api/info')
      .then((r) => r.json())
      .then((info: { lanUrl: string | null }) => {
        if (info.lanUrl && /localhost|127\.0\.0\.1/.test(location.hostname)) setBase(info.lanUrl);
      })
      .catch(() => undefined);
  }, []);
  const link = `${base}/?room=stage`;
  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 300, color: { dark: '#0c1250', light: '#fff8ec' } })
      .then(setQr)
      .catch(() => setQr(''));
  }, [link]);

  // --- numbers so far (every month on the wall) ---
  const sofar = useMemo(() => {
    const t = { runs: 0, resent: 0, cultured: 0, agree: 0, pl: 0, lp: 0, failed: 0, still: 0, waiting: 0, approved: 0 };
    for (let m = 0; m <= revealed; m++) {
      const r = MONTHS[m];
      t.runs += r.runs;
      t.resent += r.resent;
      t.cultured += r.cultured;
      t.agree += r.labAgree;
      t.pl += r.poctPosLabNeg;
      t.lp += r.poctNegLabPos;
      t.failed += r.firstFailed;
      t.still += r.stillInvalid;
      t.waiting += openSignals(shared, m).length;
      if (shared.approvals[r.month]) t.approved += 1;
    }
    return t;
  }, [revealed, shared]);
  const dis = sofar.pl + sofar.lp;
  const agreePct = sofar.cultured ? ((sofar.agree / sofar.cultured) * 100).toFixed(1) : null;

  const row = MONTHS[cur];
  const real = realSignals(row);
  const gone = artefacts(row);
  const dec = decisionsFor(shared, cur);
  const curOpen = openSignals(shared, cur);
  const approval = shared.approvals[row.month];
  const headline =
    real.length === 0
      ? 'Nothing needs you this month'
      : curOpen.length === 0
        ? `${real.length === 1 ? 'The signal has' : `All ${real.length} signals have`} a decision`
        : `${curOpen.length} ${curOpen.length === 1 ? 'thing needs' : 'things need'} you this month`;
  const status = approval
    ? `Approved for sharing by ${approval.by}`
    : real.length === 0
      ? 'The note is ready for a named person'
      : curOpen.length > 0
        ? `${curOpen.length} of ${real.length} waiting for a decision: act, or not needed`
        : 'Every signal has a decision. The note is ready for a named person.';

  const lensNote = [
    'One capsule is one test. A glowing capsule is a signal: something that looks different from that clinic\u2019s or analyser\u2019s own usual. Each signal is checked twice before it reaches a person. A month turns mint when a named person approves its actions.',
    'Checked automatically. Left half: the analyser\u2019s own HL7 message. Right half: the clinic\u2019s record. Pale doubles are messages that arrived twice; they are merged and counted once.',
    `Checked automatically. Left half: the analyser. Right half: lab culture, where a sample had both. Coral is Strep A detected, grey is not detected. ${
      sofar.pl >= 5 && sofar.lp >= 5
        ? `${sofar.pl} analyser detected and lab did not, ${sofar.lp} lab detected and analyser did not. `
        : ''
    }This is agreement, not accuracy: lab culture is not perfect either.`,
    'Checked automatically. Left half: the first run. Right half: the repeat. Amber means no valid result. Amber on both halves went to the lab and stays out of positivity.',
  ][lens];

  return (
    <div className={`board ${STILL ? 'board--still' : ''} ${zoom ? 'board--zoom' : ''}`}>
      <canvas ref={canvasRef} className="wall" />

      {docked && (
        <div className="dockphone" style={{ width: 390 * scale, height: 844 * scale }}>
          <div className="dockphone-in" style={{ transform: `scale(${scale})` }}>
            <Phone docked />
          </div>
        </div>
      )}

      <header className="b-head" ref={headRef} style={{ left: dockW + 44 }}>
        <div className="b-title">
          <Mark size={30} />
          <h1>
            Signal. Double check. <em>Act.</em>
          </h1>
        </div>
        <div className="lenses">
          <button className={lens === 0 ? 'on' : ''} onClick={() => setLens(0)}>
            <span>
              <kbd>0</kbd> Signals
            </span>
            <b>{sofar.waiting} waiting</b>
            <i>each against its own history · {sofar.runs.toLocaleString('en-AU')} analyser runs so far</i>
          </button>
          <button className={lens === 1 ? 'on' : ''} onClick={() => setLens(1)}>
            <span>
              <kbd>1</kbd> ✓ Machine, record
            </span>
            <b>
              {(sofar.runs + sofar.resent).toLocaleString('en-AU')} → {sofar.runs.toLocaleString('en-AU')}
            </b>
            <i>messages to runs · {figure(sofar.resent)} arrived twice, merged</i>
          </button>
          <button className={lens === 2 ? 'on' : ''} onClick={() => setLens(2)}>
            <span>
              <kbd>2</kbd> ✓ Analyser, lab
            </span>
            <b>{agreePct && sofar.cultured >= 5 ? `${agreePct}% agree` : 'agree'}</b>
            <i>
              {figure(sofar.cultured)} tested both ways · {figure(dis)} differ
            </i>
          </button>
          <button className={lens === 3 ? 'on' : ''} onClick={() => setLens(3)}>
            <span>
              <kbd>3</kbd> ✓ Run, repeat
            </span>
            <b>{figure(sofar.failed)} repeated</b>
            <i>{figure(sofar.still)} still with no valid result, sent to lab</i>
          </button>
        </div>
        <div className="b-month">
          <div>
            <h2>
              {revealed < 0 ? 'July 2023 to December 2025' : (
                <>
                  <small>{monthLabel(row.month)}</small>
                  {headline}
                </>
              )}
            </h2>
            {revealed >= 0 && (
              <p className={approval ? 'ok' : curOpen.length ? 'hot' : 'ready'}>
                {row.partial ? 'Part month. ' : ''}
                {status}
              </p>
            )}
          </div>
          <p className="lensnote">{lensNote}</p>
        </div>
      </header>

      <aside className="b-qr">
        {qr && <img src={qr} alt="QR code to open the phone view" />}
        <div>
          <b>Be the person</b>
          <span>{link.replace(/^https?:\/\//, '')}</span>
          <small>Your taps move this screen</small>
        </div>
      </aside>

      <div className="axis" aria-hidden={false}>
        {marks.map((mk) => {
          const r = MONTHS[mk.m];
          const on = mk.m <= revealed;
          const ok = !!shared.approvals[r.month];
          const wait = on ? openSignals(shared, mk.m).length : 0;
          const jan = r.month.endsWith('-01') || mk.m === 0;
          return (
            <button
              key={mk.m}
              className={`tick-m ${on ? 'on' : ''} ${mk.m === cur && revealed >= 0 ? 'cur' : ''} ${ok ? 'ok' : wait ? 'wait' : ''}`}
              style={{ left: mk.x, top: mk.base + 6, width: Math.max(10, mk.w) }}
              onClick={() => {
                setPlaying(false);
                setRevealed((v) => Math.max(v, mk.m));
                act.setMonth(mk.m);
                setZoom(true);
              }}
              title={monthLabel(r.month)}
            >
              <i>{ok ? '✓' : ''}</i>
              <span>{'JFMAMJJASOND'[Number(r.month.slice(5)) - 1]}</span>
              {jan && <em>{r.month.slice(0, 4)}</em>}
              {r.partial && <em className="part">part month</em>}
            </button>
          );
        })}
      </div>

      {zoom && revealed >= 0 && (
        <div className={`sigs ${real.length + gone.length > 3 ? 'sigs--many' : ''}`} key={row.month} style={{ left: dockW + 44, top: headBottom + 10 }}>
          <div className="sigs-head">
            <span>Signal</span>
            <span>Double check</span>
            <span>Act</span>
          </div>
          {real.map((sig, i) => (
            <SignalCard key={sig.id} sig={sig} decision={dec[sig.id]} index={i} />
          ))}
          {gone.map((sig, i) => (
            <SignalCard key={sig.id} sig={sig} index={real.length + i} />
          ))}
          {real.length + gone.length === 0 && (
            <div className="sigs-none">
              <Mark size={44} />
              <b>No signal this month.</b>
              <span>Every clinic and analyser is within its own usual. The automatic checks are on the phone.</span>
            </div>
          )}
        </div>
      )}

      <footer className="b-foot" style={{ left: dockW + 44 }}>
        <div className="b-log">
          {shared.log.slice(0, 2).map((e) => (
            <p key={e.at}>{e.text}</p>
          ))}
          {shared.log.length === 0 && <p className="mute">No one has decided anything yet.</p>}
        </div>
        <div className="b-stats">
          <div className={sofar.waiting ? 'hot' : 'ok'}>
            <b>{sofar.waiting}</b>
            <span>signals waiting for a person</span>
          </div>
          <div>
            <b>
              {sofar.approved}/{Math.max(0, revealed + 1)}
            </b>
            <span>months approved for sharing</span>
          </div>
        </div>
        <div className="b-keys">
          <span><kbd>Space</kbd> replay</span>
          <span><kbd>← →</kbd> month</span>
          <span><kbd>D</kbd> April 2025</span>
          <span><kbd>Z</kbd> {zoom ? 'back to the wall' : 'open month'}</span>
          <span><kbd>1-3</kbd> automatic checks</span>
          <span><kbd>C</kbd> decide next</span>
          <span><kbd>R</kbd> reset</span>
          <small>{program.source} No real people.</small>
        </div>
      </footer>

      {intro && <Opening onDone={start} />}
    </div>
  );
}
