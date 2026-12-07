const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined) n.setAttribute(k, v); }
  for (const kid of kids.flat()) n.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return n;
};

const ICONS = {
  recycle: 'M12 3l3 5h-2l2.5 4.5M12 3L9 8h2l-2.5 4.5M5 16l3-5-1.8 0M19 16l-3-5 1.8 0M7 20h10',
  leaf: 'M5 19C5 9 12 5 20 5c0 8-4 15-12 15M5 19l8-8',
  trash: 'M6 7h12M9 7V4h6v3M8 7l1 13h6l1-13',
  alert: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  plug: 'M9 3v5M15 3v5M7 8h10v3a5 5 0 01-10 0zM12 16v5',
  box: 'M3 8l9-4 9 4v9l-9 4-9-4zM3 8l9 4 9-4M12 12v9',
  pin: 'M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 12a2 2 0 100-4 2 2 0 000 4',
  x: 'M6 6l12 12M18 6L6 18',
};
const icon = (name) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[name] ?? ICONS.box); s.append(p); return s;
};

let cities = []; let city = localStorage.getItem('sortsure.city') || 'toronto';
let imageDataUrl = null; let lastObservation = null; let answers = {}; let lastText = '';

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const data = await res.json().catch(() => ({ status: 'error', error: 'Unreadable answer.' }));
  return data;
}

function currentCity() { return cities.find((c) => c.id === city) ?? cities[0]; }

async function init() {
  cities = await api('/api/cities');
  const sel = $('#city');
  for (const c of cities) sel.append(el('option', { value: c.id }, c.name));
  sel.value = cities.some((c) => c.id === city) ? city : cities[0].id; city = sel.value;
  sel.addEventListener('change', () => { city = sel.value; localStorage.setItem('sortsure.city', city); resetAsk(); $('#text').value = ''; $('#results').replaceChildren(); $('#binResults').replaceChildren(); renderCityNote(); renderExamples(); renderBinRows(); });
  renderCityNote(); renderBinRows();
  const st = await api('/api/status');
  // Plenty left: say nothing. Nearly used up: one plain hint. Used up: a clear notice at the top that points to what still works.
  const note = $('#notice');
  if (!st.live) showNotice(FULL_MESSAGE);
  else if (st.neuronsToday >= st.cap * 0.9) { note.replaceChildren(el('span', {}, 'The AI checks for today are almost used up. The saved examples below and the '), el('a', { href: '/eval.html' }, 'Results page'), el('span', {}, ' always work.')); note.hidden = false; }
  window.__examples = await api('/api/examples');
  renderExamples();
}

function renderCityNote() {
  const c = currentCity();
  $('#cityNote').replaceChildren(`${c.ruleCount.toLocaleString()} official rules from `, el('a', { href: c.source.url, target: '_blank', rel: 'noopener' }, c.source.publisher.split(' ')[0] === 'City' ? 'City of Toronto open data' : c.source.title), '.');
  $('#text').placeholder = c.language === 'zh' ? 'e.g. a power bank, or a clean foam takeout box' : 'e.g. paper coffee cup with a plastic lid';
}

function renderExamples() {
  const all = (window.__examples ?? []).filter((e) => e.city === city);
  $('#exampleList').replaceChildren(...all.filter((e) => e.kind !== 'bincheck').map((e) => el('button', { type: 'button', onclick: () => showExample(e) }, e.label)));
  // Saved bin checks: fill the list with the items and show the recorded result, without calling the AI.
  $('#binExampleList').replaceChildren(...all.filter((e) => e.kind === 'bincheck').map((e) => el('button', { type: 'button', onclick: () => {
    renderBinRows();
    [...document.querySelectorAll('.binrow')].forEach((row, i) => { const it = e.items[i]; if (!it) return; row.querySelector('input').value = it.text; row.querySelector('select').value = it.bin; });
    showBin(e.response, e.items);
    $('#binResults').prepend(el('p', { class: 'muted small' }, 'This is a saved answer from a real run, shown without calling the AI.'));
  } }, e.label)));
}

function showExample(e) {
  resetAsk();
  $('#results').replaceChildren(el('p', { class: 'muted small' }, 'This is a saved answer from a real run, shown without calling the AI.'), ...e.response.results.map(card));
}

function resetAsk() { $('#question').hidden = true; $('#results').replaceChildren(); answers = {}; lastObservation = null; }

// ---- photo ----
$('#photo').addEventListener('change', async (ev) => {
  const f = ev.target.files?.[0]; if (!f) return;
  imageDataUrl = await shrink(f);
  $('#preview img').src = imageDataUrl; $('#preview').hidden = false;
});
$('#dropPhoto').addEventListener('click', () => { imageDataUrl = null; $('#preview').hidden = true; $('#photo').value = ''; });
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 768 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

// ---- ask ----
$('#askForm').addEventListener('submit', (ev) => { ev.preventDefault(); resetAsk(); lastText = $('#text').value.trim(); run(); });

const FULL_MESSAGE = "Today's live demo allowance is full. The saved examples on the Check an item tab are real answers. Live checks start again at 08:00 Taiwan time (00:00 UTC).";
function showNotice(text) {
  const note = $('#notice');
  note.replaceChildren(el('span', {}, text), ' ', el('a', { href: '/eval.html' }, 'See the test results'), el('span', {}, '.'));
  note.hidden = false;
}

async function run() {
  if (!lastText && !imageDataUrl) { $('#text').focus(); return; }
  $('#busy').hidden = false; $('#go').disabled = true; $('#question').hidden = true;
  try {
    const r = await api('/api/judge', { city, text: lastText, imageDataUrl, observation: lastObservation, answers });
    show(r);
  } catch { $('#results').replaceChildren(el('p', { class: 'bad' }, 'Could not reach the service. Check your connection and try again.')); }
  finally { $('#busy').hidden = true; $('#go').disabled = false; }
}

function show(r) {
  if (r.status === 'ask') { lastObservation = r.observation; askQuestion(r.question, $('#question'), (v) => { answers[r.question.id] = v; run(); }); return; }
  $('#question').hidden = true;
  if (r.status === 'done') { lastObservation = null; answers = {}; $('#results').replaceChildren(...(r.results.length ? r.results.map(card) : [el('p', {}, r.note ?? 'Nothing to sort.')])); return; }
  if (r.status === 'quota') {
    showNotice(r.message ?? FULL_MESSAGE);
    const closest = r.closest ?? [];
    $('#results').replaceChildren(...(closest.length ? [el('h3', {}, "Closest entries in the City's list"), el('p', { class: 'muted small' }, 'Found by plain word matching, without the AI. These are entries to read, not a checked answer: the wording may depend on a condition.'), ...closest.map(closestCard)] : []));
    if (closest.length) return;
    $('#exampleList').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    $('#results').replaceChildren(el('p', { class: 'bad' }, r.message ?? r.error ?? 'Something went wrong.'));
}

function askQuestion(q, box, onAnswer) {
  box.hidden = false;
  box.replaceChildren(el('p', {}, q.text), el('div', { class: 'row' },
    el('button', { class: 'btn', type: 'button', onclick: () => onAnswer(true) }, 'Yes'),
    el('button', { class: 'btn', type: 'button', onclick: () => onAnswer(false) }, 'No'),
    el('button', { class: 'btn secondary', type: 'button', onclick: () => onAnswer(null) }, 'Not sure')));
}

function highlight(text, quote) {
  const i = quote ? text.indexOf(quote) : -1;
  if (i < 0) return [text];
  return [text.slice(0, i), el('mark', {}, quote), text.slice(i + quote.length)];
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// A check on the item itself ("item is yes") says nothing a person can use; only checks on a named detail are shown.
const shownChecks = (x) => (x.considered ?? []).filter((c) => c.fact && !/^(the )?(item|object|thing)$/i.test(c.fact));

function closestCard(x) {
  return el('article', { class: 'card' },
    el('div', { class: 'head', style: `background:${x.bin.color}` }, icon(x.bin.icon), el('div', {}, el('div', { class: 'which' }, x.item), el('div', { class: 'bin' }, x.bin.label))),
    el('div', { class: 'body' }, el('ol', {}, x.steps.map((s) => el('li', {}, s))),
      el('p', { class: 'src' }, `Rule ${x.ruleId} - `, el('a', { href: x.source.url, target: '_blank', rel: 'noopener' }, x.source.publisher.split(' ')[0] === 'City' ? 'City of Toronto' : x.source.title), `, ${x.source.license}.`)));
}

function card(x) {
  if (x.status !== 'verified') {
    const u = x.whenUnsure;
    return el('article', { class: 'card none' },
      el('div', { class: 'head' }, icon('x'), el('div', {}, el('div', { class: 'which' }, x.component), el('div', { class: 'bin' }, 'No verified answer'))),
      el('div', { class: 'body' },
        el('p', {}, 'SortSure could not find a rule it could check, so it will not guess.'),
        u ? el('p', {}, u.text, ' ', el('a', { href: u.url, target: '_blank', rel: 'noopener' }, 'Open the official page')) : ''));
  }
  const color = x.bin.color;
  const full = x.steps.join(' ');
  return el('article', { class: 'card' },
    el('div', { class: 'head', style: `background:${color}` }, icon(x.bin.icon), el('div', {}, el('div', { class: 'which' }, x.component), el('div', { class: 'bin' }, x.bin.label), x.bin.hint ? el('div', { class: 'which' }, x.bin.hint) : '')),
    el('div', { class: 'body' },
      shownChecks(x).length ? el('p', { class: 'small muted' }, 'Checked: ', shownChecks(x).map((c) => `"${c.fact}" is ${c.value ? 'yes' : 'no'}${c.applies ? ', so this rule applies' : ', so this rule does not apply'}`).join('; '), '.') : '',
      el('h3', {}, 'What to do'), el('ol', {}, x.steps.map((s) => el('li', {}, s))),
      x.gloss ? el('p', { class: 'small muted' }, 'In English (our translation): ', x.gloss) : '',
      x.otherParts.length ? [el('h3', {}, 'Other parts'), el('p', {}, x.otherParts.join(' '))] : '',
      x.collection?.recyclable ? [el('h3', {}, 'Collection days'), el('div', { class: 'days' }, DAYS.map((d, i) => el('span', { class: x.collection.days.includes(i + 1) ? 'on' : '' }, d)))] : '',
      el('h3', {}, 'The city\'s own wording'),
      el('blockquote', {}, highlight(full, x.quote)),
      el('p', { class: 'src' }, `Rule ${x.rule.id} (${x.rule.item}) - `, el('a', { href: x.source.url, target: '_blank', rel: 'noopener' }, x.source.publisher.split(' ')[0] === 'City' ? 'City of Toronto' : x.source.title), `, ${x.source.license}.`),
      el('div', { class: 'checks' }, x.checks.map((c) => el('span', {}, c)))));
}

// ---- bin check ----
let binQuestionAnswers = {}; let binObservations = [];
function renderBinRows() {
  const bins = currentCity().bins.filter((b) => ['blue', 'green', 'garbage', 'general', 'paper', 'food', 'notrecyclable', 'hazard', 'foam', 'clothes', 'bags'].includes(b.id));
  const rows = $('#binRows'); rows.replaceChildren();
  for (let i = 0; i < 3; i++) addBinRow(bins);
  $('#addRow').onclick = () => { if (rows.children.length < 8) addBinRow(bins); };
}
function addBinRow(bins) {
  $('#binRows').append(el('div', { class: 'binrow' }, el('input', { type: 'text', 'aria-label': 'Item', placeholder: 'Item' }), el('select', { 'aria-label': 'Bin it is in' }, bins.map((b) => el('option', { value: b.id }, b.label.split(' (')[0])))));
}
$('#binForm').addEventListener('submit', (ev) => { ev.preventDefault(); binQuestionAnswers = {}; binObservations = []; runBin(); });
function binItems() { return [...document.querySelectorAll('.binrow')].map((r) => ({ text: r.querySelector('input').value.trim(), bin: r.querySelector('select').value })).filter((r) => r.text); }
async function runBin() {
  const items = binItems(); if (!items.length) return;
  $('#binBusy').hidden = false; $('#binQuestion').hidden = true;
  try {
    const r = await api('/api/bincheck', { city, items, answers: binQuestionAnswers, observations: binObservations });
    if (r.status === 'ask') { binObservations = r.observations; askQuestion(r.question, $('#binQuestion'), (v) => { binQuestionAnswers[r.question.id] = v; runBin(); }); }
    else if (r.status === 'done') showBin(r, items);
    else if (r.status === 'quota') { $('#binResults').replaceChildren(); showNotice(r.message ?? FULL_MESSAGE); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    else $('#binResults').replaceChildren(el('p', { class: 'bad' }, r.message ?? r.error ?? 'Something went wrong.'));
  } finally { $('#binBusy').hidden = true; }
}
function showBin(r, items) {
  let wrong = 0; let unknown = 0;
  const cards = r.rows.map((row) => {
    const res = row.results[0];
    if (!res || res.status !== 'verified') { unknown++; return el('p', {}, el('b', {}, row.text), ': no verified answer. ', res?.whenUnsure ? el('a', { href: res.whenUnsure.url, target: '_blank', rel: 'noopener' }, 'Check the official page') : ''); }
    const right = res.bin.id === row.putIn || (res.bin.id === 'garbage' && row.putIn === 'notrecyclable');
    if (!right) wrong++;
    return el('div', {}, el('p', {}, el('b', {}, row.text), ' in ', el('i', {}, items[row.index].bin), ': ', right ? el('span', { class: 'ok' }, 'right place') : el('span', { class: 'bad' }, `belongs in ${res.bin.label}`)), right ? '' : card(res));
  });
  $('#binResults').replaceChildren(el('div', { class: 'sum' }, `${wrong} of ${r.rows.length} items are in the wrong place${unknown ? `, ${unknown} could not be checked` : ''}.`), ...cards);
}

// ---- tabs ----
for (const [tab, panel] of [['#tab-ask', '#panel-ask'], ['#tab-bin', '#panel-bin']]) {
  $(tab).addEventListener('click', () => {
    for (const [t, p] of [['#tab-ask', '#panel-ask'], ['#tab-bin', '#panel-bin']]) { $(t).setAttribute('aria-selected', String(t === tab)); $(p).hidden = p !== panel; }
  });
}
init();
