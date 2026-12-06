# CLAUDE.md

Guide for Claude working on Stat Keep. See README.md for the architecture and setup.

- This repo is **public**: never commit players' names, emails, the Sheet URL, or the passcode. Rosters come from the Sheet.
- `index.html` holds the whole app (plain JS, no build). Data model: `S = {teams:{id:team}, games:{id:game}, cur}`; a game is a list of events `{id, g, team:'us'|'opp', type, pid, h}`. Stats are always computed from events. Events in one tap-flow share `g` (undo removes the group).
- Offline first: localStorage key `statkeep.v1`; pending syncs in `sk_dirty`. `sw.js` caches the app shell: bump its `V` when shipping a change that must reach installed phones quickly.
- Backend deploys are automatic on push to main (`.github/workflows/checks.yml`). After every push, watch the run (`gh api repos/mm-fam/stat-keep/actions/runs?per_page=3`) and fix a red run yourself; each failed run emails the owner, so don't re-run an unchanged failure.
- Backend changes: keep `tests/backend.test.js` passing (`node --test tests/*.test.js`) and bump `API_VERSION`. New Sheet columns go at the end of a tab.
- Test app changes on a 390×844 viewport with Playwright before pushing.
- Season stats = games tracked in the app + rows in Games / Player Games with `source` other than `app` (imports from the team's app). Claude can add those rows with the Google Sheets connector; match players by `player_id`, else by full name.
