// Pronounced — Tool client logic

const form = document.getElementById('ceremony-form');
const btn = document.getElementById('generate-btn');
const empty = document.getElementById('result-empty');
const loading = document.getElementById('result-loading');
const content = document.getElementById('result-content');
const errorEl = document.getElementById('result-error');
const output = document.getElementById('script-output');
const title = document.getElementById('result-title');
const loadingNames = document.getElementById('loading-names');

function setState(state) {
  empty.classList.add('hidden');
  loading.classList.add('hidden');
  content.classList.add('hidden');
  errorEl.classList.add('hidden');
  ({ empty, loading, content, error: errorEl }[state]).classList.remove('hidden');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(form);
  const payload = {
    partner1: fd.get('partner1').trim(),
    partner2: fd.get('partner2').trim(),
    story: fd.get('story').trim(),
    tone: fd.get('tone'),
    faith: fd.get('faith'),
    length: parseInt(fd.get('length'), 10),
    rings: fd.get('rings') === 'on',
    must_include: (fd.get('must_include') || '').trim(),
    email: fd.get('email').trim()
  };

  if (!payload.partner1 || !payload.partner2 || !payload.story || !payload.email) {
    alert('Please fill in both names, the story, and your email.');
    return;
  }

  if (window.posthog) {
    posthog.capture('script_generation_started', {
      tone: payload.tone, faith: payload.faith, length: payload.length
    });
  }

  loadingNames.textContent = `${payload.partner1} & ${payload.partner2}`;
  btn.disabled = true;
  setState('loading');

  try {
    // Subscribe in background
    fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: payload.email, source: 'tool' })
    }).catch(() => {});

    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) throw new Error('AI returned ' + res.status);

    const data = await res.json();
    if (!data.script) throw new Error('No script in response');

    title.textContent = `${payload.partner1} & ${payload.partner2} — Ceremony Draft`;
    output.innerHTML = formatScript(data.script);
    setState('content');

    if (window.posthog) {
      posthog.capture('script_generated', { tone: payload.tone, faith: payload.faith });
    }
  } catch (err) {
    console.error(err);
    setState('error');
    if (window.posthog) posthog.capture('script_generation_failed', { error: String(err) });
  } finally {
    btn.disabled = false;
  }
});

function formatScript(raw) {
  // Convert markdown-ish headers to HTML
  const lines = String(raw).split('\n');
  let html = '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) { html += '<br>'; continue; }
    if (/^#{1,3}\s+/.test(trimmed)) {
      html += `<h3>${escapeHtml(trimmed.replace(/^#{1,3}\s+/, ''))}</h3>`;
    } else if (/^\*\*[^*]+\*\*\s*$/.test(trimmed)) {
      html += `<h3>${escapeHtml(trimmed.replace(/\*\*/g, ''))}</h3>`;
    } else if (/^\[.+\]$/.test(trimmed)) {
      html += `<p><em>${escapeHtml(trimmed)}</em></p>`;
    } else {
      html += `<p>${escapeHtml(trimmed)}</p>`;
    }
  }
  return html;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Action buttons
document.getElementById('copy-btn')?.addEventListener('click', () => {
  const text = output.innerText;
  navigator.clipboard.writeText(text).then(() => {
    const btn = document.getElementById('copy-btn');
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => btn.textContent = orig, 1500);
  });
});

document.getElementById('print-btn')?.addEventListener('click', () => window.print());

document.getElementById('share-btn')?.addEventListener('click', async () => {
  const shareUrl = 'https://pronounced.majorsolutions.studio/tool.html';
  if (navigator.share) {
    try {
      await navigator.share({
        title: 'AI Ceremony Script Generator',
        text: 'I just drafted a wedding ceremony in 30 seconds. Free for officiants.',
        url: shareUrl
      });
    } catch {}
  } else {
    navigator.clipboard.writeText(shareUrl);
    const btn = document.getElementById('share-btn');
    btn.textContent = 'Link copied!';
    setTimeout(() => btn.textContent = 'Share', 1500);
  }
});
