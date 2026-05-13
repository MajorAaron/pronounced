// /api/analyze — generate a wedding ceremony script via Gemini, log to Turso
// Zero npm deps, native fetch only

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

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

  const {
    partner1 = '', partner2 = '',
    story = '', tone = 'warm-modern', faith = 'secular',
    length = 12, rings = true, must_include = '',
    email = ''
  } = body;

  if (!partner1 || !partner2 || !story || !email) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing required fields' }) };
  }

  const GEMINI_KEY = process.env.GEMINI_API_KEY;
  if (!GEMINI_KEY) return { statusCode: 500, headers, body: JSON.stringify({ error: 'AI not configured' }) };

  const toneLabel = ({
    'romantic-traditional': 'romantic and traditional — formal cadence, classic phrasing, evocative imagery of forever',
    'warm-modern': 'warm, modern, and grounded — like a thoughtful friend speaking with elegance, not pomp',
    'lighthearted-humorous': 'lighthearted and humorous — gentle inside jokes about the couple, smile-inducing, never sarcastic',
    'solemn-spiritual': 'solemn and reverent — measured, weighty, with poetic spiritual language (non-denominational)',
    'adventurous-outdoorsy': 'adventurous and outdoorsy — nature metaphors, journey imagery, mountains/rivers/trails'
  })[tone] || 'warm and modern';

  const faithLabel = ({
    'secular': 'Strictly secular. No mention of God, prayer, or scripture. Replace traditional religious phrasing with humanist alternatives.',
    'christian-non-denominational': 'Christian non-denominational. Include one short prayer of blessing and one verse reference (1 Corinthians 13 or similar) — keep it accessible to non-religious guests.',
    'interfaith': 'Interfaith. Honor both traditions with universal language. Include a moment of silence rather than a specific prayer. No exclusionary religious specifics.',
    'jewish-light': 'Jewish light touch. Include a brief Sheva Brachot reference and a glass-breaking moment near the end. Keep Hebrew minimal and translated.',
    'spiritual-not-religious': 'Spiritual but not religious. Language about energy, the universe, ancestors, intention — no specific deity.',
    'catholic-light': 'Catholic light touch. One brief reading (Corinthians) and a sign of the cross blessing at the end. Otherwise accessible.',
    'humanist': 'Humanist. Celebrate human connection, ethics, and shared values. No supernatural references.'
  })[faith] || 'Secular.';

  const lengthGuide = length <= 6
    ? 'about 6 minutes spoken aloud — tight elopement script, ~750 words total'
    : length <= 12
      ? 'about 12 minutes spoken aloud — standard ceremony, ~1,500 words total'
      : 'about 18 minutes spoken aloud — full ceremony, ~2,200 words total';

  const ringsGuide = rings
    ? 'INCLUDE a ring exchange section with vows ("With this ring I do thee wed" or modern equivalent matching the tone).'
    : 'DO NOT include a ring exchange — skip that section entirely.';

  const mustInclude = must_include
    ? `MUST INCLUDE: ${must_include}. Weave this naturally into the ceremony — do not just append it.`
    : '';

  const prompt = `You are an experienced wedding officiant ghostwriter. Draft a complete, ready-to-read ceremony script.

COUPLE:
- Partner 1: ${partner1}
- Partner 2: ${partner2}

STORY (use specific details — do not generalize):
${story}

TONE: ${toneLabel}
FAITH FRAME: ${faithLabel}
LENGTH: ${lengthGuide}
${ringsGuide}
${mustInclude}

STRUCTURE the script with these clearly-labeled sections (use ## headers):
## Welcome & Gathering Words
## Their Story
## The Meaning of Marriage
## Declaration of Intent (the "I do"s)
${rings ? '## Ring Exchange & Vows\n' : ''}## Pronouncement
## Recessional Blessing

WRITING RULES:
- Address the couple by first name throughout
- Pull at least 3 specific details from their story into the script
- Write spoken word — short sentences, contractions OK, no academic vocabulary
- Stage directions in [brackets] when the officiant needs a cue
- Avoid clichés ("two becoming one", "complete each other", "fairy tale")
- Match the requested tone EXACTLY — do not default to generic warm
- End with a pronouncement that uses the couple's names

Begin the script now. No preamble. Just the script.`;

  let script;
  try {
    const resp = await fetch(`${GEMINI_URL}?key=${GEMINI_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.85, maxOutputTokens: 3500, topP: 0.95 }
      })
    });
    if (!resp.ok) {
      const text = await resp.text();
      console.error('Gemini error', resp.status, text);
      return { statusCode: 502, headers, body: JSON.stringify({ error: 'AI is busy — try again in a moment' }) };
    }
    const data = await resp.json();
    script = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!script) {
      return { statusCode: 502, headers, body: JSON.stringify({ error: 'AI returned an empty draft — try again' }) };
    }
  } catch (err) {
    console.error('Gemini exception', err);
    return { statusCode: 502, headers, body: JSON.stringify({ error: 'AI request failed' }) };
  }

  // Log to Turso (fire-and-forget for speed; we don't block response on it)
  try {
    const TURSO_URL = (process.env.TURSO_DB_URL || '').replace('libsql://', 'https://');
    const TURSO_TOKEN = process.env.TURSO_DB_TOKEN;
    if (TURSO_URL && TURSO_TOKEN) {
      const ipHash = hash((event.headers['x-forwarded-for'] || event.headers['x-nf-client-connection-ip'] || 'unknown'));
      await fetch(`${TURSO_URL}/v2/pipeline`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${TURSO_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [
            {
              type: 'execute',
              stmt: {
                sql: 'INSERT INTO pronounced_ceremonies (partner1, partner2, tone, faith, length_minutes, ring_exchange, story_summary, must_include, generated_script, email, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                args: [
                  { type: 'text', value: partner1.slice(0, 100) },
                  { type: 'text', value: partner2.slice(0, 100) },
                  { type: 'text', value: tone },
                  { type: 'text', value: faith },
                  { type: 'integer', value: String(length) },
                  { type: 'integer', value: String(rings ? 1 : 0) },
                  { type: 'text', value: story.slice(0, 1000) },
                  { type: 'text', value: must_include.slice(0, 500) },
                  { type: 'text', value: script.slice(0, 12000) },
                  { type: 'text', value: email.slice(0, 200) },
                  { type: 'text', value: ipHash }
                ]
              }
            },
            { type: 'close' }
          ]
        })
      });
    }
  } catch (err) {
    console.error('Turso log failed (non-fatal)', err);
  }

  return { statusCode: 200, headers, body: JSON.stringify({ script }) };
};

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return Math.abs(h).toString(36);
}
