/** One change people will notice, in their words. */
export interface ChangelogEntry {
  /** Never reused or changed: "What's new" remembers the newest id seen. */
  id: string;
  /** The `YYYY-MM-DD` day it shipped. */
  date: string;
  title: string;
  body: string;
}

/**
 * What changed in Logis, newest first. Add an entry on top when a change ships that people will
 * see; "What's new" in the header flags it until they open it.
 */
export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    id: '2026-12-30-shadow-round-winners-first',
    date: '2026-12-30',
    title: 'Shadow Round winners come first in Top lists',
    body: 'Sorted by best record, players who won a Shadow Round now lead the results under their own heading, since that took them into the championship bracket.',
  },
  {
    id: '2026-12-30-top-lists-shadow-round-winners',
    date: '2026-12-30',
    title: 'Shadow Round winners in Top lists',
    body: 'Winning a Shadow Round now keeps a player in Top lists at X-1 or better, even with more losses in the championship bracket after it. Their card shows the overall record, such as 6-3-0.',
  },
  {
    id: '2026-12-29-mathhammer-common-target-switches',
    date: '2026-12-29',
    title: 'Switches for common targets in Mathhammer',
    body: 'Give every common target Armour of Contempt, -1 to be hit or wounded, Feel No Pain, more Toughness and more. Two cards now switch between the common targets and one defender, and the page always says which you’re facing.',
  },
  {
    id: '2026-12-29-mathhammer-common-targets',
    date: '2026-12-29',
    title: 'Mathhammer against common targets',
    body: 'With no defender chosen, see how your unit does against Guardsmen, MEQ, TEQ, a Rhino, a greater daemon, a C’tan and more. Turn weapons on and off beside the result.',
  },
  {
    id: '2026-12-24-queue-access-refused',
    date: '2026-12-24',
    title: 'Clearer refused fetches in the queue',
    body: 'When BCP won’t share a list, the Queue page now says so instead of blaming your login. The Retry button is no longer cut off.',
  },
  {
    id: '2026-12-24-mathhammer-no-leader-buffs',
    date: '2026-12-24',
    title: 'Mathhammer no longer applies leader abilities',
    body: 'Attached characters still add their weapons and models, but not buffs for the unit. Set those with the switches. Pick your units again if a leader’s buff was already filled in.',
  },
  {
    id: '2026-12-24-mathhammer-best-profile-values',
    date: '2026-12-24',
    title: 'Best shows the right profile’s values',
    body: 'In Mathhammer, a weapon set to Best now shows the attacks, strength and other values of the profile it chose. The results were already right.',
  },
  {
    id: '2026-12-23-mathhammer-remembers',
    date: '2026-12-23',
    title: 'Mathhammer remembers your setup',
    body: 'Your units, lists, edits and settings are there when you come back on the same device. Start over clears them.',
  },
  {
    id: '2026-12-23-mathhammer-defender-cp-reroll',
    date: '2026-12-23',
    title: 'Defender CP re-rolls in Mathhammer',
    body: 'The defender can use a CP re-roll too: see how much re-rolling one failed save helps against each weapon, with or without the attacker’s.',
  },
  {
    id: '2026-12-23-mathhammer-cp-reroll',
    date: '2026-12-23',
    title: 'CP re-rolls in Mathhammer',
    body: 'Tick “Attacker uses a CP re-roll” in the result to see what it gains on each weapon’s attacks, hit, wound or damage roll.',
  },
  {
    id: '2026-12-20-meta-fits-phones',
    date: '2026-12-20',
    title: 'Meta fits on phones',
    body: 'On a phone, Meta’s figures and the header stay on screen, even with larger text.',
  },
  {
    id: '2026-12-15-bcp-double-loss',
    date: '2026-12-15',
    title: 'Double losses in round results',
    body: 'Logis shows Double loss when Best Coast Pairings records a loss for both players.',
  },
  {
    id: '2026-12-15-auto-refresh-missing-round-scores',
    date: '2026-12-15',
    title: 'Logis rechecks rounds with missing scores',
    body: 'Automatic fetching rechecks recent rounds with missing scores, even when the previous fetch finished successfully.',
  },
  {
    id: '2026-12-15-copy-queue-errors',
    date: '2026-12-15',
    title: 'See and copy fetch queue errors',
    body: 'The Queue shows the last error while a job waits to retry and lets you copy it with the event and job details.',
  },
  {
    id: '2026-12-15-round-pairings-partial-results',
    date: '2026-12-15',
    title: 'Rounds load with partial BCP scores',
    body: 'A pairing can now load even when Best Coast Pairings is missing a player’s result or points.',
  },
  {
    id: '2026-12-15-mathhammer-models-slain-tooltip',
    date: '2026-12-15',
    title: 'Mathhammer explains the Models slain numbers',
    body: 'A tooltip explains the whole-number median and why the average below it can be fractional.',
  },
  {
    id: '2026-12-15-mathhammer-wasted-summary-tooltips',
    date: '2026-12-15',
    title: 'Wasted damage help in more Mathhammer results',
    body: 'The result summaries and Monte Carlo table now explain what counts as wasted damage.',
  },
  {
    id: '2026-12-15-mathhammer-wasted-tooltip',
    date: '2026-12-15',
    title: 'Mathhammer explains wasted damage',
    body: 'The Wasted column explains how the average includes excess damage on individual models and after a unit is wiped.',
  },
  {
    id: '2026-12-14-mathhammer-charged-default',
    date: '2026-12-14',
    title: 'Mathhammer starts with Charged on',
    body: 'Lance applies from the start. Turn off Charged in Situation to calculate attacks without a charge.',
  },
  {
    id: '2026-12-14-mathhammer-mortal-wound-fnp',
    date: '2026-12-14',
    title: 'Mathhammer supports Feel No Pain against mortal wounds',
    body: 'Set it per defender model group to account for both mortal wounds and Devastating Wounds.',
  },
  {
    id: '2026-12-14-mathhammer-attached-unit-buffs',
    date: '2026-12-14',
    title: 'Mathhammer applies more leader and support abilities',
    body: 'Attach characters to apply supported attack and defence buffs automatically and review their other abilities.',
  },
  {
    id: '2026-12-14-benefictus-lethal-hits',
    date: '2026-12-14',
    title: 'Benefictus grants Lethal Hits in Mathhammer',
    body: 'Attach a Benefictus to give the unit’s ranged weapons Lethal Hits, including Psionic Cascade.',
  },
  {
    id: '2026-12-14-player-record-group-spacing',
    date: '2026-12-14',
    title: 'Clearer spacing between player record groups',
    body: 'A gap above each new record group makes it clear which players belong to that heading.',
  },
  {
    id: '2026-12-06-card-style-record-headings',
    date: '2026-12-06',
    title: 'Card-style record headings',
    body: 'The sticky record headings match the player cards, and each regular-round record appears once per group.',
  },
  {
    id: '2026-12-06-clearer-rounds-on-player-cards',
    date: '2026-12-06',
    title: 'Cleaner round results on player cards',
    body: 'Players & lists uses slim sticky record headings and a compact Shadow rounds section on each applicable card.',
  },
  {
    id: '2026-12-06-individual-wld-group-headings',
    date: '2026-12-06',
    title: 'Win–loss–draw headings for every placing group',
    body: 'The Placing view labels each group with its actual regular-round record, even when the group has one player.',
  },
  {
    id: '2026-12-06-regular-record-start-heading',
    date: '2026-12-06',
    title: 'Regular-round headings throughout the standings',
    body: 'The Placing view has a sticky Regular-round records heading above stretches of players whose records differ.',
  },
  {
    id: '2026-12-06-sticky-regular-round-record-headings',
    date: '2026-12-06',
    title: 'Regular-round records stay visible while scrolling',
    body: 'A record heading stays below the app bar while you scroll through its group of players.',
  },
  {
    id: '2026-12-06-sticky-players-header',
    date: '2026-12-06',
    title: 'Sticky headings on Players & lists',
    body: 'Column labels stay in view while scrolling the player list. Narrow screens show a compact Players header.',
  },
  {
    id: '2026-12-06-wcw-placing-with-record-headings',
    date: '2026-12-06',
    title: 'Official standings with compact record headings',
    body: 'Pod events open in official placing order. Consecutive players with the same regular-round record share a heading.',
  },
  {
    id: '2026-12-06-subtle-player-record-groups',
    date: '2026-12-06',
    title: 'Compact player record groups',
    body: 'Pod events open grouped by their regular-round records, with smaller headings. Choose Placing for the official order.',
  },
  {
    id: '2026-12-06-overall-record-with-shadow-rounds',
    date: '2026-12-06',
    title: 'See the overall record with Shadow Rounds',
    body: 'Player cards show an Overall record that includes completed Shadow Round games. Standings and record groups still use regular rounds.',
  },
  {
    id: '2026-12-06-shadow-round-player-cards',
    date: '2026-12-06',
    title: 'Shadow Round results on player cards',
    body: 'Players & lists shows each Shadow Round score and opponent alongside the official placing and regular-round record.',
  },
  {
    id: '2026-12-06-wcw-official-placing',
    date: '2026-12-06',
    title: 'Official placings for WCW and other pod events',
    body: 'Sort by Placing to see the official finishing order with each player’s record on their card, or sort by Record to see the undefeated groups.',
  },
  {
    id: '2026-12-06-shadow-round-player-records',
    date: '2026-12-06',
    title: 'Shadow Rounds stay out of player records',
    body: 'Players & lists counts regular-round results for player records. You can still see Shadow Round results in Rounds and Groups.',
  },
  {
    id: '2026-12-06-installed-app-updates',
    date: '2026-12-06',
    title: 'Installed Logis updates when you return',
    body: 'Logis loads new versions when you come back to the app and asks before reloading if you have unsaved work.',
  },
  {
    id: '2026-12-06-install-prompt',
    date: '2026-12-06',
    title: 'Install Logis as an app',
    body: 'When your browser offers app installation, Logis asks once if you’d like to add it to your device.',
  },
  {
    id: '2026-12-06-mathhammer-clearer-attacker',
    date: '2026-12-06',
    title: 'Clearer Mathhammer attacker setup',
    body: 'The phase, attacking units and where to fill a unit from are now labelled in order, and a unit whose melee does more starts out fighting.',
  },
  {
    id: '2026-12-06-mathhammer-list-warning',
    date: '2026-12-06',
    title: 'Warning for lists Mathhammer can’t fully read',
    body: 'When Mathhammer can’t recognise part of a pasted or BCP list, a warning says the results may have mistakes.',
  },
  {
    id: '2026-12-06-mathhammer-bcp-search-feedback',
    date: '2026-12-06',
    title: 'Clearer BCP list search in Mathhammer',
    body: 'Picking a list from BCP now says when it’s searching, how many lists it found, when nothing matches, and when it’s reading the list you picked.',
  },
  {
    id: '2026-12-06-report-bug-or-idea',
    date: '2026-12-06',
    title: 'Report a bug or idea',
    body: 'The speech bubble in the header sends a bug or an idea to the admins, along with the page you’re on.',
  },
  {
    id: '2026-12-06-changelog',
    date: '2026-12-06',
    title: 'Changelog',
    body: 'What changed in Logis, newest first. The sparkle in the header lights up when something changes, and the full changelog keeps every update.',
  },
  {
    id: '2026-12-05-title-race-armies',
    date: '2026-12-05',
    title: 'Armies on the title race',
    body: 'The live title race cards show each unbeaten player’s army.',
  },
  {
    id: '2026-12-05-android-app',
    date: '2026-12-05',
    title: 'Install Logis on Android',
    body: 'Chrome on Android can install Logis to your home screen, where it opens in its own window like an app.',
  },
  {
    id: '2026-12-05-groups-tab',
    date: '2026-12-05',
    title: 'Groups tab',
    body: 'Grouped events, such as WCW, get a Groups tab: each group’s standings, the qualifying line and how the qualifiers did in the Shadow Round.',
  },
  {
    id: '2026-12-05-round-status',
    date: '2026-12-05',
    title: 'Round status in the Rounds picker',
    body: 'On phased events such as WCW, the Rounds tab’s picker groups rounds by phase and marks each Done, Live or Upcoming.',
  },
  {
    id: '2026-12-05-live-section',
    date: '2026-12-05',
    title: 'Live section on running events',
    body: 'A running event shows its unbeaten players and the latest results above the tabs, refreshed every minute.',
  },
  {
    id: '2026-12-05-player-groups',
    date: '2026-12-05',
    title: 'Filter by group and region',
    body: 'At grouped events, Players & lists shows each player’s group and filters by group or region; the Rounds tab filters by group.',
  },
  {
    id: '2026-12-05-event-factions',
    date: '2026-12-05',
    title: 'Faction breakdown per event',
    body: 'An event’s Matchups tab lists each faction’s players, games and win rate against the others, and how many are still X-0 or X-1.',
  },
  {
    id: '2026-12-05-round-labels',
    date: '2026-12-05',
    title: 'Rounds named as BCP names them',
    body: 'In-between rounds, such as the WCW Shadow Round, are fetched and shown under their own name.',
  },
  {
    id: '2026-12-03-round-search',
    date: '2026-12-03',
    title: 'Better round search',
    body: 'Searching a round puts the best matches first, with weaker matches a tap away.',
  },
];
