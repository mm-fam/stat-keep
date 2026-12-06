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

## Updating the backend later

Paste the new `Code.gs` over the old one, then **Deploy → Manage deployments → edit (pencil) → Version: New version → Deploy**. The URL stays the same.

## Tests

`node --test tests/*.test.js` runs the backend against an in-memory Sheet.
