import { Scene } from './scene.js';
import { Music } from './music.js';
import { Mic } from './mic.js';
import { readParams, shareUrl, MAX_CANDLES } from './params.js';

const $ = (id) => document.getElementById(id);
const opts = readParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = $('stage');
const music = new Music();
let scene, mic = null;
let state = 'light';   // light → ready → calib → blow → out → party
let since = 0;         // 進入目前狀態多久（秒）
let holding = false;   // 長按吹氣
let holdMode = false;
let heardFor = 0;
let touched = false;

const who = opts.name ? `${opts.name}的` : '';
document.title = `${who}生日蛋糕`;

function say(text) { if ($('msg').textContent !== text) $('msg').textContent = text; }
function buttons(main, alt) {
  for (const [el, b] of [[$('main'), main], [$('alt'), alt]]) {
    el.hidden = !b;
    if (b) { el.textContent = b[0]; el.onclick = b[1]; }
  }
}

function go(next) {
  state = next;
  since = 0;
  document.body.dataset.state = next;
  if (next === 'light') {
    say(`拖著火柴，點亮${who}蠟燭`);
    buttons(null, ['幫我全部點亮', lightAll]);
  } else if (next === 'ready') {
    scene.match = null;
    say('閉上眼睛，許個願');
    buttons(['許好了，我要吹蠟燭', startBlow], null);
  } else if (next === 'calib') {
    say('先安靜一秒，聽聽周圍的聲音…');
    buttons(null, null);
  } else if (next === 'blow') {
    say(holdMode ? '按住畫面，用力吹！' : '靠近手機下方的麥克風，吹！');
    buttons(null, holdMode ? null : ['改用長按吹氣', useHold]);
  } else if (next === 'out') {
    closeMic();
    say('呼～');
    buttons(null, null);
  } else if (next === 'party') {
    music.session('playback');
    music.unlock();
    music.play('party');
    scene.celebrate();
    say(opts.name ? `${opts.name}，生日快樂！` : '生日快樂！');
    buttons(['再吹一次', restart], ['做一個送人', openShare]);
  }
}

function newScene() {
  scene = new Scene(canvas, { ...opts, reduced });
}

function restart() {
  closeMic();
  newScene();
  touched = true;
  startBox();
  go('light');
}

// ── 點蠟燭 ──

function startBox() {
  music.session('playback');
  music.unlock();
  if (music.mode !== 'box') music.play('box');
}

function onLit(ks) {
  ks.forEach((k) => music.chime(k.i));
  if (scene.litCount === scene.count && state === 'light') {
    state = 'lit'; // 等最後一朵火長好再換畫面
    setTimeout(() => state === 'lit' && go('ready'), 700);
  }
}

function lightAll() {
  startBox();
  touched = true;
  scene.match = null;
  $('alt').hidden = true;
  const run = scene;
  scene.candles.filter((k) => !k.lit).forEach((k, i) => setTimeout(() => {
    if (run !== scene || k.lit) return;
    run.light(k);
    onLit([k]);
  }, i * 130));
}

function point(e) {
  const b = canvas.getBoundingClientRect();
  return scene.toGrid(e.clientX - b.left, e.clientY - b.top);
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (state === 'light') { touched = true; startBox(); drag(e); }
  if (state === 'blow' && holdMode) holding = true;
});
canvas.addEventListener('pointermove', (e) => {
  if (state === 'light' && e.buttons) drag(e);
});
for (const t of ['pointerup', 'pointercancel']) {
  canvas.addEventListener(t, () => {
    holding = false;
    // 觸控要到放開手指才算使用者手勢，這時再解鎖一次聲音
    if (state === 'light' || state === 'lit') startBox();
  });
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function drag(e) {
  const { c, r } = point(e);
  onLit(scene.strike(c, r));
}

// ── 吹蠟燭 ──

async function startBlow() {
  if (state !== 'ready') return;
  music.stop(0.4);
  if (holdMode) return go('blow');
  if (!Mic.supported) return useHold('這個瀏覽器不能用麥克風');
  state = 'asking';
  buttons(null, null);
  say('請允許使用麥克風（只用來偵測吹氣，不會錄音）');
  music.session('play-and-record');
  const m = new Mic();
  try {
    await m.open();
    mic = m;
    go('calib');
  } catch {
    useHold('沒有麥克風權限');
  }
}

function useHold(why) {
  closeMic();
  holdMode = true;
  go('blow');
  if (typeof why === 'string') say(`${why}，改成按住畫面來吹！`);
}

function closeMic() {
  mic?.close();
  mic = null;
  holding = false;
}

function meter(v) {
  const n = 18, k = Math.round(v * n);
  $('meter').textContent = `[${'#'.repeat(k)}${'.'.repeat(n - k)}]`;
}

// ── 主迴圈 ──

function step(dt) {
  since += dt;
  if (state === 'light' && !touched) {
    // 還沒碰畫面時，火柴自己晃一晃當提示
    const k = scene.candles.reduce((a, b) => (b.col > a.col ? b : a));
    const s = reduced ? 0 : Math.sin(scene.time * 1.8);
    scene.match = { c: k.col + 8 + s * 2, r: k.row - 5 - s * 1.5 };
  }
  // 校正前 0.4 秒略過：音樂還在淡出，麥克風也剛啟動
  if (state === 'calib') {
    if (since > 0.4) mic.calibrate();
    if (since > 1.4) { mic.finishCalibration(); go('blow'); }
  }
  scene.blow = 0;
  if (state === 'blow') {
    if (holdMode) {
      scene.blow = holding ? 0.8 : 0;
    } else {
      const r = mic.listen(dt);
      scene.blow = r.strength;
      heardFor = r.heard ? heardFor + dt : 0;
      if (r.strength > 0.1) say('用力吹，別停！');
      else if (heardFor > 0.6) say('聽到聲音了，但不像吹氣');
      else if (since > 10 && scene.litCount === scene.count) say('吹不熄？再靠近一點，或改用長按');
    }
    meter(scene.blow);
  }
  scene.update(dt);
  if (state === 'blow' && scene.litCount === 0) go('out');
  if (state === 'out' && since > 1.8) go('party');
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - last < 31) return; // 約 30 fps，省電
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  step(dt);
  scene.draw();
}

// ── 分享 ──

function openShare() {
  $('f-name').value = opts.name;
  $('f-candles').value = opts.candles;
  $('f-count').textContent = opts.candles;
  $('copied').textContent = '';
  $('share').showModal();
}
const formUrl = () => shareUrl(location.href, { name: $('f-name').value, candles: $('f-candles').value });
$('f-candles').max = MAX_CANDLES;
$('f-candles').oninput = (e) => { $('f-count').textContent = e.target.value; };
$('gift').onclick = openShare;
$('f-close').onclick = () => $('share').close();
$('f-preview').onclick = () => { location.href = formUrl(); };
$('f-share').onclick = async () => {
  const url = formUrl();
  try {
    if (navigator.share) return await navigator.share({ title: '送你一個生日蛋糕', url });
    await navigator.clipboard.writeText(url);
    $('copied').textContent = '連結已複製';
  } catch (e) {
    if (e.name !== 'AbortError') $('copied').textContent = url;
  }
};

$('mute').onclick = () => {
  music.setMuted(!music.muted);
  $('mute').textContent = music.muted ? '音樂：關' : '音樂：開';
  $('mute').setAttribute('aria-pressed', String(!music.muted));
};

document.addEventListener('visibilitychange', () => {
  const f = document.hidden ? 'suspend' : 'resume';
  for (const c of [music.ctx, mic?.ctx]) if (c && c.state !== 'closed') c[f]();
});
new ResizeObserver(() => scene.resize()).observe(canvas);

newScene();
go('light');
requestAnimationFrame(frame);
