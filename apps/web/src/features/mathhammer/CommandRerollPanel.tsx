import { Stack, Table, Text } from '@mantine/core';
import { signedGain, type CommandRerollGains } from './command-reroll';
import { Check } from './inputs';

const SIDES = {
  attacker: {
    label: 'Attacker uses a CP re-roll',
    table: 'Attacker CP re-roll gains',
    nothing: 'An attacker CP re-roll adds nothing here.',
    note: 'Average gain from one die: a failed hit or wound, a low attacks die, or a damage roll worth re-rolling.',
  },
  defender: {
    label: 'Defender uses a CP re-roll',
    table: 'Defender CP re-roll gains',
    nothing: 'A defender CP re-roll saves nothing here.',
    note: 'Average change from re-rolling one failed save, on top of the attacker’s re-roll if that is on.',
  },
};

/** One side's CP re-roll: counts its best use in the result, and compares what each use changes. */
export function CommandRerollPanel({
  side,
  checked,
  onChange,
  rerolls,
}: {
  side: keyof typeof SIDES;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Every use's gain; undefined while the re-roll is off. */
  rerolls: CommandRerollGains | undefined;
}) {
  const text = SIDES[side];
  return (
    <Stack gap={4}>
      <Check label={text.label} checked={checked} onChange={onChange} />
      {rerolls !== undefined && (
        <>
          <Text size="sm">
            {rerolls.used === null
              ? text.nothing
              : `Best on ${rerolls.used.label}. The result below counts it.`}
          </Text>
          {rerolls.gains.length > 0 && (
            <Table aria-label={text.table} verticalSpacing={2} fz="xs" maw={560}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Re-roll one</Table.Th>
                  <Table.Th ta="right">Models slain</Table.Th>
                  <Table.Th ta="right">Wounds dealt</Table.Th>
                  <Table.Th ta="right">Wipe</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rerolls.gains.map((gain) => (
                  <Table.Tr
                    key={`${String(gain.use.weapon)}-${gain.use.roll}`}
                    fw={gain === rerolls.used ? 600 : undefined}
                  >
                    <Table.Th scope="row" fw="inherit">
                      {gain.label}
                    </Table.Th>
                    <Table.Td ta="right" className="numeric">
                      {signedGain(gain.modelsSlain)}
                    </Table.Td>
                    <Table.Td ta="right" className="numeric">
                      {signedGain(gain.woundsDealt)}
                    </Table.Td>
                    <Table.Td ta="right" className="numeric">
                      {signedGain(gain.wipe * 100, 1, '%')}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          <Text size="xs" c="dimmed">
            {text.note}
          </Text>
        </>
      )}
    </Stack>
  );
}
