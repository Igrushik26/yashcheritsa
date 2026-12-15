/* ===== Камера: счёт повторов по движениям (MediaPipe Pose, анализ на устройстве) =====
   Модуль только измеряет углы и считает повторы. Технику оценивает врач по видео.
   Пороги в градусах — черновик, подбираются на замерах команды. [УТВЕРДИТЬ ВРАЧАМ] */
/* Локальная копия @mediapipe/tasks-vision 0.10.14 — vendor/mediapipe (без внешних CDN).
   Требуется запуск по HTTP: ES-модули не загружаются со схемы file:// */
import { FilesetResolver, PoseLandmarker } from './vendor/mediapipe/vision_bundle.mjs';

const CFG = {
  minVisibility: 0.55,      // уверенность распознавания точки тела
  framingHoldMs: 1200,      // столько стоять «в рамке» до начала счёта
  lostAfterMs: 1500,        // столько можно пропасть из кадра до паузы счёта
  smoothing: 0.35,          // сглаживание угла
  calibrationReps: 3,       // первые повторы — калибровка под пациента
  calibrationFactor: 0.7,   // после калибровки засчитываем от 70% привычной амплитуды
  overshootFactor: 1.5,     // больше назначенного в 1,5 раза — «глубже не нужно»
  minAttemptMs: 400, maxAttemptMs: 20000, maxVideoSec: 120, hintShowMs: 3500,
  modelUrl: './vendor/mediapipe/pose_landmarker_lite.task',
  wasmUrl: './vendor/mediapipe/wasm',
};
/* Подсказки: A — технические (кадр, свет, потеря точек), B — двигательные (только утверждённые правила), C — поддерживающие (в основном скрипте). */
const HINTS = { low: 'Амплитуда меньше назначенной', fast: 'Не торопись', over: 'Достаточно — глубже назначенного не нужно' };
const HEV = { low: 'amplitude', fast: 'tempo', over: 'amplitude_over', comp: 'technique' };
/* Амплитуда приходит стабильным ID (small|medium|full). Русские подписи — только для совместимости со схемой v3. */
const AMP = { 'малая': 'small', 'средняя': 'medium', 'полная': 'full' };

// Правила распознавания по id упражнения из библиотеки (LIB)
const EX = {
  e1: { kind: 'extension', view: 'side',
    setup: ['Поставь телефон вертикально на уровне пояса, в 2–3 метрах от себя. Свет — спереди.', 'Встань к камере боком, чтобы в кадре были голова и стопы.'],
    neutralBelow: 3, startAbove: 5, minCount: 6, targets: { small: 8, medium: 14, full: 22 },
    useBaseline: true, overshootHint: true, minRepMs: 1500,
    comp: { limit: 25, hint: 'Держи колени почти прямыми' } },
  e3: { kind: 'sitstand', view: 'side',
    setup: ['Поставь стул боком к камере, телефон — в 2–3 метрах на уровне сиденья. Свет — спереди.', 'Сядь так, чтобы в кадре были голова, колени и стопы.', 'Повтор засчитывается, когда ты встал(а) и снова сел(а).'],
    neutralBelow: 25, startAbove: 35, minCount: 55, targets: { small: 55, medium: 62, full: 68 },
    useBaseline: false, overshootHint: false, minRepMs: 1500, comp: null },
  e5: { kind: 'abduction', view: 'front',
    setup: ['Поставь телефон вертикально на уровне пояса, в 2–3 метрах от себя. Свет — спереди.', 'Встань к камере лицом, опора — сбоку. В кадре должны быть голова и стопы.'],
    neutralBelow: 5, startAbove: 8, minCount: 10, targets: { small: 12, medium: 18, full: 25 },
    useBaseline: true, overshootHint: true, minRepMs: 1200,
    comp: { limit: 12, hint: 'Не наклоняй корпус в сторону' } },
};

// ---------- анализ позы ----------
const L = { nose: 0, lS: 11, rS: 12, lH: 23, rH: 24, lK: 25, rK: 26, lA: 27, rA: 28 };
const SIDE_L = { s: L.lS, h: L.lH, k: L.lK, a: L.lA }, SIDE_R = { s: L.rS, h: L.rH, k: L.rK, a: L.rA };
const SKELETON = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32],[27,29],[28,30]];
const deg = (r) => r * 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function angleAt(a, b, c) {
  const x1 = a.x - b.x, y1 = a.y - b.y, x2 = c.x - b.x, y2 = c.y - b.y, m = Math.hypot(x1, y1) * Math.hypot(x2, y2);
  return m ? deg(Math.acos(clamp((x1 * x2 + y1 * y2) / m, -1, 1))) : 180;
}
const visible = (p) => (p.visibility ?? 0) >= CFG.minVisibility && p.x > -0.02 && p.x < 1.02 && p.y > -0.02 && p.y < 1.02;
function framingMsg(lm, req) {
  const miss = req.filter((i) => !visible(lm[i]));
  if (!miss.length) return null;
  if (miss.some((i) => i === L.lA || i === L.rA)) return 'Не видно стоп — отойди дальше или наклони телефон ниже.';
  if (miss.some((i) => i === L.nose || i === L.lS || i === L.rS)) return 'Не видно головы и плеч — отойди дальше.';
  return 'Не видно ног целиком — отойди дальше.';
}
function pickSide(lm) {
  const avg = (s) => lm[s.s].visibility + lm[s.h].visibility + lm[s.k].visibility + lm[s.a].visibility;
  return avg(SIDE_L) >= avg(SIDE_R) ? SIDE_L : SIDE_R;
}
function createAnalyzer(ex) {
  let facing = 1;
  return (lm, w, h) => {
    const P = (i) => ({ x: lm[i].x * w, y: lm[i].y * h });
    const spread = Math.abs(P(L.lS).x - P(L.rS).x);
    if (ex.view === 'side') {
      const s = pickSide(lm), req = [s.s, s.h, s.k, s.a];
      if (ex.kind === 'extension') req.push(L.nose);
      let msg = framingMsg(lm, req);
      const S = P(s.s), H = P(s.h), K = P(s.k), A = P(s.a), torso = Math.hypot(S.x - H.x, S.y - H.y) || 1;
      if (!msg && spread > 0.45 * torso) msg = 'Повернись к камере боком.';
      if (ex.kind === 'extension') {
        const lean = deg(Math.atan2(S.x - H.x, H.y - S.y)), N = P(L.nose);
        if (Math.abs(lean) < 8 && Math.abs(N.x - S.x) > 0.02 * w) facing = Math.sign(N.x - S.x);
        return { ok: !msg, msg, metric: -lean * facing, comp: 180 - angleAt(H, K, A) };
      }
      return { ok: !msg, msg, metric: clamp(angleAt(H, K, A) - 90, 0, 100), comp: null };
    }
    let msg = framingMsg(lm, [L.lS, L.rS, L.lH, L.rH, L.lK, L.rK, L.lA, L.rA]);
    const lH = P(L.lH), rH = P(L.rH), lA = P(L.lA), rA = P(L.rA), lS = P(L.lS), rS = P(L.rS);
    const mS = { x: (lS.x + rS.x) / 2, y: (lS.y + rS.y) / 2 }, mH = { x: (lH.x + rH.x) / 2, y: (lH.y + rH.y) / 2 };
    if (!msg && spread < 0.3 * (Math.hypot(mS.x - mH.x, mS.y - mH.y) || 1)) msg = 'Повернись к камере лицом.';
    const out = Math.sign(lH.x - rH.x) || 1;
    const aL = deg(Math.atan2((lA.x - lH.x) * out, lA.y - lH.y)), aR = deg(Math.atan2((rA.x - rH.x) * -out, rA.y - rH.y));
    return { ok: !msg, msg, metric: Math.max(aL, aR), comp: Math.abs(deg(Math.atan2(mS.x - mH.x, mH.y - mS.y))) };
  };
}

// ---------- счёт повторов ----------
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
class RepCounter {
  constructor(ex, target) { Object.assign(this, { ex, target, phase: 'waitRest', count: 0, failures: 0, calib: [], cur: null }); }
  threshold() {
    if (this.calib.length < CFG.calibrationReps) return this.ex.minCount;
    return Math.max(this.ex.minCount, Math.min(this.target, median(this.calib)) * CFG.calibrationFactor);
  }
  pause() { this.phase = 'waitRest'; this.cur = null; }
  update(m, comp, t) {
    const ex = this.ex;
    if (this.phase === 'waitRest') { if (m < ex.neutralBelow) this.phase = 'rest'; return null; }
    if (this.phase === 'rest') { if (m > ex.startAbove) { this.phase = 'moving'; this.cur = { start: t, peak: m, comp: comp ?? 0 }; } return null; }
    const c = this.cur;
    c.peak = Math.max(c.peak, m);
    if (comp != null) c.comp = Math.max(c.comp, comp);
    if (t - c.start > CFG.maxAttemptMs) { this.pause(); return null; }
    if (m >= ex.neutralBelow) return null;
    this.phase = 'rest'; this.cur = null;
    const dur = t - c.start;
    if (dur < CFG.minAttemptMs) return null;
    const thr = this.threshold(), hints = [], compensated = ex.comp && c.comp > ex.comp.limit;
    if (c.peak >= thr) {
      this.count++;
      if (this.calib.length < CFG.calibrationReps) this.calib.push(c.peak);
      if (dur < ex.minRepMs) hints.push({ key: 'fast', text: HINTS.fast });
      if (compensated) hints.push({ key: 'comp', text: ex.comp.hint });
      if (ex.overshootHint && c.peak > this.target * CFG.overshootFactor) hints.push({ key: 'over', text: HINTS.over });
      return { type: 'rep', hints };
    }
    this.failures++;
    hints.push({ key: 'low', text: HINTS.low });
    if (compensated) hints.push({ key: 'comp', text: ex.comp.hint });
    return { type: 'fail', hints };
  }
}

// ---------- модель ----------
let lmPromise = null;
function getLandmarker() {
  if (!lmPromise) {
    lmPromise = (async () => {
      const files = await FilesetResolver.forVisionTasks(CFG.wasmUrl);
      const opt = (delegate) => ({ baseOptions: { modelAssetPath: CFG.modelUrl, delegate }, runningMode: 'VIDEO', numPoses: 1 });
      try { return await PoseLandmarker.createFromOptions(files, opt('GPU')); }
      catch { return await PoseLandmarker.createFromOptions(files, opt('CPU')); }
    })();
    lmPromise.catch(() => { lmPromise = null; });
  }
  return lmPromise;
}

// ---------- экран камеры (один элемент, переносится между перерисовками) ----------
const stage = document.createElement('div');
stage.className = 'aistage';
stage.innerHTML = '<video playsinline muted autoplay></video><canvas></canvas><span class="rec" hidden>● запись</span><div class="aicnt"><span>0</span><small>из 0</small></div><div class="aihint" hidden></div><div class="aimsg"></div>';
const video = stage.querySelector('video'), canvas = stage.querySelector('canvas');
const elMsg = stage.querySelector('.aimsg'), elHint = stage.querySelector('.aihint'), elRec = stage.querySelector('.rec');
const elCnt = stage.querySelector('.aicnt span'), elDose = stage.querySelector('.aicnt small');
let hintTimer = 0;
const msg = (t, ok = false) => { elMsg.textContent = t; elMsg.classList.toggle('ok', ok); };
const hint = (t) => { elHint.textContent = t; elHint.hidden = false; clearTimeout(hintTimer); hintTimer = setTimeout(() => { elHint.hidden = true; }, CFG.hintShowMs); };
/* голос — через общий слой основного скрипта (window.vSay): выключается, не накладывается, с паузами */
const say = (ev, o) => { try { window.vSay && window.vSay(ev, o || {}); } catch {} };
function draw(lm, ok) {
  const w = video.videoWidth, h = video.videoHeight;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  if (!lm) return;
  g.strokeStyle = g.fillStyle = ok ? '#3FBF6F' : '#FFC23D';
  g.lineWidth = Math.max(3, w / 200);
  for (const [a, b] of SKELETON) {
    if ((lm[a].visibility ?? 0) < 0.5 || (lm[b].visibility ?? 0) < 0.5) continue;
    g.beginPath(); g.moveTo(lm[a].x * w, lm[a].y * h); g.lineTo(lm[b].x * w, lm[b].y * h); g.stroke();
  }
  for (let i = 11; i < lm.length; i++) {
    if ((lm[i].visibility ?? 0) < 0.5) continue;
    g.beginPath(); g.arc(lm[i].x * w, lm[i].y * h, Math.max(4, w / 150), 0, Math.PI * 2); g.fill();
  }
}

let cur = null; // текущее выполнение

function startRec(run) {
  if (!window.MediaRecorder || !run.stream || run.rec) return;
  try {
    const mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    const rec = new MediaRecorder(run.stream, mime ? { mimeType: mime, videoBitsPerSecond: 1500000 } : undefined);
    rec.ondataavailable = (e) => { if (e.data?.size) run.chunks.push(e.data); };
    rec.start(1000);
    run.rec = rec;
    elRec.hidden = false;
    run.recTimer = setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); elRec.hidden = true; }, CFG.maxVideoSec * 1000);
  } catch { /* запись недоступна */ }
}

function onFrame(run, lm, now) {
  const a = lm ? run.analyze(lm, video.videoWidth, video.videoHeight) : null;
  const ok = !!a?.ok;
  draw(lm, ok);
  stage.classList.toggle('ok', ok);
  stage.classList.toggle('bad', !ok);
  const lostMsg = a?.msg || 'Не вижу тебя. Встань так, чтобы были видны голова и стопы.';

  if (run.phase === 'framing') {
    if (!ok) { run.since = null; run.base = []; msg(lostMsg); return; }
    run.since ??= now;
    run.base.push(a.metric);
    msg('Отлично, стой так…', true);
    if (now - run.since >= CFG.framingHoldMs) {
      if (run.ex.useBaseline) run.baseline = median(run.base);
      run.phase = 'counting';
      run.lastSeen = now;
      startRec(run);
      msg('Можно начинать', true);
      say('cam_ready');
    }
    return;
  }
  if (ok) {
    run.lastSeen = now;
    if (run.phase === 'lost') { run.phase = 'counting'; msg('Продолжаем', true); }
  } else if (run.phase === 'counting' && now - run.lastSeen > CFG.lostAfterMs) {
    run.phase = 'lost'; run.counter.pause(); run.ema = null; /* оценка остановлена, вывод о движении не делаем */
    run.o.onLost?.(); say('lost');
  }
  if (run.phase === 'lost') msg(lostMsg + ' Счёт на паузе — поправь камеру или положение.');
  if (run.phase !== 'counting' || !ok) return;

  const raw = a.metric - run.baseline;
  run.ema = run.ema == null ? raw : run.ema + (1 - CFG.smoothing) * (raw - run.ema);
  const ev = run.counter.update(run.ema, a.comp, now);
  if (!ev) return;
  const c = run.counter;
  if (ev.type === 'rep') {
    elCnt.textContent = c.count;
    msg(`Повтор ${c.count} засчитан`, true);
    say('count', { text: String(c.count) });
    if (ev.hints.length) { hint(ev.hints.map((h) => h.text).join(' · ')); say(HEV[ev.hints[0].key], { text: ev.hints[0].text }); }
    run.o.onRep?.(c.count, ev.hints);
  } else {
    hint(ev.hints.map((h) => h.text).join(' · '));
    say(HEV[ev.hints[0].key], { text: ev.hints[0].text });
    run.o.onFail?.(c.failures, ev.hints);
  }
}

window.Cam = {
  supports: (id) => !!EX[id],
  setup: (id) => EX[id]?.setup || [],
  preload: () => { getLandmarker().catch(() => {}); },
  mount(slot) {
    if (stage.parentNode !== slot) slot.appendChild(stage);
    if (video.srcObject && video.paused) video.play().catch(() => {});
  },
  async start(o) {
    if (cur) this.stop().then((u) => window.releaseVideo(u));
    const ex = EX[o.id];
    const counter = new RepCounter(ex, ex.targets[o.amplitude] ?? ex.targets[AMP[o.amplitude]] ?? ex.targets.medium);
    counter.count = o.count || 0;
    counter.failures = o.failures || 0;
    const run = cur = { o, ex, counter, analyze: createAnalyzer(ex), phase: 'loading', since: null, base: [], baseline: 0,
      ema: null, lastSeen: 0, lastVT: -1, raf: 0, stream: null, rec: null, chunks: [], wake: null, done: false };
    elCnt.textContent = counter.count;
    elDose.textContent = 'из ' + o.dose;
    elHint.hidden = true; elRec.hidden = true;
    stage.className = 'aistage mirror';
    msg('Включаем камеру…');
    const fail = (t) => { if (cur !== run) return; msg(t); o.onError?.(); };

    try { run.wake = await navigator.wakeLock?.request('screen'); } catch {}
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return fail('Камера доступна только по защищённому адресу (https).');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (cur !== run) { stream.getTracks().forEach((t) => t.stop()); return; }
      run.stream = stream;
      video.srcObject = stream;
      await video.play().catch(() => {});
    } catch (e) {
      return fail(e?.name === 'NotAllowedError' ? 'Нет доступа к камере. Разреши камеру в настройках браузера.' : 'Не удалось включить камеру.');
    }
    msg('Загружаем распознавание… В первый раз это до 20 секунд.');
    let lm;
    try { lm = await getLandmarker(); } catch {
      startRec(run);
      return fail('Не удалось загрузить распознавание. Отмечай повторы кнопками ниже.');
    }
    if (cur !== run) return;
    run.phase = 'framing';
    msg('Встань в рамку');
    say('cam_frame');
    const loop = (now) => {
      if (run.done) return;
      if (video.readyState >= 2 && video.currentTime !== run.lastVT) {
        run.lastVT = video.currentTime;
        let res = null;
        try { res = lm.detectForVideo(video, now); } catch {}
        onFrame(run, res?.landmarks?.[0], now);
      }
      if (!run.done) run.raf = requestAnimationFrame(loop);
    };
    run.raf = requestAnimationFrame(loop);
  },
  // Останавливает камеру; возвращает ссылку на записанное видео (или null)
  async stop() {
    const run = cur;
    if (!run) return null;
    cur = null;
    run.done = true;
    cancelAnimationFrame(run.raf);
    clearTimeout(run.recTimer);
    elRec.hidden = true;
    if (run.rec && run.rec.state !== 'inactive') await new Promise((r) => { run.rec.onstop = r; run.rec.stop(); });
    run.stream?.getTracks().forEach((t) => t.stop());
    if (video.srcObject === run.stream) video.srcObject = null;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    try { await run.wake?.release(); } catch {}
    const url = run.chunks.length ? URL.createObjectURL(new Blob(run.chunks, { type: run.rec?.mimeType || 'video/webm' })) : null;
    run.chunks = [];
    return url;
  },
};
