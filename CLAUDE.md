# Strict rules (Nate, standing; these hold in every session)

These rules apply to all three apps (frlgdex, emeralddex, seaglassdex). Apply the same logic and fixes to all three; shared code lives in `shared/` (`node scripts/shared.js check`). Keep this file in step with any new strict rule Nate gives.

## Repos and hosting
- Only ever push to `natendogames/*`. Never host or push anything in `hamcoec-dot` (Nate's work account; its Pages domain is govotehamiltontn.gov).
- Public site shows no Pokémon sprites or other Nintendo artwork.

## Cloud sync (CI-enforced)
- Any new player progress or saved state must be included in cloud sync (it goes in the synced progress file, e.g. `progress.prefs`). Nothing but `app.js` touches localStorage/sessionStorage/cookies/IndexedDB.
- If something is truly device-only, list it explicitly in `DEVICE_ONLY` in `tests/sync_state.js` with a reason. CI (`node tests/sync_state.js`) must fail for any saved key that is neither synced nor listed. Never weaken that test.

## Reachability: "come back later"
- EVERYTHING a player cannot get on the first trip to a location (items, hidden items, gifts, trades, TMs, tutors, shops, trainers, Pokémon encounters, walkthrough steps, pick cards) must sit in a collapsed `<details class="later" data-sect>` section saying what it needs (Surf, Cut, Strength, Rock Smash, Dive, Waterfall, bike, story flag, badges). All such sections go at the bottom of the page under one "Come back later" heading.
- Audit every section and every page, not just the reported one. Gifts whose giver checks a story flag set elsewhere need an entry in the hand table (`GIFT_LATER` in `scripts/build_data.py`; `SG_LATER` in Seaglass `build_seaglass.py`). `tests/later_hidden.js` and `tests/item_reach.js` must pass.
- Encounter availability respects progression (rods, Surf, etc.); trainers have a story point (first visit vs later rematch).

## Battle, catch and team advice
- Never suggest legendary Pokémon as counters; also excluded from catch plans and the team planner.
- Catch plan: only balls sold in shops by that story point; never the Master Ball.
- Battle picks use real moves and levels on both sides (damage estimates), not types alone. Use the Battle plan team as the player has it now.
- Forced either/or picks (starter, fossil, Dojo, Johto starters, Beldum) are single radio picks. Gift Pokémon must never appear as item-style checkboxes.
- Caught is one list (`s.caught`) shared by Battle plan, Team plan, route rows and Pokédex.
- Walkthrough steps may only name known items, trainers and places (checked in CI). Where Bulbapedia and the app disagree, the decomp/ROM source decides; unverified entries stay Draft.

## UI
- Rows tied to a page open it on tap; only the checkbox marks caught/collected. Buttons and pills must be big enough for a phone.
- Every search/selector box shows suggestions as you type (`suggestBox`); no datalists or long selects.

## Map route lines
- Steps must be legal (ledges downhill only); item letters and trainer numbers follow the same walk as the blue line; and the walk must make sense to a first-time player: enter only from places already reachable, no pointless re-walking, end at the exit the story uses next. Judge holistically on every map, not just legality.

## Process
- Run the CI checks in `.github/workflows/audit.yml` before merging; when re-running after a failure, re-run only what failed. Nate allows merging PRs once CI passes.


## FRLG specific
- Data comes from pret/pokefirered; FireRed and LeafGreen have separate saves. Rival teams depend on the starter pick.
