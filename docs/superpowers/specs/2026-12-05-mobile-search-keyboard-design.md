# Phone keyboard over search results — design

Status: implemented (`SearchField`), awaiting the on-device keyboard check and merge. Needs: nothing.

## Goal

On a phone, typing in a search field leaves the matches visible above the on-screen keyboard.

Observable outcome: on a ~390 × 844 phone, focusing "Filter players…" on an event's Players & lists
tab scrolls the field to the top of the visible area; while typing, the field stays in view and at
least the first matches are visible above the keyboard; pressing the keyboard's Search key closes
the keyboard and keeps the results.

## The problem

Pickers already avoid the keyboard on touch screens (`useTypeToSearch` in
`apps/web/src/lib/use-type-to-search.ts`: no typing in Selects there). Free-text fields still open
it, and it covers about half the screen, so matches below the field are hidden. Affected
`TextInput`s:

- `features/event/PlayersPanel.tsx` (roster filter)
- `features/analysis/RoundsPanel.tsx` ("Filter games")
- `features/event/ListDrawer.tsx` (inside the drawer)
- `features/rankings/PlayersPage.tsx`, `features/meta/FactionsPage.tsx`
- `features/mathhammer/ListPicker.tsx`, `features/finder/AdvancedSearch.tsx`

## Approach

One shared component, `SearchField` in `apps/web/src/components/`, used by all of the above:

- On focus on a coarse pointer: wait for `visualViewport` `resize` (or 300 ms), then scroll the
  field to the top of the visible area (`scrollIntoView({ block: 'start' })`, accounting for the
  sticky app header).
- Sticky while focused on phones: `position: sticky; top: <header height>` with the page
  background, so results scroll under it.
- `enterKeyHint="search"`, `inputMode="search"`, `type="search"`; Enter blurs (closes the keyboard).
- A small match count next to the field where the list has one ("23 players").
- Drawers (`ListDrawer`): size by `visualViewport.height` while the keyboard is open, so the
  drawer's own scroll area isn't hidden.

## Tests (write first)

- `SearchField`: sets `enterKeyHint`/`inputMode`; Enter blurs; on coarse pointer, focus calls
  `scrollIntoView` after the viewport resize (mock `matchMedia` and `visualViewport`); on fine
  pointer it doesn't.
- Each converted screen still filters as before (existing tests keep passing).

## Verification

Playwright's mobile emulation has no keyboard. Check on a real phone (or Chrome remote debugging
on Android / Safari on an iPhone) and say in the PR what was checked on which device.

## Out of scope

Changing pickers (already handled by `useTypeToSearch`).
