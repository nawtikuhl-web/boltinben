// netlify/functions/hub-notify.js
// POST /api/hub-notify  { id }  with the signed-in person's token.
// Emails the other side when a note is added in the coaching hub: the client
// when Ben writes, Ben when a client replies. The note's words are not in the
// email, only that there is one.
//
// The note is read back with the caller's own token, so the database's access
// rules decide what they may ask about. No service key is used here.
// Environment variables: RESEND_API_KEY, CONTACT_TO. House rule: no em dashes.

const K = require('./onboarding').kit;
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzYnVmYm1lYW1qdWpycWZnc2FtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU1NDE0NjUsImV4cCI6MjA5MTExNzQ2NX0.q6rkHvsjMSCb-8O5QSB4VQxzRDpFuq52n0WT-gRpDNM';   // the public key
const HUB = 'https://boltin.io/1on1/hub';
const UUID = /^[0-9a-f-]{36}$/i;

function reply(code, body) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}
async function call(path, auth, body) {
  const res = await fetch(K.SUPABASE_URL + '/rest/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: ANON, Authorization: auth, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  return res.ok ? res.json() : null;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { ok: false });
  const auth = event.headers.authorization || event.headers.Authorization || '';
  let id = ''; try { id = String(JSON.parse(event.body || '{}').id || ''); } catch (e) {}
  if (!/^Bearer .+/.test(auth) || !UUID.test(id)) return reply(400, { ok: false });

  const rows = await call('coaching_notes?select=from_coach,created_at,coaching_clients(name,email)&id=eq.' + id, auth);
  const n = rows && rows[0], c = n && n.coaching_clients;
  if (!c) return reply(404, { ok: false });
  // only for a note that was just written, by the side that is asking
  if (Date.now() - Date.parse(n.created_at) > 120000) return reply(409, { ok: false });
  if ((await call('rpc/coaching_is_coach', auth, {})) !== n.from_coach) return reply(403, { ok: false });

  const first = c.name.trim().split(/\s+/)[0];
  const title = n.from_coach ? first + ', you’ve got a note from me.' : first + ' replied.';
  const lede = n.from_coach ? 'It’s in your coaching hub, along with your log and your check-ins.' : 'It’s waiting in the coaching hub.';
  const out = await K.resend({
    from: n.from_coach ? K.FROM_BEN : K.FROM_SITE, to: [n.from_coach ? c.email : K.TO], reply_to: n.from_coach ? K.REPLY_BEN : c.email,
    subject: n.from_coach ? 'A note from Ben' : 'Coaching hub: ' + c.name + ' replied',
    html: K.shell(lede, K.headTile({ eyebrow: '1:1 coaching', title, lede }) + K.GAP + '<tr><td>' + K.button('Open the hub', HUB) + '</td></tr>',
      n.from_coach ? 'You get this because you’re one of my 1:1 athletes.' : 'Sent by the hub at boltin.io/1on1/hub.'),
    text: title + ' ' + lede + '\n' + HUB
  });
  if (!out.ok) console.error('[hub-notify]', out.reason);
  return reply(out.ok ? 200 : 502, { ok: out.ok });
};
