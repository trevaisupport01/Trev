/* TREV AI Teens: waitlist for the next Teens class (no payment). */
(() => {
  'use strict';

  const config = window.TREV_CONFIG;
  const form = document.getElementById('teensWaitlistForm');
  if (!config || !form) return;

  const message = document.getElementById('teensMessage');
  const submitButton = document.getElementById('teensSubmit');
  const success = document.getElementById('teensSuccess');
  let requestPending = false;

  const text = (value, max) => String(value || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);
  const phone = (value) => value.replace(/[^0-9+]/g, '').slice(0, 20);

  const rules = {
    parentName: (v) => (text(v, 100).length >= 2 && /\p{L}/u.test(v) ? '' : 'Enter your full name.'),
    email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text(v, 120).toLowerCase()) ? '' : 'Enter a complete email address. We send the class dates here.'),
    whatsapp: (v) => {
      if (!text(v, 24)) return '';
      const digits = phone(v).replace(/\D/g, '');
      return digits.length >= 7 && digits.length <= 15 ? '' : 'Enter the number with the country code, for example +234 801 234 5678, or leave it empty.';
    },
    childAge: (v) => (v ? '' : 'Choose your child\'s age.'),
    consent: (_, el) => (el.checked ? '' : 'Tick this box so we can email you about the next class.')
  };

  const setFieldError = (el, msg) => {
    const slot = el.closest('.form-group') || el.closest('label') || el.parentElement;
    const id = `${el.id}-error`;
    let error = document.getElementById(id);
    if (!msg) { el.removeAttribute('aria-invalid'); if (error) error.remove(); return; }
    el.setAttribute('aria-invalid', 'true');
    if (!error) {
      error = document.createElement('span');
      error.id = id;
      error.className = 'field-error';
      slot.insertAdjacentElement(slot.tagName === 'LABEL' ? 'afterend' : 'beforeend', error);
      el.setAttribute('aria-describedby', id);
    }
    error.textContent = msg;
  };

  const check = (name) => {
    const el = document.getElementById(name);
    const msg = rules[name](el.value, el);
    setFieldError(el, msg);
    return !msg;
  };

  Object.keys(rules).forEach((name) => {
    const el = document.getElementById(name);
    el.addEventListener('blur', () => { if (el.value || el.type === 'checkbox') check(name); });
    el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (el.getAttribute('aria-invalid') === 'true') check(name);
    });
  });

  const showMessage = (msg, type = 'error') => {
    message.textContent = msg;
    message.className = `form-message ${type}`;
    message.hidden = false;
  };

  const setLoading = (loading) => {
    requestPending = loading;
    Array.from(form.elements).forEach((el) => { el.disabled = loading; });
    submitButton.innerHTML = loading
      ? '<span class="spinner" aria-hidden="true"></span><span>Sending…</span>'
      : '<span>Join the waitlist</span><span aria-hidden="true">→</span>';
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.hidden = true;
    if (requestPending) return;

    const invalid = Object.keys(rules).filter((name) => !check(name));
    if (invalid.length) {
      showMessage(invalid.length === 1 ? 'Please fix the highlighted field.' : `Please fix the ${invalid.length} highlighted fields.`);
      document.getElementById(invalid[0]).focus();
      return;
    }

    const details = {
      action: 'teenswaitlist',
      parentName: text(document.getElementById('parentName').value, 100),
      email: text(document.getElementById('email').value, 120).toLowerCase(),
      whatsapp: phone(document.getElementById('whatsapp').value),
      childAge: document.getElementById('childAge').value.slice(0, 2),
      website: text(document.getElementById('website').value, 200)
    };

    setLoading(true);
    showMessage('Adding you to the waitlist…', 'success');
    try {
      // The Apps Script web app sends no CORS headers, so the reply cannot be read.
      await fetch(config.appsScriptUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: new URLSearchParams(details).toString()
      });
      form.hidden = true;
      document.getElementById('teensFormHeading').hidden = true;
      success.hidden = false;
      success.focus();
      window.scrollTo({ top: success.getBoundingClientRect().top + window.scrollY - 120, behavior: 'smooth' });
    } catch (_) {
      showMessage(navigator.onLine === false
        ? 'You appear to be offline. Reconnect and press the button again.'
        : 'We could not add you just now. Press the button again in a moment, or message us on WhatsApp.');
      setLoading(false);
    }
  });
})();
