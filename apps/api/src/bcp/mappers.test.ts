import { describe, expect, it } from 'vitest';
import { BcpSchemaError } from '../errors';
import {
  mapArmyList,
  mapEventDetail,
  mapEventGame,
  mapEventSearchItem,
  mapPairing,
  mapPlayer,
  mapTeam,
  mapTeamPairing,
} from './mappers';
import {
  parseBcp,
  parseItems,
  RawArmyList,
  RawEventDetail,
  RawEventGame,
  RawEventSearchItem,
  RawPairing,
  RawPlayer,
  RawTeam,
  RawTeamPairing,
  toNumberOrNull,
} from './raw';

describe('toNumberOrNull', () => {
  it.each([
    [42, 42],
    ['17', 17],
    ['', null],
    [null, null],
    [undefined, null],
    ['n/a', null],
    [true, null],
  ])('%j → %j', (input, expected) => {
    expect(toNumberOrNull(input)).toBe(expected);
  });
});

describe('parseBcp', () => {
  it('throws BcpSchemaError naming the endpoint and field path', () => {
    const attempt = () => parseBcp(RawPlayer, { id: 'P1', placing: 'first' }, '/v1/players');
    expect(attempt).toThrow(BcpSchemaError);
    try {
      attempt();
    } catch (error) {
      expect((error as BcpSchemaError).details).toMatchObject({
        endpoint: '/v1/players',
        issues: [{ path: 'placing' }],
      });
    }
  });

  it('names the wrong field in the message too, since a failed job keeps only the message', () => {
    expect(() => parseBcp(RawPlayer, { id: 'P1', placing: 'first' }, '/v1/players')).toThrow(
      /^BCP response from \/v1\/players had an unexpected shape: placing \(.+\)$/,
    );
  });

  it('parseItems keeps the untouched raw object next to the parsed one', () => {
    const raw = { id: 'L1', armyListText: 'x', somethingNew: true };
    expect(parseItems(RawArmyList, [raw], '/v1/armylists')).toEqual([
      { parsed: { id: 'L1', armyListText: 'x' }, raw },
    ]);
  });
});

describe('mapEventSearchItem', () => {
  it('defaults missing counts and flags and trims the name', () => {
    const raw = parseBcp(
      RawEventSearchItem,
      { id: 'E1', name: '  Tiny RTT ', eventDate: '2026-04-12T10:00:00.000Z', eventEndDate: null },
      'test',
    );
    expect(mapEventSearchItem(raw)).toEqual({
      bcpId: 'E1',
      name: 'Tiny RTT',
      startDate: '2026-04-12T10:00:00.000Z',
      endDate: null,
      country: null,
      city: null,
      playerCount: 0,
      teamCount: null,
      isTeamEvent: false,
      isOnline: false,
      roundCount: 0,
      ended: false,
      hideLists: false,
    });
  });

  it('takes the team count and city from search results, for a team event', () => {
    const raw = parseBcp(
      RawEventSearchItem,
      {
        id: 'E2',
        name: 'Team Open',
        eventDate: '2026-04-12T10:00:00.000Z',
        teamEvent: true,
        totalTeamPlayers: 4,
        city: ' Springfield ',
      },
      'test',
    );
    expect(mapEventSearchItem(raw)).toMatchObject({ teamCount: 4, city: 'Springfield' });
  });

  it('leaves teamCount null for a singles event, even with a totalTeamPlayers count', () => {
    const raw = parseBcp(
      RawEventSearchItem,
      {
        id: 'E3',
        name: 'Singles GT',
        eventDate: '2026-04-12T10:00:00.000Z',
        teamEvent: false,
        totalTeamPlayers: 4,
      },
      'test',
    );
    expect(mapEventSearchItem(raw).teamCount).toBeNull();
  });

  it('leaves teamCount null when totalTeamPlayers is missing or zero', () => {
    const missing = parseBcp(
      RawEventSearchItem,
      { id: 'E4', name: 'A', eventDate: '2026-04-12T10:00:00.000Z', teamEvent: true },
      'test',
    );
    expect(mapEventSearchItem(missing).teamCount).toBeNull();

    const zero = parseBcp(
      RawEventSearchItem,
      {
        id: 'E5',
        name: 'B',
        eventDate: '2026-04-12T10:00:00.000Z',
        teamEvent: true,
        totalTeamPlayers: 0,
      },
      'test',
    );
    expect(mapEventSearchItem(zero).teamCount).toBeNull();
  });
});

describe('mapEventDetail', () => {
  it('keeps the in-between rounds its phases list, such as a Shadow Round 4.5', () => {
    const raw = parseBcp(
      RawEventDetail,
      {
        id: 'WCW',
        name: 'World Championships',
        dates: { start: '2026-12-03T07:00:00.000Z' },
        status: { numberOfRounds: 8 },
        phases: [
          { rounds: [{ round: 1 }, { round: 2 }, { round: 3 }, { round: 4 }, { round: 4.5 }] },
          { rounds: [{ round: 5 }, { round: 6 }, { round: 6.5 }, { round: 7 }, { round: 8 }] },
        ],
      },
      'test',
    );
    expect(mapEventDetail(raw)).toMatchObject({ roundCount: 8, extraRounds: [4.5, 6.5] });
  });

  it('keeps the labels BCP gives rounds besides "Round N"', () => {
    const raw = parseBcp(
      RawEventDetail,
      {
        id: 'WCW',
        name: 'World Championships',
        dates: { start: '2026-12-03T07:00:00.000Z' },
        status: { numberOfRounds: 8 },
        phases: [
          {
            rounds: [
              { round: 4, label: 'Round 4' },
              { round: 4.5, label: ' Shadow Round ' },
            ],
          },
          { rounds: [{ round: 5, label: 'Round 5' }, { round: 8, label: 'Final' }, { round: 7 }] },
        ],
      },
      'test',
    );
    expect(mapEventDetail(raw).roundLabels).toEqual({ '4.5': 'Shadow Round', '8': 'Final' });
  });

  it('skips phase rounds it cannot read rather than failing the event', () => {
    const raw = parseBcp(
      RawEventDetail,
      {
        id: 'P',
        name: 'Phased',
        dates: { start: '2026-12-03T07:00:00.000Z' },
        status: { numberOfRounds: 4 },
        phases: [{ rounds: [{ label: 'TBD' }, { round: '2.5' }, { round: null }] }, {}],
      },
      'test',
    );
    expect(mapEventDetail(raw).extraRounds).toEqual([2.5]);
  });

  it('has no in-between rounds without phases', () => {
    const raw = parseBcp(
      RawEventDetail,
      { id: 'E', name: 'RTT', dates: { start: '2026-12-03T07:00:00.000Z' } },
      'test',
    );
    expect(mapEventDetail(raw).extraRounds).toEqual([]);
  });

  it("keeps a phased event's phases, their rounds with status, and the qualifying rules", () => {
    // As BCP serves WCW 2026 (abridged).
    const raw = parseBcp(
      RawEventDetail,
      {
        id: 'WCW',
        name: 'World Championships',
        dates: { start: '2026-12-03T07:00:00.000Z' },
        status: { numberOfRounds: 8 },
        phases: [
          {
            phase: 1,
            label: 'Group Phase',
            type: 'group_phase',
            config: {
              format: 'swiss',
              qualifiersPerPool: 2,
              shadowRound: { playersPerPool: 4, afterRound: 4 },
            },
            rounds: [
              {
                round: 1,
                label: 'Round 1',
                status: 'finalized',
                started: '2026-12-03T08:00:00.000Z',
                ended: '2026-12-03T11:00:00.000Z',
                pairingsPublished: true,
              },
              { round: 4.5, label: 'Shadow Round', shadow: true, status: 'finalized' },
            ],
          },
          {
            phase: 2,
            label: 'Pod Phase',
            type: 'pod_phase',
            config: {
              championship: {
                size: 32,
                shadowRound: { players: 8, qualifiers: 4, afterRound: 6 },
              },
              bracketByWins: true,
            },
            rounds: [
              // BCP leaves finished rounds "active"; an end time means done.
              { round: 5, label: 'Round 5', status: 'active', ended: '2026-12-05T12:47:59.034Z' },
              { round: 6, label: 'Round 6', status: 'active', started: '2026-12-05T12:48:00.000Z' },
              { round: 7, label: 'Round 7' },
            ],
          },
        ],
      },
      'test',
    );
    expect(mapEventDetail(raw).phases).toEqual([
      {
        phase: 1,
        label: 'Group Phase',
        type: 'group_phase',
        rounds: [
          { round: 1, label: 'Round 1', status: 'done', shadow: false },
          { round: 4.5, label: 'Shadow Round', status: 'done', shadow: true },
        ],
        qualifiersPerGroup: 4,
        shadowAfterRound: 4,
      },
      {
        phase: 2,
        label: 'Pod Phase',
        type: 'pod_phase',
        rounds: [
          { round: 5, label: 'Round 5', status: 'done', shadow: false },
          { round: 6, label: 'Round 6', status: 'live', shadow: false },
          { round: 7, label: 'Round 7', status: 'upcoming', shadow: false },
        ],
        qualifiersPerGroup: null,
        shadowAfterRound: 6,
      },
    ]);
  });

  it('takes the qualifiers per pool when a group phase has no shadow round', () => {
    const raw = parseBcp(
      RawEventDetail,
      {
        id: 'G',
        name: 'Groups',
        dates: { start: '2026-12-03T07:00:00.000Z' },
        phases: [
          {
            phase: 1,
            label: 'Group Phase',
            type: 'group_phase',
            config: { qualifiersPerPool: '2' },
            rounds: [{ round: 1, status: 'finalized' }],
          },
        ],
      },
      'test',
    );
    expect(mapEventDetail(raw).phases).toMatchObject([
      { qualifiersPerGroup: 2, shadowAfterRound: null },
    ]);
  });

  it('skips phases and rounds it cannot read, and nulls unknown config, rather than failing', () => {
    const raw = parseBcp(
      RawEventDetail,
      {
        id: 'P',
        name: 'Phased',
        dates: { start: '2026-12-03T07:00:00.000Z' },
        status: { numberOfRounds: 4 },
        phases: [
          'junk',
          { label: 'No number', rounds: [{ round: 1 }] },
          {
            phase: 1,
            label: 42,
            type: { odd: true },
            config: { shadowRound: 'soon', qualifiersPerPool: 'many' },
            rounds: [
              { label: 'TBD' },
              { round: 2, label: 7, status: 'paused', shadow: 'yes' },
              'junk',
              { round: '2.5', status: 'active' },
            ],
          },
          { phase: 2, label: 'Finals', type: 'bracket_phase', config: 'none', rounds: 'none' },
        ],
      },
      'test',
    );
    const detail = mapEventDetail(raw);
    expect(detail.phases).toEqual([
      {
        phase: 1,
        label: 'Phase 1',
        type: null,
        rounds: [
          { round: 2, label: null, status: 'upcoming', shadow: false },
          { round: 2.5, label: null, status: 'live', shadow: false },
        ],
        qualifiersPerGroup: null,
        shadowAfterRound: null,
      },
      {
        phase: 2,
        label: 'Finals',
        type: 'bracket_phase',
        rounds: [],
        qualifiersPerGroup: null,
        shadowAfterRound: null,
      },
    ]);
    // The in-between rounds still come through.
    expect(detail.extraRounds).toEqual([2.5]);
  });

  it('has no phases when BCP sends none', () => {
    const raw = parseBcp(
      RawEventDetail,
      { id: 'E', name: 'RTT', dates: { start: '2026-12-03T07:00:00.000Z' } },
      'test',
    );
    expect(mapEventDetail(raw).phases).toEqual([]);
  });

  it('reads nested location, format, status and flags', () => {
    const raw = parseBcp(
      RawEventDetail,
      {
        id: 'E1',
        name: 'Open',
        dates: { start: '2026-03-28T09:00:00.000Z', end: '2026-03-29T18:00:00.000Z' },
        location: { city: 'Springfield', country: 'United States' },
        format: { teamEvent: true },
        status: { ended: true, numberOfRounds: 5 },
        playerCounts: { total: 432 },
        teamPlayerCounts: { total: 108 },
        flags: { hideLists: true },
        isOnlineEvent: false,
      },
      'test',
    );
    expect(mapEventDetail(raw)).toMatchObject({
      city: 'Springfield',
      country: 'United States',
      isTeamEvent: true,
      ended: true,
      roundCount: 5,
      playerCount: 432,
      teamCount: 108,
      hideLists: true,
    });
  });

  it('leaves teamCount null for singles events', () => {
    const raw = parseBcp(
      RawEventDetail,
      {
        id: 'E2',
        name: 'GT',
        dates: { start: '2026-03-28T09:00:00.000Z' },
        format: { teamEvent: false },
        teamPlayerCounts: { total: 0 },
      },
      'test',
    );
    expect(mapEventDetail(raw).teamCount).toBeNull();
  });
});

describe('mapPlayer', () => {
  it('builds the name, faction and win/loss/draw record', () => {
    const raw = parseBcp(
      RawPlayer,
      {
        id: 'P1',
        user: { id: 'US-ADA', firstName: 'Ada', lastName: 'Archer' },
        teamPlayerId: 'T1',
        faction: { name: 'Blood Angels', parentFaction: { name: 'Space Marines' } },
        placing: 3,
        dropped: false,
        listId: 'L1',
        total_games: [
          { gameNum: 1, gameResult: 2, gamePoints: 15 },
          { gameNum: 2, gameResult: 1, gamePoints: 10 },
          { gameNum: 3, gameResult: 0, gamePoints: 4 },
          { gameNum: 4, gameResult: 2, gamePoints: 20 },
        ],
      },
      'test',
    );
    expect(mapPlayer(raw, 'E1')).toEqual({
      bcpId: 'P1',
      eventBcpId: 'E1',
      teamBcpId: 'T1',
      name: 'Ada Archer',
      bcpUserId: 'US-ADA',
      faction: 'Blood Angels',
      parentFaction: 'Space Marines',
      placing: 3,
      wins: 2,
      losses: 1,
      draws: 1,
      dropped: false,
      listBcpId: 'L1',
      disposition: null,
      group: null,
      region: null,
      pod: null,
      countryCode: null,
    });
  });

  it('reads the group, region (BCP’s groupName), pod and country', () => {
    const raw = parseBcp(
      RawPlayer,
      {
        id: 'P6',
        groupID: 13,
        groupName: 'Southern Europe',
        extendedGroupName: 'Group 13: Southern Europe',
        podNum: 5,
        countryCode: 'ES',
      },
      'test',
    );
    expect(mapPlayer(raw, 'E1')).toMatchObject({
      group: 13,
      region: 'Southern Europe',
      pod: 5,
      countryCode: 'ES',
    });
  });

  it('treats a group, region, pod or country it can’t read as unknown, not a failed sync', () => {
    const raw = parseBcp(
      RawPlayer,
      { id: 'P7', groupID: 'thirteen', groupName: '  ', podNum: { n: 1 }, countryCode: 34 },
      'test',
    );
    expect(mapPlayer(raw, 'E1')).toMatchObject({
      group: null,
      region: null,
      pod: null,
      countryCode: null,
    });
  });

  it('has no account id when BCP hides the user', () => {
    const raw = parseBcp(RawPlayer, { id: 'P2', user: null }, 'test');
    expect(mapPlayer(raw, 'E1').bcpUserId).toBeNull();
  });

  it('falls back to "Unknown player" when BCP hides the user', () => {
    const raw = parseBcp(RawPlayer, { id: 'P2', user: null }, 'test');
    expect(mapPlayer(raw, 'E1')).toMatchObject({ name: 'Unknown player', teamBcpId: null });
  });

  it('reads the disposition from subFaction, trimmed', () => {
    const raw = parseBcp(
      RawPlayer,
      {
        id: 'P3',
        user: { firstName: 'Cara' },
        subFaction: { id: 'SF-1', name: ' Take and Hold ' },
      },
      'test',
    );
    expect(mapPlayer(raw, 'E1').disposition).toBe('Take and Hold');
  });

  it('treats a faction, parent or disposition sent with only an id as unknown', () => {
    // Seen live: one player of 33 had `faction: { id }` and nothing else.
    const raw = parseBcp(
      RawPlayer,
      {
        id: 'P5',
        user: { firstName: 'Eve' },
        faction: { id: 'F-1', parentFaction: { id: 'F-0' } },
        subFaction: { id: 'SF-1' },
      },
      'test',
    );
    expect(mapPlayer(raw, 'E1')).toMatchObject({
      faction: null,
      parentFaction: null,
      disposition: null,
    });
  });

  it('is null without a subFaction', () => {
    const raw = parseBcp(RawPlayer, { id: 'P4', user: { firstName: 'Dan' } }, 'test');
    expect(mapPlayer(raw, 'E1').disposition).toBeNull();
  });
});

describe('mapTeam', () => {
  it('orders round points by game number and tallies the team’s W-L-D', () => {
    const raw = parseBcp(
      RawTeam,
      {
        id: 'T1',
        name: 'Alpha ',
        placing: 1,
        total_games: [
          { gameNum: 2, gameResult: 0, gamePoints: '24' },
          { gameNum: 1, gameResult: 2, gamePoints: 25 },
          { gameNum: 3, gameResult: '1', gamePoints: 50 },
        ],
      },
      'test',
    );
    expect(mapTeam(raw, 'E1')).toEqual({
      bcpId: 'T1',
      eventBcpId: 'E1',
      name: 'Alpha',
      placing: 1,
      wins: 1,
      losses: 1,
      draws: 1,
      roundPoints: [25, 24, 50],
    });
  });

  it('puts bracket (pod) games after the swiss rounds, although they restart gameNum at 1', () => {
    const raw = parseBcp(
      RawTeam,
      {
        id: 'T1',
        name: 'Alpha',
        total_games: [
          { gameNum: 1, pod: true, gameResult: 2, gamePoints: 82 },
          { gameNum: 2, gameResult: 2, gamePoints: 71 },
          { gameNum: 1, gameResult: 2, gamePoints: 76 },
        ],
      },
      'test',
    );
    expect(mapTeam(raw, 'E1').roundPoints).toEqual([76, 71, 82]);
  });
});

describe('mapTeamPairing', () => {
  it('maps both teams and their points', () => {
    const raw = parseBcp(
      RawTeamPairing,
      {
        id: 'TP1',
        round: 1,
        table: 3,
        teamPlayer1: { id: 'T1', name: 'A' },
        teamPlayer2: { id: 'T2', name: 'B' },
        player1Game: { result: 2, points: 17 },
        player2Game: { result: 0, points: 3 },
      },
      'test',
    );
    expect(mapTeamPairing(raw, 'E1')).toEqual({
      bcpId: 'TP1',
      eventBcpId: 'E1',
      round: 1,
      tableNo: 3,
      teamABcpId: 'T1',
      teamBBcpId: 'T2',
      pointsA: 17,
      pointsB: 3,
    });
  });

  it('returns null when the first team is missing', () => {
    const raw = parseBcp(RawTeamPairing, { id: 'TP1', round: 1, teamPlayer1: null }, 'test');
    expect(mapTeamPairing(raw, 'E1')).toBeNull();
  });
});

describe('mapPairing', () => {
  const pairing = (
    metaData: Record<string, unknown>,
    player2: { id: string } | null = { id: 'P2' },
  ) =>
    parseBcp(
      RawPairing,
      {
        id: 'G1',
        round: 2,
        table: 7,
        teamPairingId: 'TP1',
        player1: { id: 'P1' },
        player2,
        metaData,
      },
      'test',
    );

  it('reads scores from metaData, including numeric strings', () => {
    const game = mapPairing(
      pairing({
        'p1-firstTurn': true,
        'p2-firstTurn': '',
        'p1-primary': '45',
        'p2-primary': '30',
        'p1-secondary': '35',
        'p2-secondary': '30',
        'p1-victoryPoints': 80,
        'p2-victoryPoints': 60,
        'p1-gamePoints': '15',
        'p2-gamePoints': '5',
        'p1-gameResult': '2',
        'p2-gameResult': '0',
      }),
      'E1',
    );
    expect(game).toEqual({
      bcpId: 'G1',
      eventBcpId: 'E1',
      round: 2,
      tableNo: 7,
      teamMatchupBcpId: 'TP1',
      playerABcpId: 'P1',
      playerBBcpId: 'P2',
      vpA: 80,
      vpB: 60,
      primaryA: 45,
      primaryB: 30,
      secondaryA: 35,
      secondaryB: 30,
      gamePointsA: 15,
      gamePointsB: 5,
      firstTurn: 'a',
      result: 'a_win',
    });
  });

  it('recognises draws, player-2 first turns and unplayed games', () => {
    expect(
      mapPairing(
        pairing({ 'p2-firstTurn': true, 'p1-gameResult': '1', 'p2-gameResult': '1' }),
        'E1',
      ),
    ).toMatchObject({ firstTurn: 'b', result: 'draw' });
    expect(mapPairing(pairing({}), 'E1')).toMatchObject({
      firstTurn: null,
      result: null,
      vpA: null,
    });
  });

  it('maps two explicit losses and leaves a zero score without both codes unresolved', () => {
    const points = { 'p1-gamePoints': 0, 'p2-gamePoints': 0 };
    const losses = { ...points, 'p1-gameResult': 0, 'p2-gameResult': '0' };
    expect(mapPairing(pairing(losses), 'E1')?.result).toBe('double_loss');
    expect(mapPairing(pairing(points), 'E1')?.result).toBeNull();
    expect(mapPairing(pairing({ ...points, 'p1-gameResult': 0 }), 'E1')?.result).toBeNull();
    expect(mapPairing(pairing({ ...losses, 'p2-gameResult': '' }), 'E1')?.result).toBeNull();
    expect(mapPairing(pairing(losses, null), 'E1')?.result).toBeNull();
  });

  it('maps a bye (no player 2)', () => {
    expect(mapPairing(pairing({ 'p1-gameResult': 2 }, null), 'E1')).toMatchObject({
      playerBBcpId: null,
      result: 'a_win',
    });
  });
});

describe('mapEventGame', () => {
  const base = {
    id: 'G1',
    round: 1,
    table: 3,
    teamPairingId: 'TP1',
    player1: { id: 'P1' },
    player2: { id: 'P2' },
    player1Game: { result: 2, points: 15 },
    player2Game: { result: 0, points: 5 },
  };

  it('maps result and game points; the endpoint has no VP or first turn', () => {
    expect(mapEventGame(base, 'E1', 1)).toEqual({
      bcpId: 'G1',
      eventBcpId: 'E1',
      round: 1,
      tableNo: 3,
      teamMatchupBcpId: 'TP1',
      playerABcpId: 'P1',
      playerBBcpId: 'P2',
      vpA: null,
      vpB: null,
      primaryA: null,
      primaryB: null,
      secondaryA: null,
      secondaryB: null,
      gamePointsA: 15,
      gamePointsB: 5,
      firstTurn: null,
      result: 'a_win',
    });
  });

  it('distinguishes explicit losses from missing outcomes on the event feed', () => {
    const parsed = (a: unknown, b: unknown) =>
      parseBcp(RawEventGame, { ...base, player1Game: a, player2Game: b }, 'test');
    const loss = { result: '0', points: 0 };
    const pointsOnly = { points: 0 };
    expect(mapEventGame(parsed(loss, loss), 'E1', 1)?.result).toBe('double_loss');
    expect(mapEventGame(parsed(pointsOnly, pointsOnly), 'E1', 1)?.result).toBeNull();
    expect(mapEventGame(parsed(loss, pointsOnly), 'E1', 1)?.result).toBeNull();
  });

  it('maps a draw, and a bye (no player 2) as a win for player 1', () => {
    expect(
      mapEventGame(
        { ...base, player1Game: { result: 1, points: 10 }, player2Game: { result: 1, points: 10 } },
        'E1',
        1,
      )?.result,
    ).toBe('draw');
    const bye = mapEventGame({ ...base, player2: null, player2Game: null }, 'E1', 1);
    expect(bye).toMatchObject({ playerBBcpId: null, result: 'a_win', gamePointsB: null });
  });

  it('leaves a bye without a submitted score unplayed', () => {
    expect(
      mapEventGame({ ...base, player2: null, player1Game: null, player2Game: null }, 'E1', 1),
    ).toMatchObject({ playerBBcpId: null, result: null });
  });

  it('skips a game without player 1', () => {
    expect(mapEventGame({ ...base, player1: null }, 'E1', 1)).toBeNull();
  });

  it('falls back to the round being synced when the raw game has no round', () => {
    const withoutRound = { ...base, round: undefined };
    expect(mapEventGame(withoutRound, 'E1', 4)?.round).toBe(4);
  });

  it('uses the raw game’s own round over the fallback when present', () => {
    expect(mapEventGame(base, 'E1', 4)?.round).toBe(1);
  });
});

describe('mapArmyList', () => {
  it('treats blank text as no list', () => {
    expect(mapArmyList(parseBcp(RawArmyList, { id: 'L1', armyListText: '  ' }, 't'))).toEqual({
      bcpId: 'L1',
      text: null,
    });
    expect(mapArmyList(parseBcp(RawArmyList, { id: 'L2', armyListText: ' Orks\n' }, 't'))).toEqual({
      bcpId: 'L2',
      text: 'Orks',
    });
  });
});
