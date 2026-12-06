# SortSure

Type or photograph an item, pick your city, and SortSure tells you which bin it goes in. Every answer quotes the city's own sorting rule word for word, and a code check runs before anything is shown.

Cities today: Toronto (2,206 items from the City's Waste Wizard) and Taipei (11 categories with collection days).

> Status: work in progress. Live address, demo video and measured results are added here when they exist.

## Why this is different

Recycling rules depend on the city. In Toronto a hot-drink paper cup goes in the garbage even if it says recyclable; in Taipei a clean foam takeout box is recycled on Tuesday, Thursday and Saturday. A general chatbot answers from memory. SortSure answers from the city's published rule and shows it.

## How an answer is made

1. **Look.** The AI reads the photo or text and names the item (and its parts, such as a cup and its lid).
2. **Retrieve.** Plain code finds the 12 most similar rules in the city's rule set.
3. **Choose.** The AI picks one rule, copies a sentence from it, and says which of the rule's conditions apply (for example "black or compostable plastic goes in the garbage").
4. **Check.** Code, not the AI, checks that:
   - the rule exists in the city's data;
   - the quote appears word for word in that rule;
   - the bin is the one the rule gives, or the one a condition sends the item to;
   - every condition in the rule has a fact behind it (seen in the photo, or answered by you), and the fact is about what the sentence says;
   - the rule is about the item you have.
5. **Show, ask, or stop.** If the check fails, the AI is told why and tries again (up to three rounds). If a condition needs a fact nobody has, you get one yes/no question. If there is still no answer that passes, SortSure says so and points to the city's official page. It does not guess.

The steps on the answer card are the city's own sentences, copied by code. The AI never writes the instructions you read.

## Measured results

See `eval/`. The test set is 300 items sampled from Toronto's official list across every bin (60 of them household hazardous waste), reworded the way people speak. The reference answer is the City's own bin for that item. SortSure is compared with the same model answering on its own. Numbers are added here after the frozen run.

## Run it

```
npm install
npm test                    # verifier, retrieval and judge-flow tests (no network)
npx wrangler dev            # local site; the AI binding uses your Cloudflare account's free Workers AI allowance
```

Rule sets are rebuilt from the raw open data with `npm run import` (see `data/raw/SOURCES.md`).

Evaluation (uses the free Workers AI allowance; stops before it runs out):

```
node eval/run_eval.mjs --set test --out eval/runs/test-1
node eval/summarize.mjs eval/runs/test-1
```

## Add a city

A city is one JSON file in `data/rulesets/` with `rules` (id, bin, item names, the official sentences), `bins`, and `source`. Write an import script like `scripts/import_toronto.mjs` for the city's open data, register the file in `src/worker.js`, and the same checks apply.

## Limits

- Two cities.
- The AI can misread a photo or choose the wrong rule; the check catches wrong quotes, wrong bins and unsupported conditions, but it cannot know whether a rule is the best match for your object.
- Rules in the data can lag behind what a city currently says on its website.
- The demo runs on a free allowance. When it is used up for the day, saved examples still work.

## Data and licences

- Toronto: City of Toronto Open Data, Waste Wizard lookup table, Open Government Licence - Toronto.
- Taipei: Taipei City Government Department of Environmental Protection, "Taipei City Recycling Classification Method", Open Government Data License, version 1.0.
- Code: Apache-2.0.
