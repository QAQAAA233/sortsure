# SortSure

<!-- include: tagline.md -->

Track: Theme, Rethinking Waste.

## What it does

<!-- include: what_it_does.md -->

## What is different

<!-- include: different.md -->

## How we built it

<!-- include: how_built.md -->

## Theme section: the waste problem and how we measure it

The problem: household sorting mistakes. <!-- include: problem_scale.md --> Rules differ by city, people guess, and wrong guesses contaminate the recycling stream or put hazardous waste (batteries, bulbs, aerosol cans) in the garbage. SortSure targets the moment of the decision, at the bin, with the city's own rule.

How we measure it, in the lab: {{paragraph}}

How it would be measured in use: a two-week bin check with one dorm floor or household. On day 0 and day 14 each person lists what is in their recycling bin and the Check my bin tab marks the wrong items; the participants write down the counts, since the tool stores nothing. The change in wrong items per bin is the result. This is a plan, not a result.

Every lab result is in the repository (`eval/runs/`), and the results page {{shows}} the same numbers: {{url}}/eval.html{{where_note}}

## Can it be deployed?

It already is: a single Cloudflare Worker with static assets, no account or app install, and a daily cap on AI use set in the server (9,000 units a day normally, more during the judging periods). The AI cost is about {{cost}} per answer at Cloudflare's paid rate. Adding a city means one import script on the city's open data. Live site: {{url}}

Who would use it and who could pay. <!-- include: who_pays.md -->

## Challenges

<!-- include: challenges.md -->

## Limitations

<!-- include: limits.md -->

## Links

- Live site: {{url}}
- Code: {{repo}}
- Demo video: {{video}}

## What's next

<!-- include: whats_next.md -->

## Built with

<!-- include: built_with.md -->
