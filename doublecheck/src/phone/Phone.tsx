import { useEffect, useRef, useState } from 'react';
import { MONTHS, count, monthLabel, program, type Signal } from '../data/program';
import { SCOPE, artefacts, autoMarks, noteLines, noteTitle, realSignals, suggested, type Decision } from '../signals';
import { act, dashboardLink, decisionsFor, params, useShared } from '../store';

const time = (at: number) => new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });

export function Mark({ size = 22, on = true }: { size?: number; on?: boolean }) {
  return (
    <span className={`mark ${on ? 'mark--on' : ''}`} style={{ width: size * 1.9, height: size }} aria-hidden>
      <i />
      <i />
    </span>
  );
}

/** One signal, its two checks and the suggested action. Used on the phone and the big screen. */
export function SignalCard({ sig, decision, children, index = 0 }: { sig: Signal; decision?: Decision; children?: React.ReactNode; index?: number }) {
  return (
    <article
      className={`sig sig--${sig.kind} ${sig.real ? '' : 'sig--artefact'} ${decision ? `sig--${decision.choice}` : ''}`}
      style={{ ['--i' as string]: index }}
    >
      <p className="sig-k">{sig.clinic}</p>
      <h4>{sig.title}</h4>
      <p className="sig-why">{sig.why}</p>
      <div className="sig-capsule">
        {sig.checks.map((c, i) => (
          <div key={i} className={`sig-half ${c.ok ? 'ok' : 'no'}`}>
            <b>
              <i>{c.ok ? '✓' : '↩'}</i>
              {c.q}
            </b>
            <span>{c.a}</span>
          </div>
        ))}
      </div>
      <p className="sig-verdict">{sig.verdict}</p>
      {sig.real ? (
        <div className="sig-action">
          <small>{decision ? (decision.choice === 'act' ? `Act · ${decision.by}` : `Not needed · ${decision.by}`) : 'Suggested action'}</small>
          {sig.action}
          {decision?.note && <em>“{decision.note}”</em>}
        </div>
      ) : (
        <div className="sig-checked">✓ Checked and set aside. Nothing to do.</div>
      )}
      {children}
    </article>
  );
}

/** The phone: what needs me this month, then the note. */
export function Phone({ docked }: { docked?: boolean }) {
  const s = useShared();
  const [name, setName] = useState(() => params.get('name') ?? localStorage.getItem('dc-name') ?? '');
  const [noting, setNoting] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem('dc-name', name);
    } catch {
      // ignore
    }
  }, [name]);

  const row = MONTHS[s.month];
  const real = realSignals(row);
  const gone = artefacts(row);
  const dec = decisionsFor(s, s.month);
  const open = real.filter((x) => !dec[x.id]);
  const approval = s.approvals[row.month];
  const unlocked = open.length === 0;
  const note = noteLines(row, dec);

  // When the last decision is made, bring the note into view.
  const noteRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wasUnlocked = useRef(unlocked);
  const lastMonth = useRef(s.month);
  useEffect(() => {
    if (lastMonth.current !== s.month) {
      // A new month starts at the top.
      scrollRef.current?.scrollTo({ top: 0 });
    } else if (unlocked && !wasUnlocked.current) {
      noteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    lastMonth.current = s.month;
    wasUnlocked.current = unlocked;
  }, [unlocked, s.month]);

  const copy = () => {
    const body = [noteTitle(row), '', ...note.map((l) => `- ${l.text}`), '', approval ? `Approved for sharing by ${approval.by}.` : '', program.source]
      .filter((l, i) => l !== '' || i === 1)
      .join('\n');
    navigator.clipboard?.writeText(body).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  const decide = (id: string, choice: 'act' | 'skip') => {
    act.decide(s.month, id, choice, name, noting === id ? text : undefined);
    setNoting(null);
    setText('');
  };

  return (
    <div className={`phone ${docked ? 'phone--docked' : ''}`}>
      <header className="p-top">
        <div className="p-brand">
          <Mark />
          <b>Double Check</b>
          <span>Synthetic data</span>
        </div>
        <label className="p-who">
          <span>Signed in as</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={40} />
        </label>
        <div className="p-month">
          <button onClick={() => act.setMonth(s.month - 1)} disabled={s.month === 0} aria-label="Previous month">
            ‹
          </button>
          <div>
            <h2>{monthLabel(row.month)}</h2>
            <p>
              {count(row.allTests)} Strep A tests{row.positivityPct !== null ? ` · ${row.positivityPct}% positive` : ''}
              {row.partial ? ' · part month' : ''}
              {SCOPE !== 'ALL' ? ` · ${SCOPE}` : ''}
            </p>
          </div>
          <button onClick={() => act.setMonth(s.month + 1)} disabled={s.month === MONTHS.length - 1} aria-label="Next month">
            ›
          </button>
        </div>
      </header>

      <div className="p-scroll" ref={scrollRef}>
        <section>
          <h3 className={open.length ? 'h-hot' : 'h-ok'}>
            {real.length === 0
              ? 'Nothing needs you this month'
              : open.length === 0
                ? 'Every signal has a decision'
                : `${open.length} ${open.length === 1 ? 'thing needs' : 'things need'} you this month`}
          </h3>
          {real.map((sig, i) => {
            const d = dec[sig.id];
            return (
              <SignalCard key={sig.id} sig={sig} decision={d} index={i}>
                <code>{sig.source}</code>
                {d ? (
                  !approval && (
                    <button className="undo" onClick={() => act.undo(s.month, sig.id)}>
                      Change this decision ({time(d.at)})
                    </button>
                  )
                ) : (
                  <>
                    {noting === sig.id && (
                      <textarea
                        autoFocus
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="What do you know about this? (optional)"
                        maxLength={160}
                        rows={2}
                      />
                    )}
                    <div className="card-actions">
                      <button className={`go ${suggested(sig) === 'act' ? 'go--first' : ''}`} onClick={() => decide(sig.id, 'act')}>
                        Act
                      </button>
                      <button className={`go go--alt ${suggested(sig) === 'skip' ? 'go--first' : ''}`} onClick={() => decide(sig.id, 'skip')}>
                        Not needed
                      </button>
                      {noting !== sig.id && (
                        <button
                          className="ghostbtn"
                          onClick={() => {
                            setNoting(sig.id);
                            setText('');
                          }}
                        >
                          Add a note
                        </button>
                      )}
                    </div>
                  </>
                )}
              </SignalCard>
            );
          })}
        </section>

        {(
          <section>
            <h3>Checked for you, nothing to do</h3>
            <ul className="auto">
              {gone.map((g) => (
                <li key={g.id}>
                  <span className="tick tick--s">✓</span>
                  <div>
                    <b>{g.clinic}: looked quiet.</b> {g.checks.find((c) => !c.ok)?.a}
                    <code>{g.source}</code>
                  </div>
                </li>
              ))}
              {autoMarks(row).map((l) => (
                <li key={l.text}>
                  <span className="tick tick--s">✓</span>
                  <div>
                    {l.text}
                    <code>{l.source}</code>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section ref={noteRef} className={`note ${unlocked ? 'note--open' : 'note--locked'} ${approval ? 'note--approved' : ''}`}>
          <p className="pair">{approval ? 'Approved for sharing' : unlocked ? 'Ready for a named person' : 'Locked'}</p>
          <h3>{noteTitle(row)}</h3>
          {!unlocked ? (
            <p className="why">
              Unlocks when {open.length === 1 ? 'the signal above has' : `the ${open.length} signals above have`} a decision. Nothing leaves the clinic before that.
            </p>
          ) : (
            <>
              <ul className="note-lines">
                {note.map((l) => (
                  <li key={l.text}>
                    {l.text}
                    <code>{l.source}</code>
                  </li>
                ))}
              </ul>
              <p className="small">Written from counts and your decisions only, by a fixed template. Counts under 5 are never shown. No person can be picked out.</p>
              {approval ? (
                <div className="stamp">
                  <span className="tick">✓</span>
                  <div>
                    <b>Approved by {approval.by}</b>
                    <p>{time(approval.at)}. This note is theirs to share, or not.</p>
                  </div>
                  <a className="go go--first dash" href={dashboardLink(s.month, approval.by, approval.at)} target={docked ? '_blank' : undefined} rel="noreferrer">
                    See this month's dashboard
                  </a>
                  <button className="ghostbtn" onClick={copy}>
                    {copied ? 'Copied' : 'Copy note'}
                  </button>
                  <button className="undo" onClick={() => act.withdraw(s.month)}>
                    Withdraw
                  </button>
                </div>
              ) : (
                <div className="approve">
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name, to approve" maxLength={40} />
                  <button className="go go--big" disabled={!name.trim()} onClick={() => act.approve(s.month, name)}>
                    Approve for sharing
                  </button>
                  <p className="small">Only a named person can approve. The community owns this data; the note stays here until someone says yes.</p>
                </div>
              )}
            </>
          )}
        </section>

        <p className="credit">{program.source}</p>
      </div>
    </div>
  );
}
