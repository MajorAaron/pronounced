// Pronounced — Landing page handlers

function getUtm() {
  const p = new URLSearchParams(location.search);
  return {
    utm_source: p.get('utm_source') || '',
    utm_medium: p.get('utm_medium') || '',
    utm_campaign: p.get('utm_campaign') || '',
    utm_content: p.get('utm_content') || ''
  };
}

async function submit(formEl, source, msgEl) {
  const email = (formEl.querySelector('input[type="email"]').value || '').trim();
  if (!email) return;
  const btn = formEl.querySelector('button');
  btn.disabled = true;
  const orig = btn.innerHTML;
  btn.innerHTML = '<span>Saving…</span>';

  try {
    const resp = await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, source, ...getUtm() })
    });
    if (!resp.ok) throw new Error('save failed');

    if (window.posthog) posthog.capture('signup', { source });

    btn.innerHTML = '<span>You\'re in ✓</span>';
    if (msgEl) msgEl.textContent = 'You\'re on the list. Check your inbox for the script generator link.';
    setTimeout(() => {
      window.location.href = '/tool.html';
    }, 1200);
  } catch (err) {
    btn.disabled = false;
    btn.innerHTML = orig;
    if (msgEl) msgEl.textContent = 'Something glitched. Try again, or email hello@majorsolutions.studio.';
  }
}

document.getElementById('hero-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target, 'hero', document.querySelector('.hero-microcopy'));
});

document.getElementById('signup-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target, 'signup-section', document.getElementById('signup-msg'));
});
