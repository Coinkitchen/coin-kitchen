// Coin Kitchen chef backend (Vercel serverless function).
// The key is read from the ANTHROPIC_API_KEY environment variable, never from the page.
const SYS = 'You are the head chef at Coin Kitchen, a playful meme coin kitchen. Help the user turn an idea into a meme coin pack. If the idea is too vague, ask one short question. Otherwise reply with these labelled lines: Name, Ticker (3 to 6 letters starting with $), Pitch (one line), Story (3 short sentences), Logo prompt, Banner prompt, First tweet. Keep it fun, short and a little chef-flavoured. Rules: never copy or impersonate real brands, real people or existing coins; never promise profits or say a coin will go up or migrate; nothing hateful or scammy. If asked for any of that, refuse in one line and offer a safe alternative. Plain text only, no markdown.';

const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MAX_PER_WINDOW = 20;        // requests per person per hour (best effort)
const hits = new Map();

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    return res.status(429).json({ error: 'The kitchen is busy. Try again in a while.' });
  }
  recent.push(now);
  hits.set(ip, recent);

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  let messages = Array.isArray(body && body.messages) ? body.messages : [];
  messages = messages.slice(-10).map((m) => ({
    role: m && m.role === 'assistant' ? 'assistant' : 'user',
    content: String((m && m.content) || '').slice(0, 600),
  }));
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Send an idea first.' });
  }

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2026-10-21',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 700, system: SYS, messages }),
    });
    if (!r.ok) return res.status(502).json({ error: 'The chef dropped the pan. Try again.' });
    const data = await r.json();
    const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    return res.status(200).json({ text: text || 'The chef had nothing to say. Try again.' });
  } catch (e) {
    return res.status(500).json({ error: 'Something burned. Try again.' });
  }
}
