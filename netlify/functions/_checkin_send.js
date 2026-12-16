// netlify/functions/_checkin_send.js
// Sends the Friday check-in email to every 1:1 athlete.
// The roster is the "1:1 athletes" group in Sender (id enPgk5): add someone to
// that group and they get the email from the next Friday; take them out and it
// stops. The email itself goes through Resend, like the other coaching emails,
// with a link to /1on1/check-in that already has their name and email in it.
// Ben gets a short note each Friday saying who it went to, or why it did not.
//
// Environment variables: SENDER_API_TOKEN, RESEND_API_KEY,
// SENDER_GROUP_ATHLETES (optional), CONTACT_TO. House rule: no em dashes.

const K = require('./onboarding').kit;
const GROUP = process.env.SENDER_GROUP_ATHLETES || 'enPgk5';
const SITE = 'https://boltin.io';

async function roster() {
  if (!process.env.SENDER_API_TOKEN) return { ok: false, reason: 'SENDER_API_TOKEN is not set' };
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch('https://api.sender.net/v2/groups/' + GROUP + '/subscribers?limit=100&page=' + page, {
      headers: { Authorization: 'Bearer ' + process.env.SENDER_API_TOKEN, Accept: 'application/json' }
    });
    if (!res.ok) return { ok: false, reason: 'Sender said ' + res.status };
    const body = await res.json().catch(() => ({}));
    const list = Array.isArray(body.data) ? body.data : [];
    list.forEach(s => {
      const st = s.status && (s.status.email || s.status);
      const active = !st || /^active$/i.test(String(st));
      if (s.email && K.EMAIL.test(s.email) && active) out.push({ email: String(s.email).toLowerCase(), first: String(s.firstname || '').trim() });
    });
    const last = body.meta && body.meta.last_page;
    if (!list.length || !last || page >= last) break;
  }
  return { ok: true, people: out };
}

function link(p) {
  return SITE + '/1on1/check-in?' + new URLSearchParams({ n: p.first || '', e: p.email }).toString();
}

function reminderEmail(p) {
  const inner =
    K.headTile({ hero: '/assets/email-1on1.jpg', eyebrow: 'Friday check-in', title: (p.first ? p.first + ', how' : 'How') + ' was your week?',
      lede: 'Two minutes. Tell me how the week went, how you slept and ate, and what’s coming up, and I’ll set next week around it.' }) + K.GAP +
    '<tr><td>' + K.button('Do my check-in', link(p)) + '</td></tr>' +
    '<tr><td style="padding:22px 8px 0"><p style="margin:0 0 14px;font-family:' + K.FONT + ';font-size:16.5px;line-height:1.5;color:#ffffff">Have your watch app open for a few numbers: resting heart rate, HRV and sleep. Skip any you don’t have.</p>' +
    '<p style="margin:0;font-family:' + K.FONT + ';font-size:17px;font-weight:600;color:#ffffff">Ben</p></td></tr>';
  return K.shell('Two minutes, so I can set next week around your real week.', inner, 'You get this each Friday as one of my 1:1 athletes. Reply any time.');
}

// opts.only: send to that one address and nobody else (the test).
async function sendReminders(opts) {
  const only = opts && opts.only;
  let people;
  if (only) people = [{ email: only, first: 'Ben' }];
  else { const r = await roster(); if (!r.ok) return r; people = r.people; }

  const sent = [], failed = [];
  for (const p of people) {
    let out;
    try {
      out = await K.resend({ from: K.FROM_BEN, to: [p.email], reply_to: K.REPLY_BEN, subject: (p.first ? p.first + ', your' : 'Your') + ' Friday check-in',
        html: reminderEmail(p), text: 'How was your week? Two minutes, so I can set next week around it:\n' + link(p) + '\n\nBen' });
    } catch (e) { out = { ok: false, reason: e && e.message }; }
    (out.ok ? sent : failed).push(p.email + (out.ok ? '' : ' (' + out.reason + ')'));
  }
  return { ok: failed.length === 0, sent: sent.length, failed: failed.length, sentTo: sent, failedFor: failed };
}

module.exports = { sendReminders, reminderEmail, roster };
