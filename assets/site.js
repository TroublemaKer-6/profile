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

  window.Site = { root: root, reduce: reduce, hasIO: hasIO, all: all, onTheme: function (f) { themeListeners.push(f); } };
})();
