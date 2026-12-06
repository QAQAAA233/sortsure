// Puts the demo video together: per scene, a still slide or a recorded phone clip, the synthetic narration,
// and burned-in English captions. Scenes come from video/scenes.json.
//   node video/build.mjs [--no-tts]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const build = path.join(root, 'video/build'); const audio = path.join(build, 'audio'); mkdirSync(audio, { recursive: true });
const scenes = JSON.parse(readFileSync(path.join(root, 'video/scenes.json'), 'utf8'));
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 26, ...opts });
const dur = (f) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim());

if (!process.argv.includes('--no-tts')) {
  const narr = path.join(build, 'narration.json');
  writeFileSync(narr, JSON.stringify(scenes.map((s) => ({ id: s.id, text: s.narration }))));
  console.log(run('py', ['-3', path.join(root, 'video/tts.py'), narr, audio]));
}

const FF = ['-y', '-hide_banner', '-loglevel', 'error', '-threads', '1'];
const fmt = (t) => { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0').replace('.', ',')}`; };
let cursor = 0; const srt = []; const srtPhone = []; const parts = [];
for (const [i, sc] of scenes.entries()) {
  const mp3 = path.join(audio, `${sc.id}.mp3`);
  const d = dur(mp3) + 0.6; // a little air after each scene
  const out = path.join(build, `scene_${sc.id}.mp4`);
  if (sc.visual.kind === 'slide') {
    run('ffmpeg', [...FF, '-loop', '1', '-framerate', '30', '-i', path.join(build, sc.visual.file), '-i', mp3, '-t', String(d), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-ar', '44100', '-shortest', out]);
  } else {
    // phone clip: fit into the right-hand 700px column on a dark green frame; hold the last frame if the narration is longer
    const clip = path.join(build, sc.visual.file);
    const cd = dur(clip);
    const speed = cd > d ? cd / d : 1; // never longer than the narration: speed up waits a little
    const filter = `[0:v]setpts=PTS/${speed.toFixed(4)},scale=-2:680,tpad=stop_mode=clone:stop_duration=${Math.max(0, d).toFixed(2)}[p];color=c=0x12372a:s=1280x720:r=30[bg];[bg][p]overlay=W-w-70:20:shortest=1,format=yuv420p[v]`;
    run('ffmpeg', [...FF, '-i', clip, '-i', mp3, '-filter_complex', filter, '-map', '[v]', '-map', '1:a', '-t', String(d), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-ar', '44100', out]);
  }
  const cues = JSON.parse(readFileSync(path.join(audio, `${sc.id}.cues.json`), 'utf8'));
  for (const c of cues) { (sc.visual.kind === 'slide' ? srt : srtPhone).push({ start: cursor + c.start, end: cursor + c.start + c.dur, text: c.text }); }
  cursor += d; parts.push(out);
  console.log('scene', sc.id, d.toFixed(1), 's');
}
writeFileSync(path.join(build, 'list.txt'), parts.map((p) => `file '${p.split(String.fromCharCode(92)).join('/')}'`).join('\n'));
const toSrt = (list) => (list.length ? list : [{ start: 0, end: 0.1, text: ' ' }]).map((c, i) => `${i + 1}\n${fmt(c.start)} --> ${fmt(c.end)}\n${c.text}\n`).join('\n');
writeFileSync(path.join(build, 'captions.srt'), toSrt(srt));
writeFileSync(path.join(build, 'captions_phone.srt'), toSrt(srtPhone));
const joined = path.join(build, 'joined.mp4');
run('ffmpeg', [...FF, '-f', 'concat', '-safe', '0', '-i', path.join(build, 'list.txt'), '-c', 'copy', joined]);
const final = path.join(root, 'video/sortsure_demo.mp4');
const styleBottom = 'FontName=Segoe UI,FontSize=10,PrimaryColour=&H00FFFFFF,OutlineColour=&H00201010,BorderStyle=3,Outline=2,Shadow=0,MarginV=22,Alignment=2';
const styleLeft = 'FontName=Segoe UI,FontSize=15,PrimaryColour=&H00FFFFFF,OutlineColour=&H0037200F,BorderStyle=3,Outline=2,Shadow=0,MarginL=20,MarginR=150,Alignment=9';
run('ffmpeg', [...FF, '-i', joined, '-vf', `subtitles=video/build/captions.srt:force_style='${styleBottom}',subtitles=video/build/captions_phone.srt:force_style='${styleLeft}'`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'copy', final], { cwd: root });
console.log('total', cursor.toFixed(1), 's ->', final);
