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

## How to work
- Nate reports bugs one place at a time. Treat every report as a class: audit all places, sections, pages and all three apps systematically, never one-off patches. Add or extend a CI test that covers the class.
- Hand-written tables and text (extra gifts, walkthrough steps, CHOICES, trackers) are suspect until checked against the decomp/ROM scripts.
- Shared code in `shared/*.js` is identical in all three repos: edit, run `node scripts/shared.js write`, pull into the other two on a same-named branch, and merge the three PRs together (rerun the `remote` job if it races).
- Reviewers judge holistically (does it make sense to a real player), not only whether tests pass.
- Merges need green CI plus reviewer sign-off. Builder threads run on Sonnet 5.5; each gets a separate reviewer thread started on Opus (claude-opus-5-5).
- Battle math is meant to give a general idea, not exact numbers: do not propose a battle engine v2 or Showdown cross-checks. Do not re-propose ideas Nate passed on (e.g. live emulator link) unless asked.
- Team plan gives the best team at every point of the game (when to catch, swap, evolve, teach moves/TMs); temporary members that carry one stretch are fine. `node tests/audit_battles.js` must pass before merging planner changes.
- Merges need green CI plus reviewer sign-off. Builder threads run on Sonnet 5.5; each gets a separate reviewer thread started on Opus (claude-opus-5-5).
- Battle math is meant to give a general idea, not exact numbers: do not propose a battle engine v2 or Showdown cross-checks. Do not re-propose ideas Nate passed on (e.g. live emulator link) unless asked.
- Team plan gives the best team at every point of the game (when to catch, swap, evolve, teach moves/TMs); temporary members that carry one stretch are fine. `node tests/audit_battles.js` must pass before merging planner changes.

## Progress, sync and game state
- Sync is email-keyed only: no passwords or auth stack. Conflicts merge (checks/caught unioned); never overwrite the other device.
- One shared game state comes from existing checkboxes (badge beaten, HM/key item collected, story ticks). It unlocks "come back later" content and map shading; never make the player tick a separate progress page. Where a trigger has no checkbox, add a Story checkbox on its place page. A new need string must be understood by `needMet()` (`tests/progress.js`).
- Auto team and auto levels are ON by default and can be turned off on Battle plan / settings. Catching a Pokémon the Team plan still uses adds it to the Battle plan team; ticking a Team plan evolve step swaps the pre-evolution (keeps level/moves, Undo reverts). Trainer cards use the team at that trainer's strongest Pokémon level (min 5); typed levels are ignored while on.

## Trainers, walkthrough and data
- Every NPC trainer appears with party, levels, moves, weaknesses and rewards from the decomp, with counters from the player's current team or a Pokémon catchable by that story point (including evolutions). First-visit trainers expanded, later ones collapsed; each has a defeated checkbox shared with the Team plan "Beat trainer" box.
- Suggested catches: safe against the whole team first, risky ones flagged "Watch out for"; shown only when the team would lose or has no quick win.
- Walkthrough story order comes from decomp event scripts; steps link to real trainers/items/gifts. Keep "Before you leave" missables and come-back-later notes. Cross-check against Bulbapedia (`docs/bulbapedia-check.md`); mismatches stay Draft.
- Competitive builds are Gen 3 only (Smogon sets via pkmn/smogon data on GitHub; smogon.com is blocked). Do not copy Smogon analysis prose; link to it.
- Picks: unchosen either/or options are shown as trade-only; the starter pick and the Battle plan team stay in sync both ways; hand-edited team slots are left alone.
- Item pages show what the item does (description, sell price, berry/stone effects), every shop that sells it in story order, and every find/hidden/gift spot with checkboxes.

## Training and flags
- Training picks use the Battle plan team as the player has it now (Team plan lineup only if it is empty). Never suggest a foe with a super-effective move or attacking type on that team member. Tied duel picks go to the harder hitter. Safari Zone is excluded.
- A place may tell a Pokémon to level there only if it is that Pokémon's top EXP-per-hour route between the last big battle and this one (`tests/goals.js`).
- High-value ★ pills ("Next gym" / "Gym after next") flag each enemy Pokémon's single best catch only; pills are large. On maps the wanted ★ badge is small so it never covers markers.

## Place pages and maps
- Place pages have "Jump to" chips (`withToc`, `data-jump`) and a floating Back to top. Pages stay one-to-one with maps (a split route gets a split page). Lists follow the map's order and labels.
- Map art: our own drawn tiles only, never real screenshots. No Pokémon lookalikes (even redrawn), trainers are plain human figures, items are plain balls. Maps open at Fit; locked exits follow tracked progress.

## Environment
- Never use headless or stealth browsers to get past Bulbapedia's Cloudflare challenge. Fetch Bulbapedia via Remote Control on FosterServer and compare in the cloud. The sandbox blocks api.cloudflare.com and smogon.com.
- Use Sonnet 5.5 for builder/reviewer subagents (Sonnet 4.6 is retired); reviewer threads may use Opus.

## FRLG specific
- Data comes from pret/pokefirered; FireRed and LeafGreen have separate saves. Rival teams depend on the starter pick.
- Rival teams use the starter pick (no default). Event-ticket island content that is not verified stays Draft.
