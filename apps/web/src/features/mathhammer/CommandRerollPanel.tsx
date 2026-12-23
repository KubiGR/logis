import { Stack, Table, Text } from '@mantine/core';
import { signedGain, type CommandRerollGains } from './command-reroll';
import { Check } from './inputs';

/** "Use a CP re-roll": counts the best use in the result, and compares what each use adds. */
export function CommandRerollPanel({
  checked,
  onChange,
  rerolls,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Every use's gain; undefined while the re-roll is off. */
  rerolls: CommandRerollGains | undefined;
}) {
  return (
    <Stack gap={4}>
      <Check label="Use a CP re-roll" checked={checked} onChange={onChange} />
      {rerolls !== undefined && (
        <>
          <Text size="sm">
            {rerolls.used === null
              ? 'A CP re-roll adds nothing here.'
              : `Best on ${rerolls.used.label}. The result below counts it.`}
          </Text>
          {rerolls.gains.length > 0 && (
            <Table aria-label="CP re-roll gains" verticalSpacing={2} fz="xs" maw={560}>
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
            Average gain from one die: a failed hit or wound, a low attacks die, or a damage roll
            worth re-rolling.
          </Text>
        </>
      )}
    </Stack>
  );
}
