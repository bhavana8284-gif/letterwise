# Letterwise: turning scary official letters into a calm checklist

*Replace every [bracket] with your real numbers before you publish. Run your five or six fictional sample letters through the app to get them.*

## Overview

Letterwise is a web app built on AWS Amplify. You upload a photo or PDF of an official letter, such as a hospital bill, a benefits notice or a rent warning, and you get back four things: a plain-language summary, the amounts and deadlines pulled out, a short checklist of what to do, and the same explanation in your own language with audio. You can also add every deadline to your calendar with a reminder three days before.

## The problem

Official letters are written for lawyers and billing departments, not for the people who receive them. Many are written at a college reading level. Someone working two jobs, reading in their second language, or helping a parent can easily misread what a letter wants. The cost of a mistake is high: a missed recertification date ends food assistance, a missed payment plan deadline sends a bill to collections, and a rent notice has a clock on it from the day it arrives.

I wanted to build something that helps at exactly that moment: the letter is on the table, the person is worried, and they need to know what happens next. Letterwise measures its own effect. Across my [N] fictional sample letters, the average reading grade dropped from [X] to [Y], and the app surfaced [Z] deadlines that a quick skim could miss.

## How it works

The browser uploads the file to Amazon S3 through Amplify Storage. A single Lambda function behind an Amplify Data query does the rest. Amazon Textract reads the text. Amazon Comprehend finds personal details such as names, addresses and account numbers, and the function masks them before any language model sees the letter. Amazon Bedrock then returns a structured JSON answer: summary, amounts, deadlines, steps and questions to ask. Amazon Translate converts the explanation, and Amazon Polly reads it aloud. Only anonymous numbers, such as the reading grade and the language chosen, are saved to Amplify Data for the impact page. S3 deletes every upload after a day.

## The "aha" moment

[Write your own. A strong one: you tried a letter and the model returned a confident but wrong deadline, so you added a rule that the model may use only facts stated in the letter and a banner telling people to check dates against the original. Or: you realized Comprehend was masking dates as personal information, which erased the deadlines, and you excluded the date type.]

## A tip and a resource that helped

[Name one real thing. Examples: the Amplify Gen 2 documentation on custom queries backed by a function; the Textract synchronous API accepting S3 objects directly, which kept the Lambda small; or Atkinson Hyperlegible, a typeface designed for readability, which made the interface easier to read at a glance.]

## What I learned and would do differently

- Privacy has to be a design decision, not a feature added at the end. Masking before the model call changed how I built the whole pipeline.
- A structured JSON answer is much easier to test and display than free text.
- AppSync resolvers time out at 30 seconds, so I split speech into its own call instead of making the first response wait for audio.
- Next time I would add support for letters in other languages, multi-page PDFs through Textract's asynchronous API, and a handoff to local legal aid or 211 services.
- I would also test with more real-looking letters and with people who actually receive them.

## What it costs to run

Amplify's free tier covers hosting and the build. The per-letter cost comes from the AWS services: Textract per page, Comprehend per 100 characters, a small Bedrock model per token, Translate per character and Polly per character. Letters are capped at 6,000 characters, audio at 1,200 characters, and files at 8 MB. In my testing the cost was about [$X] per letter, so [$Y] for [N] letters. I set an AWS Budgets alert so the demo can never surprise me.

## Try it

Live app: [URL]. Code: [GitHub URL]. All sample letters are fictional, and Letterwise is not legal, medical or financial advice.
