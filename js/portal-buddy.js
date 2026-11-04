/*
 * TREV AI study buddy: a real 3D character (js/buddy-3d.js) that lives in the corner of the
 * Teens dashboard. It floats, follows the page as the student scrolls, turns
 * toward the mouse or finger, and talks in a speech bubble about the next
 * class, tasks to upload and AI tips. Tap it for the next message.
 *
 * portal.js calls:
 *   TrevBuddy.show({ avatar: 'girl'|'boy', firstName, assignments, submissions, onNavigate })
 *   TrevBuddy.setView('home'|'sessions'|'assignments'|'prompts'|'more')
 *   TrevBuddy.hide()
 */
(() => {
  'use strict';

  const BUDDIES = {
    girl: { name: 'Amara', img: 'assets/images/teens-char-girl.png', clips: { idle: 'assets/buddy/girl-idle.mp4', wave: 'assets/buddy/girl-wave.mp4' } },
    boy: { name: 'Tobi', img: 'assets/images/teens-char-boy.png', clips: { idle: 'assets/buddy/boy-idle.mp4', wave: 'assets/buddy/boy-wave.mp4' } }
  };
  // Clips are realistic 720x1280 green-screen videos made in Google Flow. We draw the
  // part with the character onto a canvas and remove the green as we go.
  // top: empty green above the head to skip; side: thin border to trim on each side.
  const CROP = { girl: { top: 0.13, side: 0.015 }, boy: { top: 0.2, side: 0.015 } };
  const CANVAS_W = 300;
  const canvasHeight = (avatar) => Math.round(CANVAS_W * (1280 * (1 - CROP[avatar].top)) / (720 * (1 - 2 * CROP[avatar].side)));
  // Teens Scholarship classes (WAT). Each runs 90 minutes.
  const CLASSES = [
    { n: 1, title: 'Meet AI Safely', at: '2026-11-14T16:00:00+01:00', day: 'Saturday 14 Nov' },
    { n: 2, title: 'AI as Your Study Buddy', at: '2026-11-15T16:00:00+01:00', day: 'Sunday 15 Nov' },
    { n: 3, title: 'Create with AI', at: '2026-11-21T16:00:00+01:00', day: 'Saturday 21 Nov' },
    { n: 4, title: 'Research & Showcase', at: '2026-11-22T16:00:00+01:00', day: 'Sunday 22 Nov' }
  ];
  const TIPS = [
    'Tip: give AI a role, a task, some context and a format. That is the 4-part prompt!',
    'Tip: ask “Which parts of your answer are you not sure about?” and then check them.',
    'Tip: say “Ask me one question at a time” and AI becomes your quiz coach.',
    'Tip: never type your password, address or phone number into AI.',
    'Tip: use AI to understand your homework, then write the answer yourself.',
    'Tip: for an image, describe the subject, the setting, the style and the colours.',
    'Tip: if two good sources disagree with the AI, trust the sources.'
  ];
  const VIEW_LINES = {
    sessions: 'Each class has its slides and a short task. Tap a class to open it.',
    assignments: 'Upload your task here after each class. A screenshot is fine!',
    prompts: 'These prompts are ready to copy. Try one in Gemini or ChatGPT.',
    more: 'Your timetable, community and settings live here.'
  };

  const store = {
    get(key) { try { return window.localStorage.getItem(key); } catch (_) { return null; } },
    set(key, value) { try { window.localStorage.setItem(key, value); } catch (_) { /* private mode */ } }
  };
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let root = null, bubble = null, bubbleText = null, bubbleActions = null, stage = null, bodyButton = null;
  let state = null, queue = [], hideTimer = null, cycleTimer = null, frame = null;
  let tiltX = 0, tiltY = 0, targetX = 0, targetY = 0, lift = 0, lastScroll = 0, tipIndex = 0;

  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text) node.textContent = text; return node; };

  const build = () => {
    root = el('div', 'buddy');
    root.setAttribute('aria-label', 'Study buddy');
    bubble = el('div', 'buddy-bubble');
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-live', 'polite');
    const close = el('button', 'buddy-bubble-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Hide message');
    close.addEventListener('click', (event) => { event.stopPropagation(); closeBubble(); });
    bubbleText = el('p', 'buddy-text');
    bubbleActions = el('div', 'buddy-actions');
    bubble.append(close, bubbleText, bubbleActions);

    bodyButton = el('button', 'buddy-body');
    bodyButton.type = 'button';
    stage = el('span', 'buddy-stage');
    const disc = el('span', 'buddy-disc');
    const clip = el('span', 'buddy-clip');
    const img = el('img', 'buddy-img');
    img.alt = '';
    img.decoding = 'async';
    const canvas = el('canvas', 'buddy-canvas');
    canvas.width = CANVAS_W;
    canvas.height = canvasHeight('girl');
    canvas.setAttribute('aria-hidden', 'true');
    clip.append(img, canvas);
    stage.append(disc, clip);
    bodyButton.append(el('span', 'buddy-shadow'), stage);
    bodyButton.addEventListener('click', onTap);

    const mini = el('button', 'buddy-minimize', 'Hide');
    mini.type = 'button';
    mini.setAttribute('aria-label', 'Hide study buddy');
    mini.addEventListener('click', (event) => { event.stopPropagation(); setMinimized(true); });

    root.append(bubble, bodyButton, mini);
    document.body.appendChild(root);

    window.addEventListener('pointermove', (event) => {
      if (!root || root.hidden) return;
      const box = stage.getBoundingClientRect();
      const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      targetY = Math.max(-28, Math.min(28, (event.clientX - cx) / 18));
      targetX = Math.max(-14, Math.min(14, -(event.clientY - cy) / 30));
    }, { passive: true });
    window.addEventListener('scroll', () => {
      const y = window.scrollY;
      lift = Math.max(-26, Math.min(26, lift + (y - lastScroll) * 0.35));
      lastScroll = y;
    }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleCycle(); });
  };

  /* ---- Real 3D character (three.js + js/buddy-3d.js) ---- */
  const THREE_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
  const BUDDY3D_SRC = 'js/buddy-3d.js';
  const three = { buddy: null, avatar: '', canvas: null, observer: null, last: 0, loading: null };

  const loadScript = (src) => new Promise((resolve, reject) => {
    if (document.querySelector(`script[data-src="${src}"]`)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src; s.async = true; s.dataset.src = src;
    s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });

  const webglOk = () => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (_) { return false; }
  };

  // Backup when the realistic clips can't play: the 3D character, then the still picture.
  const useStill = () => { if (root) root.classList.add('is-still'); };
  const setup3D = (avatar) => {
    if (reduceMotion) { useStill(); return; }
    if (three.avatar === avatar && three.buddy) return;
    teardown3D();
    if (!webglOk()) { useStill(); return; }
    three.avatar = avatar;
    three.loading = (window.THREE ? Promise.resolve() : loadScript(THREE_SRC))
      .then(() => (window.TrevBuddy3D ? null : loadScript(BUDDY3D_SRC)))
      .then(() => {
        if (three.avatar !== avatar || !root || root.hidden) return;
        const canvas = el('canvas', 'buddy-3d');
        canvas.setAttribute('aria-hidden', 'true');
        bodyButton.appendChild(canvas);
        three.canvas = canvas;
        three.buddy = window.TrevBuddy3D.create(canvas, avatar);
        const fit = () => three.buddy && three.buddy.resize(canvas.clientWidth, canvas.clientHeight);
        root.classList.add('has-3d');
        fit();
        if (window.ResizeObserver) { three.observer = new ResizeObserver(fit); three.observer.observe(canvas); }
      })
      .catch(() => { teardown3D(); useStill(); });
  };

  const teardown3D = () => {
    if (three.observer) three.observer.disconnect();
    if (three.buddy) three.buddy.dispose();
    if (three.canvas) three.canvas.remove();
    three.buddy = null; three.canvas = null; three.observer = null; three.avatar = '';
    if (root) root.classList.remove('has-3d');
  };

  const move = (name) => {
    if (three.buddy) {
      if (name === 'wave') three.buddy.wave();
      if (name === 'hop') three.buddy.hop();
      return;
    }
    if (name === 'wave') playMove('wave');
  };

  /* ---- Moving character (video clips with the green removed) ---- */
  const motion = { idle: null, wave: null, active: null, ready: false, ctx: null, avatar: '' };

  const makeVideo = (src, loop) => {
    const v = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.playsInline = true; v.loop = loop; v.preload = 'auto';
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    v.className = 'buddy-video-source';
    v.src = src;
    root.appendChild(v); // kept in the page (hidden) so mobile browsers keep playing it
    return v;
  };

  const setupMotion = (avatar) => {
    if (motion.avatar === avatar) return;
    teardownMotion();
    motion.avatar = avatar;
    const clips = BUDDIES[avatar].clips;
    const canvas = root.querySelector('.buddy-canvas');
    canvas.height = canvasHeight(avatar);
    root.style.setProperty('--buddy-ratio', String(canvas.height / CANVAS_W));
    motion.ctx = canvas.getContext('2d', { willReadFrequently: true });
    motion.idle = makeVideo(clips.idle, !reduceMotion);
    const fail = () => { if (motion.avatar !== avatar) return; teardownMotion(); setup3D(avatar); };
    motion.idle.addEventListener('error', fail, { once: true });
    if (reduceMotion) {
      // Motion turned off: show one still frame of the realistic clip.
      motion.idle.addEventListener('loadeddata', () => {
        motion.ready = true; motion.active = motion.idle;
        drawFrame();
        root.classList.add('has-motion');
      }, { once: true });
      return;
    }
    motion.wave = makeVideo(clips.wave, false);
    motion.idle.addEventListener('playing', () => { motion.ready = true; root.classList.add('has-motion'); }, { once: true });
    motion.wave.addEventListener('ended', () => { motion.active = motion.idle; });
    motion.active = motion.idle;
    // If autoplay is blocked, start on the first tap or scroll instead.
    motion.idle.play().catch(() => {
      const kick = () => { if (motion.idle) motion.idle.play().catch(fail); window.removeEventListener('pointerdown', kick); window.removeEventListener('scroll', kick); };
      window.addEventListener('pointerdown', kick, { once: true });
      window.addEventListener('scroll', kick, { once: true, passive: true });
    });
  };

  const teardownMotion = () => {
    ['idle', 'wave'].forEach((k) => { if (motion[k]) { motion[k].pause(); motion[k].remove(); motion[k] = null; } });
    motion.ready = false; motion.active = null; motion.avatar = '';
    if (root) root.classList.remove('has-motion', 'is-still');
  };

  const playMove = (name) => {
    const v = motion[name];
    if (!motion.ready || !v || motion.active === v) return;
    try { v.currentTime = 0; } catch (_) { /* not loaded yet */ }
    v.play().then(() => { motion.active = v; }).catch(() => {});
  };

  // Copy the current video frame, then make green pixels transparent and
  // remove the green tint from soft edges (hair, fingers).
  const drawFrame = () => {
    const v = motion.active;
    if (!motion.ready || !v || v.readyState < 2 || !v.videoWidth) return;
    const crop = CROP[motion.avatar] || CROP.girl;
    const cw = CANVAS_W, ch = motion.ctx.canvas.height;
    const sy = v.videoHeight * crop.top, sx = v.videoWidth * crop.side;
    motion.ctx.clearRect(0, 0, cw, ch);
    motion.ctx.drawImage(v, sx, sy, v.videoWidth - 2 * sx, v.videoHeight - sy, 0, 0, cw, ch);
    const frame = motion.ctx.getImageData(0, 0, cw, ch);
    const d = frame.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], m = r > b ? r : b, spill = g - m;
      if (spill > 50) { d[i + 3] = 0; }
      else if (spill > 16) { d[i + 3] = Math.round(255 * (50 - spill) / 34); d[i + 1] = m; }
      else if (spill > 0) { d[i + 1] = m + (spill >> 1); }
    }
    motion.ctx.putImageData(frame, 0, 0);
  };

  // Smoothly ease the 3D tilt and the scroll "follow" back to rest.
  const animate = (now) => {
    if (motion.ready && !root.hidden && !document.hidden) drawFrame();
    tiltX += (targetX - tiltX) * 0.08;
    tiltY += (targetY - tiltY) * 0.08;
    lift *= 0.88;
    if (three.buddy && !root.hidden && !document.hidden) {
      const dt = three.last ? (now - three.last) / 1000 : 0.016;
      three.last = now;
      three.buddy.update(dt, targetY / 28, targetX / 14);
    } else {
      three.last = 0;
    }
    if (stage) stage.style.transform = `perspective(700px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
    if (bodyButton) bodyButton.style.transform = `translateY(${(-lift).toFixed(1)}px)`;
    frame = window.requestAnimationFrame(animate);
  };

  const timeGreeting = () => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  };

  const classLine = () => {
    const now = Date.now();
    for (const c of CLASSES) {
      const start = new Date(c.at).getTime();
      if (now >= start && now < start + 90 * 60000) return { text: `Class ${c.n}, ${c.title}, is happening right now! Grab your phone or laptop and join.`, view: 'home', label: 'Open Home' };
      if (now < start) {
        const days = Math.round((start - now) / 86400000);
        const when = days <= 0 ? 'today at 4 PM' : days === 1 ? 'tomorrow at 4 PM' : `${c.day} at 4 PM`;
        return { text: `Next up: Class ${c.n}, “${c.title}”, ${when}. I can’t wait!`, view: 'sessions', label: 'See the class' };
      }
    }
    return { text: 'You finished all four classes. You are officially an AI pro! 🏆', view: 'more', label: 'My progress' };
  };

  const taskLine = () => {
    const assignments = (state && state.assignments) || [];
    const submitted = new Set(((state && state.submissions) || []).map((s) => String(s.assignmentId || '').toUpperCase()));
    const started = CLASSES.filter((c) => Date.now() >= new Date(c.at).getTime()).length;
    const due = assignments.filter((a, index) => index < Math.max(started, 0) && !submitted.has(String(a.id || '').toUpperCase()));
    if (!assignments.length) return null;
    if (due.length) return { text: due.length === 1 ? `You have 1 task to upload: “${due[0].title}”. You’ve got this!` : `You have ${due.length} tasks to upload. One at a time!`, view: 'assignments', label: 'Upload a task' };
    if (submitted.size) return { text: 'All your tasks are uploaded. Nice work! 🎉', view: null };
    return null;
  };

  const buildQueue = () => {
    const name = BUDDIES[state.avatar].name;
    const first = state.firstName || 'friend';
    const met = store.get('trevBuddyMet') === '1';
    const items = [];
    items.push({ text: met ? `${timeGreeting()}, ${first}! 👋` : `Hi ${first}! I’m ${name}, your TREV study buddy. Tap me any time for a tip.` });
    store.set('trevBuddyMet', '1');
    items.push(classLine());
    const task = taskLine();
    if (task) items.push(task);
    for (let i = 0; i < 3; i++) items.push({ text: TIPS[(tipIndex + i) % TIPS.length] });
    tipIndex = (tipIndex + 3) % TIPS.length;
    return items;
  };

  const say = (item, options = {}) => {
    if (!root || root.hidden || root.classList.contains('is-min')) return;
    bubbleText.textContent = item.text;
    bubbleActions.replaceChildren();
    if (item.view && item.label && state && typeof state.onNavigate === 'function') {
      const go = el('button', 'buddy-action', item.label);
      go.type = 'button';
      go.addEventListener('click', (event) => { event.stopPropagation(); state.onNavigate(item.view); closeBubble(); });
      bubbleActions.appendChild(go);
    }
    bubble.classList.add('is-open');
    if (three.buddy) three.buddy.talk(item.text.length * 0.055);
    root.classList.remove('is-talking');
    void root.offsetWidth; // restart the talk animation
    root.classList.add('is-talking');
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(closeBubble, options.stay || 9000);
  };

  const closeBubble = () => { if (bubble) bubble.classList.remove('is-open'); };

  const next = () => {
    if (!queue.length) queue = buildQueue().slice(1);
    say(queue.shift());
  };

  const onTap = () => {
    if (root.classList.contains('is-min')) { setMinimized(false); return; }
    root.classList.remove('is-bounce');
    void root.offsetWidth;
    root.classList.add('is-bounce');
    if (three.buddy) { three.buddy.hop(); window.setTimeout(() => move('wave'), 900); }
    else move('wave');
    next();
    scheduleCycle();
  };

  const scheduleCycle = () => {
    window.clearInterval(cycleTimer);
    cycleTimer = window.setInterval(() => {
      if (!document.hidden && !bubble.classList.contains('is-open')) next();
    }, 45000);
  };

  const setMinimized = (min, silent) => {
    root.classList.toggle('is-min', min);
    store.set('trevBuddyMin', min ? '1' : '0');
    bodyButton.setAttribute('aria-label', min ? `Show ${BUDDIES[state.avatar].name}, your study buddy` : `Talk to ${BUDDIES[state.avatar].name}, your study buddy`);
    if (min) closeBubble();
    else if (!silent) window.setTimeout(next, 300);
  };

  const show = (options) => {
    const avatar = options && BUDDIES[options.avatar] ? options.avatar : '';
    if (!avatar) { hide(); return; }
    state = Object.assign({}, options, { avatar });
    if (!root) build();
    const buddy = BUDDIES[avatar];
    root.querySelector('.buddy-img').src = buddy.img;
    root.dataset.avatar = avatar;
    root.hidden = false;
    root.classList.toggle('no-motion', reduceMotion);
    setMinimized(store.get('trevBuddyMin') === '1', true);
    setupMotion(avatar);
    queue = buildQueue();
    if (!root.classList.contains('is-min')) window.setTimeout(() => { move('wave'); say(queue.shift(), { stay: 10000 }); }, 1600);
    scheduleCycle();
    if (!frame && !reduceMotion) frame = window.requestAnimationFrame(animate);
  };

  const setView = (view) => {
    if (!state || !root || root.hidden) return;
    if (VIEW_LINES[view]) say({ text: VIEW_LINES[view] }, { stay: 6500 });
  };

  const hide = () => {
    state = null;
    window.clearTimeout(hideTimer);
    window.clearInterval(cycleTimer);
    if (frame) { window.cancelAnimationFrame(frame); frame = null; }
    teardownMotion();
    teardown3D();
    if (root) { root.hidden = true; closeBubble(); }
  };

  window.TrevBuddy = { show, hide, setView };

  // Local preview only: portal.html?buddydemo=girl (or boy) on localhost.
  const demo = new URLSearchParams(window.location.search).get('buddydemo');
  if (demo && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
    window.addEventListener('load', () => show({ avatar: demo, firstName: 'Ada', assignments: [{ id: 'S1-TEEN-EXPLAINER', title: 'Class 1: My AI explainer' }], submissions: [] }));
  }
})();
