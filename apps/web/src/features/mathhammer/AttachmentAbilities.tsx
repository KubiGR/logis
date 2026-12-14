import { List, Text } from '@mantine/core';
import type { AttachmentAbility } from './attached-buffs';

export function AttachmentAbilities({
  abilities,
  side,
}: {
  abilities: AttachmentAbility[] | undefined;
  side: 'attack' | 'defence';
}) {
  const visible = abilities?.filter(({ effect }) => effect === null || side in effect) ?? [];
  if (visible.length === 0) return null;
  return (
    <details>
      <summary>Attached character abilities</summary>
      <List size="xs" spacing="xs" mt="xs">
        {visible.map(({ character, name, text, effect }) => (
          <List.Item key={name}>
            <Text size="xs" fw={600}>
              {character} · {name}
            </Text>
            <Text size="xs" c="dimmed">
              {effect === null
                ? 'Review for manual use'
                : 'attack' in effect && effect.attack.charged
                  ? 'Applies when Charged is selected'
                  : 'Applies automatically'}
            </Text>
            <Text size="xs">{text}</Text>
          </List.Item>
        ))}
      </List>
    </details>
  );
}
