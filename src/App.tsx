import { useRef, useState } from 'react';
import { createWorker } from 'tesseract.js';
import { SAMPLES } from './samples';

// Everything runs in the browser. The letter never leaves the device.
const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const DATE_RE = new RegExp(`(${MONTHS})\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'g');
const AMT_RE = /(?:\$|Rs\.?\s?|₹)\s?\d[\d,]*(?:\.\d{2})?/;
const KEY_RE = /\b(must|due|deadline|within|past due|collection|evict|will end|right to|hearing|appeal|call|apply|application|pay)\b/i;
const RISK_RE = /collection|evict|will end|court|legal action|move out/i;

interface Result {
  deadlines: { date: Date; label: string }[];
  amounts: { label: string; amount: string }[];
  steps: string[];
  highStakes: boolean;
}

function analyze(text: string): Result {
  const flat = text.replace(/\s+/g, ' ').trim();
  const sentences = (flat.match(/[^.!?]+[.!?]+/g) ?? [flat]).map((s) => s.trim());
  const deadlines: Result['deadlines'] = [];
  for (const s of sentences) {
    const ms = [...s.matchAll(DATE_RE)];
    if (ms.length && /must|by|due|within|before|no later|end/i.test(s)) {
      const m = ms[ms.length - 1];
      const d = new Date(`${m[1]} ${m[2]}, ${m[3]}`);
      if (!isNaN(d.getTime())) deadlines.push({ date: d, label: s.slice(0, 160) });
    }
  }
  deadlines.sort((a, b) => a.date.getTime() - b.date.getTime());
  const amounts = text
    .split('\n')
    .map((l) => ({ l, m: l.match(AMT_RE) }))
    .filter((x) => x.m)
    .slice(0, 8)
    .map((x) => ({ label: x.l.replace(AMT_RE, '').replace(/[:\-\s]+$/, '').trim().slice(0, 60) || 'Amount', amount: (x.m as RegExpMatchArray)[0].trim() }));
  const steps = sentences.filter((s) => KEY_RE.test(s)).slice(0, 6);
  return { deadlines, amounts, steps, highStakes: RISK_RE.test(flat) };
}

const daysUntil = (d: Date) => {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - t.getTime()) / 86_400_000);
};

function downloadIcs(items: Result['deadlines']) {
  const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Letterwise//EN'];
  for (const i of items) {
    const t = i.label.replace(/[,;\n]/g, ' ');
    L.push('BEGIN:VEVENT', `UID:${crypto.randomUUID()}@letterwise`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${ymd(i.date)}`, `SUMMARY:${t}`,
      'BEGIN:VALARM', 'TRIGGER:-P3D', 'ACTION:DISPLAY', `DESCRIPTION:${t}`, 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([L.join('\r\n')], { type: 'text/calendar' }));
  a.download = 'letter-deadlines.ics';
  a.click();
}

export default function App() {
  const [status, setStatus] = useState<'idle' | 'working' | 'error' | 'done'>('idle');
  const [error, setError] = useState('');
  const [r, setR] = useState<Result | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function fromText(text: string) {
    const res = analyze(text);
    if (!res.deadlines.length && !res.amounts.length && !res.steps.length) {
      setError('We could not find dates, amounts or requests in this text. Retake the photo flat, in good light, with all edges visible.');
      setStatus('error');
      return;
    }
    setR(res);
    setStatus('done');
  }

  async function fromPhoto(f: File) {
    setStatus('working'); setError('');
    try {
      const w = await createWorker('eng');
      const { data } = await w.recognize(f);
      await w.terminate();
      await fromText(data.text);
    } catch {
      setError('We could not read that photo. Try a clearer image (JPG or PNG).');
      setStatus('error');
    }
  }

  const next = r?.deadlines.find((d) => daysUntil(d.date) >= 0) ?? r?.deadlines[0];
  const days = next ? daysUntil(next.date) : 0;
  const tone = next ? (days <= 7 ? 'urgent' : days <= 21 ? 'soon' : '') : '';

  function listen() {
    if (!r) return;
    const u = new SpeechSynthesisUtterance(r.steps.join(' '));
    u.lang = 'en-US';
    window.speechSynthesis.speak(u);
  }

  return (
    <div className="wrap">
      <header className="top"><div className="brand">Letterwise</div></header>
      <main>
        {status !== 'done' && (
          <>
            <h1>Got a letter you can't make sense of?</h1>
            <p className="lead">Take a photo. You get the deadlines, the amounts, and what the letter asks you to do.</p>
            <div className="card">
              <button className="btn primary" disabled={status === 'working'} onClick={() => fileRef.current?.click()}>Choose a photo</button>
              <input ref={fileRef} type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void fromPhoto(f); e.target.value = ''; }} />
              <p className="hint" style={{ marginTop: '0.8rem' }}>Your photo is read on this device. It is never uploaded. English letters, one page at a time.</p>
              {status === 'working' && <div className="working" role="status"><div className="spin" aria-hidden="true" />Reading your letter. The first time can take a minute.</div>}
              {status === 'error' && <div className="error" role="alert">{error}</div>}
            </div>
            <div className="samples">
              <p className="hint">No letter handy? Try a made-up one:</p>
              <div className="row">{SAMPLES.map((s) => <button key={s.id} className="btn" onClick={() => void fromText(s.text)}>{s.label}</button>)}</div>
            </div>
          </>
        )}
        {status === 'done' && r && (
          <>
            <h1>What your letter says</h1>
            <div className={`due ${tone}`}>
              {next ? (<>
                <div className="big">{days < 0 ? 'Past due' : days === 0 ? 'Today' : `${days} day${days === 1 ? '' : 's'}`}</div>
                <div className="what">{next.label}</div></>) : <div className="what">No firm deadline found. Check the original letter.</div>}
            </div>
            {r.highStakes && <div className="callout" role="note">This letter can affect your housing, benefits or credit. Talk to the sender or a legal aid office before the deadline.</div>}
            {r.amounts.length > 0 && <section className="card"><h2>Amounts in this letter</h2><ul className="plain amounts">{r.amounts.map((a, i) => <li key={i}><span>{a.label}</span><strong>{a.amount}</strong></li>)}</ul></section>}
            <section className="card"><h2>What the letter asks of you</h2>
              <ul className="plain checks">{r.steps.map((s, i) => <li key={i}><input type="checkbox" id={`s${i}`} /><span><label htmlFor={`s${i}`}>{s}</label></span></li>)}</ul>
              <div className="row" style={{ marginTop: '0.8rem' }}>
                <button className="btn" onClick={listen}>Listen</button>
                {r.deadlines.length > 0 && <button className="btn" onClick={() => downloadIcs(r.deadlines)}>Add reminders to my calendar</button>}
              </div>
            </section>
            <p className="notice">Letterwise picks out dates, amounts and requests using simple rules. It can miss things. It is not legal, medical or financial advice. Always check the original letter.</p>
            <button className="btn primary" onClick={() => { setR(null); setStatus('idle'); }}>Check another letter</button>
          </>
        )}
      </main>
    </div>
  );
}
