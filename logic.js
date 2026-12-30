// Pravila smjena – čista logika, bez prikaza. Koristi je app.js i test.
var GROUPS = [
  { id: 'jaslice', name: 'Jaslice', a: 'Martina Roža', b: 'Andreja Novak', s1: ['8:00', '14:00'], s2: ['9:00', '15:00'] },
  { id: 'mlada', name: 'Mlađa mješovita', a: 'Lana Murk', b: 'Renata Knezić', s1: ['8:00', '14:00'], s2: ['9:30', '15:30'] },
  { id: 'starija', name: 'Starija mješovita', a: 'Ema Novak Cirkvenčić', b: 'Dunja Srnec', s1: ['7:30', '13:30'], s2: ['10:00', '16:00'] },
  { id: 'predskola', name: 'Predškola', a: 'Iva Rumić', b: 'Manuela Makovec', s1: ['5:30', '11:30'], s2: ['9:00', '15:00'] }
];
var STAFF = GROUPS.reduce(function (l, g) { return l.concat([g.a, g.b]); }, []);
var NORMA = 6;          // redovna smjena u satima
var PREKO_FAKTOR = 1.5; // svaki prekovremeni sat piše se kao 1,5

function pad(n) { return (n < 10 ? '0' : '') + n; }
function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
function monday(s) { var d = parse(s); var w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return iso(d); }
// Neradni dani: hrvatski državni praznici + dani kad je vrtić zatvoren.
var ZATVORENO = { '2026-12-31': 'Vrtić zatvoren' };
function easter(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return iso(new Date(y, mo - 1, da)); }
function holiday(s) {
  if (ZATVORENO[s]) return ZATVORENO[s];
  var fixed = { '01-01': 'Nova godina', '01-06': 'Sveta tri kralja', '05-01': 'Praznik rada', '05-30': 'Dan državnosti', '06-22': 'Dan antifašističke borbe', '08-05': 'Dan pobjede', '08-15': 'Velika Gospa', '11-01': 'Svi sveti', '11-18': 'Dan sjećanja', '12-25': 'Božić', '12-26': 'Sveti Stjepan' };
  if (fixed[s.slice(5)]) return fixed[s.slice(5)];
  var e = easter(+s.slice(0, 4));
  if (s === e) return 'Uskrs'; if (s === addDays(e, 1)) return 'Uskrsni ponedjeljak'; if (s === addDays(e, 60)) return 'Tijelovo';
  return null;
}
function isWorkday(s) { var w = parse(s).getDay(); return w >= 1 && w <= 5 && !holiday(s); }
// Tjedan od 4. 1. 2027. je tjedan 0: prva navedena u skupini radi 1. smjenu. Svaki tjedan se mijenjaju.
function weekIdx(s) { return Math.round((parse(monday(s)) - new Date(2027, 0, 4)) / 6048e5); }
function mins(t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; }
function hours(t) { return (mins(t[1]) - mins(t[0])) / 60; }
function overtime(t) { return Math.max(0, hours(t) - NORMA); }
function credited(t) { return overtime(t) * PREKO_FAKTOR; }

function daySchedule(d, absences, swaps) {
  var odd = ((weekIdx(d) % 2) + 2) % 2 === 1, out = {};
  GROUPS.forEach(function (g) {
    var first = odd ? g.b : g.a, second = odd ? g.a : g.b;
    var sw = (swaps || []).some(function (s) { return s.status === 'odobreno' && s.date === d && s.group === g.id && !s.cover; });
    if (sw) { var x = first; first = second; second = x; }
    out[g.id] = { g: g, swapped: sw, rows: [
      { p: first, slot: 1, t: g.s1.slice(), base: g.s1.slice() },
      { p: second, slot: 2, t: g.s2.slice(), base: g.s2.slice() }] };
    // odobrena zamjena s kolegicom iz druge skupine: ona taj dan radi smjenu umjesto one koja je tražila
    (swaps || []).forEach(function (s) { if (s.status === 'odobreno' && s.date === d && s.group === g.id && s.cover) out[g.id].rows.forEach(function (r) { if (r.p === s.by) { r.coverFor = s.by; r.p = s.cover; } }); });
    out[g.id].rows.forEach(function (r) {
      r.absent = (absences || []).some(function (a) { return a.person === r.p && a.from <= d && d <= a.to; });
    });
  });
  function missing(id) { return out[id].rows.filter(function (r) { return r.absent; }).length; }
  function present(id) { return out[id].rows.filter(function (r) { return !r.absent; })[0]; }
  function set(r, t, why) { if (r && !r.absent) { r.t = t; r.why = why; } }
  if (missing('jaslice') === 1) set(present('jaslice'), ['8:00', '15:00'], 'sama u skupini');
  if (missing('mlada') === 1) set(present('mlada'), ['8:00', '15:30'], 'sama u skupini');
  if (missing('starija') === 1) {
    set(present('starija'), ['8:00', '15:30'], 'sama u skupini');
    set(out.predskola.rows[1], ['10:00', '16:00'], 'izostanak u starijoj mješovitoj');
  }
  if (missing('predskola') === 1) {
    set(present('predskola'), ['5:30', '13:30'], 'sama u skupini');
    if (missing('starija') === 0) set(out.starija.rows[0], ['8:00', '15:00'], 'izostanak u predškoli');
    if (missing('jaslice') === 0) set(out.jaslice.rows[0], ['7:30', '13:30'], 'izostanak u predškoli');
  }
  GROUPS.forEach(function (g) { out[g.id].missing = missing(g.id); });
  return out;
}
function rowFor(person, d, absences, swaps) {
  var s = daySchedule(d, absences, swaps), found = null;
  GROUPS.forEach(function (g) { s[g.id].rows.forEach(function (r) { if (r.p === person) found = { r: r, g: g }; }); });
  return found;
}
if (typeof module !== 'undefined') module.exports = { daySchedule: daySchedule, rowFor: rowFor, weekIdx: weekIdx, overtime: overtime, isWorkday: isWorkday, holiday: holiday, credited: credited, GROUPS: GROUPS };
