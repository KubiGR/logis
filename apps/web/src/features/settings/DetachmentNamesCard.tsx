import type { DetachmentNamesResponse } from '@bcp/shared';
import { Accordion, Alert, Badge, Button, Group, Select, Stack, Tabs, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SearchSelect } from '../../components/SearchSelect';
import { ErrorState } from '../../components/ErrorState';
import { Panel } from '../../components/Panel';
import { plural } from '../../lib/format';
import { sortRows, type SortDir, type SortValue } from '../../lib/table-sort';
import { Card, scoreboardClasses } from '../../components/Scoreboard';
import { meQuery } from '../auth/auth-queries';
import { DetachmentListsButton } from './DetachmentLists';
import classes from './DetachmentNamesCard.module.css';
import { ALL_FACTIONS, DETACHMENT_SECTIONS, type DetachmentSection } from './settings-search';
import { detachmentNamesQuery } from './detachment-names-queries';
import {
  detachmentNamesWithPending,
  useDetachmentSaves,
  type DetachmentEdit,
  type LinkRequest,
} from './use-detachment-saves';
import { FactionIcon, renderFactionOption } from '../../components/FactionIcon';
import { CardsSkeleton } from '../../components/Skeletons';

type Unsure = DetachmentNamesResponse['unsure'][number];
type Foreign = DetachmentNamesResponse['foreign'][number];
type Target = DetachmentNamesResponse['targets'][number];
const ALL = '';

/**
 * BCP's detachment names to link to: only the chosen faction's (when it has any), otherwise
 * every one, those played in the name's factions first.
 */
function targetOptions(unsure: Unsure, targets: Target[], faction: string): string[] {
  // The known detachments (the GW app's) before BCP's names.
  const byBsdata = (list: Target[]) => [
    ...list.filter((t) => t.bsdata),
    ...list.filter((t) => !t.bsdata),
  ];
  const inFaction = targets.filter((t) => t.factions.includes(faction));
  if (inFaction.length > 0) return byBsdata(inFaction).map((t) => t.name);
  const own = targets.filter((t) => t.factions.some((f) => unsure.factions.includes(f)));
  const rest = targets.filter((t) => !own.includes(t));
  return [...byBsdata(own), ...byBsdata(rest)].map((t) => t.name);
}

/**
 * Factions with names to review or existing decisions, most to-dos first;
 * `keep` (the picked one) stays listed even with nothing left.
 */
function factionOptions(
  data: DetachmentNamesResponse,
  keep: string | null,
  section: DetachmentSection,
) {
  const counts = new Map<string, number>();
  if (keep !== null && keep !== ALL) counts.set(keep, 0);
  if (section === 'names') {
    for (const named of [...data.links, ...data.foreign, ...data.ignored, ...data.learned]) {
      for (const f of named.factions) counts.set(f, counts.get(f) ?? 0);
    }
    for (const unsure of data.unsure) {
      for (const f of unsure.factions) counts.set(f, (counts.get(f) ?? 0) + 1);
    }
  } else {
    for (const pair of data.wrong) {
      counts.set(pair.faction, (counts.get(pair.faction) ?? 0) + 1);
    }
    for (const pair of data.kept) {
      counts.set(pair.faction, counts.get(pair.faction) ?? 0);
    }
  }
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([faction, count]) => ({ value: faction, label: `${faction} (${String(count)})`, count }));
}

type Outside = DetachmentNamesResponse['wrong'][number];

/**
 * The detachments outside their faction, one row per detachment (Librarius Conclave for Space
 * Marines, Dark Angels and Deathwatch is one decision), most lists first.
 */
function groupByName(pairs: Outside[]) {
  const groups = new Map<
    string,
    { name: string; lists: number; bsdataFactions: string[]; pairs: Outside[] }
  >();
  for (const pair of pairs) {
    const key = pair.name.toLowerCase();
    const group = groups.get(key) ?? {
      name: pair.name,
      lists: 0,
      bsdataFactions: pair.bsdataFactions,
      pairs: [],
    };
    group.lists += pair.lists;
    group.pairs.push(pair);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.lists - a.lists || a.name.localeCompare(b.name));
}

interface RowProps {
  targets: Target[];
  /** The picked faction, or ALL (then the row also says which factions play the name). */
  faction: string;
  readOnly: boolean;
  onLink: (request: LinkRequest) => void;
  onUndo: (name: string) => void;
}

/** One name: link it, or say it's its own detachment / not English (or, if foreign, English). */
function NameRow({
  entry,
  foreign,
  targets,
  faction,
  readOnly,
  onLink,
  onUndo,
}: RowProps & { entry: Unsure; foreign?: Foreign }) {
  const [target, setTarget] = useState<string | null>(null);
  const link = (request: Omit<LinkRequest, 'name'>) => {
    onLink({ name: entry.name, ...request });
  };
  return (
    <Card dense data-unsaved-work={target !== null || undefined}>
      <Text size="sm" fw={600} className={classes.name}>
        {entry.name}
      </Text>
      <div className={`numeric ${classes.lists}`}>
        <Group gap={4} wrap="nowrap">
          <span>{plural(entry.lists, 'list')}</span>
          <DetachmentListsButton
            name={entry.name}
            faction={faction === ALL ? undefined : faction}
          />
        </Group>
      </div>
      {faction === ALL && (
        <Text size="sm" c="dimmed" className={classes.factions}>
          {entry.factions.join(', ')}
        </Text>
      )}
      <div className={classes.means}>
        <Group gap="xs">
          <SearchSelect
            aria-label={`Link ${entry.name} to`}
            placeholder="Pick a detachment"
            data={targetOptions(entry, targets, faction)}
            value={target}
            onChange={setTarget}
            disabled={readOnly}
            w={{ base: '100%', xs: 240 }}
          />
          <Button
            size="xs"
            disabled={readOnly || target === null}
            onClick={() => {
              link({ target, foreign: false });
            }}
          >
            Link
          </Button>
          {foreign === undefined ? (
            <>
              <Button
                size="xs"
                variant="subtle"
                disabled={readOnly}
                aria-label={`${entry.name} is its own detachment`}
                onClick={() => {
                  link({ target: null, foreign: false });
                }}
              >
                Own detachment
              </Button>
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                disabled={readOnly}
                aria-label={`${entry.name} is not in English`}
                onClick={() => {
                  link({ target: null, foreign: true });
                }}
              >
                Not English
              </Button>
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                disabled={readOnly}
                aria-label={`Ignore ${entry.name}`}
                onClick={() => {
                  link({ target: null, foreign: false, ignored: true });
                }}
              >
                Ignore
              </Button>
            </>
          ) : (
            <>
              <Button
                size="xs"
                variant="subtle"
                disabled={readOnly}
                aria-label={`${entry.name} is English`}
                onClick={() => {
                  link({ target: null, foreign: false });
                }}
              >
                It’s English
              </Button>
              {foreign.marked && (
                <Button
                  size="xs"
                  variant="subtle"
                  color="gray"
                  disabled={readOnly}
                  aria-label={`Undo Not English for ${entry.name}`}
                  onClick={() => {
                    onUndo(entry.name);
                  }}
                >
                  Undo
                </Button>
              )}
            </>
          )}
        </Group>
      </div>
    </Card>
  );
}

const NAME_SORT = {
  name: (entry) => entry.name,
  lists: (entry) => entry.lists,
  factions: (entry) => entry.factions.join(', '),
} satisfies Record<string, SortValue<Unsure>>;

/** The orders on offer: as the server lists them, by name, or most lists first. */
const NAME_SORTS: { value: 'found' | keyof typeof NAME_SORT; label: string; dir: SortDir }[] = [
  { value: 'found', label: 'As found', dir: 'asc' },
  { value: 'name', label: 'Name A–Z', dir: 'asc' },
  { value: 'lists', label: 'Most lists', dir: 'desc' },
];

/** Names as cards, each with its link controls, in the order picked. */
function NamesTable({
  entries,
  foreign = false,
  ...rowProps
}: RowProps & { entries: (Unsure | Foreign)[]; foreign?: boolean }) {
  const [sortKey, setSortKey] = useState<(typeof NAME_SORTS)[number]['value']>('found');
  const sorted =
    sortKey === 'found'
      ? entries
      : sortRows(
          entries,
          NAME_SORT[sortKey],
          NAME_SORTS.find((option) => option.value === sortKey)?.dir ?? 'asc',
        );
  return (
    <Stack gap="xs">
      <Group justify="flex-end">
        <Select
          aria-label="Sort names by"
          data={NAME_SORTS.map(({ value, label }) => ({ value, label }))}
          value={sortKey}
          onChange={(value) => {
            const next = NAME_SORTS.find((option) => option.value === value);
            if (next) setSortKey(next.value);
          }}
          allowDeselect={false}
          w={150}
          size="xs"
        />
      </Group>
      <div role="list" aria-label="Names" className={scoreboardClasses.group} data-dense>
        {sorted.map((entry) => (
          <div role="listitem" key={entry.name}>
            <NameRow
              entry={entry}
              foreign={foreign && 'marked' in entry ? entry : undefined}
              {...rowProps}
            />
          </div>
        ))}
      </div>
    </Stack>
  );
}

/**
 * Detachment names lists use but BCP never does (translations, misspellings): link each to the
 * detachment it means, mark it as its own, or as not English (Meta then counts it as detachment
 * unknown); links apply to every stored list at once.
 */
/**
 * `faction`/`onFactionChange`: the faction kept outside (the address; "all" for every faction),
 * else kept here. The selected section can also be kept in the address.
 */
export function DetachmentNamesCard({
  faction: factionProp,
  section: sectionProp,
  onSectionChange,
  onFactionChange,
}: {
  faction?: string;
  section?: DetachmentSection;
  onSectionChange?: (section: DetachmentSection) => void;
  onFactionChange?: (faction: string) => void;
} = {}) {
  const names = useQuery(detachmentNamesQuery);
  const me = useQuery(meQuery);
  const readOnly = me.data?.authRequired === true && me.data.user?.role !== 'admin';
  const { enqueue, pending, errors, clearErrors } = useDetachmentSaves();
  const data = names.data && detachmentNamesWithPending(names.data, pending);
  const [ownSection, setOwnSection] = useState<DetachmentSection>(sectionProp ?? 'names');
  const section = onSectionChange === undefined ? ownSection : (sectionProp ?? 'names');
  const showOutside = section === 'outside';
  const [ownPicked, setOwnPicked] = useState<string | null>(null);
  const picked =
    onFactionChange === undefined
      ? ownPicked
      : factionProp === undefined
        ? null
        : factionProp === ALL_FACTIONS
          ? ALL
          : factionProp;
  const setPicked = (value: string) => {
    if (onFactionChange === undefined) setOwnPicked(value);
    else onFactionChange(value === ALL ? ALL_FACTIONS : value);
  };
  const factions = data ? factionOptions(data, picked, section) : [];
  // A name read without a faction counts under none: with nothing else to do, start on all.
  const factionless = section === 'names' && data?.unsure.some((u) => u.factions.length === 0);
  const firstTodo = factions[0]?.count ? factions[0].value : factionless ? ALL : undefined;
  const faction = picked ?? firstTodo ?? factions[0]?.value ?? ALL;
  const work = (edits: DetachmentEdit[]) => {
    if (data && faction !== ALL) {
      const hadTodos = factions.some((option) => option.value === faction && option.count > 0);
      const remaining = factionOptions(detachmentNamesWithPending(data, edits), faction, section);
      const hasTodos = remaining.some((option) => option.value === faction && option.count > 0);
      const next = remaining.find((option) => option.count > 0);
      if (hadTodos && !hasTodos && next) {
        setPicked(next.value);
      } else if (picked === null) {
        setPicked(faction);
      }
    }
    for (const edit of edits) enqueue(edit);
  };
  const inFaction = (list: { factions: string[] }) =>
    faction === ALL || list.factions.includes(faction);
  const unsure = data?.unsure.filter(inFaction) ?? [];
  const foreign = data?.foreign.filter(inFaction) ?? [];
  const ignored = data?.ignored.filter(inFaction) ?? [];
  const links = data?.links.filter(inFaction) ?? [];
  const learned = data?.learned.filter(inFaction) ?? [];
  // A covered faction knows the GW app's detachments; others the names BCP uses.
  const covered = data?.bsdataFactions.includes(faction) === true;
  const known =
    data?.targets.filter((t) => t.factions.includes(faction) && (!covered || t.bsdata)) ?? [];
  const ofFaction = (pair: { faction: string }) => faction === ALL || pair.faction === faction;
  const wrong = data?.wrong.filter(ofFaction) ?? [];
  const kept = data?.kept.filter(ofFaction) ?? [];
  const rowProps: RowProps = {
    targets: data?.targets ?? [],
    faction,
    readOnly,
    onLink: (request) => {
      work([{ type: 'link', ...request }]);
    },
    onUndo: (name) => {
      work([{ type: 'unlink', name }]);
    },
  };

  return (
    <Panel title="Detachment names">
      <Tabs
        value={section}
        onChange={(value) => {
          const next = DETACHMENT_SECTIONS.find((option) => option === value);
          if (next === undefined) return;
          if (onSectionChange === undefined) setOwnSection(next);
          else onSectionChange(next);
        }}
      >
        <Tabs.List mb="md" aria-label="Detachment review">
          <Tabs.Tab value="names">Names to link</Tabs.Tab>
          <Tabs.Tab value="outside">Out of faction</Tabs.Tab>
        </Tabs.List>
        {names.isPending && (
          <CardsSkeleton label="Loading detachment names" groups={0} cards={3} dense />
        )}
        {names.error && <ErrorState error={names.error} onRetry={() => void names.refetch()} />}
        {data && (
          <Stack gap="md">
            {readOnly && (
              <Text size="xs" c="dimmed">
                Only admins can link detachment names.
              </Text>
            )}
            {pending.length > 0 && (
              <Text size="xs" c="dimmed" role="status">
                {plural(pending.length, 'edit')} to save
              </Text>
            )}
            {errors.length > 0 && (
              <Alert color="red" role="alert" withCloseButton onClose={clearErrors}>
                {errors.map((message, index) => (
                  <Text key={index} size="sm">
                    {message}
                  </Text>
                ))}
              </Alert>
            )}
            {factions.length > 0 && (
              <SearchSelect
                label="Faction"
                renderOption={renderFactionOption}
                leftSection={<FactionIcon faction={faction} size={18} />}
                data={[{ value: ALL, label: 'All factions' }, ...factions]}
                value={faction}
                onChange={(value) => {
                  setPicked(value ?? ALL);
                }}
                allowDeselect={false}
                w={{ base: '100%', xs: 280 }}
              />
            )}
            <Tabs.Panel value="outside">
              {showOutside && (
                <Stack component="section" aria-label="Not in this faction" gap={4}>
                  <Text size="sm" fw={600}>
                    Not in this faction
                  </Text>
                  <Text size="xs" c="dimmed">
                    Detachments lists use that the GW app doesn’t list for their army, most used
                    first. Meta counts them as detachment unknown unless you keep them anyway;
                    Ignore only takes one off the to-do list.
                  </Text>
                  {wrong.length === 0 && (
                    <Text size="sm" c="dimmed">
                      No out-of-faction detachments to review.
                    </Text>
                  )}
                  {groupByName(wrong).map((group) => {
                    const one = group.pairs.length === 1 ? group.pairs[0] : undefined;
                    const target = one ? `for ${one.faction}` : 'for all its factions';
                    const decide = (ignored: boolean) => {
                      work(
                        group.pairs.map(({ faction, name }) => ({
                          type: 'keep',
                          faction,
                          name,
                          ignored,
                        })),
                      );
                    };
                    return (
                      <Group key={group.name} gap="xs">
                        <Text size="sm">{`${group.name} · ${plural(group.lists, 'list')}`}</Text>
                        {(faction === ALL || !one) && (
                          <Text size="sm" c="dimmed">
                            {one
                              ? one.faction
                              : group.pairs
                                  .map((pair) => `${pair.faction} ${String(pair.lists)}`)
                                  .join(', ')}
                          </Text>
                        )}
                        <Text size="xs" c="dimmed">
                          {group.bsdataFactions.length === 0
                            ? 'The GW app doesn’t list it'
                            : `The GW app has it for ${group.bsdataFactions.join(', ')}`}
                        </Text>
                        <DetachmentListsButton name={group.name} faction={one?.faction} />
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          disabled={readOnly}
                          aria-label={`Keep ${group.name} ${target}`}
                          onClick={() => {
                            decide(false);
                          }}
                        >
                          Keep anyway
                        </Button>
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="gray"
                          disabled={readOnly}
                          aria-label={`Ignore ${group.name} ${target}`}
                          onClick={() => {
                            decide(true);
                          }}
                        >
                          Ignore
                        </Button>
                      </Group>
                    );
                  })}
                  {kept.length > 0 && (
                    <Accordion keepMounted={false} variant="separated" chevronPosition="left">
                      <Accordion.Item value="reviewed">
                        <Accordion.Control>Kept and ignored ({kept.length})</Accordion.Control>
                        <Accordion.Panel>
                          <Stack gap={4}>
                            {kept.map((pair) => (
                              <Group key={`kept:${pair.faction}:${pair.name}`} gap="xs">
                                <Text size="sm">{pair.name}</Text>
                                <Text size="sm" c="dimmed">
                                  {`${pair.ignored ? 'ignored' : 'kept'} for ${pair.faction}`}
                                </Text>
                                <DetachmentListsButton name={pair.name} faction={pair.faction} />
                                <Button
                                  size="compact-xs"
                                  variant="subtle"
                                  disabled={readOnly}
                                  aria-label={`Undo keep ${pair.name} for ${pair.faction}`}
                                  onClick={() => {
                                    work([
                                      { type: 'unkeep', faction: pair.faction, name: pair.name },
                                    ]);
                                  }}
                                >
                                  Undo
                                </Button>
                              </Group>
                            ))}
                          </Stack>
                        </Accordion.Panel>
                      </Accordion.Item>
                    </Accordion>
                  )}
                </Stack>
              )}
            </Tabs.Panel>
            <Tabs.Panel value="names">
              {!showOutside && (
                <Stack gap="md">
                  <Text size="sm" c="dimmed">
                    Names used in lists that BCP never uses — often a translation or a misspelling.
                    Link each to the detachment it means, or mark it as its own.
                  </Text>
                  {faction !== ALL && known.length > 0 && (
                    <Stack gap={4}>
                      <Text size="sm" fw={600}>
                        Known {faction} detachments
                      </Text>
                      <Group
                        component="ul"
                        aria-label={`Known ${faction} detachments`}
                        gap={6}
                        className={classes.known}
                      >
                        {known.map((target) => (
                          <Badge component="li" key={target.name} variant="light" color="gray">
                            {target.name}
                          </Badge>
                        ))}
                      </Group>
                    </Stack>
                  )}
                  {unsure.length === 0 ? (
                    <Text size="sm" c="dimmed">
                      No detachment names to link.
                    </Text>
                  ) : (
                    <NamesTable entries={unsure} {...rowProps} />
                  )}
                  {foreign.length > 0 && (
                    <Stack component="section" aria-label="Not in English" gap={4}>
                      <Text size="sm" fw={600}>
                        Not in English
                      </Text>
                      <Text size="xs" c="dimmed">
                        Lists keep these names, but Meta counts them as detachment unknown. Link one
                        to the detachment it means to count it.
                      </Text>
                      <NamesTable entries={foreign} foreign {...rowProps} />
                    </Stack>
                  )}
                  {ignored.length > 0 && (
                    <Stack component="section" aria-label="Ignored" gap={4}>
                      <Text size="sm" fw={600}>
                        Ignored
                      </Text>
                      <Text size="xs" c="dimmed">
                        Names that aren’t a detachment at all. Lists keep them; Meta counts them as
                        detachment unknown.
                      </Text>
                      {ignored.map((entry) => (
                        <Group key={entry.name} justify="space-between" wrap="nowrap">
                          <Text size="sm">
                            {entry.name}{' '}
                            <Text span size="xs" c="dimmed" className="numeric">
                              · {entry.lists} {entry.lists === 1 ? 'list' : 'lists'}
                            </Text>
                          </Text>
                          <DetachmentListsButton name={entry.name} />
                          <Button
                            size="xs"
                            variant="subtle"
                            color="gray"
                            disabled={readOnly}
                            aria-label={`Undo Ignore for ${entry.name}`}
                            onClick={() => {
                              work([{ type: 'unlink', name: entry.name }]);
                            }}
                          >
                            Undo
                          </Button>
                        </Group>
                      ))}
                    </Stack>
                  )}
                  {learned.length > 0 && (
                    <Stack component="section" aria-label="Learned from BCP" gap={4}>
                      <Text size="sm" fw={600}>
                        Learned from BCP
                      </Text>
                      <Text size="xs" c="dimmed">
                        Names read as translations because players picked that detachment on BCP. If
                        one is really a different detachment, say so.
                      </Text>
                      {learned.map((translation) => (
                        <Group key={translation.name} gap="xs">
                          <Text size="sm">{translation.name}</Text>
                          <Text size="sm" c="dimmed">
                            →
                          </Text>
                          <Text size="sm">{translation.target}</Text>
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            disabled={readOnly}
                            aria-label={`${translation.name} is not ${translation.target}`}
                            onClick={() => {
                              work([
                                {
                                  type: 'link',
                                  name: translation.name,
                                  target: null,
                                  foreign: false,
                                },
                              ]);
                            }}
                          >
                            Not the same
                          </Button>
                        </Group>
                      ))}
                    </Stack>
                  )}
                  {links.length > 0 && (
                    <Stack gap={4}>
                      <Text size="sm" fw={600}>
                        Linked names
                      </Text>
                      {links.map((linked) => (
                        <Group key={linked.name} gap="xs">
                          <Text size="sm">{linked.name}</Text>
                          <Text size="sm" c="dimmed">
                            →
                          </Text>
                          <Text size="sm">{linked.target ?? 'its own detachment'}</Text>
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            disabled={readOnly}
                            aria-label={`Undo link for ${linked.name}`}
                            onClick={() => {
                              work([{ type: 'unlink', name: linked.name }]);
                            }}
                          >
                            Undo
                          </Button>
                        </Group>
                      ))}
                    </Stack>
                  )}
                </Stack>
              )}
            </Tabs.Panel>
          </Stack>
        )}
      </Tabs>
    </Panel>
  );
}
