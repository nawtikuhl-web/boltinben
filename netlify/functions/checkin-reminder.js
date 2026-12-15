// netlify/functions/checkin-reminder.js
// Runs on a schedule (netlify.toml): Thursday 20:00 UTC, which is Friday
// 7am in Sydney in summer and 6am in winter. Sends each 1:1 athlete the
// Friday check-in email, then tells Ben how it went.

const K = require('./onboarding').kit;
const { sendReminders } = require('./_checkin_send');

exports.handler = async () => {
  let out;
  try { out = await sendReminders(); } catch (e) { out = { ok: false, reason: e && e.message }; }
  console.log('[checkin-reminder]', JSON.stringify(out));

  const lines = out.reason ? ['It did not go out. Reason: ' + out.reason]
    : !out.sent && !out.failed ? ['Nobody is in the "1:1 athletes" group in Sender, so nothing was sent.']
    : ['Sent to ' + out.sent + ': ' + (out.sentTo.join(', ') || 'nobody')].concat(out.failed ? ['Failed for ' + out.failed + ': ' + out.failedFor.join(', ')] : []);
  try {
    await K.resend({ from: K.FROM_SITE, to: [K.TO], subject: 'Friday check-in: ' + (out.reason || out.failed ? 'needs a look' : 'sent to ' + (out.sent || 0)),
      text: lines.join('\n') + '\n\nThe list is the "1:1 athletes" group in Sender.' });
  } catch (e) { console.error('[checkin-reminder] note to Ben:', e && e.message); }
  return { statusCode: 200, body: 'ok' };
};
