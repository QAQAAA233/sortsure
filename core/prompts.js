import { branchesOf } from './ruleset.js';

const LANG = { en: 'English', zh: 'Traditional Chinese (as used in Taiwan)' };

export function observeMessages(rs, { text, imageDataUrl }) {
  const lang = LANG[rs.data.language];
  const system = [
    'You help someone sort household waste. Say what the thing is; do not say where it goes.',
    `Reply with JSON only: {"components":[{"name":"...","names":["..."],"features":{"snake_case_fact":true}}]}`,
    '- List only the things the person named or that are clearly visible. Never add parts that are not mentioned or visible: "a coffee cup" is one component, not cup plus lid plus sleeve.',
    '- Split into several components only when the person names several things or the photo shows several (for example "cup and its lid").',
    `- "names": 2 to 4 short names of the part in ${lang}, most common first, as the city's collection rules would word it.`,
    '- "features": facts you can see or that the person said, as true or false, named with the plain word used (for example "a black lid" gives {"black":true}; "greasy pizza box" gives {"greasy":true}). Leave out anything you cannot tell. Never guess.',
    '- Name what the photo is about: the thing or things the person would throw away. Ignore the background, hands, surfaces, food or contents inside a container, and anything only partly in view. Never list the same thing twice (not "banana" and "banana peel"). At most 8 components.',
  ].join('\n');
  const userParts = [];
  userParts.push({ type: 'text', text: text ? `The person says: ${text}` : 'What is in the photo?' });
  if (imageDataUrl) userParts.push({ type: 'image_url', image_url: { url: imageDataUrl } });
  return [{ role: 'system', content: system }, { role: 'user', content: imageDataUrl ? userParts : userParts[0].text }];
}

export function chooseMessages(rs, { component, facts, candidates, feedback }) {
  const cityName = rs.data.name;
  const binList = rs.data.bins.map((b) => `${b.id} = ${b.label}`).join('; ');
  const system = [
    `You pick the official sorting rule of ${cityName} that covers an item. The city's rules are the only source of truth.`,
    'Reply with JSON only, in one of two shapes:',
    '1) {"action":"verdict","rule_id":"...","bin":"<bin id>","quote":"<words copied exactly from that rule>","branches":[{"quote":"<branch sentence copied exactly>","applies":true|false|"unknown"|"other_part","fact":"<fact name>","value":true|false,"question":"<yes/no question, only when applies is unknown>"}]}',
    '2) {"action":"none"}  (no candidate rule covers this item)',
    'Rules:',
    '- Choose only from the candidate rules. Copy "quote" word for word from the rule text; a short sentence is best.',
    `- "bin" is one of: ${binList}.`,
    '- Each candidate lists "branch sentences": sentences that send the item (or a part of it) to another bin under some condition. If you choose that rule, list every one of its branch sentences under "branches", copied exactly. A rule with no branch sentences gets "branches":[].',
    '- For each branch sentence decide from the KNOWN FACTS:',
    '  - applies=true: a condition of the sentence holds for THIS item (the item then goes to the other bin). A sentence with several conditions ("black or compostable") applies as soon as ONE of them is known to hold.',
    '  - applies=false: every condition is known not to hold. applies="unknown": the KNOWN FACTS do not settle it.',
    '  - applies="other_part": the sentence is about a separate or removable part, not about the item itself: a lid, sleeve, seal, liner, battery, tape, plastic window ("Remove any foil or plastic seals and place those in the Garbage Bin", "Remove batteries and dispose of them as Household Hazardous Waste", "Place paper sleeve and non-black plastic lid in the Blue Bin"). The item itself then stays in the rule\'s default bin and no fact is needed.',
    '  - For true and false, give "fact" (use a word from the sentence, for example black) and "value" copied from KNOWN FACTS. Never invent a fact. For unknown, give "fact" and one "question" that can be answered yes or no by looking at or handling the item (what it is made of, its colour, size, whether it is empty or dirty). Never ask about stores, services or places near the person.',
    '- If the item is a part of something bigger, judge only this part. If one candidate clearly matches the item, choose it.',
  ].join('\n');
  const cand = candidates.map(({ rule }) => {
    const br = branchesOf(rs, rule).filter((b) => !b.removal).map((b) => `    - branch sentence: "${b.sentence}" (goes to ${b.bin})`).join('\n');
    return `- id ${rule.id} | item: ${rule.names.join(' / ')} | default bin: ${rule.bin}\n    text: ${rule.official}${br ? `\n${br}` : ''}`;
  }).join('\n');
  const known = Object.entries(facts).filter(([, v]) => v !== null && v !== undefined);
  const user = [
    `ITEM: ${component.name} (also called: ${(component.names ?? []).join(', ')})`,
    `KNOWN FACTS: ${known.length ? known.map(([k, v]) => `${k}=${v}`).join(', ') : 'none'}`,
    'CANDIDATE RULES:',
    cand,
    ...(feedback?.length ? ['', 'YOUR LAST ANSWER FAILED THE CHECK. Fix exactly this:', ...feedback.map((f) => `- ${f.code}: ${f.detail}`)] : []),
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

export function inspectMessages({ question, imageDataUrl, componentName }) {
  const system = 'Look at the photo and answer one question about the item. Reply with JSON only: {"answer":"yes"|"no"|"unclear"}. Say "unclear" when you cannot see it well enough.';
  return [
    { role: 'system', content: system },
    { role: 'user', content: [{ type: 'text', text: `Item: ${componentName}. Question: ${question}` }, { type: 'image_url', image_url: { url: imageDataUrl } }] },
  ];
}
