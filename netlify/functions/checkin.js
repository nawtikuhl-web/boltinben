// netlify/functions/checkin.js
// POST /api/checkin  { ...the weekly check-in form at /1on1/check-in }
// GET  /api/checkin?remind=me   sends the Friday email to Ben only, as a test.
//
// The weekly check-in for 1:1 athletes (Ben, 15 Dec 2026). Each one is
// 1. saved to the Sparkies Supabase table coaching_checkins with the service
//    key (the SQL is in sparkies-running/_supabase_migrations/coaching_checkins.sql), and
// 2. emailed to Ben, with the things to read first at the top.
// It counts as done if either worked. If the save fails the email says so.
//
// The Friday email that asks for it is checkin-reminder.js.
// Environment variables: SUPABASE_SERVICE_KEY, RESEND_API_KEY, CONTACT_TO.
// "website" is a honeypot. House rule: no em dashes.

const K = require('./onboarding').kit;
const { sendReminders } = require('./_checkin_send');

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DONE = ['all', 'most', 'about half', 'hardly any'];
const PAIN = ['none', 'niggle', 'pain'];
const CYCLE = ['period this week', 'due next week', 'neither'];

function reply(code, body) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}
function text(v, n) { const s = String(v == null ? '' : v).trim().slice(0, n || 1500); return s || null; }
function num(v, lo, hi, dp) { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); if (!isFinite(n) || n < lo || n > hi) return null; const m = Math.pow(10, dp || 0); return Math.round(n * m) / m; }
function score(v) { return num(v, 1, 5); }
function oneOf(v, list) { const s = String(v == null ? '' : v).trim().toLowerCase(); return list.includes(s) ? s : null; }

// The Monday of this week in Sydney, as YYYY-MM-DD.
function weekOf() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(new Date());
  const g = t => p.find(x => x.type === t).value;
  const d = new Date(Date.UTC(+g('year'), +g('month') - 1, +g('day')));
  d.setUTCDate(d.getUTCDate() - ((DAYS.indexOf(g('weekday')) + 7) % 7));
  return d.toISOString().slice(0, 10);
}

function toRow(i) {
  const days = (Array.isArray(i.unavailable_days) ? i.unavailable_days : []).filter(d => DAYS.includes(d));
  return {
    week_of: weekOf(),
    name: text(i.name, 120), email: (text(i.email, 200) || '').toLowerCase(),
    week_rating: score(i.week_rating), sessions_done: oneOf(i.sessions_done, DONE), missed: text(i.missed),
    win: text(i.win), struggle: text(i.struggle),
    energy: score(i.energy), legs: score(i.legs), stress: score(i.stress), motivation: score(i.motivation),
    pain: oneOf(i.pain, PAIN), pain_notes: text(i.pain_notes),
    resting_hr: num(i.resting_hr, 25, 130), avg_hrv: num(i.avg_hrv, 5, 250, 1), easy_run_hr: num(i.easy_run_hr, 60, 220),
    sleep_hours: num(i.sleep_hours, 0, 16, 1), sleep_quality: score(i.sleep_quality),
    fuelling: score(i.fuelling), food_notes: text(i.food_notes),
    cycle: oneOf(i.cycle, CYCLE),
    next_week: text(i.next_week), unavailable_days: days,
    question: text(i.question), source: text(i.source, 200)
  };
}

const of5 = v => v == null ? null : v + ' out of 5';
const PAIN_LABEL = { none: 'Nothing hurting', niggle: 'A niggle', pain: 'Pain that changed my running' };
const CYCLE_LABEL = { 'period this week': 'Period this week', 'due next week': 'Period due next week', neither: 'Neither' };
const DONE_LABEL = { all: 'All of them', most: 'Most of them', 'about half': 'About half', 'hardly any': 'Hardly any' };

function summary(r) {
  const sec = (title, rows) => [title, rows.filter(([, v]) => v !== null && v !== undefined && v !== '')];
  return [
    sec('The week', [['How it went', of5(r.week_rating)], ['Sessions done', DONE_LABEL[r.sessions_done]], ['What got missed', r.missed], ['Win of the week', r.win], ['Struggled with', r.struggle]]),
    sec('How the body feels', [['Energy', of5(r.energy)], ['Legs (5 is fresh)', of5(r.legs)], ['Stress (5 is calm)', of5(r.stress)], ['Motivation', of5(r.motivation)], ['Pain or niggles', PAIN_LABEL[r.pain]], ['Where and when', r.pain_notes]]),
    sec('Numbers', [['Resting heart rate', r.resting_hr != null ? r.resting_hr + ' bpm' : null], ['HRV', r.avg_hrv != null ? r.avg_hrv + ' ms' : null], ['Heart rate on easy runs', r.easy_run_hr != null ? r.easy_run_hr + ' bpm' : null]]),
    sec('Sleep and food', [['Sleep a night', r.sleep_hours != null ? r.sleep_hours + ' hours' : null], ['Sleep quality', of5(r.sleep_quality)], ['Fuelling', of5(r.fuelling)], ['Food notes', r.food_notes], ['Cycle', CYCLE_LABEL[r.cycle]]]),
    sec('Next week', [['Coming up', r.next_week], ['Days they can’t train', r.unavailable_days.length ? r.unavailable_days.join(', ') : null], ['Question for you', r.question]])
  ].filter(([, rows]) => rows.length);
}

// Things Ben should see before anything else.
function flags(r, saved) {
  const f = [];
  if (saved && !saved.ok) f.push('NOT saved to the database. Reason: ' + String(saved.reason || 'unknown').slice(0, 220));
  if (r.pain === 'pain') f.push('Pain that changed their running.');
  else if (r.pain === 'niggle') f.push('Has a niggle.');
  if (r.sessions_done === 'hardly any' || r.sessions_done === 'about half') f.push('Sessions done: ' + DONE_LABEL[r.sessions_done].toLowerCase() + '.');
  if (r.week_rating != null && r.week_rating <= 2) f.push('Rated the week ' + r.week_rating + ' out of 5.');
  if (r.energy != null && r.energy <= 2) f.push('Energy is low (' + r.energy + ' out of 5).');
  if (r.legs != null && r.legs <= 2) f.push('Legs are heavy (' + r.legs + ' out of 5).');
  if (r.stress != null && r.stress <= 2) f.push('Stress is high (' + r.stress + ' out of 5 for calm).');
  if (r.sleep_hours != null && r.sleep_hours < 6) f.push('Sleeping ' + r.sleep_hours + ' hours a night.');
  if (r.fuelling != null && r.fuelling <= 2) f.push('Fuelling rated ' + r.fuelling + ' out of 5.');
  if (r.cycle === 'period this week' || r.cycle === 'due next week') f.push(CYCLE_LABEL[r.cycle] + '.');
  if (r.unavailable_days.length) f.push('Can’t train next week: ' + r.unavailable_days.join(', ') + '.');
  if (r.question) f.push('Asked you a question.');
  return f;
}

function benEmail(r, sections, saved) {
  const first = r.name.split(/\s+/)[0];
  const fl = flags(r, saved);
  const inner =
    K.headTile({ eyebrow: 'Weekly check-in · week of ' + r.week_of, title: r.name, lede: r.struggle || r.win || 'No notes this week.' }) + K.GAP +
    K.statRow([['Week, out of 5', r.week_rating], ['Sleep, hours', r.sleep_hours], ['Resting HR', r.resting_hr], ['HRV, ms', r.avg_hrv]]) +
    (fl.length ? '<tr><td bgcolor="' + K.YELLOW + '" style="padding:20px 24px;border-radius:18px">' +
      '<p style="margin:0 0 8px;font-family:' + K.FONT + ';font-size:20px;line-height:1.05;font-weight:600;text-transform:uppercase;color:#000000">Read these first</p>' +
      fl.map(t => '<p style="margin:0 0 4px;font-family:' + K.FONT + ';font-size:16.5px;line-height:1.45;color:#000000">' + K.esc(t) + '</p>').join('') + '</td></tr>' + K.GAP : '') +
    '<tr><td>' + K.button('Reply to ' + first, 'mailto:' + r.email) + '</td></tr>' + K.GAP +
    K.answerTiles(sections);
  return K.shell(first + '’s week: ' + (fl.filter(t => !/^NOT saved/.test(t))[0] || 'nothing flagged'), inner, 'Sent from the form at boltin.io/1on1/check-in. Reply goes straight to ' + K.esc(first) + '.');
}

async function save(r) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!key) return { ok: false, reason: 'SUPABASE_SERVICE_KEY is not set' };
  const res = await fetch(K.SUPABASE_URL + '/rest/v1/coaching_checkins', {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(r)
  });
  if (res.ok) return { ok: true };
  let d = ''; try { d = (await res.text()).slice(0, 300); } catch (e) {}
  return { ok: false, reason: 'Supabase said ' + res.status + ' ' + d };
}

exports.handler = async (event) => {
  // A test of the Friday email. It only ever goes to Ben's own address.
  if (event.httpMethod === 'GET' && (event.queryStringParameters || {}).remind === 'me') {
    const out = await sendReminders({ only: K.TO });
    return reply(out.ok ? 200 : 502, out);
  }
  if (event.httpMethod !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
  let input;
  try { input = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { ok: false, error: 'That did not come through. Try again.' }); }
  if (input.website) return reply(200, { ok: true });

  const r = toRow(input);
  if (!r.name) return reply(400, { ok: false, error: 'Add your name.' });
  if (!K.EMAIL.test(r.email)) return reply(400, { ok: false, error: 'That email does not look right.' });
  if (r.week_rating == null) return reply(400, { ok: false, error: 'Tell me how the week went, 1 to 5.' });

  const sections = summary(r);
  const plain = 'Weekly check-in: ' + r.name + ' (week of ' + r.week_of + ')\n\n' + sections.map(([title, rows]) => title.toUpperCase() + '\n' + rows.map(([k, v]) => k + ': ' + v).join('\n')).join('\n\n');

  let saved = { ok: false, reason: 'not tried' }, toBen = { ok: false, reason: 'not tried' };
  try { saved = await save(r); } catch (e) { saved = { ok: false, reason: e && e.message }; }
  try {
    const fl = flags(r, saved).filter(t => !/^NOT saved/.test(t));
    toBen = await K.resend({ from: K.FROM_SITE, to: [K.TO], reply_to: r.email,
      subject: 'Check-in: ' + r.name + (r.week_rating != null ? ' (' + r.week_rating + '/5' + (fl.length ? ', ' + fl.length + ' to read' : '') + ')' : ''),
      html: benEmail(r, sections, saved), text: (saved.ok ? '' : 'NOT SAVED TO THE DATABASE: ' + saved.reason + '\n\n') + plain });
  } catch (e) { toBen = { ok: false, reason: e && e.message }; }

  if (!saved.ok) console.error('[checkin] save:', saved.reason);
  if (!toBen.ok) console.error('[checkin] email to Ben:', toBen.reason);
  if (!saved.ok && !toBen.ok) return reply(502, { ok: false, error: 'Something went wrong on our side. Try again in a minute, or email ben@sparkies.app.' });
  return reply(200, { ok: true });
};
exports.benEmail = benEmail; exports.toRow = toRow; exports.summary = summary;
