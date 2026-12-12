import { useEffect, useRef, useState } from 'react';
import { MONTHS, count, monthLabel, program } from '../data/program';
import { autoLines, checksFor, noteLines, noteTitle } from '../checks';
import { act, confirmationsFor, params, useShared } from '../store';

const time = (at: number) => new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });

export function Mark({ size = 22 }: { size?: number }) {
  return (
    <span className="mark" style={{ width: size * 1.9, height: size }} aria-hidden>
      <i />
      <i />
    </span>
  );
}

/** The phone: this month's checks that need a person, then the note. */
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
  const checks = checksFor(row);
  const conf = confirmationsFor(s, s.month);
  const open = checks.filter((c) => !conf[c.id]);
  const approval = s.approvals[row.month];
  const unlocked = open.length === 0;
  const note = noteLines(row, conf);
  // When the last check is confirmed, bring the note into view.
  const noteRef = useRef<HTMLElement>(null);
  const wasUnlocked = useRef(unlocked);
  useEffect(() => {
    if (unlocked && !wasUnlocked.current) noteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    wasUnlocked.current = unlocked;
  }, [unlocked, s.month]);
  const confirmers = [...new Set(checks.map((c) => conf[c.id]?.by).filter(Boolean))] as string[];

  const copy = () => {
    const body = [
      noteTitle(row),
      'Strep A point-of-care testing. Synthetic data.',
      '',
      ...note.map((l) => `- ${l.text}`),
      '',
      confirmers.length ? `Checks confirmed by: ${confirmers.join(', ')}.` : '',
      approval ? `Approved for sharing by ${approval.by}.` : '',
      program.source,
    ]
      .filter((l) => l !== '')
      .join('\n');
    navigator.clipboard?.writeText(body).then(
      () => setCopied(true),
      () => setCopied(false),
    );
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
              {count(row.tests)} tests · {count(row.runs)} analyser runs{row.partial ? ' · part month' : ''}
            </p>
          </div>
          <button onClick={() => act.setMonth(s.month + 1)} disabled={s.month === MONTHS.length - 1} aria-label="Next month">
            ›
          </button>
        </div>
      </header>

      <div className="p-scroll">
        <section>
          <h3 className={open.length ? 'h-hot' : 'h-ok'}>
            {checks.length === 0
              ? 'Nothing needs a person this month'
              : open.length === 0
                ? 'Every check has been confirmed'
                : `${open.length} ${open.length === 1 ? 'check needs' : 'checks need'} a person`}
          </h3>
          {checks.map((c) => {
            const done = conf[c.id];
            if (done) {
              return (
                <article key={c.id} className="card card--done">
                  <span className="tick">✓</span>
                  <div>
                    <b>{c.done}</b>
                    <p>
                      {c.title}. Confirmed by {done.by}, {time(done.at)}.
                    </p>
                    {done.note && <p className="quote">“{done.note}”</p>}
                  </div>
                  {!approval && (
                    <button className="undo" onClick={() => act.undo(s.month, c.id)}>
                      Undo
                    </button>
                  )}
                </article>
              );
            }
            return (
              <article key={c.id} className={`card card--${c.kind}`}>
                <p className="pair">{c.pair}</p>
                <h4>{c.title}</h4>
                <p className="why">{c.reason}</p>
                <code>{c.source}</code>
                {noting === c.id && (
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
                  <button
                    className="go"
                    onClick={() => {
                      act.confirm(s.month, c.id, name, noting === c.id ? text : undefined);
                      setNoting(null);
                      setText('');
                    }}
                  >
                    {c.action}
                  </button>
                  {noting !== c.id && (
                    <button
                      className="ghostbtn"
                      onClick={() => {
                        setNoting(c.id);
                        setText('');
                      }}
                    >
                      Add a note
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        <section>
          <h3>Checked twice by the machine, nothing to do</h3>
          <ul className="auto">
            {autoLines(row).map((l) => (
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

        <section ref={noteRef} className={`note ${unlocked ? 'note--open' : 'note--locked'} ${approval ? 'note--approved' : ''}`}>
          <p className="pair">{approval ? 'Approved for sharing' : unlocked ? 'Ready for a named person' : 'Locked'}</p>
          <h3>{noteTitle(row)}</h3>
          {!unlocked ? (
            <p className="why">
              This note unlocks when {open.length === 1 ? 'the check above is' : `the ${open.length} checks above are`} confirmed. Nothing leaves the clinic before
              that.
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
              <p className="small">Written from counts only, by a fixed template. Counts under 5 are never shown as a number. No person can be picked out.</p>
              {approval ? (
                <div className="stamp">
                  <span className="tick">✓</span>
                  <div>
                    <b>Approved by {approval.by}</b>
                    <p>{time(approval.at)}. This note is theirs to share, or not.</p>
                  </div>
                  <button className="ghostbtn" onClick={copy}>
                    {copied ? 'Copied' : 'Copy'}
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
