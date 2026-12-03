# Pinned detachment fallback

The adjacent JSON contains only faction and matched-play detachment names from
[40kdc-data v1.5.4](https://github.com/wn-mitch/40kdc-data/releases/tag/bsdata-v1.5.4),
under its [data license](https://github.com/wn-mitch/40kdc-data/blob/bsdata-v1.5.4/LICENSE-DATA).

The release bundle is `crates/wh40kdc/src/data/bundle.generated.json`. To regenerate
the lookup, join its `detachments` to `factions` by `faction_id`, normalize the faction
names with Logis’s `canonicalArmy`, and leave out unknown factions and records whose
`game_modes` exclude matched play. Keep one copy of each name per normalized faction
and sort the results. This includes earlier-version records that the bundle still
offers in matched play.

[Wahapedia’s Black Templars page](https://wahapedia.ru/wh40k11ed/factions/space-marines/black-templars)
lists Gladius Task Force. The [official Black Templars Munitorum Field Manual](https://mfm.warhammer-community.com/en/black-templars)
omits it, as does 39k.pro. Omit that one faction–detachment pair from the fallback.
Keep Gladius for Space Marines.

The lookup is used only when a faction has no stored detachments. Mathhammer
continues to read its own 39k.pro snapshot.
