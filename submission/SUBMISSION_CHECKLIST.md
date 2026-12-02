# Submission checklist: what to approve, enable and hand in

Deadline: **January 15**. Aim to submit by **January 12**.

## Approve and enable (do these first; some take a day)

- [ ] Create or confirm your **builder.aws.com profile** (you must be 18 or older and in an eligible country)
- [ ] On **Dec 7**, read the **official Rules** and the **Terms**, confirm you are eligible, and accept them
- [ ] Use an **AWS account** you control, and turn on MFA for the root user
- [ ] Create an **AWS Budgets alert** (for example $10 and $25) with email notification
- [ ] Enable **Amazon Bedrock model access** for the model you chose, in your deploy region (Bedrock console, Model access)
- [ ] Confirm **Textract, Comprehend, Translate and Polly** are available in the same region
- [ ] Create a **GitHub repo** (public) and authorize the **AWS Amplify GitHub app** so Amplify can build from it
- [ ] Install the **Amplify skill in the AWS Agent Toolkit** and take a screenshot or short recording as proof
- [ ] Confirm you are using the **Amplify free tier** and take a screenshot of the Amplify app's billing or app overview if asked

## Build and test

- [ ] Deploy early with `amplify.yml` and keep redeploying
- [ ] Prepare 5 or 6 **fictional** letters (hospital bill, benefits notice, lease notice, school form)
- [ ] Run them all and record: reading grade before and after, deadlines found, cost per letter
- [ ] Test on a phone, with a screen reader, and with browser zoom at 200%
- [ ] Test the Tamil, Spanish and Hindi paths, and the "no readable text" error
- [ ] Open the live URL in a private window to confirm it works without login

## Submission items

- [ ] **Agent Toolkit proof** that the Amplify skill is installed
- [ ] **Amplify deployment** on the free tier
- [ ] **Live app** at a public URL that stays up through judging (and does not require login)
- [ ] **GitHub repo** with code, README and architecture diagram
- [ ] **Demo video** under 3 minutes (see `DEMO_SCRIPT.md`)
- [ ] **Article** of 500+ words with all six parts: overview, why it matters, aha moment, tip or resource, what you learned and would change, cost to run (see `ARTICLE.md`)
- [ ] **Category tag** `#social-good` on your Builder Center project
- [ ] Confirm the app is **original and unpublished before** the hackathon

## Judging check (25% each)

- [ ] **Impact:** measurable numbers shown in the app and the article
- [ ] **Technical execution:** reliable, handles errors, works on the free tier
- [ ] **Communication:** clear article and a video where the first 15 seconds explain the problem
- [ ] **Originality:** the privacy-first pipeline (OCR, redact, explain, translate, speak) is explained in the article

## Before you click submit

- [ ] Remove any real personal data from the repo, screenshots and video
- [ ] Make sure no secrets are committed (`amplify_outputs.json` is git-ignored)
- [ ] Re-read the official Rules once more for anything that changed
