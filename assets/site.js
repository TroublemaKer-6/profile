(function () {
  'use strict';
  var root = document.documentElement;
  var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;
  function all(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }

  /* ---------- Light / dark switch ---------- */
  var themeBtn = document.getElementById('theme');
  var themeListeners = [];
  function theme() { return root.dataset.theme || (darkQuery.matches ? 'dark' : 'light'); }
  function paintTheme() {
    var next = theme() === 'dark' ? 'Light' : 'Dark';
    themeBtn.textContent = next;
    themeBtn.setAttribute('aria-label', 'Switch to ' + next.toLowerCase() + ' theme');
    themeListeners.forEach(function (f) { f(); });
  }
  themeBtn.addEventListener('click', function () {
    var next = theme() === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
    paintTheme();
  });
  if (darkQuery.addEventListener) darkQuery.addEventListener('change', paintTheme);
  paintTheme();

  /* ---------- Project filter ---------- */
  var chips = all('.filters .pill');
  var projects = all('#projects article');
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      var f = chip.dataset.filter;
      chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
      projects.forEach(function (a) {
        var show = f === 'all' || a.dataset.topics.split(' ').indexOf(f) >= 0;
        a.hidden = !show;
        if (show) a.classList.add('in');
      });
    });
  });

  /* ---------- Scroll reveal, section highlight, number count-up ---------- */
  var reveals = all('.reveal');
  if (reduce || !hasIO) {
    reveals.forEach(function (el) { el.classList.add('in'); });
  } else {
    root.classList.add('js');
    var revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -6% 0px' });
    reveals.forEach(function (el) { revealIO.observe(el); });
  }

  if (hasIO) {
    var spyLinks = {};
    all('.top a[data-spy]').forEach(function (a) { spyLinks[a.dataset.spy] = a; });
    var spyIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var a = spyLinks[e.target.id];
        if (a) a.setAttribute('aria-current', String(e.isIntersecting));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(spyLinks).forEach(function (id) {
      var s = document.getElementById(id);
      if (s) spyIO.observe(s);
    });
  }

  function countUp(el) {
    var end = parseFloat(el.dataset.count), dec = +el.dataset.dec || 0, suffix = el.dataset.suffix || '', t0 = null;
    function frame(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / 900), eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (end * eased).toFixed(dec) + suffix;
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  if (hasIO && !reduce) {
    var countIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { countUp(e.target); countIO.unobserve(e.target); }
      });
    }, { threshold: 0.6 });
    all('[data-count]').forEach(function (el) { countIO.observe(el); });
  }

  // 3D replay: the picture is a link to the full page; with scripts on, a click plays it in place instead.
  all('.replay-start[data-embed]').forEach(function (link) {
    link.addEventListener('click', function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      ev.preventDefault();
      var frame = document.createElement('iframe');
      frame.src = link.getAttribute('data-embed');
      frame.title = 'Goalkeeper 3D replay';
      frame.setAttribute('allow', 'fullscreen');
      link.parentNode.replaceChild(frame, link);
      frame.focus();
    });
  });

  /* ---------- Hero fan: click to switch it on or off, drag or flick the blades to spin them ---------- */
  var fan = document.getElementById('fan');
  if (fan) {
    var blades = fan.querySelector('.blades');
    var MOTOR = 520, TOP = 2600;            // degrees per second: running speed, and the fastest a flick can go
    var angle = 0, omega = 0, on = false, held = null, fanFrame = null, lastTs = 0;
    var pointerAngle = function (ev) {
      var box = fan.querySelector('svg').getBoundingClientRect();   // the hub sits at 50%, 42.5% of the drawing
      return Math.atan2(ev.clientY - (box.top + box.height * 0.425), ev.clientX - (box.left + box.width * 0.5)) * 180 / Math.PI;
    };
    var paintFan = function () {
      blades.style.transform = 'rotate(' + angle.toFixed(1) + 'deg)';
      fan.style.setProperty('--breeze', Math.min(1, Math.abs(omega) / MOTOR).toFixed(2));
    };
    var runFan = function (ts) {
      var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
      lastTs = ts;
      if (!held) {
        if (on) omega += (MOTOR - omega) * (1 - Math.exp(-dt * 1.6));   // the motor pulls it back to running speed
        else omega *= Math.exp(-dt * 1.2);                              // switched off: it coasts to a stop
        angle = (angle + omega * dt) % 360;
      }
      paintFan();
      var idle = !held && !on && Math.abs(omega) < 2;
      if (idle) omega = 0;
      fanFrame = idle ? null : requestAnimationFrame(runFan);
    };
    var wakeFan = function () { if (!fanFrame) { lastTs = performance.now(); fanFrame = requestAnimationFrame(runFan); } };
    var setFan = function (next) { on = next; fan.setAttribute('aria-pressed', String(on)); wakeFan(); };

    fan.addEventListener('pointerdown', function (ev) {
      if (ev.button) return;
      held = { last: pointerAngle(ev), t: performance.now(), moved: 0 };
      fan.classList.add('held');
      if (fan.setPointerCapture) fan.setPointerCapture(ev.pointerId);
      wakeFan();
    });
    fan.addEventListener('pointermove', function (ev) {
      if (!held) return;
      var now = performance.now(), a = pointerAngle(ev);
      var step = ((a - held.last + 540) % 360) - 180;                    // shortest way round
      var dt = Math.max(0.008, (now - held.t) / 1000);
      held.moved += Math.abs(step);
      if (held.moved > 6) {                                              // a real drag: the blades follow the pointer
        angle = (angle + step) % 360;
        omega = Math.max(-TOP, Math.min(TOP, 0.6 * omega + 0.4 * (step / dt)));
      }
      held.last = a; held.t = now;
    });
    var release = function () {
      if (!held) return;
      var dragged = held.moved > 6;
      if (dragged && performance.now() - held.t > 120) omega = 0;        // held still before letting go: no flick
      held = null;
      fan.classList.remove('held');
      fan.dataset.dragged = dragged ? '1' : '';
      wakeFan();
    };
    fan.addEventListener('pointerup', release);
    fan.addEventListener('pointercancel', release);
    fan.addEventListener('click', function () {
      if (fan.dataset.dragged) { fan.dataset.dragged = ''; return; }     // the click that ends a drag does not toggle
      setFan(!on);
    });
    if (!reduce) setFan(true);   // with reduced motion it stays off until someone uses it
  }

  /* ---------- Gliding between sections, and the hero drifting away on scroll ---------- */
  if (!reduce) {
    root.classList.add('glide');
    var gliding = null;
    var stopGlide = function () { if (gliding) { cancelAnimationFrame(gliding); gliding = null; } };
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (type) { window.addEventListener(type, stopGlide, { passive: true }); });
    var glideTo = function (target) {
      var from = window.scrollY;
      var margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      var limit = document.documentElement.scrollHeight - window.innerHeight;
      var to = Math.max(0, Math.min(limit, target.getBoundingClientRect().top + from - margin));
      var time = Math.max(700, Math.min(1300, Math.abs(to - from) * 1.1)), t0 = null;
      stopGlide();
      var frame = function (ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, (ts - t0) / time);
        var eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        window.scrollTo(0, from + (to - from) * eased);
        if (p < 1) { gliding = requestAnimationFrame(frame); return; }
        gliding = null;
        if (target.tagName === 'SECTION') {
          target.classList.remove('arrive');
          void target.offsetWidth;            // restart the animation if it is already there
          target.classList.add('arrive');
        }
      };
      gliding = requestAnimationFrame(frame);
    };
    all('a[href^="#"]').forEach(function (link) {
      link.addEventListener('click', function (ev) {
        var id = link.getAttribute('href').slice(1);
        var target = id === 'top' ? document.body : document.getElementById(id);
        if (!target || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
        ev.preventDefault();
        glideTo(target);
        if (history.replaceState) history.replaceState(null, '', id === 'top' ? location.pathname : '#' + id);
      });
    });

    var hero = document.querySelector('.hero');
    if (hero) {
      var heroTick = false;
      var paintHero = function () {
        heroTick = false;
        var p = Math.max(0, Math.min(1, window.scrollY / (hero.offsetHeight * 0.75)));
        hero.style.setProperty('--p', p.toFixed(3));
      };
      window.addEventListener('scroll', function () { if (!heroTick) { heroTick = true; requestAnimationFrame(paintHero); } }, { passive: true });
      paintHero();
    }
  }

  window.Site = { root: root, reduce: reduce, hasIO: hasIO, all: all, onTheme: function (f) { themeListeners.push(f); } };
})();
