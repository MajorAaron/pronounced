// /api/subscribe — email capture via Turso HTTP API + Resend welcome email

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch { return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const email = (body.email || '').trim().toLowerCase();
  const source = body.source || 'landing_page';
  const utm_source = body.utm_source || '';
  const utm_medium = body.utm_medium || '';
  const utm_campaign = body.utm_campaign || '';
  const utm_content = body.utm_content || '';
  const variant = body.variant || '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid email' }) };
  }

  const TURSO_URL = (process.env.TURSO_DB_URL || '').replace('libsql://', 'https://');
  const TURSO_TOKEN = process.env.TURSO_DB_TOKEN;
  const IDEA_SLUG = process.env.IDEA_SLUG || 'pronounced';

  if (!TURSO_URL || !TURSO_TOKEN) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Storage not configured' }) };
  }

  try {
    const resp = await fetch(`${TURSO_URL}/v2/pipeline`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${TURSO_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            type: 'execute',
            stmt: {
              sql: `INSERT INTO subscribers (email, idea_slug, source, utm_source, utm_medium, utm_campaign, utm_content, variant)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(email, idea_slug) DO UPDATE SET source = excluded.source, updated_at = CURRENT_TIMESTAMP`,
              args: [
                { type: 'text', value: email },
                { type: 'text', value: IDEA_SLUG },
                { type: 'text', value: source },
                { type: 'text', value: utm_source },
                { type: 'text', value: utm_medium },
                { type: 'text', value: utm_campaign },
                { type: 'text', value: utm_content },
                { type: 'text', value: variant }
              ]
            }
          },
          { type: 'close' }
        ]
      })
    });

    if (!resp.ok) {
      const text = await resp.text();
      console.error('Turso error', resp.status, text);
      return { statusCode: 502, headers, body: JSON.stringify({ error: 'Could not save email' }) };
    }
  } catch (err) {
    console.error('Subscribe exception', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Internal error' }) };
  }

  // Send welcome email via Resend (non-blocking)
  const RESEND_KEY = process.env.RESEND_API_KEY;
  if (RESEND_KEY) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'Pronounced <hello@majorsolutions.studio>',
          to: [email],
          subject: 'Your free Ceremony Script Generator is ready',
          html: `<p>Hey,</p>
<p>You're in. Pronounced is a CRM built for wedding officiants — AI ceremony scripts, gamified milestones (Vow Streaks, Aisle XP, Achievement Badges), and a public Officiant Score that rewards craft.</p>
<p><a href="https://pronounced.majorsolutions.studio/tool.html" style="background:#1F2A44;color:#FAF8F4;padding:12px 22px;text-decoration:none;border-radius:8px;display:inline-block;font-weight:600;">Generate a ceremony script →</a></p>
<p>Three things officiants tell us they love:</p>
<ol>
  <li><strong>Drafts in 30 seconds</strong> — Personalized 12-minute ceremony from a 5-question intake.</li>
  <li><strong>Tone-matched</strong> — Romantic, lighthearted, interfaith, secular, outdoorsy. Specify it.</li>
  <li><strong>Print-ready</strong> — Formatted output you can read from a tablet at the altar.</li>
</ol>
<p>If you officiate even one wedding this year, we built this for you.</p>
<p>— The Pronounced team<br>Major Solutions Studio</p>
<p style="font-size:11px;color:#888;margin-top:24px;">You're getting this because you signed up at pronounced.majorsolutions.studio. Reply STOP to unsubscribe.</p>`
        })
      });
    } catch (err) { console.error('Resend non-fatal', err); }
  }

  return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
};
