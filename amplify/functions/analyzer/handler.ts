import type { Schema } from '../../data/resource';
import { TextractClient, DetectDocumentTextCommand } from '@aws-sdk/client-textract';
import { ComprehendClient, DetectPiiEntitiesCommand } from '@aws-sdk/client-comprehend';
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { TranslateClient, TranslateTextCommand } from '@aws-sdk/client-translate';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';

const textract = new TextractClient({});
const comprehend = new ComprehendClient({});
const bedrock = new BedrockRuntimeClient({});
const translate = new TranslateClient({});
const polly = new PollyClient({});

const BUCKET = process.env.BUCKET_NAME ?? '';
const MODEL_ID = process.env.MODEL_ID ?? '';

const MAX_LETTER_CHARS = 6000; // keeps cost and latency low
const MAX_SPEECH_CHARS = 1200; // keeps the audio under AppSync's 1 MB response limit

const SYSTEM = `You help people understand official letters: bills, benefits notices, leases, school forms and government notices.
Write for a reader at a 6th-grade level. Use short sentences and everyday words. No jargon.
Use only facts that are in the letter. If something is not stated, leave it out. Never guess amounts or dates.
Personal details were replaced with tags like [NAME] or [ADDRESS]. Leave the tags as they are.
Reply with JSON only, no other text, in exactly this shape:
{
  "docType": "medical_bill" | "benefits_notice" | "housing" | "school_form" | "government" | "other",
  "urgency": "low" | "medium" | "high",
  "highStakes": true or false,
  "summary": "what the letter says and what it wants from the reader, max 90 words",
  "amountsDue": [{ "label": "short label", "amount": "as written, with currency" }],
  "deadlines": [{ "date": "YYYY-MM-DD or null", "label": "what must happen by then" }],
  "steps": ["3 to 6 short action sentences, in the order to do them"],
  "questionsToAsk": ["up to 3 questions worth asking the sender"]
}
Set highStakes to true for eviction, loss of benefits, legal action, collections, or any deadline within 14 days.`;

// Polly has no Tamil voice, so the browser reads Tamil aloud instead (see the front end).
const VOICES: Record<string, { VoiceId: string; Engine: 'neural' | 'standard'; LanguageCode: string }> = {
  en: { VoiceId: 'Joanna', Engine: 'neural', LanguageCode: 'en-US' },
  es: { VoiceId: 'Lupe', Engine: 'neural', LanguageCode: 'es-US' },
  hi: { VoiceId: 'Kajal', Engine: 'neural', LanguageCode: 'hi-IN' },
  fr: { VoiceId: 'Lea', Engine: 'neural', LanguageCode: 'fr-FR' },
  ar: { VoiceId: 'Zeina', Engine: 'standard', LanguageCode: 'arb' },
  zh: { VoiceId: 'Zhiyu', Engine: 'neural', LanguageCode: 'cmn-CN' },
};

const LANGUAGES = new Set(['en', 'es', 'hi', 'ta', 'fr', 'ar', 'zh']);

export const handler: Schema['letterwise']['functionHandler'] = async (event) => {
  const { action, key, text, language } = event.arguments;
  const lang = language && LANGUAGES.has(language) ? language : 'en';

  if (action === 'speak') return JSON.stringify(await speak(text ?? '', lang));
  if (action === 'analyze') return JSON.stringify(await analyze({ key, text, lang }));
  throw new Error('BAD_ACTION');
};

async function analyze({ key, text, lang }: { key?: string | null; text?: string | null; lang: string }) {
  // 1. Get the text: either pasted (sample letters) or read from the uploaded file.
  let raw = text?.trim() ?? '';
  if (!raw) {
    if (!key || !key.startsWith('uploads/') || key.includes('..')) throw new Error('BAD_KEY');
    raw = await extractText(key);
  }
  if (raw.length < 40) throw new Error('NO_TEXT');
  raw = raw.slice(0, MAX_LETTER_CHARS);

  // 2. Hide personal details before any language model sees the letter.
  const redacted = await redact(raw);

  // 3. Ask the model for a structured, plain-language explanation.
  const today = new Date().toISOString().slice(0, 10);
  const result = await explain(redacted, today);

  // 4. Measure the improvement in reading level.
  const gradeBefore = gradeLevel(redacted);
  const gradeAfter = gradeLevel([result.summary, ...result.steps].join(' '));

  // 5. Translate the explanation if needed.
  let translated: { summary: string; steps: string[] } | null = null;
  if (lang !== 'en') translated = await translateExplanation(result.summary, result.steps, lang);

  return { ...result, gradeBefore, gradeAfter, translated, language: lang };
}

async function extractText(key: string): Promise<string> {
  const out = await textract.send(
    new DetectDocumentTextCommand({ Document: { S3Object: { Bucket: BUCKET, Name: key } } })
  );
  return (out.Blocks ?? [])
    .filter((b) => b.BlockType === 'LINE' && b.Text)
    .map((b) => b.Text as string)
    .join('\n');
}

async function redact(textIn: string): Promise<string> {
  const out = await comprehend.send(new DetectPiiEntitiesCommand({ Text: textIn, LanguageCode: 'en' }));
  // Keep dates: deadlines are the point of the letter.
  const entities = (out.Entities ?? [])
    .filter((e) => e.Type !== 'DATE_TIME' && e.BeginOffset !== undefined && e.EndOffset !== undefined)
    .sort((x, y) => (y.BeginOffset as number) - (x.BeginOffset as number));
  let masked = textIn;
  for (const e of entities) {
    masked = masked.slice(0, e.BeginOffset) + `[${e.Type}]` + masked.slice(e.EndOffset);
  }
  return masked;
}

interface Explanation {
  docType: string;
  urgency: string;
  highStakes: boolean;
  summary: string;
  amountsDue: { label: string; amount: string }[];
  deadlines: { date: string | null; label: string }[];
  steps: string[];
  questionsToAsk: string[];
}

async function explain(redacted: string, today: string): Promise<Explanation> {
  const res = await bedrock.send(
    new ConverseCommand({
      modelId: MODEL_ID,
      system: [{ text: SYSTEM }],
      messages: [{ role: 'user', content: [{ text: `Today is ${today}.\n\nLETTER:\n${redacted}` }] }],
      inferenceConfig: { maxTokens: 1200, temperature: 0 },
    })
  );
  const body = res.output?.message?.content?.[0]?.text ?? '';
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('BAD_MODEL_OUTPUT');
  const parsed = JSON.parse(body.slice(start, end + 1)) as Partial<Explanation>;
  return {
    docType: parsed.docType ?? 'other',
    urgency: parsed.urgency ?? 'medium',
    highStakes: Boolean(parsed.highStakes),
    summary: parsed.summary ?? '',
    amountsDue: parsed.amountsDue ?? [],
    deadlines: (parsed.deadlines ?? []).filter((d) => d && d.label),
    steps: parsed.steps ?? [],
    questionsToAsk: parsed.questionsToAsk ?? [],
  };
}

async function translateExplanation(summary: string, steps: string[], lang: string) {
  const joined = [summary, ...steps].join('\n');
  const out = await translate.send(
    new TranslateTextCommand({ Text: joined, SourceLanguageCode: 'en', TargetLanguageCode: lang })
  );
  const lines = (out.TranslatedText ?? '').split('\n').filter((l) => l.trim());
  return { summary: lines[0] ?? summary, steps: lines.slice(1) };
}

async function speak(textIn: string, lang: string) {
  const voice = VOICES[lang];
  const clipped = textIn.slice(0, MAX_SPEECH_CHARS);
  if (!voice || !clipped) return { audio: null };
  const out = await polly.send(
    new SynthesizeSpeechCommand({ Text: clipped, OutputFormat: 'mp3', ...voice })
  );
  const bytes = await out.AudioStream?.transformToByteArray();
  return { audio: bytes ? Buffer.from(bytes).toString('base64') : null };
}

// Flesch-Kincaid grade level, clamped to a readable range.
function gradeLevel(textIn: string): number {
  const sentences = Math.max(1, (textIn.match(/[.!?]+(\s|$)/g) ?? []).length);
  const words = textIn.match(/[A-Za-z']+/g) ?? [];
  if (words.length === 0) return 0;
  const syllables = words.reduce((n, w) => n + countSyllables(w), 0);
  const grade = 0.39 * (words.length / sentences) + 11.8 * (syllables / words.length) - 15.59;
  return Math.round(Math.min(18, Math.max(1, grade)) * 10) / 10;
}

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}
