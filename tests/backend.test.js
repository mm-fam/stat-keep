// In-memory stand-in for the Apps Script services, enough to run Code.gs.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(props) {
  const sheets = {};
  const mk = (name) => {
    const data = [];
    const sh = {
      appendRow: (r) => data.push(r.slice()), setFrozenRows() {},
      getLastRow: () => data.length,
      getDataRange: () => ({ getValues: () => data.map((r) => r.slice()) }),
      getRange: (r, c, n, w) => ({
        clearContent() { for (let i = 0; i < n; i++) data[r - 1 + i] = new Array(w).fill(''); },
        setValues(v) { v.forEach((row, i) => { data[r - 1 + i] = row.slice(); }); },
      }),
      _data: data,
      trim() { while (data.length > 1 && data[data.length - 1].every((x) => x === '')) data.pop(); },
    };
    sheets[name] = sh; return sh;
  };
  const ctx = {
    module: { exports: {} }, console, JSON, Date, Object, Array, String, Number,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: mk }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { createTextOutput: (s) => ({ setMimeType: () => s }), MimeType: { JSON: 'json' } },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) }, Session: { getScriptTimeZone: () => 'UTC' },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), ctx);
  const call = (b) => { const r = ctx.module.exports.handle(b); Object.values(sheets).forEach((s) => s.trim()); return r; };
  return { call, sheets };
}
const PASS = 'test-pass';
const team = { id: 't1', name: 'Team A', color: 'green', sport: 'basketball', tpg: 3, bonus: 7, upd: 10, toPer: 'half',
  players: [{ id: 'p1', num: '4', first: 'Ann', last: 'One' }, { id: 'p2', num: '', first: 'Bea', last: 'Two' }] };
const game = { id: 'g1', tid: 't1', opp: 'Rivals', date: '2026-12-06', label: '', upd: 20, half: 1, court: [], ev: [{ id: 'e1', team: 'us', type: 'fg2m', pid: 'p1', h: 1 }] };

test('version needs no passcode; everything else does', () => {
  const b = load({ FAMILY_PASSCODE: PASS });
  assert.strictEqual(b.call({ action: 'version' }).ok, true);
  assert.strictEqual(b.call({ action: 'state', pass: 'nope' }).error, 'wrong_passcode');
  assert.strictEqual(b.call({ action: 'state' }).error, 'wrong_passcode');
  assert.strictEqual(load({}).call({ action: 'state', pass: '' }).error, 'wrong_passcode');
});

test('teams and games round trip', () => {
  const b = load({ FAMILY_PASSCODE: PASS });
  assert.ok(b.call({ action: 'saveTeam', pass: PASS, team }).ok);
  assert.ok(b.call({ action: 'saveGame', pass: PASS, game, score: [2, 0], lines: [{ player_id: 'p1', name: 'Ann One', pts: 2 }] }).ok);
  const st = b.call({ action: 'state', pass: PASS }).state;
  assert.strictEqual(st.teams.length, 1);
  assert.strictEqual(st.teams[0].players.length, 2);
  assert.strictEqual(st.teams[0].color, 'green');
  assert.strictEqual(st.teams[0].toPer, 'half');
  assert.strictEqual(JSON.parse(st.games[0].json).ev.length, 1);
  assert.strictEqual(st.extLines.length, 0);
  // saving again replaces, never duplicates
  b.call({ action: 'saveGame', pass: PASS, game: Object.assign({}, game, { upd: 30 }), score: [2, 0], lines: [{ player_id: 'p1', pts: 2 }] });
  assert.strictEqual(b.call({ action: 'state', pass: PASS }).state.games.length, 1);
  assert.strictEqual(b.sheets['Player Games']._data.length, 2);
});

test('an older copy never overwrites a newer one', () => {
  const b = load({ FAMILY_PASSCODE: PASS });
  b.call({ action: 'saveTeam', pass: PASS, team: Object.assign({}, team, { upd: 50, name: 'New' }) });
  b.call({ action: 'saveTeam', pass: PASS, team: Object.assign({}, team, { upd: 40, name: 'Old' }) });
  assert.strictEqual(b.call({ action: 'state', pass: PASS }).state.teams[0].name, 'New');
});

test('imported rows come back as extra season data and survive deletes', () => {
  const b = load({ FAMILY_PASSCODE: PASS });
  b.call({ action: 'saveTeam', pass: PASS, team });
  b.call({ action: 'saveGame', pass: PASS, game, score: [2, 0], lines: [] });
  b.sheets['Games'].appendRow(['x1', 't1', '2026-11-01', 'Old Foe', '', 40, 30, 1, 'teamapp', '']);
  b.sheets['Player Games'].appendRow(['x1', 't1', '2026-11-01', 'Old Foe', '', '4', 'Ann One', 12, 5, 9, 0, 1, 2, 2, 1, 3, 2, 1, 0, 1, 2, '', 'teamapp']);
  b.call({ action: 'state', pass: PASS });
  b.sheets['Schedule'].appendRow(['s1', 't1', '2026-12-12', '6:30 PM', 'Foes', 'away', 'Their gym', '']);
  let st = b.call({ action: 'state', pass: PASS }).state;
  assert.strictEqual(st.schedule.length, 1);
  assert.strictEqual(st.schedule[0].away, true);
  assert.strictEqual(st.extGames.length, 1);
  assert.strictEqual(st.extLines[0].pts, 12);
  b.call({ action: 'deleteGame', pass: PASS, id: 'g1' });
  st = b.call({ action: 'state', pass: PASS }).state;
  assert.strictEqual(st.games.length, 0);
  assert.strictEqual(st.extGames.length, 1);
});
