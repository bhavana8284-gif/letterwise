import { useEffect, useMemo, useRef, useState } from 'react';
import { generateClient } from 'aws-amplify/data';
import { uploadData } from 'aws-amplify/storage';
import type { Schema } from '../amplify/data/resource';
import { SAMPLES } from './samples';

const client = generateClient<Schema>({ authMode: 'identityPool' });

const LANGS = [
  { code: 'en', name: 'English', speech: 'en-US' },
  { code: 'es', name: 'Español', speech: 'es-US' },
  { code: 'hi', name: 'हिन्दी', speech: 'hi-IN' },
  { code: 'ta', name: 'தமிழ்', speech: 'ta-IN' },
  { code: 'fr', name: 'Français', speech: 'fr-FR' },
  { code: 'ar', name: 'العربية', speech: 'ar-SA' },
  { code: 'zh', name: '中文', speech: 'zh-CN' },
];

interface Result {
  docType: string;
  urgency: string;
  highStakes: boolean;
  summary: string;
  amountsDue: { label: string; amount: string }[];
  deadlines: { date: string | null; label: string }[];
  steps: string[];
  questionsToAsk: string[];
  gradeBefore: number;
  gradeAfter: number;
  translated: { summary: string; steps: string[] } | null;
  language: string;
}

const MAX_FILE_BYTES = 8 * 1024 * 1024;

function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.includes('NO_TEXT'))
    return 'We could not find readable text. Retake the photo in good light, lay the page flat, and make sure all four edges show.';
  if (msg.includes('TOO_BIG')) return 'That file is larger than 8 MB. Try a smaller photo or a single page.';
  return 'Something went wrong on our side. Wait a minute and try again.';
}

function daysUntil(iso: string): number {
  const target = new Date(iso + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function downloadReminders(deadlines: Result['deadlines']) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Letterwise//EN'];
  for (const d of deadlines) {
    if (!d.date) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${crypto.randomUUID()}@letterwise`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d.date.replace(/-/g, '')}`,
      `SUMMARY:${d.label.replace(/[,;\n]/g, ' ')}`,
      'BEGIN:VALARM',
      'TRIGGER:-P3D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${d.label.replace(/[,;\n]/g, ' ')}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'letter-deadlines.ics';
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function App() {
  const [view, setView] = useState<'check' | 'impact'>('check');
  return (
    <div className="wrap">
      <header className="top">
        <div className="brand">Letterwise</div>
        <nav aria-label="Pages">
          <button aria-current={view === 'check' ? 'page' : undefined} onClick={() => setView('check')}>
            Check a letter
          </button>
          <button aria-current={view === 'impact' ? 'page' : undefined} onClick={() => setView('impact')}>
            Impact
          </button>
        </nav>
      </header>
      <main>{view === 'check' ? <Check /> : <Impact />}</main>
    </div>
  );
}

function Check() {
  const [lang, setLang] = useState('en');
  const [status, setStatus] = useState<'idle' | 'working' | 'error' | 'done'>('idle');
  const [step, setStep] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [listening, setListening] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (status === 'done') headingRef.current?.focus();
  }, [status]);

  async function run(input: { file?: File; text?: string }) {
    setStatus('working');
    setError('');
    try {
      let key: string | undefined;
      if (input.file) {
        if (input.file.size > MAX_FILE_BYTES) throw new Error('TOO_BIG');
        const safe = input.file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-60);
        key = `uploads/${crypto.randomUUID()}-${safe}`;
        setStep('Uploading your letter');
        await uploadData({ path: key, data: input.file, options: { contentType: input.file.type } }).result;
      }
      setStep('Reading it and hiding personal details');
      const { data, errors } = await client.queries.letterwise({ action: 'analyze', key, text: input.text, language: lang });
      if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'EMPTY');
      const r = JSON.parse(data) as Result;
      setResult(r);
      setStatus('done');
      client.models.Metric.create({
        docType: r.docType,
        gradeBefore: r.gradeBefore,
        gradeAfter: r.gradeAfter,
        deadlineCount: r.deadlines.length,
        language: r.language,
      }).catch(() => undefined);
    } catch (e) {
      setError(friendlyError(e));
      setStatus('error');
    }
  }

  async function listen(r: Result) {
    const shown = r.translated ?? { summary: r.summary, steps: r.steps };
    const text = [shown.summary, ...shown.steps].join(' ').slice(0, 1200);
    setListening(true);
    try {
      const res = await client.queries.letterwise({ action: 'speak', text, language: r.language });
      const out = JSON.parse(res.data ?? '{}') as { audio?: string | null };
      if (out.audio) {
        await new Audio('data:audio/mpeg;base64,' + out.audio).play();
      } else {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = LANGS.find((l) => l.code === r.language)?.speech ?? 'en-US';
        window.speechSynthesis.speak(u);
      }
    } catch {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = LANGS.find((l) => l.code === r.language)?.speech ?? 'en-US';
      window.speechSynthesis.speak(u);
    } finally {
      setListening(false);
    }
  }

  return (
    <>
      {status !== 'done' && (
        <>
          <h1>Got a letter you can't make sense of?</h1>
          <p className="lead">
            Upload a photo or PDF. You get what it says, what you owe, when it is due, and what to do next.
          </p>
          <div className="card">
            <label className="field">
              <span>Explain it in</span>
              <select value={lang} onChange={(e) => setLang(e.target.value)}>
                {LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="row">
              <button className="btn primary" disabled={status === 'working'} onClick={() => fileRef.current?.click()}>
                Choose a photo or PDF
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void run({ file: f });
                  e.target.value = '';
                }}
              />
            </div>
            <p className="hint" style={{ marginTop: '0.8rem' }}>
              Names, addresses and account numbers are hidden before the letter is read. Your file is deleted within a day.
              Use one page at a time.
            </p>
            {status === 'working' && (
              <div className="working" role="status">
                <div className="spin" aria-hidden="true" />
                {step}
              </div>
            )}
            {status === 'error' && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
          </div>
          <div className="samples">
            <p className="hint">No letter handy? Try a made-up one:</p>
            <div className="row">
              {SAMPLES.map((s) => (
                <button key={s.id} className="btn" disabled={status === 'working'} onClick={() => void run({ text: s.text })}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {status === 'done' && result && (
        <Report
          r={result}
          headingRef={headingRef}
          listening={listening}
          onListen={() => void listen(result)}
          onReset={() => {
            setResult(null);
            setStatus('idle');
          }}
        />
      )}
    </>
  );
}

function Report({
  r,
  headingRef,
  listening,
  onListen,
  onReset,
}: {
  r: Result;
  headingRef: React.RefObject<HTMLHeadingElement>;
  listening: boolean;
  onListen: () => void;
  onReset: () => void;
}) {
  const shown = r.translated ?? { summary: r.summary, steps: r.steps };
  const dated = useMemo(
    () =>
      r.deadlines
        .filter((d) => d.date)
        .map((d) => ({ ...d, days: daysUntil(d.date as string) }))
        .sort((a, b) => a.days - b.days),
    [r.deadlines]
  );
  const next = dated.find((d) => d.days >= 0) ?? dated[0];
  const tone = !next ? '' : next.days <= 7 ? 'urgent' : next.days <= 21 ? 'soon' : '';

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>
        What your letter says
      </h1>

      <div className={`due ${tone}`}>
        {next ? (
          <>
            <div className="big">{next.days < 0 ? 'Past due' : next.days === 0 ? 'Today' : `${next.days} day${next.days === 1 ? '' : 's'}`}</div>
            <div className="what">
              {next.label}
              {next.date ? ` (${new Date(next.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })})` : ''}
            </div>
          </>
        ) : (
          <div className="what">We did not find a firm deadline in this letter. Check the original to be sure.</div>
        )}
      </div>

      {r.highStakes && (
        <div className="callout" role="note">
          This letter can affect your housing, benefits, health bills or credit. Talk to the sender, a legal aid office or a
          local community helper before the deadline.
        </div>
      )}

      <section className="card" aria-labelledby="sum">
        <h2 id="sum">In plain words</h2>
        <p>{shown.summary}</p>
        <div className="row">
          <button className="btn" onClick={onListen} disabled={listening}>
            {listening ? 'Loading audio' : 'Listen'}
          </button>
          {dated.length > 0 && (
            <button className="btn" onClick={() => downloadReminders(r.deadlines)}>
              Add reminders to my calendar
            </button>
          )}
        </div>
        {r.translated && (
          <details>
            <summary>Show the English version</summary>
            <p>{r.summary}</p>
          </details>
        )}
      </section>

      {r.amountsDue.length > 0 && (
        <section className="card" aria-labelledby="amt">
          <h2 id="amt">Amounts in this letter</h2>
          <ul className="plain amounts">
            {r.amountsDue.map((a, i) => (
              <li key={i}>
                <span>{a.label}</span>
                <strong>{a.amount}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="todo">
        <h2 id="todo">What to do next</h2>
        <ul className="plain checks">
          {shown.steps.map((s, i) => (
            <li key={i}>
              <input type="checkbox" id={`s${i}`} />
              <span>
                <label htmlFor={`s${i}`}>{s}</label>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {r.questionsToAsk.length > 0 && (
        <section className="card" aria-labelledby="ask">
          <h2 id="ask">Questions worth asking them</h2>
          <ul>
            {r.questionsToAsk.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="grades" aria-label="Reading level">
        <span>Reading level</span>
        <span className="pill">Letter: grade {r.gradeBefore}</span>
        <span className="pill good">This explanation: grade {r.gradeAfter}</span>
      </div>

      <p className="notice">
        Letterwise explains letters. It is not legal, medical or financial advice. Check amounts and dates against your
        original letter.
      </p>
      <button className="btn primary" onClick={onReset}>
        Check another letter
      </button>
    </>
  );
}

function Impact() {
  const [rows, setRows] = useState<Schema['Metric']['type'][] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    client.models.Metric.list({ limit: 1000 })
      .then((res) => setRows(res.data))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <div className="error">The numbers could not load. Try again in a minute.</div>;
  if (!rows) return <div className="working"><div className="spin" aria-hidden="true" />Loading</div>;

  const n = rows.length;
  const avg = (f: (m: Schema['Metric']['type']) => number) =>
    n ? Math.round((rows.reduce((s, m) => s + f(m), 0) / n) * 10) / 10 : 0;
  const deadlines = rows.reduce((s, m) => s + m.deadlineCount, 0);
  const byLang = LANGS.map((l) => ({ name: l.name, count: rows.filter((m) => m.language === l.code).length })).filter(
    (l) => l.count > 0
  );
  const maxLang = Math.max(1, ...byLang.map((l) => l.count));

  return (
    <>
      <h1>What Letterwise has done so far</h1>
      <p className="lead">Anonymous totals only. No letter text, names or files are ever counted or kept.</p>
      <div className="stats">
        <div className="stat"><b>{n}</b>letters explained</div>
        <div className="stat"><b>{deadlines}</b>deadlines surfaced</div>
        <div className="stat"><b>{avg((m) => m.gradeBefore)} to {avg((m) => m.gradeAfter)}</b>average reading grade, letter to explanation</div>
        <div className="stat"><b>{byLang.length}</b>languages used</div>
      </div>
      <section className="card" aria-labelledby="langs">
        <h2 id="langs">Languages people chose</h2>
        {byLang.length === 0 && <p className="hint">Nothing yet. Check a letter to see the first numbers.</p>}
        {byLang.map((l) => (
          <div className="bar" key={l.name}>
            <span className="lbl">{l.name}</span>
            <div className="track"><div className="fill" style={{ width: `${(l.count / maxLang) * 100}%` }} /></div>
            <span>{l.count}</span>
          </div>
        ))}
      </section>
    </>
  );
}
