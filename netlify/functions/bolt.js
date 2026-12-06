// netlify/functions/bolt.js
// POST /api/bolt  { name, email, mile, vdot, paces, races, zones, mhr, source, website }
// The Bolt calculator at /bolt-vdot-calc (Ben, 6 Dec 2026): mile time in,
// email, then the paces, then the Base Builder Bible.
//
// 1. Saves the person in Sender in the "Bolt calculator" group, with the
//    "Bolt calculator" field (date, VDOT, mile time, easy pace).
// 2. Emails them their paces through Resend, with the Base Builder Bible under them.
// It counts as done if either worked. The page shows the paces whatever
// happens here, so nobody is left without their result.
//
// Environment variables: SENDER_API_TOKEN, RESEND_API_KEY, SENDER_GROUP_BOLT (optional).
// "website" is a honeypot. House rule: no em dashes.

const SENDER = 'https://api.sender.net/v2';
const SITE = 'https://boltin.io';
const GROUP = process.env.SENDER_GROUP_BOLT || 'bklyNX';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FONT = "'Barlow','Arial Narrow',Helvetica,Arial,sans-serif";
const TIME = /^\d{1,2}(:\d{2}){1,2}$/;      // 6:45 or 1:42:10
const RANGE = /^\d{2,3}–\d{2,3}$/;     // 120–140

const PACES = [['easy', 'Easy / Zone 2'], ['marathon', 'Marathon pace'], ['threshold', 'Threshold'], ['interval', 'Interval'], ['rep', 'Repetition']];
const RACES = [['k5', '5 km'], ['k10', '10 km'], ['k15', '15 km'], ['half', 'Half marathon'], ['full', 'Marathon']];

function reply(code, body) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function clip(s, n) { return String(s == null ? '' : s).trim().slice(0, n); }
// only values shaped like a time get into the email
function times(obj, keys) {
  const out = {};
  keys.forEach(function (k) { const v = clip(obj && obj[k[0]], 10); if (TIME.test(v)) out[k[0]] = v; });
  return out;
}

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

function rows(pairs, values, unit) {
  return pairs.filter(p => values[p[0]]).map(function (p) {
    return '<tr><td style="padding:11px 0;border-bottom:1px solid #333333;font-family:' + FONT + ';font-size:16px;color:#ffffff">' + esc(p[1]) + '</td>' +
      '<td align="right" style="padding:11px 0;border-bottom:1px solid #333333;font-family:' + FONT + ';font-size:18px;font-weight:600;color:#F5E215;white-space:nowrap">' + esc(values[p[0]]) + (unit ? ' <span style="font-size:13px;font-weight:400;color:#a8a8a8">' + unit + '</span>' : '') + '</td></tr>';
  }).join('');
}
function label(text) {
  return '<p style="margin:22px 0 4px;font-family:' + FONT + ';font-size:14px;font-weight:500;color:#a8a8a8">' + text + '</p>';
}

function pacesEmail(d) {
  const zones = d.zones.map(function (z, i) {
    return '<tr><td style="padding:11px 0;border-bottom:1px solid #333333;font-family:' + FONT + ';font-size:16px;color:#ffffff">Zone ' + (i + 1) + '</td>' +
      '<td align="right" style="padding:11px 0;border-bottom:1px solid #333333;font-family:' + FONT + ';font-size:18px;font-weight:600;color:#F5E215;white-space:nowrap">' + esc(z) + ' <span style="font-size:13px;font-weight:400;color:#a8a8a8">bpm</span></td></tr>';
  }).join('');
  const easy = d.paces.easy;
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">' +
    '<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&display=swap" rel="stylesheet"></head>' +
    '<body style="margin:0;padding:0;background:#000000;color:#ffffff;font-family:' + FONT + '">' +
    '<div style="display:none;max-height:0;overflow:hidden">Your training paces, race times and heart rate zones. Save this one.</div>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#000000"><tr><td align="center" style="padding:28px 14px 36px">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px">' +
    '<tr><td style="padding:0 6px 22px"><img src="' + SITE + '/assets/logo.png" alt="Boltin Ben" width="165" style="display:block;border:0;height:auto"></td></tr>' +
    '<tr><td bgcolor="#1e1e1e" style="padding:30px 24px 24px;border-radius:18px">' +
    '<p style="margin:0 0 12px;font-family:' + FONT + ';font-size:34px;line-height:1.02;font-weight:600;text-transform:uppercase;color:#F5E215">Your paces.</p>' +
    '<p style="margin:0;font-family:' + FONT + ';font-size:18px;line-height:1.5;color:#ffffff">' + (d.name ? esc(d.name) + ', a' : 'A') + ' ' + esc(d.mile) + ' mile gives you a VDOT of <strong>' + esc(d.vdot) + '</strong>. Save this email and retest in 4 to 8 weeks.</p>' +
    (rows(PACES, d.paces) ? label('Training paces, per km') + '<table role="presentation" cellpadding="0" cellspacing="0" width="100%">' + rows(PACES, d.paces, '/km') + '</table>' : '') +
    (rows(RACES, d.races) ? label('Race predictions') + '<table role="presentation" cellpadding="0" cellspacing="0" width="100%">' + rows(RACES, d.races) + '</table>' : '') +
    (zones ? label('Heart rate zones' + (d.mhr ? ', from an estimated max of ' + esc(d.mhr) + ' bpm' : '')) + '<table role="presentation" cellpadding="0" cellspacing="0" width="100%">' + zones + '</table>' : '') +
    '</td></tr>' +
    '<tr><td height="12" style="font-size:0;line-height:0">&nbsp;</td></tr>' +
    '<tr><td bgcolor="#F5E215" style="padding:26px 24px;border-radius:18px">' +
    '<p style="margin:0 0 8px;font-family:' + FONT + ';font-size:14px;font-weight:500;color:#000000">The next step</p>' +
    '<p style="margin:0 0 10px;font-family:' + FONT + ';font-size:26px;line-height:1.02;font-weight:600;text-transform:uppercase;color:#000000">' + (easy ? 'Your easy pace is ' + esc(easy) + ' /km' : 'Make easy faster') + '</p>' +
    '<p style="margin:0 0 18px;font-family:' + FONT + ';font-size:16px;line-height:1.5;color:#1a1a1a">Most runners go faster than that on their easy days, which is why they stop improving. I did it for years. The Base Builder Bible is the eight weeks that took my easy pace from 7:00 /km to 5:00 /km at the same heart rate.</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" bgcolor="#000000" style="border-radius:8px"><a href="' + SITE + '/base-builder?from=bolt-email" style="display:block;padding:17px 20px;font-family:' + FONT + ';font-size:17px;font-weight:600;color:#ffffff;text-decoration:none">Get the Base Builder Bible &rarr;</a></td></tr></table></td></tr>' +
    '<tr><td style="padding:22px 8px 0"><p style="margin:0 0 22px;font-family:' + FONT + ';font-size:17px;font-weight:600;color:#ffffff">Ben</p>' +
    '<p style="margin:0;font-family:' + FONT + ';font-size:13.5px;line-height:1.5;color:#777777">Paces follow Jack Daniels’ VDOT method. Run the calculator again any time at <a href="' + SITE + '/bolt-vdot-calc" style="color:#777777">boltin.io/bolt-vdot-calc</a>.<br>Boltin Ben &middot; Sydney</p></td></tr>' +
    '</table></td></tr></table></body></html>';
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
  let i = {};
  try { i = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { ok: false, error: 'That did not come through. Try again.' }); }
  if (i.website) return reply(200, { ok: true });

  const email = clip(i.email, 200).toLowerCase();
  if (!EMAIL.test(email)) return reply(400, { ok: false, error: 'That email does not look right. Check it and try again.' });
  const vdot = Number(i.vdot), mile = clip(i.mile, 8);
  if (!(vdot >= 30 && vdot <= 85) || !TIME.test(mile)) return reply(400, { ok: false, error: 'Enter your mile time first.' });

  const mhr = Number(i.mhr);
  const d = {
    name: clip(i.name, 60), mile, vdot: String(Math.round(vdot * 10) / 10),
    paces: times(i.paces, PACES), races: times(i.races, RACES),
    zones: (Array.isArray(i.zones) ? i.zones.slice(0, 5) : []).map(z => clip(z, 9)).filter(z => RANGE.test(z)),
    mhr: mhr >= 120 && mhr <= 230 ? String(Math.round(mhr)) : ''
  };
  const source = clip(i.source, 120);

  let saved = { ok: false, reason: 'not tried' }, mailed = { ok: false, reason: 'not tried' };
  try {
    if (!process.env.SENDER_API_TOKEN) saved = { ok: false, reason: 'SENDER_API_TOKEN is not set' };
    else {
      const when = new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric' });
      const fields = { '{$bolt_calculator}': (when + ' | VDOT ' + d.vdot + ' | mile ' + d.mile + (d.paces.easy ? ' | easy ' + d.paces.easy + ' /km' : '') + (source ? ' | ' + source : '')).slice(0, 250) };
      const created = await sender('POST', '/subscribers', { email, firstname: d.name || undefined, groups: [GROUP], fields, trigger_automation: true });
      const patch = { fields };
      const found = await sender('GET', '/subscribers/' + encodeURIComponent(email));
      const have = found.ok ? groupIds(found.data) : [];
      if (found.ok && !have.includes(GROUP)) { patch.groups = have.concat(GROUP); patch.trigger_automation = true; }
      const updated = await sender('PATCH', '/subscribers/' + encodeURIComponent(email), patch);
      saved = (created.ok || updated.ok) ? { ok: true } : { ok: false, reason: 'Sender said ' + created.status + ' / ' + updated.status };
    }
  } catch (e) { saved = { ok: false, reason: e && e.message }; }

  try {
    if (!process.env.RESEND_API_KEY) mailed = { ok: false, reason: 'RESEND_API_KEY is not set' };
    else {
      const lines = PACES.filter(p => d.paces[p[0]]).map(p => p[1] + ': ' + d.paces[p[0]] + ' /km')
        .concat(RACES.filter(p => d.races[p[0]]).map(p => p[1] + ': ' + d.races[p[0]]));
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'Ben at Boltin Ben <hello@sparkies.app>', reply_to: 'ben@sparkies.app', to: [email],
          subject: 'Your paces: VDOT ' + d.vdot, html: pacesEmail(d),
          text: 'Your paces. A ' + d.mile + ' mile gives you a VDOT of ' + d.vdot + '.\n\n' + lines.join('\n') + '\n\nThe next step, the Base Builder Bible: ' + SITE + '/base-builder\n\nBen'
        })
      });
      mailed = res.ok ? { ok: true } : { ok: false, reason: 'Resend said ' + res.status };
    }
  } catch (e) { mailed = { ok: false, reason: e && e.message }; }

  if (!saved.ok) console.error('[bolt] save:', saved.reason);
  if (!mailed.ok) console.error('[bolt] email:', mailed.reason);
  if (!saved.ok && !mailed.ok) return reply(502, { ok: false, error: 'Something went wrong on our side. Try again in a minute.' });
  return reply(200, { ok: true });
};
exports.pacesEmail = pacesEmail;
