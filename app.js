(function () {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var DAYS = ['NED', 'PON', 'UTO', 'SRI', 'ČET', 'PET', 'SUB'];
  var fmtD = function (s) { var d = parse(s); return DAYS[d.getDay()].charAt(0) + DAYS[d.getDay()].slice(1).toLowerCase() + ' ' + d.getDate() + '. ' + (d.getMonth() + 1) + '.'; };
  var fmtH = function (n) { return String(Math.round(n * 100) / 100).replace('.', ',') + ' h'; };
  var today = iso(new Date());
  var workday = function (s) { while (!isWorkday(s)) s = addDays(s, 1); return s; };

  // ---------- podaci: Firestore ako je podešen, inače samo ovaj uređaj ----------
  var cloud = !!(window.FIREBASE_CONFIG && window.firebase);
  var fdb = null;
  if (cloud) { firebase.initializeApp(window.FIREBASE_CONFIG); fdb = firebase.firestore(); }
  var local = {
    read: function (c) { try { return JSON.parse(localStorage.getItem('vrtic_' + c) || '[]'); } catch (e) { return []; } },
    write: function (c, l) { try { localStorage.setItem('vrtic_' + c, JSON.stringify(l)); } catch (e) {} }
  };
  var data = { absences: [], swaps: [], users: [], notes: [], offers: [], tokens: [] }, ready = {};
  function listen(c) {
    if (cloud) fdb.collection(c).onSnapshot(function (q) {
      data[c] = q.docs.map(function (d) { var o = d.data(); o.id = d.id; return o; }); ready[c] = true; render();
    }, function () { ready[c] = true; fail = true; render(); });
    else { data[c] = local.read(c); ready[c] = true; }
  }
  var fail = false;
  function save(c, id, obj) {
    if (cloud) return fdb.collection(c).doc(id).set(obj, { merge: true });
    var l = local.read(c), i = l.findIndex(function (x) { return x.id === id; });
    obj.id = id; if (i < 0) l.push(obj); else l[i] = Object.assign(l[i], obj);
    local.write(c, l); data[c] = l; render(); return Promise.resolve();
  }
  function del(c, id) {
    if (cloud) return fdb.collection(c).doc(id).delete();
    var l = local.read(c).filter(function (x) { return x.id !== id; }); local.write(c, l); data[c] = l; render(); return Promise.resolve();
  }
  var newId = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };

  // ---------- stanje ----------
  var me = null; try { me = JSON.parse(localStorage.getItem('vrtic_me') || 'null'); } catch (e) {}
  var view = 'raspored', day = workday(today), boss = function () { return me && me.role === 'ravnateljica'; };
  var partner = function (p) { var r = null; GROUPS.forEach(function (g) { if (g.a === p) r = g.b; if (g.b === p) r = g.a; }); return r; };
  var groupOf = function (p) { return GROUPS.filter(function (g) { return g.a === p || g.b === p; })[0]; };

  // ---------- postavke (po korisnici, na ovom mobitelu) ----------
  var DEF = { theme: 'light', big: false, scope: 'all', v: 2, open: true, swapReq: true, swapRes: true, swapAll: false, absOff: false, mineFirst: true, aff: true, start: 'raspored', seenB: {} }, set = Object.assign({}, DEF);
  function setKey() { return 'vrtic_set_' + (me ? me.phone + '_' + me.name : ''); }
  function loadSet() { set = Object.assign({}, DEF); try { var st = JSON.parse(localStorage.getItem(setKey()) || 'null'); if (st) { Object.assign(set, st); if (st.v !== 2) { set.v = 2; if (st.scope !== 'all') set.scope = 'custom'; } } } catch (e) {} set.swapReq = true; applyLook(); }
  function saveSet() { try { localStorage.setItem(setKey(), JSON.stringify(set)); } catch (e) {} if (me) save('users', me.phone, { prefs: { scope: set.scope, open: set.open, swapReq: set.swapReq, swapRes: set.swapRes, swapAll: set.swapAll, absOff: set.absOff } }); applyLook(); }
  function applyLook() {
    var t = set.theme === 'auto' ? (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : set.theme;
    document.documentElement.dataset.theme = t; $('app').classList.toggle('big', !!set.big);
  }
  function seg(key, opts) { return '<div class="seg">' + opts.map(function (o) { return '<button class="btn sm ' + (set[key] === o[0] ? '' : 'ghost') + '" data-set="' + key + '" data-val="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  function tog(key, title, sub) { return '<div class="card"><div class="between"><div><b>' + title + '</b><div class="muted">' + sub + '</div></div><button class="btn sm ' + (set[key] ? '' : 'ghost') + '" data-tog="' + key + '" aria-pressed="' + !!set[key] + '">' + (set[key] ? 'Uključeno' : 'Isključeno') + '</button></div></div>'; }
  function chk(key, title, sub) { var on = key ? !!set[key] : true; return '<button class="chk' + (key ? '' : ' lock') + '"' + (key ? ' data-tog="' + key + '"' : ' disabled') + ' role="checkbox" aria-checked="' + on + '"><span class="box">' + (on ? '✓' : '') + '</span><span><b>' + title + '</b><span class="muted">' + sub + '</span></span></button>'; }
  function vPostavke() {
    return '<div class="head"><div class="sub">' + esc(me.name) + ' · ' + esc(me.phone) + '</div><h1>Postavke</h1></div><div class="pad">' +
      '<div class="lbl">Izgled</div><div class="card"><b>Tema</b>' + seg('theme', [['auto', 'Auto'], ['light', 'Dnevna'], ['dark', 'Noćna'], ['mono', 'Crno-bijela']]) + '</div>' +
      tog('big', 'Veća slova', 'Sve u aplikaciji malo veće') +
      '<div class="lbl">Obavijesti</div><div class="card"><b>Što želim dobivati</b>' + seg('scope', [['mine', 'Samo moje'], ['all', 'Sve'], ['custom', 'Po želji']]) + '<div class="muted">' + ({ mine: 'Samo moje: kad se mijenja moja smjena, kad me netko moli za zamjenu i odgovori na moje zamjene.', all: 'Sve: moje obavijesti i svaki izostanak, slobodna smjena i zamjena u vrtiću.', custom: 'Po želji: stavi kvačicu uz ono što želiš dobivati.' }[set.scope] || '') + '</div>' +
      (set.scope === 'custom' ? chk('', 'Promjena moje smjene', 'Uvijek uključeno, da ne propustiš kad radiš drugačije') + chk('swapRes', 'Odgovor na moje zamjene', 'Kad kolegica ili ravnateljica odgovori') + chk('open', 'Izostanci i slobodne smjene', 'Kad netko izostane, da se mogu javiti da uskočim') + chk('swapAll', 'Zamjene u drugim skupinama', 'Kad druge dvije zamijene smjene') + chk('absOff', 'Otkazani izostanci', 'Kad se netko ipak vraća i vrijedi redovan raspored') : '') + '</div>' +
      '<div class="lbl">Raspored</div>' + tog('aff', 'Poruka dana', 'Lijepa misao o odgojiteljicama na dnu rasporeda') + tog('mineFirst', 'Moja skupina prva', 'Na rasporedu je moja skupina na vrhu') +
      '<div class="card"><b>Početni ekran</b>' + seg('start', [['raspored', 'Raspored'], [boss() ? 'pregled' : 'moje', boss() ? 'Pregled' : 'Moje smjene'], ['obavijesti', 'Obavijesti']]) + '</div>' +
      installCard() + '<div class="lbl">Obavijesti na zaključan mobitel</div>' + pushCard() + '<div class="card"><label class="field" style="background:var(--bg)">Moj e-mail<input id="pEmail" type="email" inputmode="email" autocomplete="email" placeholder="ime@gmail.com" value="' + esc(set.email || (boss() ? BOSS_MAIL : '')) + '"></label><button class="btn" data-act="saveEmail">Spremi e-mail</button><div class="muted">Kad se promijeni tvoja smjena, stiže ti i e-mail, pa ga vidiš i na zaključanom mobitelu. Prvi put stiže poruka za potvrdu adrese – u njoj dodirni "Activate".</div></div>' +
      '<div class="lbl">Račun</div><button class="btn ghost" data-act="seenAll">Označi sve obavijesti kao viđene</button><button class="btn ghost" data-act="logout">Odjava</button></div>';
  }

  // ---------- obavijesti ----------
  var flash = null, prevView = null, profWho = null, installEvt = null, installHelp = false;
  // ---------- instalacija na početni zaslon ----------
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; render(); });
  function standalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone; }
  function installCard() {
    if (standalone()) return '';
    return '<div class="card"><b>Aplikacija na mobitelu</b><div class="muted">Stavi ikonu na početni zaslon, pa se otvara kao prava aplikacija.</div><button class="btn" data-act="install">Instaliraj na mobitel</button>' +
      (installHelp ? '<div class="muted"><b>Android (Chrome):</b> tri točkice ⋮ gore desno → "Dodaj na početni zaslon" ili "Instaliraj aplikaciju".<br><b>iPhone (Safari):</b> gumb Dijeli (kvadrat sa strelicom) → "Dodaj na početni zaslon".</div>' : '') + '</div>';
  }
  // ---------- profil odgojiteljice ----------
  function vProfil() {
    var p = profWho, g = groupOf(p), u = data.users.filter(function (x) { return x.name === p && x.phone; }).sort(function (x, y) { return (y.at || 0) - (x.at || 0); })[0];
    var own = boss() || me.name === p, tel = u ? u.phone : '', intl = tel.replace(/^00/, '+').replace(/^0/, '+385').replace(/[^\d]/g, '');
    var f = isWorkday(today) ? rowFor(p, today, data.absences, data.swaps) : null;
    var abs = data.absences.filter(function (x) { return x.person === p && x.to >= today.slice(0, 4) + '-01-01'; }).sort(function (x, y) { return x.from < y.from ? -1 : 1; });
    var go = abs.filter(function (x) { return x.reason === 'Godišnji'; }), other = abs.filter(function (x) { return x.reason !== 'Godišnji' && x.to >= today; });
    var line = function (x, label) { return '<div class="line between"><div><b>' + rangeTxt(x.from, x.to) + '</b><div class="muted">' + esc(label) + '</div></div>' + (x.to < today ? '<span class="chip ok">prošlo</span>' : x.from <= today ? '<span class="chip am">u tijeku</span>' : '<span class="chip am">slijedi</span>') + '</div>'; };
    return '<div class="head between"><div><div class="sub">' + (g ? g.name : '') + ' · odgojiteljica</div><h1 style="font-size:22px">' + esc(p) + '</h1></div><button class="btn ghost sm" data-act="back">‹ Natrag</button></div><div class="pad">' +
      '<div class="card"><div class="lbl">Mobitel</div>' + (tel ? '<b style="font-size:20px">' + esc(tel) + '</b><div class="row"><a class="btn sm" style="flex:1;display:flex;align-items:center;justify-content:center;text-decoration:none" href="tel:' + esc(tel) + '">Nazovi</a><a class="btn ghost sm" style="flex:1;display:flex;align-items:center;justify-content:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/' + esc(intl) + '">WhatsApp</a></div>' : '<div class="muted">Još se nije prijavila u aplikaciju, pa broj nije upisan.</div>') + '</div>' +
      '<div class="card"><div class="lbl">Danas</div>' + (f ? (f.r.absent ? '<b>Izostaje</b>' : '<b>' + f.r.slot + '. smjena · ' + f.r.t[0] + ' – ' + f.r.t[1] + '</b>' + (f.r.why ? '<div class="muted">' + esc(f.r.why) + '</div>' : '')) : '<b>Neradni dan</b>') + '<div class="muted">U paru s: ' + esc(partner(p)) + '</div></div>' +
      '<div class="lbl">Godišnji</div>' + (go.length ? '<div class="card">' + go.map(function (x) { return line(x, 'Godišnji odmor'); }).join('') + '</div>' : '<div class="muted">Nema upisanog godišnjeg.</div>') +
      (other.length ? '<div class="lbl">Ostali izostanci</div><div class="card">' + other.map(function (x) { return line(x, own ? x.reason : 'Izostanak'); }).join('') + '</div>' : '') + '</div>';
  }
  // ---------- prave push obavijesti (Firebase Cloud Messaging) ----------
  var PUSH_URL = 'https://script.google.com/macros/s/AKfycbx5v2sFphXblJhCM2yDIbShoECzYA9ihJWXCzRA-4T1j-xgCum81P0ODewwYbiYCgjDAQ/exec';   // adresa poslužitelja koji šalje push (Google Apps Script)
  var msg = null, myToken = null, pushErr = '', askedPush = false;
  try { if (cloud && firebase.messaging && firebase.messaging.isSupported() && 'serviceWorker' in navigator && 'Notification' in window) msg = firebase.messaging(); } catch (e) {}
  function isIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent); }
  function enablePush(ask) {
    if (!msg || !me) return;
    var go = function () {
      var tok = function () { return navigator.serviceWorker.ready.then(function (reg) { return Promise.resolve(reg.update && reg.update()).catch(function () {}).then(function () { return msg.getToken({ serviceWorkerRegistration: reg }); }); }); };
      tok().catch(function () { return new Promise(function (ok) { setTimeout(ok, 2500); }).then(tok); })
        .then(function (t) { if (t && me) { myToken = t; pushErr = ''; save('tokens', t, { name: me.name, at: Date.now() }); if (ask) { toast('Obavijesti su uključene na ovom mobitelu.'); localNote('DV Sovice – smjene', 'Obavijesti su uključene ✓ Ovako će izgledati kad se promijeni smjena.'); } render(); } else { pushErr = 'Mobitel nije vratio adresu za obavijesti.'; render(); } }).catch(function (e) { pushErr = String((e && e.message) || e).slice(0, 200); render(); });
    };
    if (Notification.permission === 'granted') go();
    else if (ask && Notification.permission !== 'denied') Notification.requestPermission().then(function (p) { if (p === 'granted') go(); render(); });
  }
  // Potvrda pošiljateljici: obavijest na njezinom mobitelu da je poruka otišla.
  function localNote(title, body) {
    try { if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
      navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(title, { body: body, icon: 'sovica-192.png', badge: 'sovica-192.png' }); }).catch(function () {}); } catch (e) {}
  }
  function toast(text) {
    var el = $('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); el.style.cssText = 'position:fixed;top:12px;left:12px;right:12px;max-width:456px;margin:0 auto;z-index:50;background:#14532D;color:#fff;border-radius:14px;padding:14px 16px;font-weight:800;font-size:15px;box-shadow:0 8px 24px rgba(0,0,0,.25)'; document.body.appendChild(el); }
    el.textContent = '✓ ' + text; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 6000);
  }
  function selfNote(text) { toast(text); localNote('DV Sovice – poslano ✓', text); }
  // Kad je aplikacija otvorena, sustav sam ne prikaže push – prikaži ga ručno.
  // Traka prilijepljena iznad donjeg izbornika: uključivanje obavijesti ili instalacija
  var dockOff = false;
  function dock() {
    if (dockOff || (me && view === 'postavke')) return '';
    var t = '', s = '', btn = '';
    if (me && msg && Notification.permission === 'default') { t = 'Uključi obavijesti'; s = 'Mobitel ti javi čim se promijeni tvoja smjena.'; btn = '<button class="btn sm" data-act="push">Uključi</button>'; }
    else if (!standalone()) {
      t = 'Preuzmi aplikaciju';
      s = installHelp ? (isIOS() ? 'U Safariju dodirni Dijeli (kvadrat sa strelicom), pa "Dodaj na početni zaslon".' : 'Dodirni ⋮ gore desno u pregledniku, pa "Dodaj na početni zaslon" ili "Instaliraj aplikaciju".') : 'Ikona sa sovicom na početnom zaslonu mobitela' + (isIOS() ? ' – tada rade i obavijesti.' : '.');
      btn = '<button class="btn sm" data-act="install">Preuzmi</button>';
    }
    else return '';
    return '<div class="dock" role="region"' + (me ? '' : ' style="bottom:16px"') + ' aria-label="' + t + '"><img src="sovica-192.png" alt="" width="44" height="44" style="border-radius:12px;flex:none"><div style="flex:1;min-width:0"><b>' + t + '</b><div class="muted">' + s + '</div></div>' + btn + '<button class="btn ghost sm" data-act="dockOff" aria-label="Zatvori">✕</button></div>';
  }
  function pushCard() {
    var h = '<div class="card"><b>Obavijest na zaključan zaslon</b>';
    if (!msg) h += '<div class="muted">' + (isIOS() && !standalone() ? 'Na iPhoneu prvo dodaj aplikaciju na početni zaslon (Dijeli → Dodaj na početni zaslon), otvori je s ikone i vrati se ovdje.' : 'Ovaj preglednik ne podržava push obavijesti.') + '</div>';
    else if (Notification.permission === 'granted') h += '<span class="chip ' + (myToken ? 'ok' : 'am') + '" style="align-self:flex-start">' + (myToken ? 'Uključeno na ovom mobitelu' : pushErr ? 'Nije uspjelo' : 'Uključujem…') + '</span>' + (pushErr ? '<div class="muted">Greška: ' + esc(pushErr) + '</div><button class="btn ghost sm" data-act="push">Pokušaj ponovno</button>' : '');
    else if (Notification.permission === 'denied') h += '<div class="muted">Obavijesti su blokirane. U postavkama preglednika dopusti obavijesti za ovu stranicu.</div>';
    else h += '<div class="muted">Kad se promijeni tvoja smjena, mobitel zazvoni i pokaže poruku, i kad je aplikacija zatvorena.</div><button class="btn" data-act="push">Uključi obavijesti</button>';
    return h + '</div>';
  }
  function pushSend(to, text) {
    if (!PUSH_URL || !window.fetch) return;
    var toks = data.tokens.filter(function (t) { return to === '*' ? t.name !== me.name : t.name === to; }).map(function (t) { return t.id; }).filter(function (t) { return t !== myToken; }).slice(0, 20);
    if (!toks.length) return;
    var clean = String(text).replace(/ \((Bolovanje|Godišnji|Ostalo)\)/g, '').slice(0, 240);
    try { fetch(PUSH_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ tokens: toks, title: 'DV Sovice – smjene', body: clean }) }).catch(function () {}); } catch (e) {}
  }
  // E-mail obavijest (stiže i na zaključan mobitel preko aplikacije za poštu). Bez razloga izostanka u poruci.
  var BOSS_MAIL = 'dv.sovice@gmail.com', APP_URL = 'https://vrtic-smjene.web.app';
  function mailOf(name) {
    var u = data.users.filter(function (x) { return x.name === name && x.email; }).sort(function (x, y) { return (y.at || 0) - (x.at || 0); })[0];
    return u ? u.email : (name === 'Ravnateljica' ? BOSS_MAIL : '');
  }
  function sendMail(to, text, direct) {
    var addr = direct || mailOf(to); if (!cloud || !addr || !window.fetch) return;
    var clean = String(text).replace(/ \((Bolovanje|Godišnji|Ostalo)\)/g, '').slice(0, 400);
    try { fetch('https://formsubmit.co/ajax/' + encodeURIComponent(addr), { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ _subject: 'DV Sovice – smjene: nova obavijest', _template: 'box', _captcha: 'false', Obavijest: clean, Od: me.name, Aplikacija: APP_URL }) }).catch(function () {}); } catch (e) {}
  }
  function notify(to, text, kind, extra) { if (to && to !== me.name) pushSend(to, text); if (to && to !== '*' && to !== me.name) sendMail(to, text); if (to && (to === '*' || to !== me.name)) save('notes', newId(), Object.assign({ to: to, text: text, kind: kind || 'info', by: me.name, at: Date.now(), seen: false }, extra || {})); }
  var KINDKEY = { swapreq: 'swapReq', swapres: 'swapRes', open: 'open', swapall: 'swapAll', absoff: 'absOff' };
  function wantK(n) { var k = KINDKEY[n.kind]; return set.scope !== 'custom' || !k || !!set[k]; }
  function visible(n) { if (n.to === me.name) return wantK(n); if (n.to !== '*' || n.by === me.name || (n.who || []).indexOf(me.name) >= 0) return false; return set.scope !== 'mine' && wantK(n); }
  function isSeen(n) { return n.to === '*' ? !!(set.seenB || {})[n.id] : !!n.seen; }
  function myNotes() { return data.notes.filter(visible).sort(function (x, y) { return y.at - x.at; }); }
  function unseen() { return myNotes().filter(function (n) { return !isSeen(n); }).length; }
  function when(at) { var d = new Date(at); return d.getDate() + '. ' + (d.getMonth() + 1) + '. u ' + d.getHours() + ':' + pad(d.getMinutes()); }
  function rangeTxt(from, to) { return fmtD(from) + (to !== from ? ' – ' + fmtD(to) : ''); }
  // Kome se zbog novog izostanka mijenja smjena: usporedi raspored prije i poslije.
  function absenceChanges(abs) {
    var ch = {}, d = abs.from, n = 0;
    for (; d <= abs.to && n < 31; d = addDays(d, 1), n++) {
      if (!isWorkday(d)) continue;
      var b = daySchedule(d, data.absences, data.swaps), af = daySchedule(d, data.absences.concat([abs]), data.swaps);
      GROUPS.forEach(function (g) { af[g.id].rows.forEach(function (r, i) {
        var o = b[g.id].rows[i];
        if (r.p !== abs.person && !r.absent && (r.t[0] !== o.t[0] || r.t[1] !== o.t[1]) && !ch[r.p]) ch[r.p] = { d: d, r: r, o: o };
      }); });
    }
    return ch;
  }
  function vObavijesti() {
    var l = myNotes().slice(0, 30), h = '<div class="head"><div class="sub">Sve što se tiče tebe</div><h1>Obavijesti</h1></div><div class="pad">';
    h += l.length ? l.map(function (n) {
      var sn = isSeen(n), alive = n.kind === 'open' && data.absences.some(function (x) { return x.id === n.absId; }), mineOff = data.offers.some(function (o) { return o.absId === n.absId && o.person === me.name; });
      return '<div class="card' + (sn ? '' : ' warn') + '"><div class="between"><span class="chip ' + (sn ? 'ok' : 'am') + '">' + (sn ? 'Viđeno' : 'Novo') + '</span><span class="muted">' + when(n.at) + '</span></div><div style="font-weight:700">' + esc(n.text) + '</div>' +
        (alive && !boss() ? (mineOff ? '<span class="chip ok" style="align-self:flex-start">Javila si se – čeka se ravnateljica</span>' : '<button class="btn sm" data-offer="' + esc(n.absId) + '" data-note="' + esc(n.id) + '">Mogu uskočiti</button>') : '') +
        (sn ? '' : '<button class="btn ghost sm" ' + (n.to === '*' ? 'data-seenb' : 'data-seen') + '="' + esc(n.id) + '">Vidjela sam</button>') + '</div>';
    }).join('') : '<div class="muted">Nema obavijesti.</div>';
    if (boss()) {
      var of = data.offers.slice().sort(function (x, y) { return y.at - x.at; });
      h += '<div class="lbl">Javile se da mogu uskočiti</div>' + (of.length ? '<div class="card">' + of.map(function (f) {
        return '<div class="line between"><div><b>' + esc(f.person) + '</b><div class="muted">' + esc(f.what) + '</div></div>' + (f.status === 'prihvaceno' ? '<span class="chip ok">Prihvaćeno</span>' : '<button class="btn sm" data-accept="' + esc(f.id) + '">Prihvati</button>') + '</div>';
      }).join('') + '</div>' : '<div class="muted">Još se nitko nije javio.</div>');
      var o = data.notes.filter(function (n) { return n.to !== me.name && n.to !== '*'; }).sort(function (x, y) { return y.at - x.at; }).slice(0, 30);
      h += '<div class="lbl">Poslano odgojiteljicama</div>' + (o.length ? '<div class="card">' + o.map(function (n) {
        return '<div class="line between"><div><b>' + esc(n.to) + '</b><div class="muted">' + esc(n.text) + '</div></div><span class="chip ' + (n.seen ? 'ok' : 'am') + '">' + (n.seen ? 'Vidjela' : 'Čeka') + '</span></div>';
      }).join('') + '</div>' : '<div class="muted">Još ništa nije poslano.</div>');
    }
    return h + '</div>';
  }

  // ---------- prikaz ----------
  function shiftRow(r) {
    if (r.absent) return '<div class="shift sx"><div class="t">izostanak</div><button class="n nb" data-prof="' + esc(r.p) + '">' + esc(r.p) + '</button></div>';
    var ot = overtime(r.t), ch = r.why ? '<span class="chip am">' + (ot ? '+' + fmtH(ot) + ' → ' + fmtH(credited(r.t)) : 'pomaknuto') + '</span>' : '';
    return '<div class="shift s' + r.slot + '"><div class="t">' + r.t[0] + ' – ' + r.t[1] + '</div><button class="n nb" data-prof="' + esc(r.p) + '">' + esc(r.p) + (me && r.p === me.name ? ' (ja)' : '') + (r.coverFor ? ' · umjesto ' + esc(r.coverFor.split(' ')[0]) : '') + '</button>' + ch + '</div>';
  }
  // ---------- poruka dana ----------
  var AFF = [
    ['Svaki dan djeci dajete korijene i krila.', ''],
    ['Imam puno povjerenje u vrtić i tete.', 'roditelj, s web stranice vrtića'],
    ['Igra je najviši izraz ljudskog razvoja u djetinjstvu.', 'Friedrich Fröbel, utemeljitelj dječjeg vrtića'],
    ['Nema djece, postoje ljudi.', 'Janusz Korczak, pedagog'],
    ['Tvoje strpljenje danas nekom je djetetu sigurnost za cijeli život.', ''],
    ['Djeca neće pamtiti svaku igru, ali pamtit će kako su se uz tebe osjećala.', ''],
    ['Ono što radiš ne stane u satnicu – raste zajedno s djecom.', ''],
    ['Zagrljaj, obrisana suza i zavezana tenisica: i to je odgoj.', ''],
    ['Zbog tebe roditelji mirno odlaze na posao.', ''],
    ['Kad dijete ujutro potrči prema tebi, to je najbolja ocjena.', ''],
    ['Prve pjesmice, prvi prijatelji, prvo „ja sam“ – a ti si bila tu.', ''],
    ['Mali ljudi uče od tebe velike stvari: dijeliti, čekati, pomoći.', ''],
    ['I kad je dan naporan, tvoj osmijeh nekome je cijeli svijet.', ''],
    ['Odgojiteljica sije ono što će drugi tek godinama kasnije vidjeti.', ''],
    ['Hvala ti što čuvaš ono najvrednije što jedno selo ima.', ''],
    ['Tim koji se može osloniti jedan na drugoga – to djeca osjete.', '']
  ], affN = 0;
  function affCard() {
    if (!set.aff) return '';
    var a = AFF[(Math.floor(parse(today).getTime() / 864e5) + affN) % AFF.length];
    return '<button class="aff" data-act="aff" aria-label="Poruka dana – dodirni za drugu"><span class="lbl">Poruka dana</span><span class="q">' + esc(a[0]) + '</span>' + (a[1] ? '<span class="muted">— ' + esc(a[1]) + '</span>' : '') + '</button>';
  }
  function vRaspored() {
    var mon = monday(day), h = '<div class="head between"><div><div class="sub">Tjedan od ' + fmtD(mon) + '</div><h1>Raspored smjena</h1></div>' +
      '<div class="row"><button class="btn ghost sm" data-wk="-7" aria-label="Prethodni tjedan">‹</button><button class="btn ghost sm" data-wk="7" aria-label="Sljedeći tjedan">›</button></div></div>' +
      (flash ? '<div class="pad" style="padding-bottom:12px"><div class="card"><span class="chip ok" style="align-self:flex-start">Poslano</span><div style="font-weight:700">' + esc(flash.text) + '</div><a class="btn ghost sm" style="display:flex;align-items:center;justify-content:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(flash.wa) + '">Pošalji i u WhatsApp grupu</a></div></div>' : '') +
            (unseen() ? '<div class="pad" style="padding-bottom:12px"><button class="btn" data-view="obavijesti">Imaš ' + unseen() + ' ' + (unseen() === 1 ? 'novu obavijest' : 'nove obavijesti') + ' – pogledaj</button></div>' : '') + '<div class="days">';
    for (var i = 0; i < 5; i++) { var d = addDays(mon, i); h += '<button class="day' + (d === day ? ' on' : '') + '" data-day="' + d + '">' + DAYS[i + 1] + '<b>' + parse(d).getDate() + '</b></button>'; }
    h += '</div><div class="pad">';
    if (!isWorkday(day)) return h + '<div class="card"><b style="font-size:17px">Neradni dan</b><div class="muted">' + esc(holiday(day) || 'Vikend') + ' · vrtić ne radi</div></div>' + affCard() + '</div>';
    var s = daySchedule(day, data.absences, data.swaps);
    var mineG = boss() ? null : groupOf(me.name);
    GROUPS.slice().sort(function (p, q) { return set.mineFirst && mineG ? (q === mineG) - (p === mineG) : 0; }).forEach(function (g) {
      var x = s[g.id], changed = x.rows.some(function (r) { return r.why; });
      var chip = x.missing === 2 ? '<span class="chip rd">Nitko ne radi!</span>' : x.missing === 1 ? '<span class="chip am">Produžena smjena</span>' : changed ? '<span class="chip am">Pomaknuto</span>' : x.swapped ? '<span class="chip ok">Zamijenjeno</span>' : '<span class="chip ok">Redovno</span>';
      h += '<div class="card' + (x.missing === 2 ? ' bad' : x.missing || changed ? ' warn' : '') + '"><div class="between"><b style="font-size:17px">' + g.name + '</b>' + chip + '</div>' + x.rows.map(shiftRow).join('') + '</div>';
    });
    return h + affCard() + '</div>';
  }
  function absList() {
    var l = data.absences.filter(function (a) { return a.to >= today; }).sort(function (a, b) { return a.from < b.from ? -1 : 1; });
    if (!l.length) return '<div class="muted">Nema prijavljenih izostanaka.</div>';
    return '<div class="card">' + l.map(function (a) {
      var mine = boss() || a.person === me.name;
      return '<div class="line between"><div><b>' + esc(a.person) + '</b><div class="muted">' + fmtD(a.from) + (a.to !== a.from ? ' – ' + fmtD(a.to) : '') +
        (mine ? ' · ' + esc(a.reason) + (a.note ? ' · ' + esc(a.note) : '') : '') + '</div></div>' +
        (mine ? '<button class="btn ghost sm" data-delabs="' + esc(a.id) + '">Obriši</button>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function vIzostanak() {
    var who = boss() ? '<label class="field">Tko izostaje<select id="aWho">' + STAFF.map(function (p) { return '<option>' + esc(p) + '</option>'; }).join('') + '</select></label>' : '';
    return '<div class="head"><div class="sub">Svima se smjene preslože same</div><h1>Javi izostanak</h1></div><div class="pad">' + who +
      '<label class="field">Razlog<select id="aReason"><option>Bolovanje</option><option>Godišnji</option><option>Ostalo</option><option>Nem došla zbog rože</option></select></label>' +
      '<div class="row"><label class="field" style="flex:1">Od<input id="aFrom" type="date" value="' + workday(today) + '"></label><label class="field" style="flex:1">Do<input id="aTo" type="date" value="' + workday(today) + '"></label></div>' +
      '<label class="field">Napomena (nije obavezno)<input id="aNote" maxlength="120"></label>' +
      '<button class="btn dark" data-act="saveAbs">Pošalji svima</button><div class="lbl" style="margin-top:8px">Prijavljeni izostanci</div>' + absList() + '</div>';
  }
  function swapCard(s) {
    var st = { kolegica: ['Čeka kolegicu', 'am'], ravnateljica: ['Čeka ravnateljicu', 'am'], odobreno: ['Odobreno', 'ok'], odbijeno: ['Odbijeno', 'rd'], otvoreno: ['Traži se zamjena', 'rd'] }[s.status] || ['?', 'am'];
    var btn = '';
    if (s.status === 'kolegica' && me.name === s.to) btn = '<div class="row"><button class="btn sm" style="flex:1" data-sw="' + esc(s.id) + '" data-st="ravnateljica">Prihvaćam</button><button class="btn ghost sm" style="flex:1" data-sw="' + esc(s.id) + '" data-st="otvoreno">Ne mogu</button></div>';
    if (s.status === 'otvoreno' && !boss() && me.name !== s.by && me.name !== s.to) btn = '<button class="btn sm" data-cover="' + esc(s.id) + '">Mogu ja zamijeniti</button>';
    if (s.status === 'ravnateljica' && boss()) btn = '<div class="row"><button class="btn sm" style="flex:1" data-sw="' + esc(s.id) + '" data-st="odobreno">Odobri</button><button class="btn ghost sm" style="flex:1" data-sw="' + esc(s.id) + '" data-st="odbijeno">Odbij</button></div>';
    if ((s.by === me.name || boss()) && !btn) btn = '<button class="btn ghost sm" data-delsw="' + esc(s.id) + '">Obriši</button>';
    var g = GROUPS.filter(function (x) { return x.id === s.group; })[0];
    return '<div class="card"><div class="between"><span class="chip ' + st[1] + '">' + st[0] + '</span><span class="muted">' + fmtD(s.date) + '</span></div><b>' + esc(s.by) + ' ⇄ ' + esc(s.cover || s.to) + '</b><div class="muted">' + (g ? g.name : '') + (s.cover ? ' · ' + esc(s.cover) + ' radi smjenu umjesto ' + esc(s.by) : s.status === 'otvoreno' ? ' · ' + esc(s.to) + ' ne može – može se javiti bilo tko' : ' · zamjena 1. i 2. smjene taj dan') + '</div>' + btn + '</div>';
  }
  function vZamjene() {
    var l = data.swaps.filter(function (s) { return s.date >= addDays(today, -7); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var form = boss() ? '<div class="card"><b>Zamijeni smjene u skupini</b><label class="field" style="background:var(--bg)">Skupina<select id="sGroup">' + GROUPS.map(function (g) { return '<option value="' + g.id + '">' + g.name + ' · ' + esc(g.a) + ' ⇄ ' + esc(g.b) + '</option>'; }).join('') + '</select></label><label class="field" style="background:var(--bg)">Koji dan<input id="sDate" type="date" value="' + workday(addDays(today, 1)) + '"></label><button class="btn dark" data-act="saveSwap">Zamijeni (odmah odobreno)</button></div>' : '<div class="card"><b>Zamijeni smjenu s ' + esc(partner(me.name)) + '</b><label class="field" style="background:var(--bg)">Koji dan<input id="sDate" type="date" value="' + workday(addDays(today, 1)) + '"></label><button class="btn dark" data-act="saveSwap">Zatraži zamjenu</button></div>';
    return '<div class="head"><div class="sub">Svi vide sve zahtjeve</div><h1>Zamjene</h1></div><div class="pad"><button class="btn" data-view="izostanak">+ Javi izostanak (bolovanje, godišnji)</button>' + form + '<div class="lbl">Zahtjevi</div>' + (l.length ? l.map(swapCard).join('') : '<div class="muted">Još nema zahtjeva. Zamjena znači da dvije kolegice iz iste skupine zamijene 1. i 2. smjenu na jedan dan.</div>') + '</div>';
  }
  function monthStats(p) {
    var d = today.slice(0, 8) + '01', ot = 0, cr = 0, hrs = 0;
    for (; d <= today; d = addDays(d, 1)) { if (!isWorkday(d)) continue; var f = rowFor(p, d, data.absences, data.swaps); if (!f || f.r.absent) continue; hrs += hours(f.r.t); ot += overtime(f.r.t); cr += credited(f.r.t); }
    return { ot: ot, cr: cr, hrs: hrs };
  }
  function myLine(d) {
    var f = rowFor(me.name, d, data.absences, data.swaps), r = f.r, ot = r.absent ? 0 : overtime(r.t);
    return '<div class="line between"><div><b>' + fmtD(d) + (d === today ? ' · danas' : '') + '</b><div class="muted">' + (r.absent ? 'izostanak' : r.slot + '. smjena · ' + r.t[0] + ' – ' + r.t[1] + (r.why ? ' · ' + esc(r.why) : '')) + '</div></div>' +
      (ot ? '<span class="chip am">+' + fmtH(ot) + ' → ' + fmtH(credited(r.t)) + '</span>' : r.absent ? '<span class="chip rd">—</span>' : '<span class="muted">' + fmtH(hours(r.t)) + '</span>') + '</div>';
  }
  function vMoje() {
    var st = monthStats(me.name), fut = '', past = '', d = today, n = 0;
    for (; n < 10; d = addDays(d, 1)) if (isWorkday(d)) { fut += myLine(d); n++; }
    for (d = addDays(today, -1), n = 0; n < 10; d = addDays(d, -1)) if (isWorkday(d)) { past += myLine(d); n++; }
    return '<div class="head between"><div><h1 style="font-size:22px">' + esc(me.name) + '</h1><div class="sub">' + groupOf(me.name).name + ' · ' + esc(me.phone) + '</div></div><button class="btn ghost sm" data-act="logout">Odjava</button></div><div class="pad">' +
      '<div class="row" style="align-items:stretch"><div class="stat dark"><b>' + fmtH(st.cr) + '</b><span>prekovremeno ovaj mjesec (obračunato ×1,5)</span></div><div class="stat"><b>' + fmtH(st.ot) + '</b><span>stvarno duže odrađeno</span></div><div class="stat"><b>' + fmtH(st.hrs) + '</b><span>ukupno sati ovaj mjesec</span></div></div>' +
      '<div class="lbl">Buduće smjene</div><div class="card">' + fut + '</div><div class="lbl">Prošle smjene</div><div class="card">' + past + '</div></div>';
  }
  function vPregled() {
    var s = daySchedule(workday(today), data.absences, data.swaps), full = GROUPS.filter(function (g) { return !s[g.id].missing; }).length;
    var wait = data.swaps.filter(function (x) { return x.status === 'ravnateljica'; });
    var rows = STAFF.map(function (p) { return { p: p, s: monthStats(p) }; }), max = Math.max.apply(null, rows.map(function (r) { return r.s.cr; }).concat([1]));
    return '<div class="head between"><div><div class="sub">Ravnateljica · ' + fmtD(workday(today)) + '</div><h1>Pregled vrtića</h1></div><button class="btn ghost sm" data-act="logout">Odjava</button></div><div class="pad">' +
      '<div class="row" style="align-items:stretch"><div class="stat"><b>' + full + ' / 4</b><span>skupine u punom sastavu</span></div><div class="stat"><b>' + wait.length + '</b><span>zahtjeva čeka vas</span></div><div class="stat"><b>' + data.users.length + '</b><span>prijavljenih mobitela</span></div></div>' +
      (wait.length ? '<div class="lbl">Čeka vaše odobrenje</div>' + wait.map(swapCard).join('') : '') +
      '<div class="lbl">Prekovremeni ovaj mjesec (×1,5)</div><div class="card">' + rows.map(function (r) {
        return '<div class="row" style="padding:4px 0"><div style="width:150px;font-weight:700;font-size:14px">' + esc(r.p) + '</div><div style="flex:1;height:10px;border-radius:5px;background:var(--line)"><div style="width:' + Math.round(r.s.cr / max * 100) + '%;height:10px;border-radius:5px;background:var(--pri)"></div></div><b style="width:56px;text-align:right">' + fmtH(r.s.cr) + '</b></div>';
      }).join('') + '</div><div class="lbl">Izostanci</div>' + absList() + '</div>';
  }
  function vLogin() {
    return '<div class="head" style="padding-top:36px"><img src="sovica-192.png" alt="Sovica, znak vrtića" width="96" height="96" style="border-radius:24px;display:block;margin-bottom:14px"><div class="sub">Dječji vrtić Sovice</div><h1>Prijava</h1></div><div class="pad">' +
      '<label class="field">Tko si?<select id="lWho">' + STAFF.map(function (p) { return '<option>' + esc(p) + '</option>'; }).join('') + '<option value="__boss">Ravnateljica</option></select></label>' +
      '<label class="field">Broj mobitela<input id="lPhone" type="tel" inputmode="tel" placeholder="09x xxx xxxx" autocomplete="tel"></label>' +
      '<button class="btn dark" data-act="login">Uđi</button><div class="muted" id="lErr"></div></div>' +
      '<div class="note">Probna verzija: prijava je samo ime i broj mobitela, bez provjere.</div>';
  }
  function render() {
    var app = $('app'), nav = $('nav');
    if (!me) { nav.hidden = true; app.innerHTML = vLogin() + dock(); return; }
    if (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && app.contains(document.activeElement)) return; // ne diraj dok netko tipka
    var tabs = [['raspored', 'Raspored'], ['zamjene', 'Zamjene'], ['izostanak', 'Izostanak'], boss() ? ['pregled', 'Pregled'] : ['moje', 'Moje smjene']];
    if (view === 'moje' && boss()) view = 'pregled';
    app.innerHTML = '<div class="top"><div class="row" style="gap:8px"><img src="sovica-192.png" alt="" width="36" height="36" style="border-radius:10px"><b style="font-size:17px">DV Sovice</b></div><div class="row"><button class="btn ' + (unseen() ? '' : 'ghost ') + 'sm" data-view="obavijesti" aria-label="Obavijesti">🔔' + (unseen() ? ' ' + unseen() : '') + '</button><button class="btn ghost sm" data-view="postavke" aria-label="Izbornik i postavke">☰</button></div></div>' +
      ({ raspored: vRaspored, zamjene: vZamjene, izostanak: vIzostanak, moje: vMoje, pregled: vPregled, obavijesti: vObavijesti, postavke: vPostavke, profil: vProfil }[view] || vRaspored)() +
      '<div class="note">' + (cloud ? (fail ? 'Nema veze s bazom – provjerite internet.' : 'Podaci se dijele među svim mobitelima.') : 'Bez baze: podaci ostaju samo na ovom mobitelu.') + '</div>';
    app.insertAdjacentHTML('beforeend', dock());
    nav.hidden = false;
    nav.firstElementChild.innerHTML = tabs.map(function (t) { return '<button data-view="' + t[0] + '" class="' + (view === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('');
  }

  // ---------- radnje ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var ds = b.dataset; document.activeElement && document.activeElement.blur();
    // prvi dodir nakon otvaranja: mobitel pita smije li aplikacija slati obavijesti

    if (!ds.day && !ds.wk) flash = ds.act === 'saveAbs' ? flash : null;
    if (ds.prof) { if (view !== 'profil') prevView = view; profWho = ds.prof; view = 'profil'; }
    else if (ds.act === 'back') { view = prevView || 'raspored'; }
    else if (ds.view) { if (ds.view === 'postavke' && view === 'postavke') view = prevView || 'raspored'; else { if (ds.view === 'postavke') prevView = view; view = ds.view; } }
    else if (ds.set) { set[ds.set] = ds.val; saveSet(); }
    else if (ds.tog) { set[ds.tog] = !set[ds.tog]; saveSet(); }
    else if (ds.seenb !== undefined) { set.seenB[ds.seenb] = 1; saveSet(); }
    else if (ds.act === 'aff') { affN++; }
    else if (ds.act === 'push') { enablePush(true); }
    else if (ds.act === 'dockOff') { dockOff = true; }
    else if (ds.act === 'install') {
      if (installEvt) { installEvt.prompt(); installEvt = null; } else installHelp = true;
    }
    else if (ds.act === 'saveEmail') {
      var em = ($('pEmail').value || '').trim();
      if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { toast('Adresa nije ispravna – provjeri je i pokušaj ponovno.'); return; }
      set.email = em; saveSet(); save('users', me.phone, { email: em });
      if (em) sendMail(me.name, 'E-mail obavijesti su uključene za: ' + me.name + '.', em);
      toast(em ? 'E-mail spremljen: ' + em + '. Stiže probna poruka – ako je prva, u njoj dodirni "Activate".' : 'E-mail obavijesti su isključene.');
    }
    else if (ds.act === 'seenAll') { myNotes().forEach(function (n) { if (n.to === '*') set.seenB[n.id] = 1; else if (!n.seen) save('notes', n.id, { seen: true }); }); saveSet(); }
    else if (ds.offer) {
      var ab = data.absences.filter(function (x) { return x.id === ds.offer; })[0];
      if (ab) { var wh = ab.person + ', ' + rangeTxt(ab.from, ab.to); save('offers', newId(), { absId: ab.id, person: me.name, what: 'Može uskočiti: ' + wh, status: 'ceka', at: Date.now() }); notify('Ravnateljica', me.name + ' se javila da može uskočiti (' + wh + ').'); selfNote('Javila si se da možeš uskočiti. Ravnateljica je obaviještena.'); set.seenB[ds.note] = 1; saveSet(); }
    }
    else if (ds.accept) {
      var fo = data.offers.filter(function (x) { return x.id === ds.accept; })[0];
      if (fo) { notify(fo.person, 'Ravnateljica je prihvatila tvoju ponudu. ' + fo.what + ' Javit će ti točnu smjenu.'); save('offers', fo.id, { status: 'prihvaceno' }); }
    }
    else if (ds.seen) { save('notes', ds.seen, { seen: true, seenAt: Date.now() }); }
    else if (ds.day) { day = ds.day; }
    else if (ds.wk) { day = addDays(day, +ds.wk); }
    else if (ds.delabs) {
      var gone = data.absences.filter(function (x) { return x.id === ds.delabs; })[0];
      if (gone) { var back = absenceChanges(gone); Object.keys(back).concat(['Ravnateljica', gone.person]).forEach(function (p) { notify(p, 'Izostanak otkazan: ' + gone.person + ', ' + rangeTxt(gone.from, gone.to) + ' Vrijedi redovan raspored.'); }); notify('*', 'Izostanak otkazan: ' + gone.person + ', ' + rangeTxt(gone.from, gone.to) + ' Vrijedi redovan raspored.', 'absoff', { who: Object.keys(back).concat(['Ravnateljica', gone.person]) }); }
      del('absences', ds.delabs);
    }
    else if (ds.delsw) { del('swaps', ds.delsw); }
    else if (ds.cover) {
      var cs = data.swaps.filter(function (x) { return x.id === ds.cover; })[0];
      if (cs && cs.status === 'otvoreno') {
        notify(cs.by, me.name + ' može preuzeti tvoju smjenu ' + fmtD(cs.date) + ' Čeka se ravnateljica.', 'swapres');
        notify('Ravnateljica', 'Zamjena čeka vaše odobrenje: ' + me.name + ' radi umjesto ' + cs.by + ', ' + fmtD(cs.date));
        save('swaps', cs.id, { status: 'ravnateljica', cover: me.name });
        selfNote('Javila si se za zamjenu. Čeka se odobrenje ravnateljice.');
      }
    }
    else if (ds.sw) {
      var sw = data.swaps.filter(function (x) { return x.id === ds.sw; })[0];
      if (sw) {
        var oth = sw.cover || sw.to, what = sw.by + ' ⇄ ' + oth + ', ' + fmtD(sw.date);
        if (ds.st === 'otvoreno') { notify(sw.by, sw.to + ' ne može zamijeniti ' + fmtD(sw.date) + ' Zahtjev je poslan svim kolegicama.', 'swapres'); notify('*', sw.by + ' traži zamjenu smjene ' + fmtD(sw.date) + ' Tko može? Otvori Zamjene.', 'open', { who: [sw.by, sw.to] }); notify('Ravnateljica', sw.to + ' ne može zamijeniti s ' + sw.by + ', ' + fmtD(sw.date) + ' Zahtjev je otvoren za sve.'); }
        if (ds.st === 'ravnateljica') { notify('Ravnateljica', 'Zamjena čeka vaše odobrenje: ' + what); notify(sw.by, sw.to + ' je prihvatila zamjenu za ' + fmtD(sw.date) + ' Čeka se ravnateljica.', 'swapres'); }
        if (ds.st === 'odobreno') [sw.by, oth].forEach(function (p) { notify(p, 'Zamjena odobrena: ' + what + (sw.cover ? ' ' + sw.cover + ' radi smjenu umjesto ' + sw.by + '.' : ' Taj dan mijenjate 1. i 2. smjenu.'), 'swapres'); }), notify('*', 'Zamjena smjena: ' + what, 'swapall', { who: [sw.by, oth] });
        if (ds.st === 'odbijeno') [sw.by, oth].forEach(function (p) { notify(p, 'Zamjena odbijena: ' + what + ' Raspored ostaje isti.', 'swapres'); });
      }
      save('swaps', ds.sw, { status: ds.st });
      selfNote('Tvoj odgovor na zamjenu je poslan.');
    }
    else if (ds.act === 'logout') { if (myToken) { del('tokens', myToken); myToken = null; } me = null; set = Object.assign({}, DEF); applyLook(); try { localStorage.removeItem('vrtic_me'); } catch (x) {} }
    else if (ds.act === 'login') {
      var who = $('lWho').value, phone = $('lPhone').value.replace(/[^\d+]/g, '');
      if (phone.length < 8) { $('lErr').textContent = 'Upiši broj mobitela.'; return; }
      me = { name: who === '__boss' ? 'Ravnateljica' : who, role: who === '__boss' ? 'ravnateljica' : 'odgojiteljica', phone: phone };
      try { localStorage.setItem('vrtic_me', JSON.stringify(me)); } catch (x) {}
      loadSet(); enablePush(true);
      save('users', phone, { name: me.name, role: me.role, phone: phone, at: Date.now() });
      view = set.start === 'moje' && boss() ? 'pregled' : set.start;
    }
    else if (ds.act === 'saveAbs') {
      var from = $('aFrom').value, to = $('aTo').value; if (!from || !to || to < from) return;
      var abs = { person: boss() ? $('aWho').value : me.name, reason: $('aReason').value, from: from, to: to, note: $('aNote').value.slice(0, 120), by: me.name, at: Date.now() };
      var ch = absenceChanges(abs), who = Object.keys(ch), parts = [];
      who.forEach(function (p) {
        var c = ch[p], ot = overtime(c.r.t), line = c.r.t[0] + ' – ' + c.r.t[1] + ' umjesto ' + c.o.t[0] + ' – ' + c.o.t[1] + (ot ? ' (+' + fmtH(ot) + ', piše se ' + fmtH(credited(c.r.t)) + ')' : '');
        parts.push(p + ' ' + line);
        notify(p, rangeTxt(c.d, to) + ': radiš ' + line + ' jer ' + abs.person + ' izostaje.');
      });
      notify('Ravnateljica', abs.person + ' izostaje ' + rangeTxt(from, to) + ' (' + abs.reason + ').' + (parts.length ? ' Mijenja se: ' + parts.join('; ') + '.' : ''));
      if (boss()) notify(abs.person, 'Ravnateljica ti je upisala izostanak: ' + rangeTxt(from, to) + ' (' + abs.reason + ').');
      flash = { text: (who.length ? 'Obaviještene su: ' + who.join(', ') : 'Nikome se smjena ne mijenja') + (boss() ? '.' : ' i ravnateljica.'), wa: 'Izostanak: ' + abs.person + ', ' + rangeTxt(from, to) + (parts.length ? ' Promjene smjena: ' + parts.join('; ') + '.' : '') };
      var absId = newId();
      notify('*', abs.person + ' izostaje ' + rangeTxt(from, to) + ' Tko može uskočiti?', 'open', { absId: absId });
      save('absences', absId, abs);
      selfNote('Izostanak je javljen: ' + abs.person + ', ' + rangeTxt(from, to) + ' Svi su obaviješteni.');
      day = workday(from); view = 'raspored';
    }
    else if (ds.act === 'saveSwap') {
      var d = $('sDate').value; if (!d || !isWorkday(d)) return;
      if (boss()) { var sg = GROUPS.filter(function (g) { return g.id === $('sGroup').value; })[0]; [sg.a, sg.b].forEach(function (p) { notify(p, 'Ravnateljica je zamijenila smjene: ' + sg.a + ' ⇄ ' + sg.b + ', ' + fmtD(d)); }); notify('*', 'Zamjena smjena: ' + sg.a + ' ⇄ ' + sg.b + ', ' + fmtD(d), 'swapall', { who: [sg.a, sg.b] }); save('swaps', newId(), { date: d, group: sg.id, by: sg.a, to: sg.b, status: 'odobreno', at: Date.now() }); }
      else selfNote('Zahtjev za zamjenu je poslan za ' + fmtD(d) + ' Čeka se odgovor.'), notify('Ravnateljica', me.name + ' traži zamjenu smjene s ' + partner(me.name) + ', ' + fmtD(d) + ' Čeka se odgovor kolegice.'), notify(partner(me.name), me.name + ' te moli za zamjenu smjene ' + fmtD(d) + '. Otvori Zamjene i odgovori.', 'swapreq'), save('swaps', newId(), { date: d, group: groupOf(me.name).id, by: me.name, to: partner(me.name), status: 'kolegica', at: Date.now() });
    }
    render();
  });
  if (me) { loadSet(); view = set.start === 'moje' && boss() ? 'pregled' : set.start; }
  ['absences', 'swaps', 'users', 'notes', 'offers', 'tokens'].forEach(listen);
  if (me) enablePush(false);
  applyLook();
  render();
})();
