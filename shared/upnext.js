'use strict';
// ---------- Up next (the home screen's top card) ----------
// Everything here is worked out from what the player has already ticked, so it needs no saved state of its own:
//  - the place to go to next, with its first steps and a Continue button
//  - the next key battle, with a rough verdict and a level to aim for (general idea only, not exact numbers)
//  - "Before you leave": the gifts at the place you're in that are easy to miss
// Loaded after app.js and progress.js; per-game settings come from game-config.js.

// Things you can still do on a first visit to a place (not later in the story): items, gifts, trainers you haven't ticked
function firstTripLeft(loc) {
  const s = cur(), v = locView(loc);
  return loc.items.filter(i => !i.later && !s.checks[`${loc.id}:item:${i.id}`]).length
    + v.gifts.filter(g => !g.later && !s.checks[`${loc.id}:gift:${g.id}`]).length
    + v.trainers.filter(t => !t.later && !s.checks[trainerKey(loc.id, t)]).length
    + (v.counted || v.choices).filter(c => !pickOf(c.id) && !choiceLater(c, loc)).length;
}
// The place you're at, and where to go next: here while there is still something to do, else the next place in story order
function upNextStop() {
  const at = currentStage(), here = state.index[at];
  if (!here) return null;
  const hereLoc = state.locations[here.id];
  const left = firstTripLeft(hereLoc);
  if (left > 0) return { here, hereLoc, stop: here, stopLoc: hereLoc, left, staying: true };
  for (let i = at + 1; i < state.index.length; i++) {
    const loc = state.locations[state.index[i].id];
    if (!loc || state.index[i].id === 'roaming') continue;
    if (firstTripLeft(loc) > 0 || (state.walk[loc.id] || []).length) return { here, hereLoc, stop: state.index[i], stopLoc: loc, left: firstTripLeft(loc), staying: false };
  }
  return { here, hereLoc, stop: null, stopLoc: null, left: 0, staying: false };
}
// The next key battle you haven't won: the Team plan's order when it has a plan for your starter, else the story order
function upNextBattle() {
  const done = b => !!cur().checks[progKey(b.location || b.loc, 'trainer', b.id)];
  const starter = pickOf('starter'), plan = state.teamPlan && starter && planOf(V(), starter);
  const leg = plan && plan.legs.find(l => !done(l.battle));
  const t = leg ? state.trainers.find(x => x.id === leg.battle.id) : keyBattles().find(b => !done(b));
  if (!t) return null;
  const party = t.party || (starter && (typeof rivalParty === 'function' ? rivalParty(t, starter) : t.byStarter?.[starter])) || null;
  return { t, leg, loc: t.location || leg?.battle.loc, party };
}
// A rough idea of how a fight would go. At each level L the team is taken to be all Lv L, with the moves they'd have;
// a foe Pokémon counts as handled when somebody on the team wins the one-on-one. Not exact: stat boosts, items and switching are ignored.
function battleOutlook(party, team) {
  const share = L => {
    const mine = team.map(n => {
      const meta = teamMeta(n), moves = (meta.moves || []).filter(Boolean);
      return battler(n, L, PLAYER_IV, moves.length ? moves : bestMoves(n, L));
    });
    // a foe is handled when somebody wins the one-on-one (1), or loses it by only one hit (half)
    let ok = 0;
    for (const p of party) {
      const foe = foeBattler(p), ds = mine.map(m => duel(m, foe));
      ok += ds.some(d => d.wins) ? 1 : ds.some(d => d.myHits <= d.theirHits + 1) ? 0.5 : 0;
    }
    return ok / party.length;
  };
  const ace = Math.max(...party.map(p => p.level));
  const at = share(ace);
  let target = null;
  for (let L = Math.max(5, ace - 12); L <= ace + 3; L++) if (share(L) >= 0.9) { target = L; break; }
  const verdict = at >= 0.9 ? 'win' : at >= 0.6 ? 'close' : 'lose';
  return { ace, at, verdict, target };
}
function upNextBattleCard() {
  const b = upNextBattle();
  if (!b) return `<div class="card upnext"><h2>Next battle</h2><p>You've beaten every key battle. Nice work.</p></div>`;
  const { t, loc, party } = b, team = cur().team;
  const name = t.class && !t.name.startsWith(t.class) ? `${t.class} ${t.name}` : t.name;
  const where = state.locations[loc] ? `<a href="#/loc/${loc}">${esc(state.locations[loc].name)}</a>` : esc(t.where || '');
  let body;
  if (!party) body = `<p class="note">Pick your starter on <a href="#/loc/${CHOICES.find(c => c.id === 'starter')?.loc || state.index[0].id}">its page</a> to see this team.</p>`;
  else if (!team.length) body = `<p class="note">The strongest Pokémon here is Lv ${Math.max(...party.map(p => p.level))}. Add your team in <a href="#/planner">Battle plan</a> to see a rough verdict.</p>`;
  else {
    const o = battleOutlook(party, team);
    const label = { win: ['good', 'Looks good'], close: ['meh', 'Could go either way'], lose: ['bad', 'Likely to lose'] }[o.verdict];
    body = `<p><span class="pill ${label[0]}"><b>${label[1]}</b></span> with your team at about Lv ${o.ace}.</p>
      <p class="note">${o.target !== null ? `Aim for about <b>Lv ${Math.max(o.target, Math.min(o.ace, o.target + 2))}</b> on your main Pokémon.` : `Even at Lv ${o.ace + 3} the team has gaps: look at the catch ideas on the battle card.`}
      This is a rough guide, not exact damage.</p>`;
  }
  return `<div class="card upnext"><h2>Next battle</h2><p><b>${esc(name)}</b> · ${where}${party ? ` · ${party.length} Pokémon, ace Lv ${Math.max(...party.map(p => p.level))}` : ''}</p>${body}
    <p class="note"><a href="#/plan">Team plan</a>${state.teamPlan ? ' for who to catch and teach first' : ''} · <a href="#/loc/${loc}">Open the battle</a></p></div>`;
}
function upNextCard() {
  const u = upNextStop();
  if (!u) return '';
  let html = '<div class="card upnext" data-upnext><h2>Up next</h2>';
  if (u.stop) {
    const steps = (state.walk[u.stop.id] || []).map(x => stepSplit(x, u.stop.id)[0]).filter(Boolean).slice(0, 2);
    html += `<p><b>${u.staying ? 'Keep going in' : 'Next stop:'} ${esc(u.stop.name)}</b>${u.staying ? ` <span class="note">(${u.left} thing${u.left === 1 ? '' : 's'} left on a first visit)</span>` : ''}</p>
      ${steps.length ? `<ol class="steps">${steps.map(x => `<li>${walkStep(x, u.stop.id)}</li>`).join('')}</ol>` : ''}
      <a class="btn wide" href="#/loc/${u.stop.id}">Continue</a>`;
  } else html += `<p>You've been everywhere on the walkthrough.</p>`;
  html += '</div>' + upNextBattleCard();
  const leave = typeof beforeYouLeave === 'function' ? beforeYouLeave(u.hereLoc) : '';
  if (leave) html += leave.replace('<b>Before you leave:</b>', `<b>Before you leave ${esc(u.here.name)}:</b>`);
  return html;
}
