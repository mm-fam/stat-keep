# Stat Keep

A phone-first basketball stat keeper for youth games. A plain web page on GitHub Pages that works with no signal, backed by a Google Sheet.

```
phones (GitHub Pages, works offline)  ──POST──▶  Apps Script web app  ──▶  "Stat Keep (app data)" Google Sheet
```

- **App** (`index.html`, `sw.js`, `manifest.webmanifest`): Track (tap an action, pick the player, or assign later), Box score (game and season), Roster. No build step. Every tap is saved on the phone first; changes sync to the Sheet when there is signal.
- **Backend** (`apps-script/Code.gs`): lives inside the Sheet. Checks the family passcode, reads and writes the tabs.
- **Sheet tabs** (created on first use): Teams, Players, Games, Player Games. Rows in Games and Player Games whose `source` is not `app` (for example `teamapp`) are games added by hand or imported from another app; they count toward season stats.

This repo is public, so it never contains players' names, the Sheet URL, or the passcode. Rosters live in the Sheet and on the phones.

## One-time setup

### 1. Backend (about 5 minutes)

1. Make a new Google Sheet named **Stat Keep (app data)** → **Extensions → Apps Script**.
2. Delete what's in `Code.gs`, paste in `apps-script/Code.gs` from this repo, and save.
3. **Project Settings** (gear icon) → **Script Properties** → **Add script property**: `FAMILY_PASSCODE` = the passcode you'll type on each phone. Save.
4. **Deploy → New deployment** → type **Web app** → Execute as **Me**, Who has access **Anyone** → **Deploy**. Approve the permissions prompt (it's your own script). Copy the URL that ends in `/exec`.

### 2. App

1. Paste the `/exec` URL into `config.js`, commit, push.
2. The site is at `https://mm-fam.github.io/stat-keep/` (Settings → Pages: deploy from branch `main`, folder `/`).

### 3. Phones

Open the link in Safari **while you have signal**, enter the passcode, then **Share → Add to Home Screen**. After that it opens and keeps stats in gyms with no service, and syncs when you're back online.

## Automatic backend deploys

Every push to `main` runs the **Checks** workflow: backend tests, then (when `apps-script/Code.gs`, `tests/` or the workflow changed) it publishes `Code.gs` as a new version of the existing deployment, so the `/exec` URL never changes, and checks the live version.

One-time setup (the owner, ~10 minutes; same as Poppy):
1. https://script.google.com/home/usersettings → **Google Apps Script API** on (already on if Poppy deploys work).
2. Apps Script editor for this Sheet → Project Settings → copy the **Script ID**.
3. On a computer with Node: `npx @google/clasp@2.4.2 login`, approve in the browser, then copy the contents of `~/.clasprc.json`. If you did this for Poppy, the same file works.
4. This repo → Settings → Secrets and variables → Actions → New repository secret: `CLASPRC_JSON` (step 3) and `SCRIPT_ID` (step 2).
5. Actions → Checks → Run workflow; it should end green with the live version.

Until the secrets exist, the deploy step is skipped with a warning (no failure email). `CLASPRC_JSON` can manage the owner's Apps Script projects: keep it only in GitHub secrets, never in the repo.

**Manual fallback:** paste `Code.gs` into Extensions → Apps Script → Save, then **Deploy → Manage deployments → pencil → Version: New version → Deploy**. Never "New deployment" (it changes the URL).

## Tests

`node --test tests/*.test.js` runs the backend against an in-memory Sheet.
