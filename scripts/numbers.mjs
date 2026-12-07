// Turns an evaluation summary (eval/runs/<run>/summary.json) into the numbers and sentences used by the
// submission text, the results slide and the narration. Nothing here is typed by hand: change the run, and every
// place that quotes it changes with it.
import { readFileSync } from 'node:fs';

export function loadSummary(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

const joinList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const plural =(n, one, many) => (n === 1 ? one : many);

export function phrases(s) {
  const n = s.questions;
  const c = s.sortsure.correct;
  const w = s.sortsure.wrongShown;
  const na = s.sortsure.noAnswer;
  const ac = s.alone.correct;
  const aw = s.alone.wrong + s.alone.invalid;
  const hazN = s.hazardous.questions;
  const hs = s.hazardous.sortsureSentToCurbside;
  const ha = s.hazardous.aloneSentToCurbside;
  const total = s.questionsInSet ?? n;
  const partial = n < total;
  const shown = c + w;
  const rate = n > 0 ? Math.round((shown / n) * 100) : 0;
  const split = s.sortsure.stillAsking !== undefined;
  const ask = s.sortsure.stillAsking ?? 0;
  const ref = s.sortsure.referredToCity ?? 0;
  const err = s.sortsure.serviceError ?? 0;

  const coverage = partial
    ? `The run covers ${n} of the ${total} test items. It stopped there because the day's AI budget was used up (the test shares that budget with the public site). The items were run in a fixed shuffled order, so the ${n} are a fair sample of every bin. The other ${total - n} are run on later days with the same code; that longer run appears on the results page as its own section, and this one stays as submitted.`
    : `All ${total} test items were run.`;

  const compare = w * 2 <= aw
    ? `SortSure showed a wrong bin for far fewer items, because when no rule passes the check it gives no answer instead of guessing.`
    : w < aw
      ? `SortSure showed a wrong bin for fewer items, because when no rule passes the check it gives no answer instead of guessing.`
      : `SortSure did not show fewer wrong bins than the model on its own in this run.`;

  const hazard = hazN > 0
    ? `Of the ${hazN} hazardous or electronic ${plural(hazN, 'item', 'items')} (batteries, bulbs, aerosol cans, devices), SortSure sent ${hs} to a curbside bin (blue, green or garbage) and the model on its own sent ${ha}.`
    : '';

  // Lead with what the person at the bin cares about: is a bin that gets shown right? Then say plainly how often one is shown.
  const lead = shown === 0
    ? `In this run SortSure did not show a bin for any of the ${n} items.`
    : w === 0
      ? `Every bin SortSure showed was the right one: ${c} of ${c}. The same AI answering on its own, with no rules and no check, gave a wrong bin for ${aw} of the same ${n} items.`
      : `SortSure showed the right bin for ${c} of the ${shown} items where it showed a bin, and a wrong bin for ${w}. The same AI answering on its own, with no rules and no check, gave a wrong bin for ${aw} of the same ${n} items.`;

  const noAnswerKinds = split
    ? [
      ask ? `${ask} ended with a yes/no question still open (in the test, the AI standing in for the person said it was not sure)` : '',
      ref ? `${ref} ended by pointing to the City's own page` : '',
      err ? `${err} failed because of a service error` : '',
    ].filter(Boolean)
    : [];
  const rateLine = `SortSure showed a bin for ${shown} of the ${n} items (${rate}%). The same AI on its own ${s.alone.invalid ? `gave a usable bin for ${n - s.alone.invalid} of them` : 'gave a bin for every item'} and was right for ${ac}.${na > 0 ? ` For the other ${na}, ${noAnswerKinds.length === 1 ? noAnswerKinds[0].replace(/^\d+ /, `all ${na} `) : noAnswerKinds.length ? joinList(noAnswerKinds) : 'it gave no answer and pointed to the City\'s own page'}.` : ''}`;

  const paragraph = [
    lead,
    rateLine,
    `The ${n} ${plural(n, 'item', 'items')} were drawn from Toronto's official list across every bin, with household hazardous waste and electronics over-represented on purpose, each reworded the way people say it. An answer counts as right when it is the bin the City lists for that item.`,
    hazard,
    coverage,
  ].filter(Boolean).join(' ');

  const spoken = [
    `We tested ${n} items from Toronto's official list, in everyday wording.`,
    shown === 0 ? `This run showed no bin.` : w === 0 ? `Every bin SortSure showed was right: ${c} of ${c}.` : `SortSure showed the right bin ${c} times out of ${shown}.`,
    `The same AI answering alone got ${aw} wrong.`,
    `SortSure showed a bin for ${shown} of the ${n}. For the rest, it asked a question it could not settle, or sent you to the city's page.`,
    hazN > 0 ? `Of ${hazN} hazardous items, SortSure sent ${hs} to a curbside bin. The AI alone sent ${ha}.` : '',
    partial ? `This is a random sample of ${n} of the ${total} items.` : '',
  ].filter(Boolean).join(' ');

  return {
    n, total, c, w, na, ac, aw, hazN, hs, ha, partial, shown, rate, ask, ref, err,
    cost: `US$${(((s.avgNeurons ?? 0) * 0.011) / 1000).toFixed(4)}`,
    seconds: (s.avgSeconds ?? 0).toFixed(1),
    stopReason: s.stopReason ?? '',
    lead, paragraph, spoken, coverage, compare, hazard, rateLine,
    short: `${n} test items: SortSure showed a bin for ${shown} (right ${c}, wrong ${w}), no answer for ${na}; the same model alone: right for ${ac}, wrong for ${aw}.`,
  };
}

/** Replace {{key}} tokens; unknown keys are an error so a typo never ships. */
export function fill(template, values) {
  return template.replace(/\{\{([a-z_0-9]+)\}\}/gi, (m, key) => {
    if (!(key in values)) throw new Error(`Unknown field {{${key}}}`);
    const v = values[key];
    if (key === 'where_note' && (v === '' || v === null || v === undefined)) return '';
    if (v === null || v === undefined || v === '') throw new Error(`Field {{${key}}} has no value yet`);
    return String(v);
  });
}
