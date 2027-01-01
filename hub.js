// /1on1/hub: the 1:1 coaching hub (29 Dec 2026).
// Clients log their day, see their trends and check-ins, and read notes from
// Ben. Ben signs in at the same address and sees everyone.
// Tables and access rules: sparkies-running/_supabase_migrations/coaching_hub.sql.
// The database decides who sees what; nothing here is relied on for that.
// Everything typed by a person goes through esc() before it reaches the page.
// House rule: no em dashes.
// Sparkies shows the same hub at sparkies.app/coaching, served this very file
// (its netlify.toml points /coaching-hub.js here). That page sets HUB_IN_APP,
// and shares the app's sign-in: there is no Sign out there, because it would
// sign them out of the whole app.
(function () {
  var APP = window.HUB_IN_APP === true;
  var SB = supabase.createClient('https://ysbufbmeamjujrqfgsam.supabase.co', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzYnVmYm1lYW1qdWpycWZnc2FtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU1NDE0NjUsImV4cCI6MjA5MTExNzQ2NX0.q6rkHvsjMSCb-8O5QSB4VQxzRDpFuq52n0WT-gRpDNM');
  var app = document.getElementById('app'), out = document.getElementById('hub-out');
  var S = { coach: false, clients: [], c: null, daily: [], notes: [], checks: [], priv: null, onb: null, tab: 'today', day: today(), days: 30 };
  var WANT = (location.search.match(/[?&]tab=(notes|trends|checks)/) || [])[1];
  var INV = 'bb_hub_invite', UNIT = 'bb_hub_unit';

  // ── small helpers ──
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s, r) { return (r || app).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || app).querySelectorAll(s)); }
  function get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function put(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function today() { return iso(new Date()); }
  function at(s) { return new Date(s + 'T12:00:00'); }
  function shift(s, n) { var d = at(s); d.setDate(d.getDate() + n); return iso(d); }
  function gap(a, b) { return Math.round((at(b) - at(a)) / 864e5); }
  function nice(s) { return at(s).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function when(s) { return s === today() ? 'Today' : s === shift(today(), -1) ? 'Yesterday' : nice(s); }
  function local(ts) { return iso(new Date(ts)); }
  function first(n) { return String(n || '').trim().split(/\s+/)[0]; }
  function lb() { return !S.coach && get(UNIT) === 'lb'; }   // Ben always sees kilos; weights are stored in kilos
  function kgOut(v) { return v == null ? null : lb() ? Math.round(v * 22.0462) / 10 : Math.round(v * 10) / 10; }
  function safe(u) { return /^https:\/\//i.test(u || '') ? u : ''; }
  function ok(r) { if (r.error) throw r.error; return r.data; }
  function oops(e) {
    var m = (e && e.message) || '';
    if (/coaching_\w+.*(schema cache|does not exist)/i.test(m)) return 'The hub’s tables are not in the database yet.';
    if (/Failed to fetch|network/i.test(m)) return 'No connection. Try again in a minute.';
    if (/coaching_clients_email_idx/.test(m)) return 'You already have a client with that email.';
    if (/check constraint/i.test(m)) return 'One of those numbers looks out of range. Check it and try again.';
    return m || 'Something went wrong. Try again in a minute.';
  }
  function busy(b, on) { if (b) b.disabled = on; }

  // ── data ──
  function table(t, cols) { return SB.from(t).select(cols || '*'); }
  function loadClient(c) {
    S.c = c;
    var since = shift(today(), -180), jobs = [
      table('coaching_daily').eq('client_id', c.id).gte('log_date', since).order('log_date', { ascending: false }).then(ok),
      table('coaching_notes').eq('client_id', c.id).order('created_at', { ascending: false }).limit(200).then(ok),
      table('coaching_checkins').ilike('email', c.email.replace(/([\\%_])/g, '\\$1')).order('created_at', { ascending: false }).limit(60).then(ok)
    ];
    if (S.coach) jobs.push(
      table('coaching_private', 'notes').eq('client_id', c.id).maybeSingle().then(ok),
      table('coaching_onboarding').ilike('email', c.email.replace(/([\\%_])/g, '\\$1')).order('created_at', { ascending: false }).limit(1).then(ok));
    return Promise.all(jobs).then(function (r) { S.daily = r[0]; S.notes = r[1]; S.checks = r[2]; S.priv = r[3] || null; S.onb = (r[4] || [])[0] || null; });
  }

  // ── start ──
  var code = (location.hash.match(/invite=([a-f0-9]{64})/) || [])[1];
  if (code) { put(INV, code); history.replaceState(null, '', location.pathname); }

  function start() {
    app.innerHTML = '<p class="h-wait">Loading…</p>';
    SB.auth.getSession().then(function (r) {
      var u = r.data && r.data.session && r.data.session.user;
      if (out) out.hidden = !u;
      if (!u) return signIn();
      return SB.rpc('coaching_is_coach').then(ok).then(function (coach) {
        S.coach = coach === true;
        if (S.coach) { put(INV, ''); return roster(); }
        var inv = get(INV);
        return (inv ? SB.rpc('coaching_claim', { p_code: inv }).then(ok) : Promise.resolve('')).then(function (res) {
          put(INV, '');
          return table('coaching_clients').maybeSingle().then(ok).then(function (c) {
            if (!c) return noAccess(u.email, res === 'invalid');
            S.tab = WANT || 'today';
            return loadClient(c).then(client);
          });
        });
      });
    }).catch(fail);
  }
  function fail(e) {
    app.innerHTML = '<div class="card h-gate"><h1 class="display">That didn’t load.</h1><p>' + esc(oops(e)) + '</p><button class="btn btn-volt" id="again">Try again</button></div>';
    $('#again').onclick = start;
  }
  if (out) out.onclick = function () { SB.auth.signOut({ scope: 'local' }).then(function () { location.hash = ''; S.c = null; start(); }); };

  function signIn(mode) {
    var inv = !!get(INV), make = mode ? mode === 'make' : inv;
    app.innerHTML = '<form class="card h-gate" id="gate" novalidate><p class="h-eye">1:1 coaching</p><h1 class="display">' + (make ? 'Set up your <em>hub.</em>' : 'Your coaching <em>hub.</em>') + '</h1>' +
      '<p>' + (make ? 'Pick a password and you’re in. Already have a Sparkies account? Sign in with that instead.' : 'Log your day, see how you’re tracking and read your notes from me.') + '</p>' +
      '<div class="f"><label for="g-e">Email</label><input id="g-e" type="email" autocomplete="email" inputmode="email"></div>' +
      '<div class="f"><label for="g-p">Password</label><input id="g-p" type="password" autocomplete="' + (make ? 'new-password' : 'current-password') + '"></div>' +
      '<p class="h-msg" id="g-m" role="status"></p><button class="btn btn-volt" type="submit">' + (make ? 'Create my login' : 'Sign in') + '</button>' +
      (inv ? '<button type="button" class="h-link" id="g-s">' + (make ? 'I already have a Sparkies account' : 'I need a new login') + '</button>' : '<p class="h-small">New here? Use the invite link I sent you.</p>') +
      (make ? '' : '<button type="button" class="h-link" id="g-f">Forgot your password?</button>') + '</form>';
    var m = $('#g-m');
    if ($('#g-s')) $('#g-s').onclick = function () { signIn(make ? 'in' : 'make'); };
    if ($('#g-f')) $('#g-f').onclick = function () {
      var e = $('#g-e').value.trim(); if (!e) { m.textContent = 'Type your email first.'; return; }
      SB.auth.resetPasswordForEmail(e, { redirectTo: 'https://sparkies.app/portal.html' }).then(function (r) {
        m.textContent = r.error ? oops(r.error) : 'Check your inbox. The link opens Sparkies to set a new password (it’s the same login), then come back here.';
      });
    };
    $('#gate').onsubmit = function (ev) {
      ev.preventDefault();
      var e = $('#g-e').value.trim().toLowerCase(), p = $('#g-p').value, b = $('[type=submit]');
      if (!/^\S+@\S+\.\S{2,}$/.test(e)) { m.textContent = 'That email does not look right.'; return; }
      if (p.length < (make ? 8 : 1)) { m.textContent = make ? 'Use at least 8 characters.' : 'Type your password.'; return; }
      busy(b, true); m.textContent = 'One sec…';
      (make ? SB.auth.signUp({ email: e, password: p }) : SB.auth.signInWithPassword({ email: e, password: p })).then(function (r) {
        busy(b, false);
        if (r.error) { m.textContent = /registered/i.test(r.error.message) ? 'That email already has a Sparkies account. Tap below to sign in with it.' : /invalid login/i.test(r.error.message) ? 'That email and password don’t match.' : oops(r.error); return; }
        if (!r.data.session) { m.textContent = 'Check your inbox to confirm your email, then open my invite link again.'; return; }
        start();
      }, function (x) { busy(b, false); m.textContent = oops(x); });
    };
  }
  function noAccess(email, bad) {
    app.innerHTML = '<div class="card h-gate"><h1 class="display">' + (bad ? 'That invite has <em>expired.</em>' : 'Nearly <em>there.</em>') + '</h1><p>You’re signed in as ' + esc(email) + ', but this login isn’t linked to a coaching spot. Message me and I’ll send you a fresh invite link.</p><p>Ben</p></div>';
  }

  // ── one client: the same screens for them and for Ben ──
  var TABS = [['today', 'Log'], ['notes', 'Notes'], ['trends', 'Trends'], ['checks', 'Check-ins']];
  function client() {
    var c = S.c, tabs = S.coach ? [['about', 'Overview'], ['notes', 'Notes'], ['trends', 'Trends'], ['checks', 'Check-ins']] : TABS;
    if (!tabs.some(function (t) { return t[0] === S.tab; })) S.tab = tabs[0][0];
    var un = S.notes.filter(function (n) { return !n.read_at && n.from_coach !== S.coach; }).length;
    var race = c.race_date && c.race_date >= today() ? gap(today(), c.race_date) : null;
    app.innerHTML = (S.coach ? '<button class="h-link h-back" id="back">← All clients</button>' : '') +
      '<div class="h-head"><h1 class="display">' + (S.coach ? esc(c.name) : 'Hey <em>' + esc(first(c.name)) + '.</em>') + '</h1><p>' +
      esc([c.goal, c.race_name && c.race_name + (race == null ? '' : race === 0 ? ' is today' : ', ' + race + (race === 1 ? ' day' : ' days') + ' to go')].filter(Boolean).join(' · ')) + '</p></div>' +
      '<div class="h-tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" data-t="' + t[0] + '" aria-selected="' + (t[0] === S.tab) + '">' + t[1] + (t[0] === 'notes' && un ? ' <b class="h-n">' + un + '</b>' : '') + '</button>'; }).join('') + '</div><div id="pane"></div>';
    if ($('#back')) $('#back').onclick = function () { location.hash = ''; };
    $$('[data-t]').forEach(function (b) { b.onclick = function () { S.tab = b.dataset.t; client(); }; });
    ({ today: logPane, notes: notesPane, trends: trendsPane, checks: checksPane, about: aboutPane })[S.tab]($('#pane'));
  }

  function row(d) { return S.daily.filter(function (x) { return x.log_date === d; })[0] || {}; }
  function logPane(p) {
    var d = S.day, r = row(d), w = lb() ? 'lb' : 'kg', shut = S.c.status === 'finished';
    function num(k, l, ph, v, step) { return '<div class="f"><label for="l-' + k + '">' + l + '</label><input id="l-' + k + '" type="number" inputmode="decimal" step="' + (step || '0.1') + '" placeholder="' + ph + '" value="' + esc(v == null ? '' : v) + '"></div>'; }
    p.innerHTML = '<form class="card h-stack" id="log" novalidate><div class="h-day"><button type="button" id="d-p" aria-label="Day before">←</button><h2>' + when(d) + '</h2><button type="button" id="d-n" aria-label="Day after"' + (d >= today() ? ' disabled' : '') + '>→</button></div>' +
      '<p class="h-small">Fill in what you’ve got. All of it is optional.</p><div class="h-two">' +
      num('w', 'Weight, ' + w, w, kgOut(r.weight_kg)) + num('h', 'HRV, ms', 'ms', r.hrv) + num('r', 'Resting heart rate', 'bpm', r.resting_hr, '1') + num('s', 'Sleep, hours', 'e.g. 7.5', r.sleep_hours) + '</div>' +
      '<fieldset class="h-energy"><legend>Energy</legend><div>' + [1, 2, 3, 4, 5].map(function (n) { return '<label><input type="radio" name="en" value="' + n + '"' + (r.energy === n ? ' checked' : '') + '><span>' + n + '</span></label>'; }).join('') + '</div><p><span>Flat</span><span>Full of it</span></p></fieldset>' +
      '<div class="f"><label for="l-f">What you ate</label><textarea id="l-f" maxlength="4000" placeholder="Breakfast, lunch, dinner, snacks, and anything on the run. Rough is fine.">' + esc(r.food) + '</textarea></div>' +
      '<div class="f"><label for="l-n">Anything else</label><textarea id="l-n" class="h-short" maxlength="2000" placeholder="Niggles, stress, how the run felt">' + esc(r.note) + '</textarea></div>' +
      '<p class="h-msg" id="l-m" role="status"></p><button class="btn btn-volt" type="submit"' + (shut ? ' disabled' : '') + '>Save ' + (d === today() ? 'today' : 'this day') + '</button>' +
      '<button type="button" class="h-link" id="l-u">Use ' + (lb() ? 'kilos' : 'pounds') + ' instead</button></form>';
    var dirty = false, f = $('#log'); f.oninput = function () { dirty = true; $('#l-m').textContent = ''; };
    function leave(fn) { return function () { if (dirty && !confirm('Leave without saving this day?')) return; fn(); client(); }; }
    $('#d-p').onclick = leave(function () { S.day = shift(d, -1); }); $('#d-n').onclick = leave(function () { S.day = shift(d, 1); });
    $('#l-u').onclick = leave(function () { put(UNIT, lb() ? '' : 'lb'); });
    f.onsubmit = function (ev) {
      ev.preventDefault();
      function n(k) { var v = parseFloat($('#l-' + k).value.replace(',', '.')); return isFinite(v) ? v : null; }
      var en = $('[name=en]:checked'), kg = n('w');
      // an untouched weight goes back exactly as it was, so switching units never nudges it
      if (kg != null) kg = kg === kgOut(r.weight_kg) ? r.weight_kg : lb() ? Math.round(kg / 2.20462 * 100) / 100 : kg;
      var x = { client_id: S.c.id, log_date: d, updated_at: new Date().toISOString(), weight_kg: kg, hrv: n('h'), resting_hr: n('r') == null ? null : Math.round(n('r')), sleep_hours: n('s'), energy: en ? +en.value : null, food: $('#l-f').value.trim() || null, note: $('#l-n').value.trim() || null };
      var b = $('[type=submit]'); busy(b, true); $('#l-m').textContent = 'Saving…';
      SB.from('coaching_daily').upsert(x, { onConflict: 'client_id,log_date' }).then(ok).then(function () {
        S.daily = [x].concat(S.daily.filter(function (y) { return y.log_date !== d; })).sort(function (a, z) { return a.log_date < z.log_date ? 1 : -1; });
        dirty = false; r = x; busy(b, false); $('#l-m').textContent = 'Saved. Nice one.';
      }).catch(function (e) { busy(b, false); $('#l-m').textContent = oops(e); });
    };
  }

  function notesPane(p) {
    var mine = S.coach, shut = !mine && S.c.status === 'finished';
    var list = S.notes.slice().sort(function (a, b) { return (b.pinned - a.pinned) || (a.created_at < b.created_at ? 1 : -1); });
    p.innerHTML = (shut ? '' : '<form class="card h-stack" id="nf" novalidate><div class="f"><label for="n-b">' + (mine ? 'Write ' + esc(first(S.c.name)) + ' a note' : 'Send Ben a note') + '</label><textarea id="n-b" class="h-short" maxlength="6000"></textarea></div>' +
      (mine ? '<div class="f"><label for="n-l">Link to a video or file, if there is one</label><input id="n-l" type="url" inputmode="url" placeholder="https://"></div><label class="h-check"><input type="checkbox" id="n-p"> Pin it to the top</label>' : '') +
      '<p class="h-msg" id="n-m" role="status"></p><button class="btn btn-volt" type="submit">Send</button></form>') +
      (list.length ? list.map(function (n) {
        var u = safe(n.link_url), own = n.from_coach === mine;
        return '<article class="card h-note' + (n.from_coach ? '' : ' them') + '"><p class="h-eye">' + (n.from_coach ? 'Ben' : esc(first(S.c.name))) + ' · ' + when(local(n.created_at)) + (n.pinned ? ' · Pinned' : '') + (!n.read_at ? (own ? ' · Not read yet' : ' · <b>New</b>') : '') + '</p><p class="h-body">' + esc(n.body) + '</p>' +
          (u ? '<a class="btn btn-ghost" target="_blank" rel="noopener noreferrer" href="' + esc(u) + '">' + (/youtu|loom|vimeo|\.mp4|\.mov/i.test(u) ? 'Watch' : 'Open') + ' →</a>' : '') +
          (own ? '<div class="h-acts">' + (mine ? '<button class="h-link" data-pin="' + n.id + '">' + (n.pinned ? 'Unpin' : 'Pin') + '</button>' : '') + '<button class="h-link" data-del="' + n.id + '">Delete</button></div>' : '') + '</article>';
      }).join('') : '<div class="card"><p>' + (mine ? 'No notes yet.' : 'No notes from me yet. They’ll show up here.') + '</p></div>');
    if (S.notes.some(function (n) { return !n.read_at && n.from_coach !== mine; }))
      SB.rpc('coaching_mark_read', { p_client: S.c.id }).then(function (r) {
        if (r.error) return;
        S.notes.forEach(function (n) { if (n.from_coach !== mine && !n.read_at) n.read_at = new Date().toISOString(); });
        var b = $('.h-tabs .h-n'); if (b) b.remove();
      });
    $$('[data-pin]').forEach(function (b) { b.onclick = function () {
      var n = S.notes.filter(function (x) { return x.id === b.dataset.pin; })[0];
      SB.from('coaching_notes').update({ pinned: !n.pinned }).eq('id', n.id).then(ok).then(function () { n.pinned = !n.pinned; client(); }).catch(function (e) { alert(oops(e)); });
    }; });
    $$('[data-del]').forEach(function (b) { b.onclick = function () {
      if (!confirm('Delete this note?')) return;
      SB.from('coaching_notes').delete().eq('id', b.dataset.del).then(ok).then(function () { S.notes = S.notes.filter(function (x) { return x.id !== b.dataset.del; }); client(); }).catch(function (e) { alert(oops(e)); });
    }; });
    if (shut) return;
    $('#nf').onsubmit = function (ev) {
      ev.preventDefault();
      var body = $('#n-b').value.trim(), link = mine ? $('#n-l').value.trim() : '', m = $('#n-m'), b = $('#nf [type=submit]');
      if (!body) { m.textContent = 'Write something first.'; return; }
      if (link && !safe(link)) { m.textContent = 'The link needs to start with https://'; return; }
      busy(b, true); m.textContent = 'Sending…';
      SB.from('coaching_notes').insert({ client_id: S.c.id, from_coach: mine, body: body, link_url: link || null, pinned: mine && $('#n-p').checked }).select().single().then(ok).then(function (n) {
        S.notes.unshift(n);
        if (mine && !S.c.user_id) { client(); $('#n-m').textContent = 'Saved. ' + first(S.c.name) + ' will see it once they join, so no email went out.'; return; }
        return tell(n.id).then(function (sent) { client(); $('#n-m').textContent = sent ? 'Sent.' : 'Saved, but the email about it didn’t go out.'; });
      }).catch(function (e) { busy(b, false); m.textContent = oops(e); });
    };
  }
  function tell(id) {
    return SB.auth.getSession().then(function (r) {
      return fetch('/api/hub-notify', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + r.data.session.access_token }, body: JSON.stringify({ id: id }) });
    }).then(function (r) { return r.ok; }, function () { return false; });
  }

  // ── trends: one small chart per measure, each on its own scale ──
  function series(k) { return S.daily.filter(function (r) { return r[k] != null && r.log_date > shift(today(), -S.days); }).map(function (r) { return { d: r.log_date, v: k === 'weight_kg' ? kgOut(r[k]) : +r[k] }; }).reverse(); }
  function mean(a) { return a.reduce(function (t, x) { return t + x.v; }, 0) / a.length; }
  function trendsPane(p) {
    var M = [['weight_kg', 'Weight', lb() ? 'lb' : 'kg'], ['hrv', 'HRV', 'ms'], ['resting_hr', 'Resting heart rate', 'bpm'], ['sleep_hours', 'Sleep', 'hours'], ['energy', 'Energy', 'out of 5']];
    var logs = S.daily.filter(function (r) { return r.log_date > shift(today(), -S.days); });
    p.innerHTML = '<div class="h-range">' + [30, 90, 180].map(function (n) { return '<button data-r="' + n + '" aria-pressed="' + (S.days === n) + '">' + n + ' days</button>'; }).join('') + '</div><div class="h-charts">' + M.map(function (m) {
      var a = series(m[0]);
      if (!a.length) return '<div class="card h-chart"><h2>' + m[1] + '</h2><p class="h-small">Nothing logged in this stretch.</p></div>';
      return '<div class="card h-chart" data-k="' + m[0] + '" data-u="' + m[2] + '"><h2>' + m[1] + '</h2><p class="h-big"><b>' + a[a.length - 1].v + '</b> ' + m[2] + '</p><p class="h-small">Latest, ' + when(a[a.length - 1].d).toLowerCase().replace(/^(mon|tue|wed|thu|fri|sat|sun)/, function (x) { return x[0].toUpperCase() + x.slice(1); }) + '. Average ' + Math.round(mean(a) * 10) / 10 + '.</p>' + line(a, m[1]) + '<p class="h-tip" aria-hidden="true"></p></div>';
    }).join('') + '</div><div class="card h-stack"><h2>Day by day</h2>' + (logs.length ? logs.map(function (r) {
      var bits = [r.weight_kg != null && kgOut(r.weight_kg) + (lb() ? ' lb' : ' kg'), r.hrv != null && 'HRV ' + r.hrv, r.resting_hr != null && 'Resting ' + r.resting_hr, r.sleep_hours != null && r.sleep_hours + ' h sleep', r.energy != null && 'Energy ' + r.energy + '/5'].filter(Boolean);
      return '<div class="h-log"><b>' + when(r.log_date) + '</b><p>' + esc(bits.join(' · ') || 'No numbers') + '</p>' + (r.food ? '<p class="h-body"><span>Ate</span> ' + esc(r.food) + '</p>' : '') + (r.note ? '<p class="h-body"><span>Note</span> ' + esc(r.note) + '</p>' : '') + '</div>';
    }).join('') : '<p class="h-small">Nothing logged yet.</p>') + '</div>';
    $$('[data-r]').forEach(function (b) { b.onclick = function () { S.days = +b.dataset.r; client(); }; });
    $$('.h-chart svg').forEach(function (g) {
      var box = g.parentNode, a = series(box.dataset.k), pos = geo(a), tip = $('.h-tip', box), dot = $('.hit', g), ln = $('.cross', g);
      function move(e) {
        var r = g.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 320, i = 0;
        pos.forEach(function (q, j) { if (Math.abs(q[0] - x) < Math.abs(pos[i][0] - x)) i = j; });
        dot.setAttribute('cx', pos[i][0]); dot.setAttribute('cy', pos[i][1]); ln.setAttribute('x1', pos[i][0]); ln.setAttribute('x2', pos[i][0]);
        g.classList.add('on'); tip.textContent = when(a[i].d) + ': ' + a[i].v + ' ' + box.dataset.u;
      }
      g.addEventListener('pointermove', move); g.addEventListener('pointerdown', move);
      g.addEventListener('pointerleave', function () { g.classList.remove('on'); tip.textContent = ''; });
    });
  }
  function geo(a) {
    var v = a.map(function (x) { return x.v; }), lo = Math.min.apply(0, v), hi = Math.max.apply(0, v), pad = Math.max((hi - lo) * .15, .5), from = shift(today(), -S.days + 1);
    lo -= pad; hi += pad;
    return a.map(function (x) { return [6 + 308 * gap(from, x.d) / (S.days - 1), 104 - 96 * (x.v - lo) / (hi - lo)]; });
  }
  function line(a, name) {
    var q = geo(a), z = q[q.length - 1], v = a.map(function (x) { return x.v; });
    return '<svg viewBox="0 0 320 112" role="img" aria-label="' + name + ' over ' + S.days + ' days, from ' + Math.min.apply(0, v) + ' to ' + Math.max.apply(0, v) + '"><line class="grid" x1="0" x2="320" y1="8" y2="8"/><line class="grid" x1="0" x2="320" y1="56" y2="56"/><line class="grid" x1="0" x2="320" y1="104" y2="104"/><polyline points="' + q.map(function (x) { return x[0].toFixed(1) + ',' + x[1].toFixed(1); }).join(' ') + '"/><circle class="end" cx="' + z[0] + '" cy="' + z[1] + '" r="4.5"/><line class="cross" y1="4" y2="108"/><circle class="hit" r="5"/></svg><div class="h-ax"><span>' + nice(shift(today(), -S.days + 1)).replace(/^\w+,? /, '') + '</span><span>Today</span></div>';
  }

  // ── check-ins ──
  var DONE = { all: 'All of them', most: 'Most', 'about half': 'About half', 'hardly any': 'Hardly any' }, PAIN = { none: 'Nothing hurting', niggle: 'A niggle', pain: 'Pain that changed the running' }, CYC = { 'period this week': 'Period this week', 'due next week': 'Period due next week' };
  function checksPane(p) {
    function o5(v) { return v == null ? null : v + ' out of 5'; }
    p.innerHTML = (S.coach ? '' : '<div class="card t-volt h-stack"><h2>Friday check-in</h2><p>Two minutes, so I can set next week around your real week.</p><a class="btn btn-dark" href="' + (APP ? 'https://boltin.io' : '') + '/1on1/check-in?' + esc(new URLSearchParams({ n: S.c.name, e: S.c.email }).toString()) + '">Do my check-in →</a></div>') +
      (S.checks.length ? S.checks.map(function (x, i) {
        var rows = [['Sessions done', DONE[x.sessions_done]], ['Missed', x.missed], ['Win', x.win], ['Struggled with', x.struggle], ['Energy', o5(x.energy)], ['Legs (5 is fresh)', o5(x.legs)], ['Stress (5 is calm)', o5(x.stress)], ['Motivation', o5(x.motivation)], ['Pain', PAIN[x.pain]], ['Where and when', x.pain_notes], ['Resting heart rate', x.resting_hr], ['HRV', x.avg_hrv], ['Easy run heart rate', x.easy_run_hr], ['Sleep a night', x.sleep_hours == null ? null : x.sleep_hours + ' hours'], ['Sleep quality', o5(x.sleep_quality)], ['Fuelling', o5(x.fuelling)], ['Food', x.food_notes], ['Cycle', CYC[x.cycle]], ['Coming up', x.next_week], ['Can’t train', (x.unavailable_days || []).join(', ')], ['Question', x.question]];
        return '<details class="card h-ci"' + (i ? '' : ' open') + '><summary><b>Week of ' + nice(x.week_of) + '</b><span>' + (x.week_rating == null ? '' : x.week_rating + '/5') + '</span></summary>' + dl(rows) + '</details>';
      }).join('') : '<div class="card"><p>No check-ins yet.</p></div>');
  }
  function dl(rows) { return '<dl>' + rows.filter(function (r) { return r[1] != null && r[1] !== ''; }).map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>'; }

  // ── Ben only ──
  function flags(c, daily, checks) {
    var f = [], l = checks[0];
    if (!c.user_id) f.push('Hasn’t joined yet');
    if (c.status !== 'active') return f;
    if (l && gap(local(l.created_at), today()) <= 8) {
      if (l.pain === 'pain') f.push('Pain'); else if (l.pain === 'niggle') f.push('Niggle');
      if (l.week_rating != null && l.week_rating <= 2) f.push('Rough week, ' + l.week_rating + '/5');
      if (l.sessions_done === 'hardly any' || l.sessions_done === 'about half') f.push('Missed sessions');
      if (l.question) f.push('Asked a question');
    } else if (gap(c.start_date || local(c.created_at), today()) > 8) f.push('No check-in this week');
    function near(k, a, b) { return daily.filter(function (r) { var g = gap(r.log_date, today()); return r[k] != null && g >= a && g < b; }).map(function (r) { return { v: +r[k] }; }); }
    var h = near('hrv', 0, 5), hb = near('hrv', 5, 30), s = near('sleep_hours', 0, 5), w = near('weight_kg', 0, 5), wb = near('weight_kg', 10, 25);
    if (h.length >= 2 && hb.length >= 5 && mean(h) < mean(hb) * .85) f.push('HRV down');
    if (s.length >= 3 && mean(s) < 6) f.push('Sleeping under 6 hours');
    if (w.length >= 2 && wb.length >= 2 && mean(w) < mean(wb) * .97) f.push('Weight down 3%+ in two weeks');
    return f;
  }
  function roster() {
    var since = shift(today(), -30);
    return Promise.all([
      table('coaching_clients').order('name').then(ok),
      table('coaching_daily', 'client_id,log_date,weight_kg,hrv,sleep_hours').gte('log_date', since).order('log_date', { ascending: false }).limit(5000).then(ok),
      table('coaching_checkins', 'email,created_at,week_rating,pain,sessions_done,question').order('created_at', { ascending: false }).limit(500).then(ok),
      table('coaching_notes', 'client_id').eq('from_coach', false).is('read_at', null).then(ok),
      table('coaching_onboarding', 'name,email,goal,race_name,race_date,created_at').order('created_at', { ascending: false }).limit(100).then(ok)
    ]).then(function (r) {
      S.clients = r[0]; S.c = null;
      var id = (location.hash.match(/c=([0-9a-f-]{36})/) || [])[1], hit = S.clients.filter(function (c) { return c.id === id; })[0];
      if (hit) return loadClient(hit).then(client);
      var seen = {}, fresh = r[4].filter(function (o) { var e = (o.email || '').toLowerCase(); if (!e || seen[e] || S.clients.some(function (c) { return c.email.toLowerCase() === e; })) return false; return (seen[e] = true); });
      var rank = { active: 0, paused: 1, finished: 2 };
      var list = S.clients.map(function (c) {
        var d = r[1].filter(function (x) { return x.client_id === c.id; }), k = r[2].filter(function (x) { return x.email.toLowerCase() === c.email.toLowerCase(); });
        return { c: c, d: d, k: k, f: flags(c, d, k), n: r[3].filter(function (x) { return x.client_id === c.id; }).length };
      }).sort(function (a, b) { return rank[a.c.status] - rank[b.c.status] || (b.n + b.f.length) - (a.n + a.f.length); });
      app.innerHTML = '<div class="h-head"><h1 class="display">Your <em>clients.</em></h1><p>' + list.filter(function (x) { return x.c.status === 'active'; }).length + ' active</p></div>' +
        '<div class="h-list">' + (list.map(function (x) {
          var c = x.c;
          return '<a class="card h-client" href="#c=' + c.id + '"><b>' + esc(c.name) + '</b><span class="h-small">' + (c.status === 'active' ? '' : c.status[0].toUpperCase() + c.status.slice(1) + ' · ') + 'Last log: ' + (x.d[0] ? when(x.d[0].log_date) : 'none') + ' · Check-in: ' + (x.k[0] ? when(local(x.k[0].created_at)) : 'none') + '</span>' +
            (x.n || x.f.length ? '<span class="h-flags">' + (x.n ? '<i class="hot">' + x.n + (x.n > 1 ? ' new notes' : ' new note') + '</i>' : '') + x.f.map(function (t) { return '<i>' + esc(t) + '</i>'; }).join('') + '</span>' : '') + '</a>';
        }).join('') || '<div class="card"><p>No clients yet. Add your first one below.</p></div>') + '</div>' +
        '<form class="card h-stack" id="add" novalidate><h2>Add a client</h2>' +
        (fresh.length ? '<div class="f"><label for="a-o">From an onboarding form</label><select id="a-o"><option value="">Pick someone, or type below</option>' + fresh.map(function (o, i) { return '<option value="' + i + '">' + esc(o.name) + '</option>'; }).join('') + '</select></div>' : '') +
        '<div class="h-two"><div class="f"><label for="a-n">Name</label><input id="a-n"></div><div class="f"><label for="a-e">Email they check in with</label><input id="a-e" type="email"></div></div><p class="h-msg" id="a-m" role="status"></p><button class="btn btn-volt" type="submit">Add client</button></form>';
      var pick = null;
      if ($('#a-o')) $('#a-o').onchange = function () { pick = this.value === '' ? null : fresh[+this.value]; $('#a-n').value = pick ? pick.name : ''; $('#a-e').value = pick ? pick.email : ''; };
      $('#add').onsubmit = function (ev) {
        ev.preventDefault();
        var n = $('#a-n').value.trim(), e = $('#a-e').value.trim().toLowerCase(), m = $('#a-m'), b = $('#add [type=submit]');
        if (!n || !/^\S+@\S+\.\S{2,}$/.test(e)) { m.textContent = 'Add a name and an email.'; return; }
        busy(b, true);
        SB.from('coaching_clients').insert({ name: n, email: e, start_date: today(), goal: pick && pick.goal, race_name: pick && pick.race_name, race_date: pick && pick.race_date }).select().single().then(ok)
          .then(function (c) { S.tab = 'about'; location.hash = 'c=' + c.id; }).catch(function (x) { busy(b, false); m.textContent = oops(x); });
      };
    });
  }
  window.addEventListener('hashchange', function () { if (S.coach) { S.tab = 'about'; window.scrollTo(0, 0); app.innerHTML = '<p class="h-wait">Loading…</p>'; roster().catch(fail); } });

  var ONB = [['Goal', 'goal'], ['Goal time', 'goal_time'], ['Weekly km', 'weekly_km'], ['Longest run, km', 'longest_run_km'], ['Easy pace', 'easy_pace'], ['Recent results', 'recent_results'], ['Struggling with', 'struggle'], ['Days they can run', 'run_days'], ['Their week', 'week_breakdown'], ['Schedule', 'schedule_notes'], ['Injuries now', 'injuries_current'], ['Past injuries', 'injuries_past'], ['Medical', 'medical'], ['Average steps', 'avg_steps'], ['Resting heart rate', 'resting_hr'], ['HRV', 'avg_hrv'], ['Cycle', 'cycle_notes'], ['Strength', 'strength_program'], ['Food', 'food_log'], ['Fuel on runs', 'run_fuel'], ['Watch', 'watch'], ['Feedback style', 'feedback_style'], ['Anything else', 'extra']];
  function aboutPane(p) {
    var c = S.c, f = flags(c, S.daily, S.checks);
    function inp(k, l, t) { return '<div class="f"><label for="e-' + k + '">' + l + '</label><input id="e-' + k + '" type="' + (t || 'text') + '" value="' + esc(c[k]) + '"></div>'; }
    p.innerHTML = (f.length ? '<div class="card t-volt"><h2>Worth a look</h2><p>' + f.map(esc).join('. ') + '.</p></div>' : '') +
      '<div class="card h-stack"><h2>' + (c.user_id ? 'They’re in' : 'Invite them') + '</h2><p class="h-small">' + (c.user_id ? 'Lost their login, or need to use another account? A new link moves the hub to whoever opens it, and the old login loses access.' : 'Makes a private link that works once, for 14 days. Send it to ' + esc(first(c.name)) + ' and nobody else.') + '</p><button class="btn ' + (c.user_id ? 'btn-ghost' : 'btn-volt') + '" id="inv">' + (c.user_id ? 'Make a new link' : 'Make their invite link') + '</button><div id="inv-o"></div></div>' +
      '<div class="card h-stack"><h2>Private notes</h2><p class="h-small">Only you can see these.</p><textarea id="priv" aria-label="Private notes">' + esc(S.priv && S.priv.notes) + '</textarea><p class="h-msg" id="p-m" role="status"></p><button class="btn btn-ghost" id="p-s">Save</button></div>' +
      '<form class="card h-stack" id="ed" novalidate><h2>Details</h2><div class="h-two">' + inp('name', 'Name') + inp('email', 'Email they check in with', 'email') + inp('goal', 'Goal') + inp('race_name', 'Race') + inp('race_date', 'Race date', 'date') + inp('start_date', 'Started', 'date') +
      '<div class="f"><label for="e-status">Status</label><select id="e-status">' + [['active', 'Active'], ['paused', 'Paused'], ['finished', 'Finished (can read, not add)']].map(function (s) { return '<option value="' + s[0] + '"' + (c.status === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></div></div><p class="h-msg" id="e-m" role="status"></p><button class="btn btn-ghost" type="submit">Save details</button><button type="button" class="h-link" id="rm">Delete this client and everything they logged</button></form>' +
      (S.onb ? '<details class="card h-ci"><summary><b>Onboarding answers</b></summary>' + dl(ONB.map(function (o) { var v = S.onb[o[1]]; return [o[0], Array.isArray(v) ? v.join(', ') : v]; })) + '</details>' : '');
    $('#inv').onclick = function () {
      if (c.user_id && !confirm('This signs ' + first(c.name) + ' out of the hub until they open the new link. Carry on?')) return;
      var b = this; busy(b, true);
      SB.rpc('coaching_invite', { p_client: c.id, p_reset: !!c.user_id }).then(ok).then(function (k) {
        c.user_id = null; busy(b, false);
        var u = 'https://boltin.io/1on1/hub#invite=' + k;
        $('#inv-o').innerHTML = '<input readonly aria-label="Invite link" value="' + u + '"><button class="btn btn-volt" id="cp">Copy the link</button>';
        $('#cp').onclick = function () { var i = $('#inv-o input'); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { $('#cp').textContent = 'Copied'; }, function () { $('#cp').textContent = 'Select and copy it above'; }); };
      }).catch(function (e) { busy(b, false); $('#inv-o').innerHTML = '<p class="h-msg">' + esc(oops(e)) + '</p>'; });
    };
    $('#p-s').onclick = function () {
      var v = $('#priv').value.trim() || null; $('#p-m').textContent = 'Saving…';
      SB.from('coaching_private').upsert({ client_id: c.id, notes: v }, { onConflict: 'client_id' }).then(ok).then(function () { S.priv = { notes: v }; $('#p-m').textContent = 'Saved.'; }).catch(function (e) { $('#p-m').textContent = oops(e); });
    };
    $('#ed').onsubmit = function (ev) {
      ev.preventDefault(); var x = {}, m = $('#e-m');
      ['name', 'email', 'goal', 'race_name', 'race_date', 'start_date', 'status'].forEach(function (k) { x[k] = $('#e-' + k).value.trim() || null; });
      if (!x.name || !x.email) { m.textContent = 'They need a name and an email.'; return; }
      x.email = x.email.toLowerCase(); m.textContent = 'Saving…';
      SB.from('coaching_clients').update(x).eq('id', c.id).select().single().then(ok).then(function (n) { return loadClient(n); }).then(function () { client(); $('#e-m').textContent = 'Saved.'; }).catch(function (e) { m.textContent = oops(e); });
    };
    $('#rm').onclick = function () {
      if (prompt('This deletes their logs and notes for good. Check-ins and onboarding stay. Type ' + first(c.name) + ' to confirm.') !== first(c.name)) return;
      SB.from('coaching_clients').delete().eq('id', c.id).then(ok).then(function () { location.hash = ''; }).catch(function (e) { $('#e-m').textContent = oops(e); });
    };
  }
  start();
})();
