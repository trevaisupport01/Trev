/*
 * TREV AI study buddy: a 3D-feeling character that lives in the corner of the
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
    girl: { name: 'Amara', img: 'assets/images/teens-char-girl.png' },
    boy: { name: 'Tobi', img: 'assets/images/teens-char-boy.png' }
  };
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
    clip.appendChild(img);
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

  // Smoothly ease the 3D tilt and the scroll "follow" back to rest.
  const animate = () => {
    tiltX += (targetX - tiltX) * 0.08;
    tiltY += (targetY - tiltY) * 0.08;
    lift *= 0.88;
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
    queue = buildQueue();
    if (!root.classList.contains('is-min')) window.setTimeout(() => say(queue.shift(), { stay: 10000 }), 1200);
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
    if (root) { root.hidden = true; closeBubble(); }
  };

  window.TrevBuddy = { show, hide, setView };

  // Local preview only: portal.html?buddydemo=girl (or boy) on localhost.
  const demo = new URLSearchParams(window.location.search).get('buddydemo');
  if (demo && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
    window.addEventListener('load', () => show({ avatar: demo, firstName: 'Ada', assignments: [{ id: 'S1-TEEN-EXPLAINER', title: 'Class 1: My AI explainer' }], submissions: [] }));
  }
})();
