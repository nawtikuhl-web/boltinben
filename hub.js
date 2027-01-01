// /1on1/hub: the 1:1 coaching hub (29 Dec 2026).
// Clients log their day, see their trends and check-ins, and read notes from
// Ben. Ben signs in at the same address and sees everyone.
// Tables and access rules: sparkies-running/_supabase_migrations/coaching_hub.sql,
// and coaching_food.sql for the Food tab. Until that second one has been run
// there is no Food tab, and food stays a box on the Log screen.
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
  var S = { coach: false, clients: [], c: null, daily: [], notes: [], checks: [], meals: null, goal: null, draft: null, pics: {}, priv: null, onb: null, tab: 'today', day: today(), days: 30, met: 'kcal', was: {}, enter: true };
  var CALM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var WANT = (location.search.match(/[?&]tab=(notes|trends|checks|food)/) || [])[1];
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
  var BACK = 120;   // days of meals kept to hand
  function noTable(e) { if (e && (e.code === 'PGRST205' || e.code === '42P01' || /schema cache|does not exist|no table/i.test(e.message || ''))) return null; throw e; }
  function loadClient(c) {
    if (!S.c || S.c.id !== c.id) S.draft = null;
    S.c = c;
    var since = shift(today(), -180), jobs = [
      table('coaching_daily').eq('client_id', c.id).gte('log_date', since).order('log_date', { ascending: false }).then(ok),
      table('coaching_notes').eq('client_id', c.id).order('created_at', { ascending: false }).limit(200).then(ok),
      table('coaching_checkins').ilike('email', c.email.replace(/([\\%_])/g, '\\$1')).order('created_at', { ascending: false }).limit(60).then(ok),
      // null means coaching_food.sql has not been run: everything else carries on
      table('coaching_meals').eq('client_id', c.id).gte('log_date', shift(today(), -BACK)).order('log_date', { ascending: false }).order('created_at', { ascending: false }).then(ok).then(null, noTable),
      table('coaching_targets').eq('client_id', c.id).maybeSingle().then(ok).then(null, noTable)
    ];
    if (S.coach) jobs.push(
      table('coaching_private', 'notes').eq('client_id', c.id).maybeSingle().then(ok),
      table('coaching_onboarding').ilike('email', c.email.replace(/([\\%_])/g, '\\$1')).order('created_at', { ascending: false }).limit(1).then(ok));
    return Promise.all(jobs).then(function (r) { S.daily = r[0]; S.notes = r[1]; S.checks = r[2]; S.meals = r[3]; S.goal = r[4] || {}; S.priv = r[5] || null; S.onb = (r[6] || [])[0] || null; });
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
  var TABS = [['today', 'Log'], ['food', 'Food'], ['notes', 'Notes'], ['trends', 'Progress'], ['checks', 'Check-ins']];
  function client() {
    var c = S.c, tabs = S.coach ? [['about', 'Overview'], ['food', 'Food'], ['notes', 'Notes'], ['trends', 'Progress'], ['checks', 'Check-ins']] : TABS;
    if (!S.meals) tabs = tabs.filter(function (t) { return t[0] !== 'food'; });
    if (!tabs.some(function (t) { return t[0] === S.tab; })) S.tab = tabs[0][0];
    var un = S.notes.filter(function (n) { return !n.read_at && n.from_coach !== S.coach; }).length;
    var race = c.race_date && c.race_date >= today() ? gap(today(), c.race_date) : null;
    foodCss();
    app.innerHTML = (S.coach ? '<button class="h-link h-back" id="back">← All clients</button>' : '') +
      '<div class="h-head"><h1 class="display">' + (S.coach ? esc(c.name) : 'Hey <em>' + esc(first(c.name)) + '.</em>') + '</h1><p>' +
      esc([c.goal, c.race_name && c.race_name + (race == null ? '' : race === 0 ? ' is today' : ', ' + race + (race === 1 ? ' day' : ' days') + ' to go')].filter(Boolean).join(' · ')) + '</p>' + road(c) + '</div>' +
      '<div class="h-tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" data-t="' + t[0] + '" aria-selected="' + (t[0] === S.tab) + '">' + t[1] + (t[0] === 'notes' && un ? ' <b class="h-n">' + un + '</b>' : '') + '</button>'; }).join('') + '</div><div id="pane"></div>';
    if ($('#back')) $('#back').onclick = function () { location.hash = ''; };
    $$('[data-t]').forEach(function (b) { b.onclick = function () { S.tab = b.dataset.t; S.enter = true; client(); }; });
    ({ today: logPane, food: foodPane, notes: notesPane, trends: trendsPane, checks: checksPane, about: aboutPane })[S.tab]($('#pane'));
    if (S.enter) $('#pane').classList.add('fd-go');
    S.enter = false; move();
  }

  function row(d) { return S.daily.filter(function (x) { return x.log_date === d; })[0] || {}; }
  function logPane(p) {
    var d = S.day, r = row(d), w = lb() ? 'lb' : 'kg', shut = S.c.status === 'finished';
    function num(k, l, ph, v, step) { return '<div class="f"><label for="l-' + k + '">' + l + '</label><input id="l-' + k + '" type="number" inputmode="decimal" step="' + (step || '0.1') + '" placeholder="' + ph + '" value="' + esc(v == null ? '' : v) + '"></div>'; }
    p.innerHTML = '<form class="card h-stack" id="log" novalidate><div class="h-day"><button type="button" id="d-p" aria-label="Day before">←</button><h2>' + when(d) + '</h2><button type="button" id="d-n" aria-label="Day after"' + (d >= today() ? ' disabled' : '') + '>→</button></div>' +
      '<p class="h-small">Fill in what you’ve got. All of it is optional.</p><div class="h-two">' +
      num('w', 'Weight, ' + w, w, kgOut(r.weight_kg)) + num('h', 'HRV, ms', 'ms', r.hrv) + num('r', 'Resting heart rate', 'bpm', r.resting_hr, '1') + num('s', 'Sleep, hours', 'e.g. 7.5', r.sleep_hours) + '</div>' +
      '<fieldset class="h-energy"><legend>Energy</legend><div>' + [1, 2, 3, 4, 5].map(function (n) { return '<label><input type="radio" name="en" value="' + n + '"' + (r.energy === n ? ' checked' : '') + '><span>' + n + '</span></label>'; }).join('') + '</div><p><span>Flat</span><span>Full of it</span></p></fieldset>' +
      (S.meals && !r.food ? '' : '<div class="f"><label for="l-f">What you ate</label><textarea id="l-f" maxlength="4000" placeholder="Breakfast, lunch, dinner, snacks, and anything on the run. Rough is fine.">' + esc(r.food) + '</textarea></div>') +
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
      var x = { client_id: S.c.id, log_date: d, updated_at: new Date().toISOString(), weight_kg: kg, hrv: n('h'), resting_hr: n('r') == null ? null : Math.round(n('r')), sleep_hours: n('s'), energy: en ? +en.value : null, food: $('#l-f') ? $('#l-f').value.trim() || null : r.food || null, note: $('#l-n').value.trim() || null };
      var b = $('[type=submit]'); busy(b, true); $('#l-m').textContent = 'Saving…';
      SB.from('coaching_daily').upsert(x, { onConflict: 'client_id,log_date' }).then(ok).then(function () {
        S.daily = [x].concat(S.daily.filter(function (y) { return y.log_date !== d; })).sort(function (a, z) { return a.log_date < z.log_date ? 1 : -1; });
        dirty = false; r = x; busy(b, false); $('#l-m').textContent = 'Saved. Nice one.'; burst(b); toast(d === today() ? 'Today’s in the bank.' : when(d) + ' is in the bank.', usual(x));
      }).catch(function (e) { busy(b, false); $('#l-m').textContent = oops(e); });
    };
  }

  // ── the lively bits: rings that fill, numbers that count, a burst on a save ──
  // All of it goes quiet when a phone is set to reduce motion.
  // House rule for what gets cheered: logging, and getting enough in. Never
  // eating less, never a lighter weight, and nothing at all about food for
  // anyone whose numbers are hidden.
  var C = { kcal: 'var(--volt)', protein_g: '#8BFBB4', carbs_g: '#A78BFB', fat_g: '#FFFFFF' };
  function ring(key, pct, color, inside, label, cls) {
    return '<div class="rg ' + (cls || '') + '" role="img" aria-label="' + esc(label) + '"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="bed" cx="50" cy="50" r="44"/><circle class="arc" cx="50" cy="50" r="44" pathLength="100" data-ring="' + key + '" data-to="' + Math.max(0, Math.min(100, pct)) + '" style="stroke:' + color + '"/></svg><div>' + inside + '</div></div>';
  }
  function count(key, v) { return '<b data-n="' + key + '" data-to="' + Math.round(v) + '">' + big(v) + '</b>'; }
  function move() {
    $$('[data-ring]').forEach(function (c) {
      var k = c.dataset.ring, to = +c.dataset.to, from = CALM ? to : S.was[k] || 0;
      c.style.transition = 'none'; c.style.strokeDashoffset = 100 - from; c.style.opacity = from || to ? 1 : 0;
      c.getBoundingClientRect(); c.style.transition = ''; c.style.strokeDashoffset = 100 - to; if (!to) c.style.opacity = 0;
      S.was[k] = to;
    });
    $$('[data-n]').forEach(function (b) {
      var k = 'n' + b.dataset.n, to = +b.dataset.to, from = S.was[k] || 0, t0 = performance.now(); S.was[k] = to;
      if (CALM || from === to) return;
      b.textContent = big(from);
      (function step(t) { var x = Math.min(1, Math.max(0, (t - t0) / 900)), e = 1 - Math.pow(1 - x, 3); b.textContent = big(from + (to - from) * e); if (x < 1 && b.isConnected) requestAnimationFrame(step); else b.textContent = big(to); })(t0);
    });
  }
  function burst(el) {
    if (CALM || !el) return;
    var r = el.getBoundingClientRect(), box = document.createElement('div'), h = ''; box.className = 'bst'; box.setAttribute('aria-hidden', 'true');
    box.style.left = r.left + r.width / 2 + 'px'; box.style.top = Math.max(60, Math.min(innerHeight - 60, r.top + r.height / 2)) + 'px';
    for (var i = 0; i < 30; i++) { var a = Math.PI * 2 * i / 30 + Math.random() * .3, d = 90 + Math.random() * 130; h += '<i style="--x:' + Math.round(Math.cos(a) * d) + 'px;--y:' + Math.round(Math.sin(a) * d - 50) + 'px;--r:' + Math.round(Math.random() * 540 - 270) + 'deg;background:' + ['#F5E215', '#A78BFB', '#8BFBB4', '#FFFFFF'][i % 4] + ';animation-delay:' + Math.round(Math.random() * 70) + 'ms"></i>'; }
    box.innerHTML = h; document.body.appendChild(box); setTimeout(function () { box.remove(); }, 1500);
    try { if (navigator.vibrate) navigator.vibrate(18); } catch (e) {}
  }
  var toastT;
  function toast(head, sub) {
    var o = document.getElementById('tst'); if (!o) { o = document.createElement('div'); o.id = 'tst'; o.setAttribute('role', 'status'); document.body.appendChild(o); }
    o.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.6 4.6L19 7.4"/></svg><p><b>' + esc(head) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</p>';
    o.className = ''; o.getBoundingClientRect(); o.className = 'on'; clearTimeout(toastT); toastT = setTimeout(function () { o.className = ''; }, 4200);
  }
  // start date to race day
  function road(c) {
    if (!c.start_date || !c.race_date || c.start_date > today() || c.race_date <= today()) return '';
    var all = gap(c.start_date, c.race_date), n = gap(c.start_date, today()), w = Math.floor(n / 7) + 1, of = Math.ceil(all / 7);
    return '<div class="rd"><i aria-hidden="true"><u style="width:' + Math.max(4, n / all * 100) + '%"></u></i><p><span>Week ' + w + ' of ' + Math.max(w, of) + '</span><span>Race day</span></p></div>';
  }
  function avg(a) { return a.length ? a.reduce(function (t, x) { return t + x; }, 0) / a.length : 0; }
  function r1(n) { return Math.round(n * 10) / 10; }
  function vals(k, from, to) { return S.daily.filter(function (r) { return r[k] != null && r.log_date > shift(today(), -from) && r.log_date <= shift(today(), -to); }).map(function (r) { return +r[k]; }); }
  // one friendly line after a save, from their own last fortnight
  function usual(x) {
    var b = [['hrv', 'HRV', 3, ' ms'], ['sleep_hours', 'Sleep', .4, ' hours']];
    for (var i = 0; i < b.length; i++) {
      var k = b[i], a = S.daily.filter(function (r) { return r[k[0]] != null && r.log_date < x.log_date && r.log_date >= shift(x.log_date, -14); }).map(function (r) { return +r[k[0]]; });
      if (x[k[0]] != null && a.length >= 4 && x[k[0]] - avg(a) >= k[2]) return k[1] + ' is ' + r1(x[k[0]] - avg(a)) + k[3] + ' above your usual.';
    }
    return 'Every day you log helps me coach you better.';
  }
  function say(list, title) {
    if (!list.length) return '';
    return '<div class="card h-stack"><h2>' + title + '</h2><ul class="ins">' + list.slice(0, 3).map(function (x) { return '<li><b style="color:' + x.c + '">' + esc(x.n) + '</b><p>' + esc(x.t) + (x.msg && !S.coach ? ' <button type="button" class="h-link" data-msg>Send me a note</button>' : '') + '</p></li>'; }).join('') + '</ul></div>';
  }
  function bindSay() { $$('[data-msg]').forEach(function (b) { b.onclick = function () { S.tab = 'notes'; S.enter = true; client(); $('#n-b').focus(); }; }); }

  // full days only: two or more meals with numbers, and never today, which isn't over
  function fullDays(from, to) {
    var by = {}; S.meals.forEach(function (m) { if (m.kcal != null && m.log_date < today() && m.log_date > shift(today(), -from - 1) && m.log_date <= shift(today(), -to)) (by[m.log_date] = by[m.log_date] || []).push(m); });
    return Object.keys(by).filter(function (d) { return by[d].length > 1; }).sort().map(function (d) { return { d: d, kcal: total(by[d], 'kcal'), protein_g: total(by[d], 'protein_g'), carbs_g: total(by[d], 'carbs_g') }; });
  }
  function pick(k) { return function (x) { return x[k]; }; }
  function foodInsights() {
    var o = [], g = S.goal, a = fullDays(7, 1), b = fullDays(14, 8), all = fullDays(28, 1), P = C.protein_g;
    var eat = avg(a.map(pick('kcal')));
    if (g.kcal && a.length >= 4 && eat < g.kcal * .75) o.push({ n: big(eat), c: C.kcal, msg: 1, t: 'calories a day, a fair way under your ' + big(g.kcal) + '. If a few meals didn’t make it in, no stress. If that’s all you’re eating, tell me and we’ll sort it.' });
    var pair = []; all.forEach(function (x) { var r = row(shift(x.d, 1)); if (r.energy) pair.push([x.carbs_g, r.energy]); });
    if (pair.length >= 8) {
      pair.sort(function (x, y) { return x[0] - y[0]; }); var half = Math.floor(pair.length / 2), lo = avg(pair.slice(0, half).map(pick(1))), hi = avg(pair.slice(-half).map(pick(1)));
      if (hi - lo >= .5) o.push({ n: r1(hi) + '/5', c: C.carbs_g, t: 'is your energy the day after a bigger carb day. After a lighter one it’s ' + r1(lo) + '. Worth remembering before a long run.' });
    }
    if (g.protein_g && a.length >= 3) {
      var hit = a.filter(function (x) { return x.protein_g >= g.protein_g * .95; }).length, short = g.protein_g - avg(a.map(pick('protein_g')));
      if (hit) o.push({ n: hit + ' of ' + a.length, c: P, t: hit === a.length ? 'full days on your protein this week. That’s every one of them.' : 'full days you got to your protein this week.' });
      else if (short > 0) o.push({ n: big(short) + ' g', c: P, t: 'more protein a day gets you to target. A bit extra at breakfast is the easiest place to find it.' });
    }
    var m = ['breakfast', 'lunch', 'dinner'].map(function (k) { var v = S.meals.filter(function (x) { return x.meal === k && x.protein_g != null && x.log_date > shift(today(), -15); }).map(pick('protein_g')); return { k: k, n: v.length, v: avg(v) }; }).filter(function (x) { return x.n >= 3; }).sort(function (x, y) { return x.v - y.v; });
    if (m.length > 1 && m[m.length - 1].v - m[0].v >= 15) o.push({ n: big(m[0].v) + ' g', c: P, t: 'of protein at ' + m[0].k + ', your lightest meal for it. ' + mealName(m[m.length - 1].k) + ' brings ' + big(m[m.length - 1].v) + ' g.' });
    if (a.length >= 3 && b.length >= 3) { var up = avg(a.map(pick('protein_g'))) - avg(b.map(pick('protein_g'))); if (up >= 8) o.push({ n: '+' + big(up) + ' g', c: P, t: 'protein a day on the week before.' }); }
    if (!o.length && S.meals.length) o.push({ n: '' + S.meals.length, c: C.kcal, t: (S.meals.length === 1 ? 'meal' : 'meals') + ' logged. Get a few full days in and your patterns start showing up here.' });
    return o;
  }
  function bodyInsights() {
    var o = [], two = S.daily.filter(function (r) { return r.sleep_hours != null && r.energy && r.log_date > shift(today(), -60); }), good = two.filter(function (r) { return r.sleep_hours >= 7; }).map(pick('energy')), bad = two.filter(function (r) { return r.sleep_hours < 7; }).map(pick('energy'));
    if (good.length >= 4 && bad.length >= 4 && avg(good) - avg(bad) >= .5) o.push({ n: r1(avg(good)) + '/5', c: '#A78BFB', t: 'is your energy after 7 hours of sleep or more. Under 7 it’s ' + r1(avg(bad)) + '.' });
    [['resting_hr', 2, -1, 'Resting heart rate', ' bpm'], ['hrv', 3, 1, 'HRV', ' ms'], ['sleep_hours', .3, 1, 'Sleep', ' h']].forEach(function (k) {
      var a = vals(k[0], 14, 0), b = vals(k[0], 28, 14), d = avg(a) - avg(b); if (a.length < 4 || b.length < 4 || Math.abs(d) < k[1]) return;
      var better = d * k[2] > 0;
      o.push({ n: (d > 0 ? '+' : '−') + r1(Math.abs(d)) + k[4], c: better ? '#8BFBB4' : '#FFFFFF', msg: !better, t: k[3] + ' over the last two weeks, against the two before.' + (better ? ' Heading the right way.' : ' That can happen in a hard block. If you’re feeling flat, tell me.') });
    });
    return o;
  }

  // ── streaks and badges, worked out from the meals themselves ──
  function logged() { var o = {}; S.meals.forEach(function (m) { o[m.log_date] = 1; }); return o; }
  function streak() { var o = logged(), d = o[today()] ? today() : shift(today(), -1), n = 0; while (o[d]) { n++; d = shift(d, -1); } return n; }
  function longest() { var a = Object.keys(logged()).sort(), best = a.length ? 1 : 0, n = 1; for (var i = 1; i < a.length; i++) { n = gap(a[i - 1], a[i]) === 1 ? n + 1 : 1; best = Math.max(best, n); } return best; }
  function badges() {
    var by = {}, L = longest(), b; S.meals.forEach(function (m) { by[m.log_date] = (by[m.log_date] || 0) + (m.protein_g || 0); });
    b = [['First meal in', S.meals.length, 1, C.kcal], ['3 days running', L, 3, '#8BFBB4'], ['7 days running', L, 7, '#A78BFB'], ['25 meals logged', S.meals.length, 25, C.kcal]];
    if (S.goal.protein_g) b.push(['5 protein days', Object.keys(by).filter(function (d) { return by[d] >= S.goal.protein_g * .95; }).length, 5, '#8BFBB4']);
    b.push(['30 days logged', Object.keys(by).length, 30, '#A78BFB']);
    return b.map(function (x) { return { name: x[0], n: Math.min(x[1], x[2]), of: x[2], c: x[3], got: x[1] >= x[2] }; });
  }
  function badgeCard() {
    if (S.coach || !S.meals || hides()) return '';
    var b = badges(), got = b.filter(pick('got')).length;
    return '<div class="card h-stack"><h2>Your badges</h2><p class="h-small">' + (got ? got + ' of ' + b.length + ' so far.' : 'Log your first meal to get the first one.') + '</p><div class="bdg">' + b.map(function (x, i) {
      return '<div class="' + (x.got ? 'got' : '') + '">' + ring('b' + i, x.n / x.of * 100, x.c, '<b>' + x.of + '</b>', x.name + (x.got ? ', earned' : ', ' + x.n + ' of ' + x.of)) + '<p>' + x.name + '</p><span>' + (x.got ? 'Got it' : x.n + ' of ' + x.of) + '</span></div>';
    }).join('') + '</div></div>';
  }
  function dayTotals(d) { var l = mealsOn(d), o = {}; NUT.forEach(function (n) { o[n[0]] = total(l, n[0]); }); return o; }
  // what to say after a meal goes in: the biggest thing that just happened
  function cheer(m, was, had) {
    var hero = $('.rg.rg-big') || $('.fd-wk');
    if (hides()) { toast(mealName(m.meal) + '’s in.', 'Thanks for logging it.'); return; }
    var g = S.goal, now = dayTotals(m.log_date), fresh = badges().filter(function (b) { return b.got && had.indexOf(b.name) < 0; })[0];
    function crossed(k, at) { return g[k] && was[k] < g[k] * at && now[k] >= g[k] * at; }
    burst(hero);
    if (fresh) return toast('New badge: ' + fresh.name + '.', 'It’s on your Progress tab.');
    if (crossed('protein_g', 1)) return toast('Protein target hit.', big(now.protein_g) + ' g in. Your legs will thank you.');
    if (crossed('carbs_g', 1)) return toast('Carb target hit.', 'Tank’s full.');
    if (crossed('kcal', .95)) return toast('You’re fuelled for the day.', big(now.kcal) + ' calories in.');
    var left = g.protein_g ? g.protein_g - now.protein_g : 0;
    toast(mealName(m.meal) + '’s in.', left > 0 && m.log_date === today() ? big(left) + ' g of protein to go today.' : m.protein_g ? m.protein_g + ' g of protein in that one.' : 'Nice one.');
  }

  // ── food: meals from a photo or typed in, against the targets Ben set ──
  var NUT = [['kcal', 'Calories', ''], ['protein_g', 'Protein', ' g'], ['carbs_g', 'Carbs', ' g'], ['fat_g', 'Fat', ' g']];
  var MEAL = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack'], ['run', 'On the run']];
  function mealName(k) { return (MEAL.filter(function (m) { return m[0] === k; })[0] || MEAL[3])[1]; }
  function hides() { return !S.coach && S.goal.hide_numbers === true; }
  function mealsOn(d) { return S.meals.filter(function (m) { return m.log_date === d; }).sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; }); }
  function total(list, k) { return list.reduce(function (t, m) { return t + (m[k] || 0); }, 0); }
  function big(n) { return Math.round(n).toLocaleString('en-AU'); }
  function macros(m) { return NUT.filter(function (n) { return m[n[0]] != null; }).map(function (n) { return '<span class="mk"><i style="background:' + C[n[0]] + '"></i>' + (n[0] === 'kcal' ? big(m.kcal) + '\u00a0calories' : m[n[0]] + '\u00a0g\u00a0' + n[1].toLowerCase()) + '</span>'; }).join(' '); }
  function box() { return SB.storage.from('coaching-food'); }
  function foodCss() {
    if (document.getElementById('food-css')) return;
    var s = document.createElement('style'); s.id = 'food-css';
    s.textContent = '.h-tabs{overflow-x:auto;scrollbar-width:none}.h-tabs::-webkit-scrollbar{display:none}.h-tabs button{flex:1 0 auto;padding-left:8px;padding-right:8px}' +
      '#f-d{scroll-margin-top:84px}' +
      '.fd-add{display:grid;grid-template-columns:1fr 1fr;gap:10px}.fd-add .btn{position:relative;overflow:hidden;width:100%;color:#000}.fd-add .btn-ghost{color:var(--fg)}.fd-add input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:0}.fd-add .btn:focus-within{outline:3px solid var(--fg);outline-offset:2px}' +
      '.fd-meal{display:flex;gap:16px;align-items:flex-start}.fd-meal>div{flex:1;min-width:0;display:grid;gap:5px}.fd-meal img,.fd-none{width:84px;height:84px;border-radius:12px;object-fit:cover;background:var(--tile-2);flex:none}.fd-meal button.fd-pic{border:0;padding:0;background:none;cursor:pointer;flex:none;line-height:0}' +
      '.fd-shot{width:100%;max-height:340px;object-fit:cover;border-radius:14px;display:block}.fd-kind{display:flex;flex-wrap:wrap;gap:8px;border:0;padding:0;margin:0;min-width:0}.fd-kind label{position:relative;cursor:pointer}.fd-kind input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:pointer}.fd-kind span{display:block;background:var(--tile-2);color:var(--fg);border-radius:100px;padding:11px 16px;font-size:15.5px;font-weight:500}.fd-kind input:checked+span{background:var(--volt);color:#000}.fd-kind input:focus-visible+span{outline:3px solid var(--volt);outline-offset:2px}' +
      '.fd-four{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.fd-four input{font-family:var(--mono)}@media (max-width:560px){.fd-four{grid-template-columns:1fr 1fr}}@media (max-width:340px){.fd-add{grid-template-columns:1fr}}' +
      '#pane{scroll-margin-top:84px}.rg{position:relative;display:grid;place-items:center;aspect-ratio:1}.rg svg{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg)}.rg circle{fill:none;stroke-width:9}.rg .bed{stroke:var(--tile-2)}.rg .arc{stroke-linecap:round;stroke-dasharray:100 200;transition:stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1),opacity .2s}.rg>div{display:grid;justify-items:center;text-align:center;line-height:1.25}' +
      '.rg b{font-family:var(--mono);font-weight:500;color:var(--fg);font-variant-numeric:tabular-nums}.rgs{display:grid;gap:22px;justify-items:center}.rg.rg-big{width:min(232px,64vw)}.rg.rg-big circle{stroke-width:8}.rg.rg-big b{font-size:46px;line-height:1.05;letter-spacing:-.03em}.rg.rg-big span{font-size:16px;color:var(--mute)}' +
      '.rgs>div:last-child{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;width:100%;max-width:440px}.rg-m{text-align:center}.rg-m .rg{width:min(88px,100%);margin:0 auto 8px}.rg-m b{font-size:23px}.rg-m p{font-size:16px;font-weight:500;color:var(--fg)}.rg-m>span{font-size:14.5px;color:var(--mute)}' +
      '.fd-wk{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.fd-wk button{display:grid;gap:6px;justify-items:center;background:none;border:0;border-radius:12px;padding:8px 0;cursor:pointer;font:500 13.5px var(--body);color:var(--mute)}.fd-wk [aria-pressed=true]{background:var(--tile-2);color:var(--fg)}.fd-wk i{font-style:normal;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--tile-2);font-size:14px}.fd-wk [aria-pressed=true] i{background:rgba(255,255,255,.14)}.fd-wk .on i{background:var(--volt)}.fd-wk svg{width:22px;height:22px;fill:none;stroke:#000;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}' +
      '.stk{display:flex;align-items:center;gap:9px;font-size:16px;color:var(--mute)}.stk b{color:var(--fg);font-weight:600}.stk svg{width:22px;height:22px;fill:var(--volt);flex:none}.cam{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round;margin-right:8px;vertical-align:-5px;flex:none}' +
      '.mks{display:flex;flex-wrap:wrap;gap:4px 14px}.mk{white-space:nowrap}.mk i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}' +
      '.ins{list-style:none;margin:0;padding:0;display:grid;gap:12px}.ins li{display:grid;grid-template-columns:96px minmax(0,1fr);gap:16px;align-items:center;background:var(--tile-2);border-radius:14px;padding:16px}.ins b{font-family:var(--mono);font-weight:500;font-size:25px;line-height:1.1;letter-spacing:-.03em}.ins p{font-size:16px;line-height:1.45;color:var(--fg)}.ins .h-link{padding:0;display:inline;color:var(--volt)}' +
      '.fn-r{display:grid;grid-template-columns:repeat(4,1fr)}.h-range.fn-r button{padding:11px 2px;background:var(--tile-2);font-size:14.5px}.h-range.fn-r [aria-pressed=true]{background:var(--volt)}@media (max-width:560px){.ins li{grid-template-columns:minmax(0,1fr)!important;gap:6px!important}.fd-add .btn{padding-left:10px;padding-right:10px;white-space:nowrap!important}}.fn-a{color:var(--fg);font-weight:600}.fn{position:relative;display:flex;gap:4px;height:160px}.fn button{flex:1;min-width:0;height:100%;padding:0;border:0;background:none;display:flex;align-items:flex-end;cursor:pointer}.fn i{display:block;width:100%;border-radius:5px 5px 2px 2px;transform-origin:bottom;transition:opacity .2s}.fn .dim i{opacity:.4}.fn>u{position:absolute;left:0;right:0;height:0;border-top:2px dashed rgba(255,255,255,.6);pointer-events:none;z-index:1}' +
      '.bdg{display:grid;grid-template-columns:repeat(3,1fr);gap:20px 10px;text-align:center}.bdg .rg{width:78px;margin:0 auto 8px}.bdg .rg b{font-size:25px}.bdg p{font-size:15px;font-weight:500;line-height:1.25;color:var(--fg)}.bdg span{font-size:14px;color:var(--mute)}.bdg>div:not(.got) .rg b{opacity:.45}' +
      '.rd{margin-top:16px;max-width:440px}.rd i{display:block;height:10px;border-radius:5px;background:var(--tile-2);overflow:hidden}.rd u{display:block;height:100%;border-radius:5px;background:var(--volt)}.h-head .rd p{display:flex;justify-content:space-between;font-size:14.5px;margin-top:7px}' +
      '.scn{position:relative;overflow:hidden;border-radius:14px}.scn i{display:none}.scn.on i{display:block;position:absolute;left:0;right:0;top:0;height:45%;background:linear-gradient(to bottom,transparent,rgba(245,226,21,.5));border-bottom:3px solid #F5E215}' +
      '.bst{position:fixed;z-index:60;width:0;height:0;pointer-events:none}.bst i{position:absolute;width:9px;height:15px;border-radius:2px;transform:skewX(-24deg);opacity:0}' +
      '#tst{position:fixed;z-index:61;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));width:min(420px,calc(100vw - 28px));display:flex;align-items:center;gap:14px;background:#fff;color:#000;border-radius:16px;padding:16px 18px;pointer-events:none;transform:translate(-50%,160%);visibility:hidden;transition:transform .5s cubic-bezier(.2,1.3,.4,1),visibility 0s .5s}#tst.on{transform:translate(-50%,0);visibility:visible;transition:transform .5s cubic-bezier(.2,1.3,.4,1)}#tst svg{width:38px;height:38px;flex:none;border-radius:50%;background:#F5E215;fill:none;stroke:#000;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;padding:5px}#tst p{display:grid;gap:2px;font:400 15.5px/1.35 var(--body);color:#333;margin:0}#tst b{font-size:17px;font-weight:600;color:#000}' +
      '@media (prefers-reduced-motion:no-preference){.fd-go>*,.fd-go>.h-list>*{animation:fd-up .55s cubic-bezier(.2,.8,.2,1) backwards}.fd-go>:nth-child(2){animation-delay:.07s}.fd-go>:nth-child(3){animation-delay:.14s}.fd-go>:nth-child(4){animation-delay:.21s}.fd-go>:nth-child(n+5){animation-delay:.28s}.fd-go .ins li{animation:fd-in .5s .3s cubic-bezier(.2,.8,.2,1) backwards}.fd-go .ins li:nth-child(2){animation-delay:.42s}.fd-go .ins li:nth-child(3){animation-delay:.54s}.fn i{animation:fd-bar .6s cubic-bezier(.2,.8,.2,1) backwards}.fd-go .rd u,.rd u{transition:width 1s}' +
      '.fd-go .fd-wk path,#tst.on path{stroke-dasharray:1;animation:fd-draw .5s .25s backwards}.fd-go .got .rg{animation:fd-pop .6s .35s cubic-bezier(.2,1.5,.4,1) backwards}.pop .f{animation:fd-pop .45s cubic-bezier(.2,1.4,.4,1) backwards}.pop .f:nth-child(2){animation-delay:.08s}.pop .f:nth-child(3){animation-delay:.16s}.pop .f:nth-child(4){animation-delay:.24s}.scn.on i{animation:fd-scan 1.1s ease-in-out infinite alternate}.scn.on img{animation:fd-look 3s ease-in-out infinite}.bst i{animation:fd-fly 1.25s cubic-bezier(.1,.7,.3,1) both}' +
      '.fd-go .h-chart polyline{stroke-dasharray:1;animation:fd-draw 1.3s .2s ease-out backwards}.hubp .btn:active,.ch .btn:active,.fd-wk button:active{transform:scale(.97)}}' +
      '@keyframes fd-up{from{opacity:0;transform:translateY(18px)}}@keyframes fd-in{from{opacity:0;transform:translateX(-14px)}}@keyframes fd-bar{from{transform:scaleY(0)}}@keyframes fd-draw{from{stroke-dashoffset:1}}@keyframes fd-pop{from{opacity:0;transform:scale(.7)}}@keyframes fd-scan{from{transform:translateY(-70%)}to{transform:translateY(118%)}}@keyframes fd-look{50%{transform:scale(1.04)}}@keyframes fd-fly{0%{opacity:1;transform:translate(0,0) skewX(-24deg)}70%{opacity:1}100%{opacity:0;transform:translate(var(--x),calc(var(--y) + 120px)) rotate(var(--r)) skewX(-24deg)}}';
    document.head.appendChild(s);
  }
  function rings(d, list) {
    var g = S.goal, k = total(list, 'kcal'), base = Math.min(7, Object.keys(logged()).length);
    var mid = g.kcal ? ring('kcal', k / g.kcal * 100, C.kcal, count('kcal', k) + '<span>of ' + big(g.kcal) + '</span><span>calories</span>', big(k) + ' of ' + big(g.kcal) + ' calories', 'rg-big')
      : ring('kcal', NUT.some(function (n) { return g[n[0]]; }) ? 0 : base / 7 * 100, C.kcal, count('kcal', k) + '<span>calories</span>', big(k) + ' calories', 'rg-big');
    return '<div class="rgs">' + mid + '<div>' + NUT.slice(1).map(function (n) {
      var v = total(list, n[0]), to = g[n[0]];
      return '<div class="rg-m">' + ring(n[0], to ? v / to * 100 : 0, C[n[0]], count(n[0], v), n[1] + ', ' + big(v) + (to ? ' of ' + big(to) : '') + ' grams') + '<p>' + n[1] + '</p><span>' + (to ? 'of ' + big(to) + ' g' : 'grams') + '</span></div>';
    }).join('') + '</div></div>';
  }
  function week(d, lock) {
    var o = logged(), end = d > shift(today(), -7) ? today() : shift(d, 3), h = '', n = streak();
    for (var i = 6; i >= 0; i--) { var x = shift(end, -i); h += '<button type="button" data-day="' + x + '"' + (lock ? ' disabled' : '') + ' aria-pressed="' + (x === d) + '" aria-label="' + nice(x) + (o[x] ? ', logged' : ', nothing logged') + '" class="' + (o[x] ? 'on' : '') + '"><span>' + at(x).toLocaleDateString('en-AU', { weekday: 'short' }) + '</span><i>' + (o[x] ? '<svg viewBox="0 0 24 24"><path pathLength="1" d="M6 12.5l4 4L18 8"/></svg>' : at(x).getDate()) + '</i></button>'; }
    return '<div class="fd-wk">' + h + '</div>' + (n > 1 && !S.coach && !hides() ? '<p class="stk"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2L4 14h6l-2 8 11-13h-7z"/></svg><span><b>' + n + ' days running.</b>' + (o[today()] ? '' : ' Log something today to make it ' + (n + 1) + '.') + '</span></p>' : '');
  }
  // the last fortnight, one measure at a time
  function fortnight() {
    var k = S.met, n = NUT.filter(function (x) { return x[0] === k; })[0], g = S.goal[k], by = {}, days = [], v = [];
    S.meals.forEach(function (m) { if (m[k] != null) by[m.log_date] = (by[m.log_date] || 0) + m[k]; });
    for (var i = 13; i >= 0; i--) { var d = shift(today(), -i); days.push(d); if (by[d] != null && i) v.push(by[d]); }
    if (!v.length) return '';
    var top = Math.max.apply(0, days.map(function (d) { return by[d] || 0; }).concat(g || 0)) * 1.08;
    return '<div class="card h-stack"><h2>Last 14 days</h2><div class="h-range fn-r">' + NUT.map(function (x) { return '<button type="button" data-met="' + x[0] + '" aria-pressed="' + (x[0] === k) + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<p class="h-small">Averaging <b class="fn-a">' + big(avg(v)) + n[2] + '</b> a day over the ' + (v.length === 1 ? 'one day' : v.length + ' days') + ' with meals logged, not counting today.' + (g ? ' The line is ' + (S.coach ? 'the' : 'your') + ' target, ' + big(g) + n[2] + '.' : '') + '</p>' +
      '<div class="fn">' + (g ? '<u style="bottom:' + g / top * 100 + '%"></u>' : '') + days.map(function (d, i) { var x = by[d]; return '<button type="button" data-bar="' + when(d) + ': ' + (x == null ? 'nothing logged' : big(x) + (n[2] || ' calories')) + '" aria-label="' + when(d) + ', ' + (x == null ? 'nothing logged' : big(x) + (n[2] || ' calories')) + '"><i style="height:' + (x ? Math.max(2, x / top * 100) : 0) + '%;background:' + C[k] + ';animation-delay:' + i * 28 + 'ms"></i></button>'; }).join('') + '</div><p class="h-ax"><span>' + nice(days[0]) + '</span><span>Today</span></p><p class="h-small fn-t" role="status">Tap a bar to see that day.</p></div>';
  }
  function foodPane(p) {
    foodCss();
    var d = S.day, list = mealsOn(d), shut = S.coach || S.c.status === 'finished', g = S.goal, hide = hides(), blank = list.filter(function (m) { return m.kcal == null; }).length;
    var goals = NUT.some(function (n) { return g[n[0]]; }), dr = S.draft;
    p.innerHTML = '<div class="card h-stack"><div class="h-day"><button type="button" id="f-p" aria-label="Day before"' + (dr || d <= shift(today(), -BACK) ? ' disabled' : '') + '>←</button><h2>' + when(d) + '</h2><button type="button" id="f-n" aria-label="Day after"' + (dr || d >= today() ? ' disabled' : '') + '>→</button></div>' + week(d, !!dr) +
      (hide ? '<p class="h-small">' + (list.length ? list.length + (list.length === 1 ? ' meal' : ' meals') + ' logged.' : 'Nothing logged yet.') + ' Just snap it or jot it down. I’ll look after the numbers.</p>'
        : rings(d, list) + (blank ? '<p class="h-small">' + blank + (blank === 1 ? ' meal has' : ' meals have') + ' no calories yet, so the real total is higher.</p>' : '') + (!goals ? '<p class="h-small">' + (S.coach ? 'No targets set yet. Set them below.' : 'No targets yet. ' + (Object.keys(logged()).length < 7 ? 'The ring fills as you log your first 7 normal days, then I’ll set them from there.' : 'You’ve got a good week in, so I’ll set them from there.')) + '</p>' : '')) +
      (g.note && !S.coach ? '<p class="h-body">' + esc(g.note) + '</p>' : '') +
      (shut || dr ? '' : '<div class="fd-add"><label class="btn btn-volt"><svg class="cam" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.4"/></svg>Snap a meal<input type="file" accept="image/*" id="f-f" aria-label="Add a photo of a meal"></label><button type="button" class="btn btn-ghost" id="f-t">Type it in</button></div><p class="h-msg" id="f-m" role="status"></p>') + '</div>' +
      (dr && !shut ? '<div id="f-d"></div>' : '') +
      '<div class="h-list">' + (list.map(function (m) {
        return '<article class="card fd-meal">' + (m.photo_path ? '<button type="button" class="fd-pic" data-pic="' + esc(m.photo_path) + '" aria-label="Open the photo"><img alt="" data-src="' + esc(m.photo_path) + '"></button>' : '') + '<div><p class="h-eye">' + mealName(m.meal) + '</p><p class="h-body">' + esc(m.what || 'Photo only') + '</p>' +
          (hide ? '' : '<p class="h-small mks">' + (macros(m) || 'No numbers yet') + (m.estimated && macros(m) ? ' <span class="mk">Estimate</span>' : '') + '</p>') + (shut || dr ? '' : '<div class="h-acts"><button class="h-link" data-ed="' + m.id + '">Edit</button><button class="h-link" data-rm="' + m.id + '">Delete</button></div>') + '</div></article>';
      }).join('') || (S.coach ? '<div class="card"><p>Nothing logged ' + (d === today() ? 'today' : 'this day') + '.</p></div>' : '')) + '</div>' +
      (hide || dr ? '' : say(foodInsights(), S.coach ? 'What the food says' : 'What your food says') + fortnight()) +
      (S.coach ? targetsForm() : '');
    $('#f-p').onclick = function () { S.day = shift(d, -1); client(); }; $('#f-n').onclick = function () { S.day = shift(d, 1); client(); };
    if ($('#f-f')) { $('#f-f').onchange = function () { if (this.files[0]) fromPhoto(this.files[0]); }; $('#f-t').onclick = function () { S.draft = blankMeal(); client(); $('#m-w').focus(); }; }
    $$('[data-ed]').forEach(function (b) { b.onclick = function () { var m = S.meals.filter(function (x) { return x.id === b.dataset.ed; })[0]; S.draft = { id: m.id, day: m.log_date, meal: m.meal, what: m.what || '', path: m.photo_path, est: m.estimated, v: { kcal: m.kcal, protein_g: m.protein_g, carbs_g: m.carbs_g, fat_g: m.fat_g } }; client(); $('#f-d').scrollIntoView({ block: 'center' }); }; });
    $$('[data-rm]').forEach(function (b) { b.onclick = function () {
      if (!confirm('Delete this meal?')) return;
      var m = S.meals.filter(function (x) { return x.id === b.dataset.rm; })[0]; busy(b, true);
      (m.photo_path ? box().remove([m.photo_path]).then(ok) : Promise.resolve()).then(function () { return SB.from('coaching_meals').delete().eq('id', m.id).then(ok); }).then(function () { S.meals = S.meals.filter(function (x) { return x !== m; }); client(); }).catch(function (e) { busy(b, false); alert(oops(e)); });
    }; });
    $$('[data-day]').forEach(function (b) { b.onclick = function () { S.day = b.dataset.day; client(); }; if (b.dataset.day > today()) b.disabled = true; });
    $$('[data-met]').forEach(function (b) { b.onclick = function () { var y = scrollY; S.met = b.dataset.met; client(); scrollTo(0, y); }; });
    $$('[data-bar]').forEach(function (b) { b.onclick = b.onpointerenter = function () { $('.fn-t').textContent = b.dataset.bar; $$('[data-bar]').forEach(function (x) { x.className = x === b ? 'sel' : 'dim'; }); }; });
    bindSay();
    if (S.coach) bindTargets();
    if ($('#f-d')) draftForm($('#f-d'));
    pictures();
  }
  // private photos: a link that works for an hour, asked for once
  function pictures() {
    var want = $$('[data-src]').map(function (i) { return i.dataset.src; }).filter(function (x, i, a) { return a.indexOf(x) === i && !(S.pics[x] && S.pics[x].till > Date.now()); });
    (want.length ? box().createSignedUrls(want, 3600).then(ok).then(function (r) { (r || []).forEach(function (x) { if (x.signedUrl) S.pics[x.path] = { url: x.signedUrl, till: Date.now() + 33e5 }; }); }) : Promise.resolve()).then(function () {
      $$('[data-src]').forEach(function (i) { var x = S.pics[i.dataset.src]; if (x) i.src = x.url; });
      $$('[data-pic]').forEach(function (b) { b.onclick = function () { var x = S.pics[b.dataset.pic]; if (!x) return; var i = b.querySelector('img'), open = i.className === 'fd-shot'; i.className = open ? '' : 'fd-shot'; b.parentNode.style.flexWrap = open ? '' : 'wrap'; b.style.width = open ? '' : '100%'; b.setAttribute('aria-label', open ? 'Open the photo' : 'Make the photo small'); }; });
    }).catch(function () {});
  }
  function blankMeal() { var h = new Date().getHours(); return { day: S.day, meal: S.day !== today() ? 'snack' : h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h >= 17 ? 'dinner' : 'snack', what: '', v: {} }; }
  // smaller before it leaves the phone; redrawing it also drops the location a phone hides in a photo
  function shrink(file) {
    return new Promise(function (yes, no) {
      var u = URL.createObjectURL(file), i = new Image();
      i.onerror = function () { URL.revokeObjectURL(u); no(new Error('That photo wouldn’t open. Try another one, or a screenshot of it.')); };
      i.onload = function () {
        var k = Math.min(1, 1280 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        c.toBlob(function (b) { b ? yes({ blob: b, url: c.toDataURL('image/jpeg', .82) }) : no(new Error('That photo wouldn’t open. Try another one.')); }, 'image/jpeg', .82);
      };
      i.src = u;
    });
  }
  function fromPhoto(file) {
    $('#f-m').textContent = 'Opening your photo…';
    shrink(file).then(function (x) { var d = S.draft = blankMeal(); d.blob = x.blob; d.url = x.url; readMeal(d); client(); $('#f-d').scrollIntoView({ block: 'start' }); }).catch(function (e) { if ($('#f-m')) $('#f-m').textContent = oops(e); });
  }
  var NOREAD = { limit: 'That’s a lot of meals for one day. Type the numbers in, or just save it.', busy: 'The reader is busy. Give it a minute and try again.', timeout: 'That took too long. Try again.', signed_out: 'You’ve been signed out. Open the hub again and sign in.' };
  function readMeal(d) {
    d.busy = true; d.reading = true; d.say = 'Having a look…'; d.typed = {}; var words = d.what;
    var lines = ['Working out what’s on the plate…', 'Sizing up the portions…', 'Adding it all up…'], tick = setInterval(function () { if (!lines.length || S.draft !== d) return; d.say = lines.shift(); if ($('#m-m')) $('#m-m').textContent = d.say; }, 1700);
    return SB.auth.getSession().then(function (r) {
      return fetch(APP ? '/.netlify/functions/food-read' : '/api/food-read', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + r.data.session.access_token }, body: JSON.stringify({ image: d.url || undefined, text: words || undefined }) });
    }).then(function (r) { return r.json(); }).then(function (r) {
      if (!r.ok) throw r;
      var f = r.food, hide = hides();
      if (!f.is_food) { d.say = d.url ? 'I can’t spot any food in that one. Tell me what it was.' : 'I can’t work that one out. Add a bit more detail.'; return; }
      if (!d.what.trim()) d.what = f.what;
      // anything typed while it was thinking stays as typed
      NUT.forEach(function (n) { if (!d.typed[n[0]]) d.v[n[0]] = f[n[0]]; }); d.est = !Object.keys(d.typed).length; d.fresh = true;
      d.say = hide ? 'Got it. Check I’ve named it right, then save.' : 'Best guess' + (f.confidence === 'low' ? ', and a rough one' : '') + '. Fix anything that looks off.' + (f.check ? ' ' + f.check : '');
    }).catch(function (e) { d.say = (e && NOREAD[e.reason]) || 'Couldn’t read that one. ' + (hides() ? 'Say what it was and save it.' : 'Type the numbers in, or save it without them.'); })
      .then(function () { clearInterval(tick); d.busy = d.reading = false; if (S.draft === d && S.tab === 'food' && $('#f-d')) draftForm($('#f-d')); });
  }
  function draftForm(p) {
    var d = S.draft, hide = hides();
    p.innerHTML = '<form class="card h-stack" id="mf" novalidate><h2>' + (d.id ? 'Edit this meal' : 'Add a meal') + '</h2>' + (d.url ? '<div class="scn' + (d.busy && d.reading ? ' on' : '') + '"><img class="fd-shot" alt="Your photo" src="' + d.url + '"><i aria-hidden="true"></i></div>' : '') +
      '<fieldset class="fd-kind"><legend class="h-small" style="margin-bottom:8px">Which meal</legend>' + MEAL.map(function (m) { return '<label><input type="radio" name="mk" value="' + m[0] + '"' + (d.meal === m[0] ? ' checked' : '') + '><span>' + m[1] + '</span></label>'; }).join('') + '</fieldset>' +
      '<div class="f"><label for="m-w">What was it</label><textarea id="m-w" class="h-short" maxlength="1000" placeholder="Two eggs on sourdough, half an avo, flat white">' + esc(d.what) + '</textarea></div>' +
      (hide ? '' : '<button type="button" class="btn btn-ghost" id="m-r"' + (d.busy ? ' disabled' : '') + '>' + (d.busy ? 'Having a look…' : 'Work out the numbers') + '</button><div class="fd-four' + (d.fresh ? ' pop' : '') + '">' + NUT.map(function (n) { return '<div class="f"><label for="m-' + n[0] + '">' + n[1] + (n[2] ? ', g' : '') + '</label><input id="m-' + n[0] + '" type="number" inputmode="numeric" min="0" step="1" value="' + (d.v[n[0]] == null ? '' : d.v[n[0]]) + '"></div>'; }).join('') + '</div>') +
      '<p class="h-msg" id="m-m" role="status">' + esc(d.say) + '</p><button class="btn btn-volt" type="submit"' + (d.busy ? ' disabled' : '') + '>Save</button><button type="button" class="h-link" id="m-x">Cancel</button>' +
      '<p class="h-small">' + (hide ? '' : 'Numbers from a photo are an estimate. ') + 'AI reads your photo or description to get them. Only you and I can see your meals.</p></form>';
    var f = $('#mf'); d.fresh = false;
    f.oninput = function (ev) {
      var k = ev.target.id.slice(2); d.meal = $('[name=mk]:checked').value; d.what = $('#m-w').value;
      if (d.v.hasOwnProperty(k) || NUT.some(function (n) { return n[0] === k; })) { var x = Math.round(parseFloat(ev.target.value)); d.v[k] = isFinite(x) ? x : null; d.est = false; if (d.typed) d.typed[k] = true; }
      else if (hide && k === 'w') d.est = false;
    };
    if ($('#m-r')) $('#m-r').onclick = function () { if (!d.what.trim() && !d.url) { $('#m-m').textContent = 'Tell me what it was first.'; return; } readMeal(d); draftForm(p); };
    $('#m-x').onclick = function () { if (d.path && !d.id) box().remove([d.path]); S.draft = null; client(); };
    f.onsubmit = function (ev) {
      ev.preventDefault();
      if (d.busy) return;
      var v = d.v, what = d.what.trim();
      if (!what && !d.blob && !d.path) { $('#m-m').textContent = 'Tell me what it was first.'; return; }
      d.busy = true; busy($('#mf [type=submit]'), true); $('#m-m').textContent = 'Saving…';
      // numbers hidden: they still get worked out, for Ben, and a miss never stops the save
      var ready = hide && !d.est && what ? readMeal(d).then(function () { d.busy = true; }) : Promise.resolve();
      ready.then(function () {
        if (v.kcal == null && v.protein_g != null && v.carbs_g != null && v.fat_g != null) v.kcal = v.protein_g * 4 + v.carbs_g * 4 + v.fat_g * 9;
        if (!d.blob || d.path) return;
        var to = S.c.id + '/' + crypto.randomUUID() + '.jpg';
        return box().upload(to, d.blob, { contentType: 'image/jpeg' }).then(ok).then(function () { d.path = to; });
      }).then(function () {
        var x = { client_id: S.c.id, log_date: d.day, meal: d.meal, what: what || d.what.trim() || null, kcal: num(v.kcal), protein_g: num(v.protein_g), carbs_g: num(v.carbs_g), fat_g: num(v.fat_g), estimated: !!d.est, photo_path: d.path || null }, q = SB.from('coaching_meals');
        return (d.id ? q.update(x).eq('id', d.id) : q.insert(x)).select().single().then(ok);
      }).then(function (m) {
        var was = dayTotals(m.log_date), had = badges().filter(pick('got')).map(pick('name')), made = !d.id;
        S.meals = S.meals.filter(function (y) { return y.id !== m.id; }).concat(m); S.draft = null; S.day = m.log_date; client();
        $('#pane').scrollIntoView({ block: 'start' });
        if (made) cheer(m, was, had); else toast('Updated.', '');
      })
        .catch(function (e) { d.busy = false; d.say = oops(e); if (S.draft === d && $('#f-d')) draftForm($('#f-d')); });
      function num(y) { return y == null ? null : y; }
    };
  }
  function targetsForm() {
    var g = S.goal, n = esc(first(S.c.name));
    return '<form class="card h-stack" id="tg" novalidate><h2>Daily targets</h2><div class="fd-four">' + NUT.map(function (x) { return '<div class="f"><label for="t-' + x[0] + '">' + x[1] + (x[2] ? ', g' : '') + '</label><input id="t-' + x[0] + '" type="number" inputmode="numeric" min="0" step="1" value="' + (g[x[0]] == null ? '' : g[x[0]]) + '"></div>'; }).join('') + '</div><p class="h-small" id="t-s"></p>' +
      '<div class="f"><label for="t-note">A line for ' + n + ', if it helps</label><textarea id="t-note" class="h-short" maxlength="600" placeholder="Long run days, add another 80 g of carbs">' + esc(g.note) + '</textarea></div>' +
      '<label class="h-check"><input type="checkbox" id="t-h"' + (g.hide_numbers ? ' checked' : '') + '> Hide the numbers from ' + n + '</label><p class="h-small">They log meals and never see calories, macros or targets. You still see everything. Use it for anyone who’s had a rough time with food or tracking.</p>' +
      '<p class="h-msg" id="t-m" role="status"></p><button class="btn btn-volt" type="submit">Save targets</button></form>';
  }
  function bindTargets() {
    function v(k) { var x = Math.round(parseFloat($('#t-' + k).value)); return isFinite(x) ? x : null; }
    function sum() { var a = v('protein_g'), b = v('carbs_g'), c = v('fat_g'); return a == null || b == null || c == null ? null : a * 4 + b * 4 + c * 9; }
    function show() { var s = sum(); $('#t-s').textContent = s == null ? 'Leave anything blank that you don’t want to set.' : 'Those macros add up to ' + big(s) + ' calories.' + (v('kcal') == null ? ' Leave calories blank and I’ll use that.' : ''); }
    show(); $('#tg').oninput = function () { $('#t-m').textContent = ''; show(); };
    $('#tg').onsubmit = function (ev) {
      ev.preventDefault(); var b = $('#tg [type=submit]');
      var x = { client_id: S.c.id, updated_at: new Date().toISOString(), kcal: v('kcal') == null ? sum() : v('kcal'), protein_g: v('protein_g'), carbs_g: v('carbs_g'), fat_g: v('fat_g'), note: $('#t-note').value.trim() || null, hide_numbers: $('#t-h').checked };
      if (x.kcal != null && x.kcal < 1000) { $('#t-m').textContent = 'That’s under 1,000 calories a day, so it won’t save. Check the numbers.'; return; }
      busy(b, true); $('#t-m').textContent = 'Saving…';
      SB.from('coaching_targets').upsert(x, { onConflict: 'client_id' }).then(ok).then(function () { S.goal = x; client(); $('#t-m').textContent = 'Saved. ' + first(S.c.name) + (x.hide_numbers ? ' won’t see any numbers.' : ' can see them now.'); }).catch(function (e) { busy(b, false); $('#t-m').textContent = oops(e); });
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
    p.innerHTML = badgeCard() + say(bodyInsights(), S.coach ? 'What the log says' : 'What your log says') + '<div class="h-range">' + [30, 90, 180].map(function (n) { return '<button data-r="' + n + '" aria-pressed="' + (S.days === n) + '">' + n + ' days</button>'; }).join('') + '</div><div class="h-charts">' + M.map(function (m) {
      var a = series(m[0]);
      if (!a.length) return '<div class="card h-chart"><h2>' + m[1] + '</h2><p class="h-small">Nothing logged in this stretch.</p></div>';
      return '<div class="card h-chart" data-k="' + m[0] + '" data-u="' + m[2] + '"><h2>' + m[1] + '</h2><p class="h-big"><b>' + a[a.length - 1].v + '</b> ' + m[2] + '</p><p class="h-small">Latest, ' + when(a[a.length - 1].d).toLowerCase().replace(/^(mon|tue|wed|thu|fri|sat|sun)/, function (x) { return x[0].toUpperCase() + x.slice(1); }) + '. Average ' + Math.round(mean(a) * 10) / 10 + '.</p>' + line(a, m[1]) + '<p class="h-tip" aria-hidden="true"></p></div>';
    }).join('') + '</div><div class="card h-stack"><h2>Day by day</h2>' + (logs.length ? logs.map(function (r) {
      var bits = [r.weight_kg != null && kgOut(r.weight_kg) + (lb() ? ' lb' : ' kg'), r.hrv != null && 'HRV ' + r.hrv, r.resting_hr != null && 'Resting ' + r.resting_hr, r.sleep_hours != null && r.sleep_hours + ' h sleep', r.energy != null && 'Energy ' + r.energy + '/5'].filter(Boolean);
      return '<div class="h-log"><b>' + when(r.log_date) + '</b><p>' + esc(bits.join(' · ') || 'No numbers') + '</p>' + (r.food ? '<p class="h-body"><span>Ate</span> ' + esc(r.food) + '</p>' : '') + (r.note ? '<p class="h-body"><span>Note</span> ' + esc(r.note) + '</p>' : '') + '</div>';
    }).join('') : '<p class="h-small">Nothing logged yet.</p>') + '</div>';
    $$('[data-r]').forEach(function (b) { b.onclick = function () { var y = scrollY; S.days = +b.dataset.r; client(); scrollTo(0, y); }; });
    bindSay();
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
    return '<svg viewBox="0 0 320 112" role="img" aria-label="' + name + ' over ' + S.days + ' days, from ' + Math.min.apply(0, v) + ' to ' + Math.max.apply(0, v) + '"><line class="grid" x1="0" x2="320" y1="8" y2="8"/><line class="grid" x1="0" x2="320" y1="56" y2="56"/><line class="grid" x1="0" x2="320" y1="104" y2="104"/><polyline pathLength="1" points="' + q.map(function (x) { return x[0].toFixed(1) + ',' + x[1].toFixed(1); }).join(' ') + '"/><circle class="end" cx="' + z[0] + '" cy="' + z[1] + '" r="4.5"/><line class="cross" y1="4" y2="108"/><circle class="hit" r="5"/></svg><div class="h-ax"><span>' + nice(shift(today(), -S.days + 1)).replace(/^\w+,? /, '') + '</span><span>Today</span></div>';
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
      table('coaching_onboarding', 'name,email,goal,race_name,race_date,created_at').order('created_at', { ascending: false }).limit(100).then(ok),
      table('coaching_meals', 'client_id,log_date').gte('log_date', since).order('log_date', { ascending: false }).then(ok).then(null, noTable)
    ]).then(function (r) {
      S.clients = r[0]; S.c = null;
      var id = (location.hash.match(/c=([0-9a-f-]{36})/) || [])[1], hit = S.clients.filter(function (c) { return c.id === id; })[0];
      if (hit) return loadClient(hit).then(client);
      var seen = {}, fresh = r[4].filter(function (o) { var e = (o.email || '').toLowerCase(); if (!e || seen[e] || S.clients.some(function (c) { return c.email.toLowerCase() === e; })) return false; return (seen[e] = true); });
      var rank = { active: 0, paused: 1, finished: 2 };
      var list = S.clients.map(function (c) {
        var d = r[1].filter(function (x) { return x.client_id === c.id; }), k = r[2].filter(function (x) { return x.email.toLowerCase() === c.email.toLowerCase(); });
        var fd = (r[5] || []).filter(function (x) { return x.client_id === c.id; })[0];
        return { c: c, d: d, k: k, last: [d[0] && d[0].log_date, fd && fd.log_date].filter(Boolean).sort().pop(), f: flags(c, d, k), n: r[3].filter(function (x) { return x.client_id === c.id; }).length };
      }).sort(function (a, b) { return rank[a.c.status] - rank[b.c.status] || (b.n + b.f.length) - (a.n + a.f.length); });
      app.innerHTML = '<div class="h-head"><h1 class="display">Your <em>clients.</em></h1><p>' + list.filter(function (x) { return x.c.status === 'active'; }).length + ' active</p></div>' +
        '<div class="h-list">' + (list.map(function (x) {
          var c = x.c;
          return '<a class="card h-client" href="#c=' + c.id + '"><b>' + esc(c.name) + '</b><span class="h-small">' + (c.status === 'active' ? '' : c.status[0].toUpperCase() + c.status.slice(1) + ' · ') + 'Last log: ' + (x.last ? when(x.last) : 'none') + ' · Check-in: ' + (x.k[0] ? when(local(x.k[0].created_at)) : 'none') + '</span>' +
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
      // their food photos first: deleting the client does not reach the photo store
      var gone = function () {
        return box().list(c.id, { limit: 100 }).then(ok).then(function (f) { return f && f.length ? box().remove(f.map(function (x) { return c.id + '/' + x.name; })).then(ok).then(function (r) { if (!r || !r.length) throw new Error('Their food photos didn’t delete, so nothing else was. Try again.'); return gone(); }) : null; });
      };
      (S.meals ? gone() : Promise.resolve()).then(function () { return SB.from('coaching_clients').delete().eq('id', c.id).then(ok); }).then(function () { location.hash = ''; }).catch(function (e) { $('#e-m').textContent = oops(e); });
    };
  }
  start();
})();
