// /api/history — recent anonymized ceremonies for social proof on the landing page

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*'
  };

  const TURSO_URL = (process.env.TURSO_DB_URL || '').replace('libsql://', 'https://');
  const TURSO_TOKEN = process.env.TURSO_DB_TOKEN;
  if (!TURSO_URL || !TURSO_TOKEN) {
    return { statusCode: 200, headers, body: JSON.stringify({ count: 0, recent: [] }) };
  }

  try {
    const resp = await fetch(`${TURSO_URL}/v2/pipeline`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${TURSO_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          { type: 'execute', stmt: { sql: 'SELECT COUNT(*) FROM pronounced_ceremonies' } },
          {
            type: 'execute',
            stmt: { sql: "SELECT substr(partner1,1,1) || ' & ' || substr(partner2,1,1) AS initials, tone, faith, length_minutes, created_at FROM pronounced_ceremonies ORDER BY created_at DESC LIMIT 8" }
          },
          { type: 'close' }
        ]
      })
    });
    const data = await resp.json();
    const totalRow = data?.results?.[0]?.response?.result?.rows?.[0] || [];
    const count = parseInt((totalRow[0] && totalRow[0].value) || '0', 10);

    const rows = data?.results?.[1]?.response?.result?.rows || [];
    const recent = rows.map(r => ({
      initials: r[0]?.value || '?',
      tone: r[1]?.value || '',
      faith: r[2]?.value || '',
      length: parseInt(r[3]?.value || '12', 10),
      created_at: r[4]?.value || ''
    }));
    return { statusCode: 200, headers, body: JSON.stringify({ count, recent }) };
  } catch (err) {
    return { statusCode: 200, headers, body: JSON.stringify({ count: 0, recent: [] }) };
  }
};
