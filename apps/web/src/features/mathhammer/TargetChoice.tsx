import { Radio, Text } from '@mantine/core';
import { COMMON_TARGETS } from './common-targets';
import { defenderName, startingDefender, type MathhammerForm } from './form-state';
import classes from './TargetChoice.module.css';

/** What the attackers face, as two cards: every common target, or the one defender by its name. */
export function TargetChoice({
  form,
  onChange,
}: {
  form: MathhammerForm;
  onChange: (next: MathhammerForm) => void;
}) {
  const defender = defenderName(form.defender);
  const choices = [
    {
      value: 'common',
      title: 'Common targets',
      detail: `${String(COMMON_TARGETS.length)} typical units`,
    },
    {
      value: 'defender',
      title: 'One defender',
      detail: startingDefender(form.defender) ? `None picked yet (${defender})` : defender,
    },
  ];
  return (
    <Radio.Group
      aria-label="Attack"
      value={form.against}
      onChange={(value) => {
        onChange({ ...form, against: value === 'common' ? 'common' : 'defender' });
      }}
    >
      <div className={classes.choices}>
        {choices.map(({ value, title, detail }) => (
          <Radio.Card key={value} value={value} className={classes.choice}>
            <Radio.Indicator size="xs" className={classes.dot} />
            <div className={classes.text}>
              <Text size="sm" fw={600}>
                {title}
              </Text>{' '}
              <Text size="xs" c="dimmed" truncate>
                {detail}
              </Text>
            </div>
          </Radio.Card>
        ))}
      </div>
    </Radio.Group>
  );
}
