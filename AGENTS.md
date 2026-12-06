# Logis agent instructions

## Fixes and deployments

- After testing and verifying a Logis fix, open a pull request against `main` and merge it once the required checks pass.
- A temporary deployment can verify a fix on the running app. Complete the pull request and merge after verification so future Git-based deployments include the fix.
- Keep each pull request scoped to the verified fix. Confirm the merge on GitHub and, if the app was deployed temporarily, verify that production runs a build containing the merged fix.

## Changelog

- When a change people will notice ships, add an entry on top of `apps/web/src/features/changelog/changelog.ts` in the same pull request: a new unique `id`, the ship date, and a title and one-line body in users' words. Never reuse or change an existing `id`; "What's new" in the header remembers the newest one seen.
