// Optional server-side judge call. Enabled only when ANTHROPIC_API_KEY is set in the Vercel project.
// It only accepts Message Judge prompts (built by judge-core.js), so it can't be used as a free general proxy.
const MODEL = process.env.MJ_MODEL || 'claude-sonnet-5-5';
module.exports = async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (req.method === 'GET') return res.status(200).json({ enabled: !!key, model: MODEL });
  if (!key) return res.status(501).json({ error: 'not_configured' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const prompt = req.body && req.body.prompt;
  if (typeof prompt !== 'string' || !prompt.startsWith('You are Message Judge') || prompt.length > 24000) return res.status(400).json({ error: 'bad_prompt' });
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 2500, system: 'You are a precise evaluator. Answer with JSON only.', messages: [{ role: 'user', content: prompt }] })
    });
    const j = await r.json();
    if (!r.ok) return res.status(r.status === 429 ? 429 : 502).json({ error: r.status === 429 ? 'rate_limited' : 'upstream', message: j.error && j.error.message });
    return res.status(200).json({ text: j.content.map(c => c.text || '').join(''), model: j.model });
  } catch (e) { return res.status(502).json({ error: 'upstream' }); }
};
