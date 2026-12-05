# Backlog

Ideas and follow-ups that aren't scheduled yet. Newest requests first within each section.
Shipped so far: plans 1–8 (catalogue, lists queue, team analysis, matchups, quick wins, reading
lists and Top lists, automatic fetching), hosting with accounts, 40kCompactor, army-name and
detachment-name matching (translations learned from BCP, Settings → Detachment names with links
by faction, names not in English kept out of Meta's detachment rows), the Meta page (archetypes
by default, ranked by a reliable win rate; armies view), Top-N list fetching, the phone layout, shareable
list links, the logo, sortable tables, account hardening, colour-blind-safe matchup colours with
the event list in a drawer, event sizes on Top lists, and two sweeps of small fixes.

## Feature ideas

- **Phased events (WCW): groups, Shadow Rounds and pods.** Specced in
  `docs/superpowers/specs/2026-12-05-phased-events-index.md`. BCP has the data: each player record
  carries `groupID`, `groupName` (the region) and `podNum` (now stored as `players.group_id`, `region` and `pod`, with group and region filters on Players & lists and a group filter on Rounds), Shadow Round
  pairings carry `groupID` and `shadowRound`, and event detail's `phases` give the structure (WCW 2026: a group phase of rounds 1–4 with Shadow Round 4.5 for the
  top 4 per group, then a pod phase of rounds 5–8 with another shadow round after round 6).
  Listhammer's live page (listhammer.info/wcw-2026) is a good model to borrow from:
  - a Groups view: a card per group with its top 8 by group-stage record and VP, "Show all", a
    link to the group's lists and stats, and a line saying how many go through (done: Groups tab,
    with each qualifier's Shadow Round result; the group links are still to do);
  - the group on every standings row, plus a group filter on standings and rounds;
  - a round strip with each round's stage and state ("Round 4 · Done", "Bracket 5 · Live ·
    382/495 reported", "Semi-Finals · Upcoming");
  - a title race: the unbeaten players with their current game and live score (done: Live section);
  - a recent-results feed, newest first, while the event runs (done: Live section);
  - X-0 and X-1 counts in the faction table, and a region table (win rate, unbeaten, leading
    player) with a region filter.

  Where Logis can do better: Listhammer never shows the Shadow Round games (it calls round 5 the
  Shadow Round). Round 4.5 is fetched (#9) and named from `phases` wherever Logis names a round
  (Rounds tab, player drawer, Queue page, team views; #11, #12); next, show who qualified and how.
  Suggested order: group column and filter → Groups view with the qualifying line → title race.

- **Pairing process.** Defender/attacker/refusal picks, if a source for them is ever found (BCP
  records only who played whom, by table). Blocked.

Dropped (2026-09-28): faction pairs in teams and top-team line-ups on the Meta page — the data
exists, but not wanted for now.

## Things a user would notice

- **Phone: the keyboard hides what a search finds.** Specced in
  `docs/superpowers/specs/2026-12-05-mobile-search-keyboard-design.md`. Pickers already skip the keyboard on touch
  screens (`useTypeToSearch`), but the text fields that filter a list open it and it covers most
  of the screen, so the matches below the field are hidden: Players search (`PlayersPanel`), the
  Rounds search (`RoundsPanel`), `ListDrawer`, the Players and Factions pages, Mathhammer's
  `ListPicker` and the finder's `AdvancedSearch`. Ideas: scroll the field to the top of the
  visible area on focus (after the `visualViewport` resize), keep it sticky while typing, show the
  match count next to it, add `enterKeyHint="search"` and close the keyboard on Enter, and size
  drawers by `visualViewport` height. Check on a real phone: Playwright's mobile emulation
  doesn't show a keyboard.

## Robustness and hygiene

- List reader: each save reads every list's detachments, and every tidy pass re-reads every
  list's text (fine at thousands of lists; revisit past tens of thousands).
- Detachment translations: a translated detachment that only ever appears paired with another
  (e.g. "Blood Legion y Cabalgata del Caos") can't be learned from BCP's single detachment field;
  link it by hand in Settings → Detachment names.
- Analysis: duplicate team or player rows in one round (bad BCP data) silently use the first.
