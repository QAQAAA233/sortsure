// Builds the demo video in one command: still slides (with the measured numbers), recorded phone clips, synthetic
// narration and burned-in English captions. Scenes come from video/scenes.json.
//
//   node video/build.mjs --summary eval/runs/test-final/summary.json          final cut (frozen test run required)
//   node video/build.mjs --summary eval/runs/dev-01/summary.json --draft      trial cut, named *_DRAFT
//   options: --no-tts (reuse audio)  --no-slides (reuse slide images)
//
// A phone scene looks for its live clip (visual.file) first and falls back to visual.fallback (recorded from the
// saved example answers, no AI needed). A scene marked "optional" is left out when its clip does not exist.
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSummary, phrases, fill } from '../scripts/numbers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const draft = process.argv.includes('--draft');
const summaryFile = path.resolve(root, arg('summary', 'eval/runs/test-final/summary.json'));
const summary = loadSummary(summaryFile);
if (!draft && !/test/.test(summary.generatedFor)) throw new Error(`The final cut needs a run on the frozen test set, got "${summary.generatedFor}". Use --draft for a trial.`);
const nums = phrases(summary);
const values = { spoken: nums.spoken };

const build = path.join(root, 'video/build'); const audio = path.join(build, 'audio'); mkdirSync(audio, { recursive: true });
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 26, ...opts });
const dur = (f) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim());

// 1. slides, from the same summary
if (!process.argv.includes('--no-slides')) {
  const rel = path.relative(root, summaryFile);
  console.log(run(process.execPath, [path.join(root, 'video/slides.mjs'), '--summary', rel, ...(draft ? ['--draft'] : [])], { cwd: root }).trim());
}

// 2. scenes, with numbers filled in; optional phone scenes without a clip are dropped
const all = JSON.parse(readFileSync(path.join(root, 'video/scenes.json'), 'utf8'));
const scenes = [];
for (const sc of all) {
  if (sc.visual.kind === 'phone') {
    const live = path.join(build, sc.visual.file);
    const fb = sc.visual.fallback ? path.join(build, sc.visual.fallback) : null;
    if (existsSync(live)) sc.clip = live;
    else if (fb && existsSync(fb)) { sc.clip = fb; console.log(`scene ${sc.id}: live clip missing, using the fallback clip`); }
    else if (sc.optional) { console.log(`scene ${sc.id}: no clip, left out`); continue; }
    else throw new Error(`scene ${sc.id}: no clip (${sc.visual.file})`);
  }
  scenes.push({ ...sc, text: fill(sc.narration, values) });
}

// 3. narration audio, only for text that changed
const need = scenes.filter((sc) => {
  const stamp = path.join(audio, `${sc.id}.sha`);
  const h = createHash('sha256').update(sc.text).digest('hex');
  return process.argv.includes('--no-tts') ? false : !(existsSync(stamp) && readFileSync(stamp, 'utf8') === h && existsSync(path.join(audio, `${sc.id}.mp3`)));
});
if (need.length) {
  const narr = path.join(build, 'narration.json');
  writeFileSync(narr, JSON.stringify(need.map((s) => ({ id: s.id, text: s.text }))));
  console.log(run('py', ['-3', path.join(root, 'video/tts.py'), narr, audio]).trim());
  for (const sc of need) writeFileSync(path.join(audio, `${sc.id}.sha`), createHash('sha256').update(sc.text).digest('hex'));
}

// 4. one clip per scene
const FF = ['-y', '-hide_banner', '-loglevel', 'error', '-threads', '1'];
const fmt = (t) => { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0').replace('.', ',')}`; };
let cursor = 0; const srt = []; const srtPhone = []; const parts = [];
for (const sc of scenes) {
  const mp3 = path.join(audio, `${sc.id}.mp3`);
  const d = dur(mp3) + 0.6; // a little air after each scene
  const out = path.join(build, `scene_${sc.id}.mp4`);
  if (sc.visual.kind === 'slide') {
    run('ffmpeg', [...FF, '-loop', '1', '-framerate', '30', '-i', path.join(build, sc.visual.file), '-i', mp3, '-t', String(d), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-ar', '44100', '-shortest', out]);
  } else {
    // phone clip on the right of a dark green frame; the clip is sped up if it is longer than the narration, and its last frame is held if shorter
    const cd = dur(sc.clip);
    const speed = cd > d ? cd / d : 1;
    const filter = `[0:v]setpts=PTS/${speed.toFixed(4)},scale=-2:680,tpad=stop_mode=clone:stop_duration=${Math.max(0, d).toFixed(2)}[p];color=c=0x12372a:s=1280x720:r=30[bg];[bg][p]overlay=W-w-70:20:shortest=1,format=yuv420p[v]`;
    run('ffmpeg', [...FF, '-i', sc.clip, '-i', mp3, '-filter_complex', filter, '-map', '[v]', '-map', '1:a', '-t', String(d), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-ar', '44100', out]);
  }
  const cues = JSON.parse(readFileSync(path.join(audio, `${sc.id}.cues.json`), 'utf8'));
  for (const c of cues) (sc.visual.kind === 'slide' ? srt : srtPhone).push({ start: cursor + c.start, end: cursor + c.start + c.dur, text: c.text });
  cursor += d; parts.push(out);
  console.log('scene', sc.id, d.toFixed(1), 's');
}

// 5. join, captions
writeFileSync(path.join(build, 'list.txt'), parts.map((p) => `file '${p.split(String.fromCharCode(92)).join('/')}'`).join('\n'));
const toSrt = (list) => (list.length ? list : [{ start: 0, end: 0.1, text: ' ' }]).map((c, i) => `${i + 1}\n${fmt(c.start)} --> ${fmt(c.end)}\n${c.text}\n`).join('\n');
writeFileSync(path.join(build, 'captions.srt'), toSrt(srt));
writeFileSync(path.join(build, 'captions_phone.srt'), toSrt(srtPhone));
const joined = path.join(build, 'joined.mp4');
run('ffmpeg', [...FF, '-f', 'concat', '-safe', '0', '-i', path.join(build, 'list.txt'), '-c', 'copy', joined]);
const suffix = draft ? '_DRAFT' : '';
const final = path.join(root, `video/sortsure_demo${suffix}.mp4`);
const styleBottom = 'FontName=Segoe UI,FontSize=10,PrimaryColour=&H00FFFFFF,OutlineColour=&H00201010,BorderStyle=3,Outline=2,Shadow=0,MarginV=22,Alignment=2';
const styleLeft = 'FontName=Segoe UI,FontSize=15,PrimaryColour=&H00FFFFFF,OutlineColour=&H0037200F,BorderStyle=3,Outline=2,Shadow=0,MarginL=20,MarginR=150,Alignment=9';
run('ffmpeg', [...FF, '-i', joined, '-vf', `subtitles=video/build/captions.srt:force_style='${styleBottom}',subtitles=video/build/captions_phone.srt:force_style='${styleLeft}'`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'copy', final], { cwd: root });
// the same captions as a separate file for the video host
writeFileSync(path.join(root, `video/sortsure_demo${suffix}.en.srt`), toSrt([...srt, ...srtPhone].sort((a, b) => a.start - b.start)));
console.log(`total ${cursor.toFixed(1)} s -> ${path.relative(root, final)}${cursor > 180 ? '  (longer than 3 minutes: Arbiter allows 2 to 3)' : ''}`);
