/* ---------- Air hockey toy ----------
   A puck crosses the table in 0.9 s. Tracking is lost from 0.4 s for the chosen time.
   Both defenders use the same controller and the same top speed. They differ only in
   what they know while the puck is hidden:
     no memory      nothing, so it holds its position
     linear memory  position and velocity from the last seen frames, moved forward
                    with a linear update (position += velocity * dt)                 */
(function () {
  'use strict';
  var S = window.Site, root = S.root, reduce = S.reduce, hasIO = S.hasIO, all = S.all;
  var wrap = document.getElementById('demo');
  if (!wrap) return;
  var cv = wrap.querySelector('canvas'), ctx = cv.getContext('2d');
  if (!ctx) return;

  var W = 680, H = 300;                 // drawing units
  var X_DEF = 56, R_MALLET = 13, R_PUCK = 7, X_HIT = X_DEF + R_MALLET + R_PUCK - 2;
  var FLIGHT = 0.9, LOST_AT = 0.4;      // seconds
  var V_MAX = 400, GAIN = 14, REACH = R_MALLET + R_PUCK;
  var STEP = 1 / 120;

  var policy = 'none', lost = 0.4;
  var playing = !reduce, oneShot = false, inView = !hasIO;
  var score = { none: [0, 0], memory: [0, 0] };
  var malletY = H / 2, shot = null, t = 0, phase = 'idle', after = 0;
  var est = null, vEst = 0, prevY = null, result = null;
  var scale = 1, acc = 0, lastTs = null, raf = 0, col = {};

  function readColors() {
    var s = getComputedStyle(root);
    ['fg', 'bg', 'muted', 'line'].forEach(function (k) { col[k] = s.getPropertyValue('--' + k).trim(); });
  }

  function newShot(from) {
    var sx = 640, sy = 34 + Math.random() * 232;
    if (from) {
      sx = Math.max(360, Math.min(650, from.x));
      sy = Math.max(30, Math.min(270, from.y));
    }
    // Aim at the other half of the goal, so the puck moves sideways while hidden.
    var ty = sy < H / 2 ? 150 + Math.random() * 66 : 84 + Math.random() * 66;
    shot = { sx: sx, sy: sy, ty: ty };
    t = 0; phase = 'fly'; after = 0; est = null; vEst = 0; prevY = null; result = null;
  }

  function hidden(time) { return time >= LOST_AT && time < LOST_AT + lost; }
  function puckY(time) { return shot.sy + (shot.ty - shot.sy) * time / FLIGHT; }
  function puckX(time) { return shot.sx + (X_HIT - shot.sx) * time / FLIGHT; }

  function step() {
    if (phase === 'fly') {
      var y = puckY(t), target = malletY;
      if (!hidden(t)) {
        if (prevY !== null) vEst = (y - prevY) / STEP;
        prevY = y; est = y; target = y;
      } else {
        prevY = null;
        if (policy === 'memory' && est !== null) { est += vEst * STEP; target = est; }
      }
      var v = Math.max(-V_MAX, Math.min(V_MAX, GAIN * (target - malletY)));
      malletY += v * STEP;
      t += STEP;
      if (t >= FLIGHT) {
        result = Math.abs(shot.ty - malletY) <= REACH ? 'save' : 'miss';
        score[policy][1] += 1;
        if (result === 'save') score[policy][0] += 1;
        phase = 'after'; after = 0;
        paintScore();
      }
    } else if (phase === 'after') {
      after += STEP;
      if (after >= 0.8) {
        oneShot = false;
        if (playing) newShot(); else phase = 'idle';
      }
    }
  }

  function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  function px(n) { return Math.max(n, n * 0.75 / scale); }   // keep lines visible on small screens

  function draw() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round'; ctx.setLineDash([]);
    var blind = phase === 'fly' && hidden(t);

    // Table. It goes grey while tracking is lost.
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(12, 12, W - 24, H - 24, 10); else ctx.rect(12, 12, W - 24, H - 24);
    if (blind) { ctx.globalAlpha = 0.16; ctx.fillStyle = col.muted; ctx.fill(); ctx.globalAlpha = 1; }
    ctx.strokeStyle = col.line; ctx.lineWidth = px(1.5); ctx.stroke();
    line(W / 2, 13, W / 2, H - 13);

    // Goal mouth on the left, and the line the defender moves on.
    ctx.strokeStyle = result === 'miss' ? col.muted : col.fg; ctx.lineWidth = px(3.5);
    line(12, 70, 12, 230);
    ctx.strokeStyle = col.line; ctx.lineWidth = px(1); ctx.setLineDash([3, 6]);
    line(X_DEF, 30, X_DEF, H - 30);
    ctx.setLineDash([]);

    if (shot && phase !== 'idle') {
      var tt = Math.min(t, FLIGHT), x = puckX(tt), y = puckY(tt), alpha = 1;
      var lostEnd = Math.min(tt, LOST_AT + lost);

      // Path so far: solid where the robot saw the puck, dashed where it did not.
      ctx.strokeStyle = col.muted; ctx.lineWidth = px(1);
      line(shot.sx, shot.sy, puckX(Math.min(tt, LOST_AT)), puckY(Math.min(tt, LOST_AT)));
      if (tt > LOST_AT && lost > 0) {
        ctx.setLineDash([2, 6]);
        line(puckX(LOST_AT), puckY(LOST_AT), puckX(lostEnd), puckY(lostEnd));
        ctx.setLineDash([]);
      }
      if (tt > LOST_AT + lost) line(puckX(lostEnd), puckY(lostEnd), x, y);

      if (phase === 'after') {
        var vx = (X_HIT - shot.sx) / FLIGHT, vy = (shot.ty - shot.sy) / FLIGHT;
        if (result === 'save') { x = X_HIT - vx * 0.45 * after; y = shot.ty + vy * 0.45 * after; }
        else { x = Math.max(4, X_HIT + vx * after); y = shot.ty + vy * Math.min(after, (4 - X_HIT) / vx); }
        alpha = Math.max(0, 1 - after / 0.7);
      }

      // Puck.
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(x, y, R_PUCK, 0, Math.PI * 2);
      if (blind) {
        ctx.strokeStyle = col.muted; ctx.lineWidth = px(1.5); ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
      } else { ctx.fillStyle = col.fg; ctx.fill(); }
      ctx.globalAlpha = 1;

      // Where the memory thinks the puck is.
      if (blind && policy === 'memory' && est !== null) {
        ctx.strokeStyle = col.fg; ctx.lineWidth = px(1.5);
        line(x - 4, est, x + 4, est); line(x, est - 4, x, est + 4);
      }
    }

    // Defender.
    ctx.beginPath(); ctx.arc(X_DEF, malletY, R_MALLET, 0, Math.PI * 2);
    ctx.fillStyle = phase === 'after' && result === 'save' ? col.fg : col.bg; ctx.fill();
    ctx.strokeStyle = col.fg; ctx.lineWidth = px(2.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(X_DEF, malletY, 3, 0, Math.PI * 2);
    ctx.fillStyle = phase === 'after' && result === 'save' ? col.bg : col.fg; ctx.fill();
  }

  function active() { return inView && (playing || oneShot); }
  function tick(ts) {
    raf = 0;
    if (lastTs === null) lastTs = ts;
    acc += Math.min(0.05, (ts - lastTs) / 1000); lastTs = ts;
    while (acc >= STEP) { step(); acc -= STEP; }
    draw();
    if (active()) raf = requestAnimationFrame(tick);
  }
  function kick() {
    if (raf || !active()) return;
    if (phase === 'idle') newShot();
    lastTs = null; acc = 0;
    raf = requestAnimationFrame(tick);
  }

  function fit() {
    var w = cv.getBoundingClientRect().width;
    if (!w) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * H / W * dpr);
    scale = cv.width / W;
    draw();
  }

  var scoreEls = {};
  all('[data-score]', wrap).forEach(function (el) { scoreEls[el.dataset.score] = el; });
  function paintScore() {
    Object.keys(scoreEls).forEach(function (k) {
      scoreEls[k].lastElementChild.textContent = score[k][0] + ' of ' + score[k][1];
      scoreEls[k].classList.toggle('on', k === policy);
    });
  }

  // Controls.
  var segs = all('.seg button', wrap), playBtn = document.getElementById('demo-play');
  var range = document.getElementById('demo-range'), ms = document.getElementById('demo-ms');
  segs.forEach(function (b) {
    b.addEventListener('click', function () {
      policy = b.dataset.policy;
      segs.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      paintScore();
      newShot(); oneShot = true; kick();
    });
  });
  range.addEventListener('input', function () {
    lost = +range.value / 1000;
    ms.textContent = range.value + ' ms';
    score = { none: [0, 0], memory: [0, 0] };
    paintScore();
    newShot(); oneShot = true; kick();
  });
  function paintPlay() { playBtn.textContent = playing ? 'Pause' : 'Play'; }
  playBtn.addEventListener('click', function () {
    playing = !playing; if (!playing) oneShot = false;
    paintPlay(); kick();
  });
  cv.addEventListener('pointerdown', function (e) {
    var r = cv.getBoundingClientRect();
    newShot({ x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H });
    oneShot = true; kick();
  });

  S.onTheme(function () { readColors(); draw(); });
  readColors(); paintPlay(); paintScore(); fit();
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(cv); else window.addEventListener('resize', fit);
  if (hasIO) {
    new IntersectionObserver(function (entries) {
      inView = entries[0].isIntersecting;
      kick();
    }, { threshold: 0.25 }).observe(cv);
  } else { kick(); }
})();
