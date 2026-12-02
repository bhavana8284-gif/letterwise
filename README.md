# Letterwise

Upload a confusing official letter. Get what it says, what you owe, when it is due, and what to do next, in your own language, with audio and calendar reminders.

Built for the AWS Amplify hackathon. Category: `#social-good`.

**Live app:** `<paste your Amplify URL here>`

## The problem

Hospital bills, benefits notices, lease warnings and school forms are written at a college reading level. People who miss a deadline can lose benefits, housing or end up in collections. Letterwise turns one of these letters into a short plain-language explanation and a checklist.

## What it does

1. Reads a photo or PDF of a letter (Amazon Textract).
2. Hides names, addresses and account numbers before any model sees the text (Amazon Comprehend).
3. Writes a ~6th-grade summary, amounts, deadlines, steps and questions to ask, as structured JSON (Amazon Bedrock).
4. Translates the explanation into 7 languages (Amazon Translate).
5. Reads it aloud (Amazon Polly; the browser reads Tamil because Polly has no Tamil voice).
6. Exports each deadline to a calendar with a 3-day reminder (.ics).
7. Shows an anonymous impact page: letters explained, deadlines surfaced, reading grade before and after, languages used.

## Architecture

```
Browser (React + Vite, Amplify Hosting)
  |-- upload --> S3 (Amplify Storage, uploads/ deleted after 1 day)
  |-- query ---> AppSync (Amplify Data) --> Lambda "analyzer"
  |                                           |-- Textract  (read the file from S3)
  |                                           |-- Comprehend (mask personal details)
  |                                           |-- Bedrock    (explain, as JSON)
  |                                           |-- Translate
  |                                           `-- Polly      (speak)
  `-- Metric rows --> DynamoDB (numbers only)
```

## Privacy by design

- No account needed. Guests get upload-only access, so nobody can list or download files.
- Personal details are masked before the model call. Dates are kept because they are the deadlines.
- Raw letters are never stored in the database. S3 deletes uploads after 1 day.
- Only anonymous numbers are saved for the impact page.

## Run it

Prerequisites: Node 20+, an AWS account, AWS credentials configured, and Bedrock model access enabled in your region (see `submission/SUBMISSION_CHECKLIST.md`).

```bash
npm install
# Optional: choose a Bedrock model you have enabled
export BEDROCK_MODEL_ID=us.anthropic.claude-3-5-haiku-20241022-v1:0
npx ampx sandbox          # deploys a personal backend and writes amplify_outputs.json
npm run dev               # in a second terminal
```

Deploy for real: push to GitHub, then in the Amplify console choose "Host web app", connect the repo and branch, and let it use `amplify.yml`. Set `BEDROCK_MODEL_ID` as a build environment variable if you change the default.

Use a region where Textract, Comprehend, Translate, Polly and Bedrock are all available (`us-east-1` works).

## Cost controls

- Letters are capped at 6,000 characters, audio at 1,200 characters, files at 8 MB.
- The model is a small, cheap one at temperature 0.
- Set an AWS Budgets alert before you publish the link.

## Limits and honest caveats

- The reading-grade numbers use the Flesch-Kincaid formula, a rough measure.
- PII masking uses English models, so English letters work best.
- One page at a time. Text is read with Textract's synchronous API.
- Not legal, medical or financial advice. High-stakes letters show a prompt to talk to a person.
- All sample letters in the app are fictional.

## Project layout

```
amplify/        backend: auth, data, storage, analyzer function
src/            React app, sample letters, styles
submission/     article, demo script, checklist
```
