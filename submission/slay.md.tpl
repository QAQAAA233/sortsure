# SortSure

<!-- include: tagline.md -->

## Project overview

<!-- include: what_it_does.md -->

## What is different

<!-- include: different.md -->

## Who it is for and the problem it solves

People who sort household waste in a city whose rules they do not know: students in a new city, shared houses and dorms, visitors, and anyone who has stood at a bin with a coffee cup in hand. The problem is that the right answer depends on the city and changes with small details (a black lid, a greasy box, a battery inside). SortSure gives the city's own answer, shows where it comes from, and refuses to guess. Each answer carries the sentence from the city's rule, so the person reads the rule itself and can learn it for next time.

Who could pay for it. <!-- include: who_pays.md -->

## AI Implementation

- Model: Gemma 4 (26B, mixture of experts), served by Cloudflare Workers AI. The same model does three jobs: reading a photo or text into named parts (vision), choosing a rule and the conditions that apply (text), and a second look at the photo for a yes or no question such as "is the lid black?".
- What the AI does not do: it does not write the instructions, bin names, collection days or source links. Those come from the city's data. It also cannot make an answer appear: every answer passes a verifier written as plain code (`core/verifier.js`, with unit tests) before it is shown.
- Orchestration: a short loop in `core/judge.js`: observe, retrieve candidates (`core/retrieve.js`, weighted word overlap, no vector database), choose, verify, then return, ask or stop. A failed check goes back to the model with an exact reason code and the model tries again, up to four rounds.
- Responsible use: no account; photos are processed in memory and never stored; each answer links to the city's source; the page says when it has no verified answer instead of guessing; the demo has a daily cap on AI use, set in the server, and says so when it is reached.
- Hosting: one Cloudflare Worker with static assets, and a Durable Object that counts the day's AI use.

## How we built it

<!-- include: how_built.md -->

## Results

{{paragraph}}

Every result is in the repository (`eval/runs/`), and the results page of the site {{shows}} the same numbers: {{url}}/eval.html{{where_note}}

## Challenges

<!-- include: challenges.md -->

## Limitations and responsible use

<!-- include: limits.md -->

## Try it

- Live site (works on a phone): {{url}}
- Pick a city, type an item or take a photo, and press "Which bin?". The "Try an example" buttons work even when the daily AI allowance is used up.
- Code and install steps: {{repo}} (`npm install`, `npm test`, `npx wrangler dev`)
- Demo video: {{video}}

## What's next

<!-- include: whats_next.md -->

## Built with

<!-- include: built_with.md -->
