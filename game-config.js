'use strict';
// Per-game settings for the shared code in shared/ (progress, catch plan). Everything game-specific lives here; shared/ files are identical in all three apps.

const PROG_BADGES = [
  { id: 'leader-brock', loc: 'pewter-city', name: 'Boulder Badge' }, { id: 'leader-misty', loc: 'cerulean-city', name: 'Cascade Badge' },
  { id: 'leader-lt-surge', loc: 'vermilion-city', name: 'Thunder Badge' }, { id: 'leader-erika', loc: 'celadon-city', name: 'Rainbow Badge' },
  { id: 'leader-koga', loc: 'fuchsia-city', name: 'Soul Badge' }, { id: 'leader-sabrina', loc: 'saffron-city', name: 'Marsh Badge' },
  { id: 'leader-blaine', loc: 'cinnabar-island', name: 'Volcano Badge' }, { id: 'leader-giovanni', loc: 'viridian-city', name: 'Earth Badge' }];
const PROG_ABILITIES = {
  cut: { name: 'Cut', gift: ['ss-anne', 'item-captains-office-hm01', 'HM01 Cut (S.S. Anne captain)'], badge: 'leader-misty', re: /^Cut\b/i },
  surf: { name: 'Surf', gift: ['safari-zone', 'item-secret-house-hm03', 'HM03 Surf (Safari Zone Secret House)'], badge: 'leader-koga', re: /^Surf\b/i },
  strength: { name: 'Strength', gift: ['fuchsia-city', 'item-wardens-house-hm04', 'HM04 Strength (Safari Zone warden, Fuchsia City)'], badge: 'leader-erika', re: /^Strength\b/i },
  'rock-smash': { name: 'Rock Smash', gift: ['ember-spa', 'item-kindle-road-ember-spa-hm06', 'HM06 Rock Smash (Ember Spa, One Island)'], badge: 'leader-sabrina', re: /^Rock Smash\b/ },
  waterfall: { name: 'Waterfall', gift: ['icefall-cave', 'icefall-cave-1f-hm07', 'HM07 Waterfall (Icefall Cave)', 'item'], badge: 'leader-blaine', re: /^Waterfall\b/i },
  'old-rod': { name: 'Old Rod', gift: ['vermilion-city', 'item-house-1-old-rod', 'Old Rod (Vermilion City)'] },
  'good-rod': { name: 'Good Rod', gift: ['fuchsia-city', 'item-house-2-good-rod', 'Good Rod (Fuchsia City)'] },
  'super-rod': { name: 'Super Rod', gift: ['route-12', 'item-fishing-house-super-rod', 'Super Rod (Route 12)'] }
};
const STORY_EVENTS = {
  'berry-forest': "Rescued Lostelle in Berry Forest (Three Island)",
  'pattern-bush': 'Came through Pattern Bush',
  'water-path': 'Came through Water Path',
  'victory-road': 'Came through Victory Road'
};

const SHOP_WHEN = { 'After rescuing Lostelle': () => stageOf('berry-forest') + 0.5, 'After you become Champion': () => stageOf('pokemon-league') + 0.5,
  'After linking with Ruby or Sapphire': () => stageOf('tanoby-ruins') };
const CATCH_BALLS = ['Poké Ball', 'Great Ball', 'Ultra Ball', 'Repeat Ball', 'Timer Ball'];
function safariPlanHtml(p, rate, c, flee) {
  const rock = catchChance(Math.min(255, rate * 2), 1.5, 1, 1);
  return `<h2>Safari Zone plan</h2><div class="card"><table class="mini"><tr><td>Safari Ball, each throw</td><td><b>${fmtPct(c)}</b> (${throwsText(c)})</td></tr>
      <tr><td>Chance it runs each turn</td><td><b>about ${flee}%</b></td></tr><tr><td>After a rock</td><td>about ${fmtPct(rock)} a throw, but it runs about twice as often</td></tr></table>
      <p class="note"><b>Recommended:</b> ${flee >= 40 && c < 0.3 ? 'it runs often, so throw a Safari Ball every turn and hope. Rocks make it run even sooner.' : flee <= 15 ? "it rarely runs, so a rock first, then Safari Balls, gives the best odds." : 'throw Safari Balls every turn. Bait makes it stay longer but halves the odds, so it rarely helps.'}
      You get 30 Safari Balls and 600 steps a visit. You can't battle or use your own balls here.</p></div>`;
}
