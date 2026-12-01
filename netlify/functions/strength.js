// netlify/functions/strength.js
// POST /api/strength: the first-release list for the 2027 strength program,
// from the form at /strength (Ben, 1 Dec 2026). Ben is building the program
// around the answers, so every answer is kept.
//
// 1. Saves the person in Sender with three custom fields:
//      strength_struggle     what they find hardest, in their words or the option they tapped
//      strength_gym_access   what kit they have
//      strength_profile      one line: running, strength now, experience, days, Base Builder
//    They show up in the "Strength 2027 waitlist" segment.
// 2. Emails Ben the full answers through Resend.
// 3. Emails the person a short confirmation.
// It counts as received if it was saved or Ben was emailed.
//
// Environment variables: SENDER_API_TOKEN, RESEND_API_KEY, CONTACT_TO (optional).
// "website" is a honeypot. House rule: no em dashes.

const SENDER = 'https://api.sender.net/v2';
const TO = process.env.CONTACT_TO || 'ben@sparkies.app';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const OPTIONS = {
  struggle: ['I don’t know what to do', 'Fitting it in around my runs', 'I’m too sore to run after', 'Staying consistent', 'I keep getting injured', 'I find it boring'],
  running: ['Not running yet', '1 to 2 runs a week', '3 to 4 runs a week', '5 or more runs a week'],
  strength_now: ['None', 'Now and then', 'Once a week', 'Twice a week or more'],
  experience: ['Never lifted', 'Done a bit', 'Used to train properly', 'Train regularly now'],
  gym: ['A gym', 'Dumbbells or kettlebells at home', 'Bands only', 'Nothing, bodyweight only'],
  days: ['1', '2', '3'],
  base_builder: ['Yes', 'Not yet']
};

function reply(code, body) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function clip(s, n) { return String(s == null ? '' : s).trim().slice(0, n); }
function pick(v, key) { return OPTIONS[key].includes(v) ? v : ''; }

async function sender(method, path, body) {
  const res = await fetch(SENDER + path, {
    method,
    headers: { Authorization: 'Bearer ' + process.env.SENDER_API_TOKEN, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  return { ok: res.ok, status: res.status };
}
async function resend(payload) {
  if (!process.env.RESEND_API_KEY) return { ok: false, reason: 'RESEND_API_KEY is not set' };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return res.ok ? { ok: true } : { ok: false, reason: 'Resend said ' + res.status };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
  let i = {};
  try { i = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { ok: false, error: 'That did not come through. Try again.' }); }
  if (i.website) return reply(200, { ok: true });

  const a = {
    name: clip(i.name, 60), email: clip(i.email, 200).toLowerCase(),
    struggle: pick(i.struggle, 'struggle'), struggleWords: clip(i.struggle_words, 600),
    running: pick(i.running, 'running'), now: pick(i.strength_now, 'strength_now'), experience: pick(i.experience, 'experience'),
    gym: (Array.isArray(i.gym) ? i.gym : [i.gym]).filter(g => OPTIONS.gym.includes(g)),
    days: pick(String(i.days || ''), 'days'), bb: pick(i.base_builder, 'base_builder'), extra: clip(i.extra, 1500), source: clip(i.source, 200)
  };
  if (!a.name) return reply(400, { ok: false, error: 'Add your first name.' });
  if (!EMAIL.test(a.email)) return reply(400, { ok: false, error: 'That email does not look right. Check it and try again.' });

  const struggle = [a.struggle, a.struggleWords].filter(Boolean).join(' / ').slice(0, 250);
  const profile = ['running: ' + (a.running || '-'), 'strength now: ' + (a.now || '-'), 'experience: ' + (a.experience || '-'), 'days: ' + (a.days || '-'), 'base builder: ' + (a.bb || '-')].join(' | ').slice(0, 250);
  const fields = { '{$strength_struggle}': struggle || '-', '{$strength_gym_access}': a.gym.join(', ') || '-', '{$strength_profile}': profile };

  let saved = { ok: false, reason: 'not tried' }, toBen = { ok: false, reason: 'not tried' };
  try {
    if (!process.env.SENDER_API_TOKEN) saved = { ok: false, reason: 'SENDER_API_TOKEN is not set' };
    else {
      const created = await sender('POST', '/subscribers', { email: a.email, firstname: a.name, fields, trigger_automation: false });
      const updated = await sender('PATCH', '/subscribers/' + encodeURIComponent(a.email), { fields });
      saved = (created.ok || updated.ok) ? { ok: true } : { ok: false, reason: 'Sender said ' + created.status + ' / ' + updated.status };
    }
  } catch (e) { saved = { ok: false, reason: e && e.message }; }

  const rows = [['Name', a.name], ['Email', a.email], ['Struggles with', a.struggle], ['In their words', a.struggleWords], ['Running now', a.running], ['Strength now', a.now],
    ['Experience', a.experience], ['Has access to', a.gym.join(', ')], ['Days for strength', a.days], ['Has the Base Builder Bible', a.bb], ['Anything else', a.extra], ['Came from', a.source]].filter(r => r[1]);
  try {
    toBen = await resend({
      from: 'Boltin Ben website <hello@sparkies.app>', to: [TO], reply_to: a.email,
      subject: 'Strength 2027 interest: ' + a.name + ' (' + (a.gym[0] || 'kit not given') + ')',
      html: '<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111"><p style="margin:0 0 12px"><strong>Strength 2027 first-release list</strong>, from boltin.io/strength.</p><table style="border-collapse:collapse">' +
        rows.map(([k, v]) => '<tr><td style="padding:5px 14px 5px 0;color:#666;vertical-align:top;white-space:nowrap">' + esc(k) + '</td><td style="padding:5px 0;white-space:pre-wrap">' + esc(v) + '</td></tr>').join('') + '</table></div>',
      text: rows.map(r => r[0] + ': ' + r[1]).join('\n')
    });
  } catch (e) { toBen = { ok: false, reason: e && e.message }; }

  if (!saved.ok) console.error('[strength] save:', saved.reason);
  if (!toBen.ok) console.error('[strength] email to Ben:', toBen.reason);
  if (!saved.ok && !toBen.ok) return reply(502, { ok: false, error: 'Something went wrong on our side. Try again in a minute.' });

  try {
    const line = 'Thanks ' + a.name + ". You're on the first-release list for the 2027 strength program. I'm building it around what you and everyone else on the list told me, so your answers go straight into it. You'll hear from me first when it's ready.";
    await resend({ from: 'Ben Williams <hello@sparkies.app>', to: [a.email], reply_to: 'ben@sparkies.app', subject: "You're on the list, " + a.name,
      html: '<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#111"><p>' + esc(line) + '</p><p>Ben</p></div>', text: line + '\n\nBen' });
  } catch (e) { console.error('[strength] email to them:', e && e.message); }
  return reply(200, { ok: true });
};
