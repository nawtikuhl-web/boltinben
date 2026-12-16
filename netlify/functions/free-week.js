// netlify/functions/free-week.js
// POST /api/free-week  { name, email, plan, source, website }
// The free week of The Base Builder Bible at /base-builder/free-week: week 1
// of the start the person picked, for an email address.
//
// 1. Saves the person in Sender with the "Free week" field (which start, the
//    date and where they came from). They join the "Base Builder free week"
//    group (e1DGZR, or SENDER_GROUP_FREE_WEEK); the follow-up emails that sell the
//    book are a Sender automation triggered by joining that group.
// 2. Emails them their week through Resend.
// It counts as done if either worked. The thank-you page shows the week too.
//
// The week itself lives in /free-week-data.js, shared with the thank-you page.
// While that file says ready: false this function refuses.
//
// Environment variables: SENDER_API_TOKEN, RESEND_API_KEY, SENDER_GROUP_FREE_WEEK (optional).
// "website" is a honeypot. House rule: no em dashes.

const WEEK = require('../../free-week-data.js');

const SENDER = 'https://api.sender.net/v2';
const SITE = 'https://boltin.io';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FONT = "'Barlow','Arial Narrow',Helvetica,Arial,sans-serif";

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

function p(style, html) { return '<p style="margin:0;font-family:' + FONT + ';' + style + '">' + html + '</p>'; }

function sessionTile(s) {
  return '<tr><td style="padding:0 0 8px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#2b2b2b" style="border-radius:12px"><tr>' +
    '<td style="padding:18px 6px 18px 18px" valign="top">' +
    p('font-size:14px;font-weight:500;color:#a8a8a8;padding-bottom:4px', esc(s.day) + (s.tag ? ' &middot; <span style="color:#F5E215">' + esc(s.tag) + '</span>' : '')) +
    p('font-size:20px;line-height:1.1;font-weight:600;text-transform:uppercase;color:#ffffff;padding-bottom:10px', esc(s.name)) +
    p('font-size:16px;line-height:1.45;color:#ffffff;padding-bottom:8px', esc(s.what)) +
    (s.note ? p('font-size:15px;line-height:1.45;color:#a8a8a8', esc(s.note)) : '') + '</td>' +
    '<td width="84" valign="top" align="right" style="padding:16px 18px 18px 0">' +
    p('font-size:34px;line-height:1;font-weight:600;color:#F5E215', esc(s.mins)) +
    p('font-size:12.5px;line-height:1.3;color:#a8a8a8;padding-top:4px', esc(s.unit)) + '</td></tr></table></td></tr>';
}

function weekEmail(first, plan) {
  const test = (plan.test || []).map(function (t, i) {
    if (plan.testSteps === false) return '<tr><td style="padding:0 0 12px;font-family:' + FONT + ';font-size:16px;line-height:1.5;color:#ffffff">' + esc(t) + '</td></tr>';
    return '<tr><td width="30" valign="top" style=""padding:0 0 10px;font-family:' + FONT + ';font-size:16px;font-weight:600;color:#F5E215">' + (i + 1) + '</td>' +
      '<td style="padding:0 0 10px;font-family:' + FONT + ';font-size:16px;line-height:1.45;color:#ffffff">' + esc(t) + '</td></tr>';
  }).join('');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">' +
    '<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&display=swap" rel="stylesheet"></head>' +
    '<body style="margin:0;padding:0;background:#000000;color:#ffffff;font-family:' + FONT + '">' +
    '<div style="display:none;max-height:0;overflow:hidden">Week 1 of 8, ' + esc(plan.name.toLowerCase()) + '. ' + plan.minutes + ' minutes planned.</div>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#000000"><tr><td align="center" style="padding:28px 14px 36px">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px">' +
    '<tr><td style="padding:0 6px 22px"><img src="' + SITE + '/assets/logo.png" alt="Boltin Ben" width="165" style="display:block;border:0;height:auto"></td></tr>' +
    '<tr><td bgcolor="#1e1e1e" style="padding:30px 24px 16px;border-radius:18px">' +
    p('font-size:14px;font-weight:500;color:#a8a8a8;padding-bottom:10px', esc(plan.start) + ' &middot; ' + esc(plan.name) + ' &middot; Week 1 of 8 &middot; ' + plan.minutes + ' min planned') +
    p('font-size:34px;line-height:1.02;font-weight:600;text-transform:uppercase;color:#F5E215;padding-bottom:12px', esc(plan.title || 'Your free week is here.')) +
    p('font-size:18px;line-height:1.5;color:#ffffff;padding-bottom:20px', (first ? esc(first) + ', here’s' : 'Here’s') + ' week 1 of The Base Builder Bible. ' + esc(plan.focus)) +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%">' + plan.sessions.map(sessionTile).join('') + '</table></td></tr>' +
    (test ? '<tr><td height="12" style="font-size:0;line-height:0">&nbsp;</td></tr><tr><td bgcolor="#1e1e1e" style="padding:26px 24px 16px;border-radius:18px">' +
      p('font-size:26px;line-height:1.02;font-weight:600;text-transform:uppercase;color:#ffffff;padding-bottom:16px', 'The Base Test') +
      '<table role="presentation" cellpadding="0" cellspacing="0" width="100%">' + test + '</table></td></tr>' : '') +
    (WEEK.pdf ? '<tr><td height="12" style="font-size:0;line-height:0">&nbsp;</td></tr><tr><td><table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" bgcolor="#2b2b2b" style="border-radius:8px"><a href="' + SITE + WEEK.pdf + '" style="display:block;padding:17px 20px;font-family:' + FONT + ';font-size:17px;font-weight:600;color:#ffffff;text-decoration:none">Download week 1 as a PDF &rarr;</a></td></tr></table></td></tr>' +
      '<tr><td style="padding:10px 8px 0">' + p('font-size:14.5px;line-height:1.45;color:#a8a8a8', 'The PDF has all three starts, how to find your Zone 2 and the Base Test in full.') + '</td></tr>' : '') +
    '<tr><td height="12" style="font-size:0;line-height:0">&nbsp;</td></tr>' +
    '<tr><td bgcolor="#F5E215" style="padding:26px 24px;border-radius:18px">' +
    p('font-size:14px;font-weight:500;color:#000000;padding-bottom:8px', 'When week 1 is done') +
    p('font-size:26px;line-height:1.02;font-weight:600;text-transform:uppercase;color:#000000;padding-bottom:10px', 'Weeks 2 to 8 are in the book') +
    p('font-size:16px;line-height:1.5;color:#1a1a1a;padding-bottom:18px', 'The Base Builder Bible is all eight weeks of your plan, the other two plans, the second Base Test to show it worked, and The Ultimate Running Bible free.') +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" bgcolor="#000000" style="border-radius:8px"><a href="' + SITE + '/base-builder?from=free-week-email" style="display:block;padding:17px 20px;font-family:' + FONT + ';font-size:17px;font-weight:600;color:#ffffff;text-decoration:none">Get the Base Builder Bible &rarr;</a></td></tr></table></td></tr>' +
    '<tr><td style="padding:22px 8px 0">' + p('font-size:17px;line-height:1.5;color:#ffffff;padding-bottom:14px', 'Do the first one this week and reply to tell me how it went. I read every one.') +
    p('font-size:17px;font-weight:600;color:#ffffff;padding-bottom:22px', 'Ben') +
    p('font-size:13.5px;line-height:1.5;color:#777777', 'You asked for this at boltin.io/base-builder/free-week.<br>Boltin Ben &middot; Sydney &middot; <a href="' + SITE + '" style="color:#777777">boltin.io</a>') + '</td></tr>' +
    '</table></td></tr></table></body></html>';
}

function weekText(first, plan) {
  return (first ? first + ', here’s' : 'Here’s') + ' week 1 of The Base Builder Bible (' + plan.start + ', ' + plan.name + ', ' + plan.minutes + ' minutes planned).\n\n' +
    (plan.focus ? plan.focus + '\n\n' : '') +
    plan.sessions.map(s => s.day.toUpperCase() + ': ' + s.name + (s.mins ? ' (' + s.mins + ' ' + s.unit + ')' : '') + '\n' + s.what + (s.note ? '\n' + s.note : '')).join('\n\n') +
    ((plan.test || []).length ? '\n\nTHE BASE TEST\n' + plan.test.map((t, i) => (plan.testSteps === false ? '' : (i + 1) + '. ') + t).join('\n') : '') +
    (WEEK.pdf ? '\n\nThe whole week as a PDF: ' + SITE + WEEK.pdf : '') +
    '\n\nWhen week 1 is done, weeks 2 to 8 are in the book: ' + SITE + '/base-builder?from=free-week-email\n\nBen';
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
  let i = {};
  try { i = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { ok: false, error: 'That did not come through. Try again.' }); }
  if (i.website) return reply(200, { ok: true });
  if (!WEEK.ready) return reply(503, { ok: false, error: 'The free week is not open yet. Try again soon.' });

  const name = clip(i.name, 60), email = clip(i.email, 200).toLowerCase(), source = clip(i.source, 120);
  const plan = WEEK.plans[clip(i.plan, 20)];
  if (!plan) return reply(400, { ok: false, error: 'Pick your start point first.' });
  if (!EMAIL.test(email)) return reply(400, { ok: false, error: 'That email does not look right. Check it and try again.' });

  let saved = { ok: false, reason: 'not tried' }, mailed = { ok: false, reason: 'not tried' };
  try {
    if (!process.env.SENDER_API_TOKEN) saved = { ok: false, reason: 'SENDER_API_TOKEN is not set' };
    else {
      const when = new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric' });
      const fields = { '{$free_week}': (plan.name + ' | ' + when + (source ? ' | ' + source : '')).slice(0, 250) };
      const group = process.env.SENDER_GROUP_FREE_WEEK || 'e1DGZR';   // the "Base Builder free week" group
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
          subject: 'Your free week of the Base Builder', html: weekEmail(name, plan), text: weekText(name, plan)
        })
      });
      mailed = res.ok ? { ok: true } : { ok: false, reason: 'Resend said ' + res.status };
    }
  } catch (e) { mailed = { ok: false, reason: e && e.message }; }

  if (!saved.ok) console.error('[free-week] save:', saved.reason);
  if (!mailed.ok) console.error('[free-week] email:', mailed.reason);
  if (!saved.ok && !mailed.ok) return reply(502, { ok: false, error: 'Something went wrong on our side. Try again in a minute.' });
  return reply(200, { ok: true });
};
exports.weekEmail = weekEmail;
exports.weekText = weekText;
