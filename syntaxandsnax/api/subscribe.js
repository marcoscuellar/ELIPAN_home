// Syntax & Snax launch-list signup.
// Writes to Supabase (table: syntax_snax_subscribers) and, if RESEND_API_KEY is set, pings Marcos.
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  // Honeypot: bots fill the hidden "website" field.
  if (body.website) { res.status(200).json({ ok: true }); return; }

  const email = String(body.email || '').trim().toLowerCase();
  const first_name = String(body.first_name || '').trim().slice(0, 80) || null;
  const source = String(body.source || 'direct').trim().slice(0, 40) || 'direct';
  if (!EMAIL_RE.test(email) || email.length > 254) { res.status(400).json({ error: "That email doesn't look right." }); return; }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;
  if (!url || !key) { res.status(500).json({ error: 'Signup is not configured yet.' }); return; }

  const r = await fetch(`${url}/rest/v1/syntax_snax_subscribers`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ email, first_name, source })
  });

  // 409 = already on the list. Treat as success so nobody learns who is subscribed.
  if (!r.ok && r.status !== 409) {
    const t = await r.text().catch(() => '');
    console.error('supabase insert failed', r.status, t);
    res.status(500).json({ error: 'Something went wrong — try again.' });
    return;
  }

  if (r.ok && process.env.RESEND_API_KEY) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.NOTIFY_FROM || 'Syntax & Snax <onboarding@resend.dev>',
          to: [process.env.NOTIFY_TO || 'marcoscuellar@elipangroup.com'],
          subject: `New Syntax & Snax signup: ${email}`,
          text: `${first_name || '(no name)'} <${email}>\nsource: ${source}\n${new Date().toISOString()}`
        })
      });
    } catch (e) { console.error('notify failed', e); }
  }

  res.status(200).json({ ok: true });
};
