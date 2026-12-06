/**
 * Stat Keep — backend for the basketball stat app.
 *
 * Lives inside the "Stat Keep (app data)" Google Sheet (Extensions → Apps Script).
 * Deployed as a web app; the GitHub Pages front end talks to it with POST requests.
 *
 * Setup (once):
 *   1. Project Settings → Script Properties → add FAMILY_PASSCODE = <your passcode>
 *   2. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 *   3. Copy the /exec URL into config.js in the repo.
 *
 * Tabs are created on first use:
 *   Teams         one row per team (roster lives in Players)
 *   Players       one row per player
 *   Games         one row per game; json holds every play for games tracked in the app.
 *                 Rows with source other than "app" (for example "teamapp") are games
 *                 added by hand or by Claude; they count toward season stats.
 *   Player Games  one row per player per game (the box score line). Rows with source
 *                 other than "app" are imported lines and count toward season stats.
 *   Schedule      upcoming games, one row each (filled by hand or by Claude). home_away: home | away.
 */

const API_VERSION = 4; // 2 = team color, 3 = schedule, 4 = timeouts per half
const TABS = { teams: 'Teams', players: 'Players', games: 'Games', lines: 'Player Games', schedule: 'Schedule' };
const HEAD = {
  teams: ['team_id', 'name', 'sport', 'timeouts', 'bonus', 'updated', 'color', 'timeouts_per'],
  players: ['player_id', 'team_id', 'num', 'first', 'last'],
  games: ['game_id', 'team_id', 'date', 'opponent', 'note', 'us', 'them', 'updated', 'source', 'json'],
  schedule: ['sched_id', 'team_id', 'date', 'time', 'opponent', 'home_away', 'location', 'note'],
  lines: ['game_id', 'team_id', 'date', 'opponent', 'player_id', 'num', 'name', 'pts', 'fgm', 'fga', 'tpm', 'tpa',
    'ftm', 'fta', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'to', 'pf', 'pm', 'source'],
};

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet() { return out({ ok: true, app: 'stat-keep', version: API_VERSION }); }

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return out({ ok: false, error: 'bad_request' }); }
  return out(handle(b));
}

function handle(b) {
  if (b.action === 'version') return { ok: true, version: API_VERSION };
  const pass = PropertiesService.getScriptProperties().getProperty('FAMILY_PASSCODE');
  if (!pass || String(b.pass || '') !== pass) return { ok: false, error: 'wrong_passcode' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (b.action === 'state') return { ok: true, state: state() };
    if (b.action === 'saveTeam') { saveTeam(b.team); return { ok: true }; }
    if (b.action === 'saveGame') { saveGame(b.game, b.score, b.lines); return { ok: true }; }
    if (b.action === 'deleteGame') { deleteGame(String(b.id || '')); return { ok: true }; }
    return { ok: false, error: 'unknown_action' };
  } catch (x) {
    return { ok: false, error: String((x && x.message) || x) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- sheet helpers ---------- */
function sheet(key) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(TABS[key]);
  if (!sh) { sh = ss.insertSheet(TABS[key]); sh.appendRow(HEAD[key]); sh.setFrozenRows(1); }
  return sh;
}
function rows(key) {
  const v = sheet(key).getDataRange().getValues();
  const h = v[0].map(String);
  return v.slice(1).map((r) => { const o = {}; h.forEach((k, i) => { o[k] = r[i]; }); return o; });
}
function toRow(key, o) { return HEAD[key].map((k) => (o[k] === undefined || o[k] === null ? '' : o[k])); }
// Rewrite a tab: keep rows where keep(row) is true, then add the new ones.
function rewrite(key, keep, add) {
  const sh = sheet(key);
  const kept = rows(key).filter(keep).map((o) => toRow(key, o));
  const all = kept.concat(add.map((o) => toRow(key, o)));
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, HEAD[key].length).clearContent();
  if (all.length) sh.getRange(2, 1, all.length, HEAD[key].length).setValues(all);
}

/* ---------- actions ---------- */
function state() {
  const players = rows('players');
  const teams = rows('teams').map((t) => ({
    id: String(t.team_id), name: String(t.name), sport: String(t.sport || 'basketball'),
    tpg: t.timeouts === '' ? 3 : +t.timeouts, bonus: t.bonus === '' ? 7 : +t.bonus, upd: +t.updated || 1, color: String(t.color || ''),
    toPer: String(t.timeouts_per || '') === 'half' ? 'half' : 'game',
    players: players.filter((p) => String(p.team_id) === String(t.team_id))
      .map((p) => ({ id: String(p.player_id), num: String(p.num), first: String(p.first), last: String(p.last) })),
  }));
  const g = rows('games');
  const app = g.filter((r) => String(r.source || 'app') === 'app');
  const ext = g.filter((r) => String(r.source || 'app') !== 'app');
  const plain = (r) => ({ game_id: String(r.game_id), team_id: String(r.team_id), date: dateStr(r.date), opponent: String(r.opponent), us: +r.us || 0, them: +r.them || 0, source: String(r.source) });
  return {
    teams: teams,
    games: app.map((r) => ({ id: String(r.game_id), json: String(r.json || '') })),
    extGames: ext.map(plain),
    schedule: rows('schedule').filter((r) => r.sched_id !== '' && r.team_id !== '').map((r) => ({
      id: String(r.sched_id), team_id: String(r.team_id), date: dateStr(r.date), time: timeStr(r.time), opponent: String(r.opponent),
      away: /^a/i.test(String(r.home_away)), location: String(r.location || ''), note: String(r.note || ''),
    })),
    extLines: rows('lines').filter((r) => String(r.source || 'app') !== 'app').map((r) => {
      const o = {}; HEAD.lines.forEach((k) => { o[k] = k === 'date' ? dateStr(r[k]) : r[k]; }); return o;
    }),
  };
}
function dateStr(d) {
  if (Object.prototype.toString.call(d) === '[object Date]') return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(d || '');
}

function timeStr(t) {
  if (Object.prototype.toString.call(t) === '[object Date]') return Utilities.formatDate(t, Session.getScriptTimeZone(), 'h:mm a');
  return String(t || '');
}

function saveTeam(t) {
  if (!t || !t.id || !Array.isArray(t.players)) throw new Error('bad_team');
  const id = String(t.id);
  const old = rows('teams').find((r) => String(r.team_id) === id);
  if (old && (+old.updated || 0) > (+t.upd || 0)) return; // a newer copy is already here
  rewrite('teams', (r) => String(r.team_id) !== id,
    [{ team_id: id, name: t.name, sport: t.sport || 'basketball', timeouts: t.tpg, bonus: t.bonus, updated: t.upd || Date.now(), color: t.color || '', timeouts_per: t.toPer === 'half' ? 'half' : 'game' }]);
  rewrite('players', (r) => String(r.team_id) !== id,
    t.players.map((p) => ({ player_id: p.id, team_id: id, num: p.num, first: p.first, last: p.last })));
}

function saveGame(g, score, lines) {
  if (!g || !g.id || !Array.isArray(g.ev)) throw new Error('bad_game');
  const id = String(g.id);
  const old = rows('games').find((r) => String(r.game_id) === id);
  if (old && (+old.updated || 0) > (+g.upd || 0)) return;
  const json = JSON.stringify(g);
  if (json.length > 49000) throw new Error('game_too_big');
  const sc = Array.isArray(score) ? score : [0, 0];
  rewrite('games', (r) => String(r.game_id) !== id,
    [{ game_id: id, team_id: g.tid, date: g.date, opponent: g.opp, note: g.label, us: sc[0], them: sc[1], updated: g.upd, source: 'app', json: json }]);
  rewrite('lines', (r) => String(r.game_id) !== id,
    (lines || []).map((l) => Object.assign({}, l, { game_id: id, team_id: g.tid, date: g.date, opponent: g.opp, source: 'app' })));
}

function deleteGame(id) {
  if (!id) return;
  rewrite('games', (r) => String(r.game_id) !== id || String(r.source || 'app') !== 'app', []);
  rewrite('lines', (r) => String(r.game_id) !== id || String(r.source || 'app') !== 'app', []);
}

if (typeof module !== 'undefined') module.exports = { handle, HEAD, TABS };
