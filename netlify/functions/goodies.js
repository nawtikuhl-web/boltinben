// netlify/functions/goodies.js
// POST /api/goodies  { name, email, source, website }
// The free goodie pack at /goodies (Ben, 3 Dec 2026): five PDF guides for an
// email address.
//
// 1. Saves the person in Sender with the "Goodie pack" field (the date and
//    where they came from), so they show in the "Goodie pack" segment. They
//    also join a group when SENDER_GROUP_GOODIES is set, which is what a
//    follow-up automation in Sender would trigger on.
// 2. Emails them the five download links through Resend.
// It counts as done if either worked. The thank-you page has the downloads
// too, so nobody leaves without the pack.
//
// Environment variables: SENDER_API_TOKEN, RESEND_API_KEY, SENDER_GROUP_GOODIES (optional).
// "website" is a honeypot. House rule: no em dashes.

const SENDER = 'https://api.sender.net/v2';
const SITE = 'https://boltin.io';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FONT = "'Barlow','Arial Narrow',Helvetica,Arial,sans-serif";

// The pack. The same list is on the thank-you page (goodies-thanks.html).
const PACK = [
  ['100 Pre-Run Fuels', 'What to eat before a run, from proper breakfasts to "I’m late, pass me a gummy bear".', '100-Pre-Run-Fuels.pdf'],
  ['Zone 2 Starter Plan', 'Four weeks of easy running, day by day, with walk breaks built in.', 'Zone-2-Starter-Plan.pdf'],
  ['Heart Rate Zones', 'Find your max heart rate and work out your own five zones.', 'Heart-Rate-Zones.pdf'],
  ['How to Run Longer', 'Seven ways to stop gassing out, plus a 12-week program.', 'Run-Longer.pdf'],
  ['Shoe Match Guide', 'Foot strike, running mechanics and which shoe suits how you run.', 'Shoe-Match-Guide.pdf']
];

function reply(code, body) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function clip(s, n) { return String(s == null ? '' : s).trim().slice(0, n); }

async function sender(method, path, body) {
  const res = await fetch(SENDER + path, {
    method,
    headers: { Authorization: 'Bearer ' + process.env.SENDER_API_TOKEN, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null; try { data = await res.json(); } catch (e) {}
  return { ok: res.ok, status: res.status, data };
}
function groupIds(record) {
  const r = (record && (record.data || record)) || {};
  const list = r.groups || r.subscriber_tags || r.tags;
  return Array.isArray(list) ? list.map(g => (g && (g.id || g.tag_id)) || g).filter(Boolean).map(String) : [];
}

function packEmail(first) {
  const rows = PACK.map(function (p, i) {
    return '<tr><td style="padding:0 0 8px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#2b2b2b" style="border-radius:12px"><tr>' +
      '<td width="54" valign="top" style="padding:16px 0 16px 18px;font-family:' + FONT + ';font-size:22px;font-weight:600;color:#F5E215">0' + (i + 1) + '</td>' +
      '<td style="padding:16px 18px 16px 0"><p style="margin:0 0 4px;font-family:' + FONT + ';font-size:18px;font-weight:600;color:#ffffff">' + esc(p[0]) + '</p>' +
      '<p style="margin:0 0 10px;font-family:' + FONT + ';font-size:15px;line-height:1.45;color:#a8a8a8">' + esc(p[1]) + '</p>' +
      '<a href="' + SITE + '/assets/goodies/' + p[2] + '" style="font-family:' + FONT + ';font-size:16px;font-weight:600;color:#F5E215">Download &rarr;</a></td></tr></table></td></tr>';
  }).join('');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">' +
    '<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&display=swap" rel="stylesheet"></head>' +
    '<body style="margin:0;padding:0;background:#000000;color:#ffffff;font-family:' + FONT + '">' +
    '<div style="display:none;max-height:0;overflow:hidden">Five guides, all yours. Save them to your phone.</div>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#000000"><tr><td align="center" style="padding:28px 14px 36px">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px">' +
    '<tr><td style="padding:0 6px 22px"><img src="' + SITE + '/assets/logo.png" alt="Boltin Ben" width="165" style="display:block;border:0;height:auto"></td></tr>' +
    '<tr><td bgcolor="#1e1e1e" style="padding:30px 24px 20px;border-radius:18px">' +
    '<p style="margin:0 0 12px;font-family:' + FONT + ';font-size:34px;line-height:1.02;font-weight:600;text-transform:uppercase;color:#F5E215">Your goodie pack is here.</p>' +
    '<p style="margin:0 0 20px;font-family:' + FONT + ';font-size:18px;line-height:1.5;color:#ffffff">' + (first ? esc(first) + ', five' : 'Five') + ' guides, all yours to keep. Save them to your phone.</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%">' + rows + '</table></td></tr>' +
    '<tr><td height="12" style="font-size:0;line-height:0">&nbsp;</td></tr>' +
    '<tr><td bgcolor="#F5E215" style="padding:26px 24px;border-radius:18px">' +
    '<p style="margin:0 0 8px;font-family:' + FONT + ';font-size:14px;font-weight:500;color:#000000">The next step</p>' +
    '<p style="margin:0 0 10px;font-family:' + FONT + ';font-size:26px;line-height:1.02;font-weight:600;text-transform:uppercase;color:#000000">The Base Builder Bible</p>' +
    '<p style="margin:0 0 18px;font-family:' + FONT + ';font-size:16px;line-height:1.5;color:#1a1a1a">The Zone 2 Starter Plan in your pack is four weeks. This is the full eight: three starting points, a test to show it worked, and The Ultimate Running Bible free.</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" bgcolor="#000000" style="border-radius:8px"><a href="' + SITE + '/base-builder?from=goodies-email" style="display:block;padding:17px 20px;font-family:' + FONT + ';font-size:17px;font-weight:600;color:#ffffff;text-decoration:none">Get the Base Builder Bible &rarr;</a></td></tr></table></td></tr>' +
    '<tr><td style="padding:22px 8px 0"><p style="margin:0 0 22px;font-family:' + FONT + ';font-size:17px;font-weight:600;color:#ffffff">Ben</p>' +
    '<p style="margin:0;font-family:' + FONT + ';font-size:13.5px;line-height:1.5;color:#777777">A link not working? Reply to this email and I’ll send it again.<br>Boltin Ben &middot; Sydney &middot; <a href="' + SITE + '" style="color:#777777">boltin.io</a></p></td></tr>' +
    '</table></td></tr></table></body></html>';
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
  let i = {};
  try { i = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { ok: false, error: 'That did not come through. Try again.' }); }
  if (i.website) return reply(200, { ok: true });

  const name = clip(i.name, 60), email = clip(i.email, 200).toLowerCase(), source = clip(i.source, 120);
  if (!EMAIL.test(email)) return reply(400, { ok: false, error: 'That email does not look right. Check it and try again.' });

  let saved = { ok: false, reason: 'not tried' }, mailed = { ok: false, reason: 'not tried' };
  try {
    if (!process.env.SENDER_API_TOKEN) saved = { ok: false, reason: 'SENDER_API_TOKEN is not set' };
    else {
      const when = new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric' });
      const fields = { '{$goodie_pack}': (when + (source ? ' | ' + source : '')).slice(0, 250) };
      const group = process.env.SENDER_GROUP_GOODIES || '';
      const created = await sender('POST', '/subscribers', { email, firstname: name || undefined, groups: group ? [group] : undefined, fields, trigger_automation: true });
      const patch = { fields };
      if (group) {
        const found = await sender('GET', '/subscribers/' + encodeURIComponent(email));
        const have = found.ok ? groupIds(found.data) : [];
        if (found.ok && !have.includes(group)) { patch.groups = have.concat(group); patch.trigger_automation = true; }
      }
      const updated = await sender('PATCH', '/subscribers/' + encodeURIComponent(email), patch);
      saved = (created.ok || updated.ok) ? { ok: true } : { ok: false, reason: 'Sender said ' + created.status + ' / ' + updated.status };
    }
  } catch (e) { saved = { ok: false, reason: e && e.message }; }

  try {
    if (!process.env.RESEND_API_KEY) mailed = { ok: false, reason: 'RESEND_API_KEY is not set' };
    else {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'Ben at Boltin Ben <hello@sparkies.app>', reply_to: 'ben@sparkies.app', to: [email],
          subject: 'Your goodie pack: 5 running guides', html: packEmail(name),
          text: 'Your goodie pack is here. Five guides, all yours to keep.\n\n' + PACK.map(p => p[0] + ': ' + SITE + '/assets/goodies/' + p[2]).join('\n') + '\n\nWhen you want the full plan, the Base Builder Bible: ' + SITE + '/base-builder\n\nBen'
        })
      });
      mailed = res.ok ? { ok: true } : { ok: false, reason: 'Resend said ' + res.status };
    }
  } catch (e) { mailed = { ok: false, reason: e && e.message }; }

  if (!saved.ok) console.error('[goodies] save:', saved.reason);
  if (!mailed.ok) console.error('[goodies] email:', mailed.reason);
  if (!saved.ok && !mailed.ok) return reply(502, { ok: false, error: 'Something went wrong on our side. Try again in a minute.' });
  return reply(200, { ok: true });
};
exports.packEmail = packEmail;
