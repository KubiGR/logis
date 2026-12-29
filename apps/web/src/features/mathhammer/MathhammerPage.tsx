import { Button, Group, Stack, Tabs, useMatches } from '@mantine/core';
import { PageTitle } from '../../components/Scoreboard';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { AttackerPanel } from './AttackerPanel';
import { DefenderPanel } from './DefenderPanel';
import { calculateCommon, calculateForm, commonBest } from './best';
import { withCommandReroll } from './command-reroll';
import { CommonSwitchesPanel } from './CommonSwitchesPanel';
import { CommonTargetsPanel } from './CommonTargetsPanel';
import { defaultForm, defenderName, type MathhammerForm } from './form-state';
import { forgetPicks } from './remembered';
import { ResultPanel, type Outcome } from './ResultPanel';
import { CommonSummary, ResultSummary } from './ResultSummary';
import classes from './MathhammerPage.module.css';
import { forgetSetup, readSetup, saveSetup } from './saved-setup';
import { SituationPanel } from './SituationPanel';
import { TargetChoice } from './TargetChoice';
import { WeaponToggles } from './WeaponToggles';

type Step = 'attacker' | 'defender' | 'result';

const STEPS: { value: Step; label: string }[] = [
  { value: 'attacker', label: 'Attacker' },
  { value: 'defender', label: 'Defender' },
  { value: 'result', label: 'Result' },
];

/** Back to the top of the page, for a step that's just opened. */
function toTop() {
  if (window.scrollY > 0) window.scrollTo({ top: 0 });
}

/**
 * Exact chances for one unit's attacks into one target (11th edition), or into the common targets
 * until a defender is chosen. The setup is kept in this browser and comes back on the next visit,
 * until "Start over".
 */
export function MathhammerPage() {
  // The starting setup, which isn't worth keeping.
  const [fresh, setFresh] = useState(defaultForm);
  const [initialForm] = useState(() => readSetup() ?? fresh);
  const [form, setForm] = useState(initialForm);
  // What "Start over" cleared, until something is changed.
  const [cleared, setCleared] = useState<MathhammerForm | null>(null);
  // Typing stays quick while a big calculation catches up.
  const settled = useDeferredValue(form);
  const common = useMemo(
    () => (settled.against === 'common' ? calculateCommon(settled) : null),
    [settled],
  );
  const outcome = useMemo<Outcome | null>(() => {
    if (settled.against === 'common') return null;
    const plain = calculateForm(settled);
    const attacker = settled.cpReroll ? withCommandReroll(plain, 'attacker') : plain;
    return settled.defenderCpReroll ? withCommandReroll(attacker, 'defender') : attacker;
  }, [settled]);
  const [step, setStep] = useState<Step>('attacker');
  useEffect(() => {
    if (settled === fresh) forgetSetup();
    else saveSetup(settled);
  }, [settled, fresh]);
  const startOver = () => {
    const next = defaultForm();
    forgetPicks();
    setCleared(form);
    setFresh(next);
    setForm(next);
  };
  const undo = form === fresh ? cleared : null;

  const best =
    common !== null && 'results' in common
      ? commonBest(common.results)
      : outcome !== null && 'best' in outcome
        ? outcome.best
        : {};
  const showResult = () => {
    setStep('result');
    toTop();
  };

  const attacker = (
    <Stack gap="lg">
      <AttackerPanel form={form} best={best} onChange={setForm} />
      <SituationPanel
        situation={form.situation}
        onChange={(situation) => {
          setForm({ ...form, situation });
        }}
      />
    </Stack>
  );
  const defender = (
    <Stack gap="lg">
      <TargetChoice form={form} onChange={setForm} />
      {form.against === 'common' ? (
        <CommonSwitchesPanel form={form} onChange={setForm} />
      ) : (
        <DefenderPanel
          defender={form.defender}
          situation={form.situation}
          onChange={(defender) => {
            setForm({ ...form, defender });
          }}
          onSituation={(situation) => {
            setForm({ ...form, situation });
          }}
        />
      )}
    </Stack>
  );
  const result = (
    <Stack gap="lg">
      <TargetChoice form={form} onChange={setForm} />
      <WeaponToggles form={form} onChange={setForm} />
      <div role="region" aria-label="Full result">
        {common !== null && <CommonTargetsPanel outcome={common} form={settled} />}
        {outcome !== null && (
          <ResultPanel
            outcome={outcome}
            form={settled}
            cpRerolls={{ cpReroll: form.cpReroll, defenderCpReroll: form.defenderCpReroll }}
            onCpRerolls={(cpRerolls) => {
              setForm({ ...form, ...cpRerolls });
            }}
          />
        )}
      </div>
    </Stack>
  );
  const stepAt = STEPS.findIndex((s) => s.value === step);
  const back = STEPS[stepAt - 1];
  const next = STEPS[stepAt + 1];

  // From tablet width up the steps are a list on the left, like the other pages' sidebars.
  const orientation = useMatches<'horizontal' | 'vertical'>({ base: 'horizontal', sm: 'vertical' });
  return (
    <Stack gap="lg" data-unsaved-work={form !== initialForm || undefined}>
      <PageTitle>Mathhammer</PageTitle>
      {/* One step at a time: attacker, then defender, then the result. */}
      <Tabs
        value={step}
        keepMounted={false}
        orientation={orientation}
        classNames={{ list: classes.steps, tab: classes.step }}
        onChange={(value) => {
          const chosen = STEPS.find((s) => s.value === value);
          if (chosen) setStep(chosen.value);
        }}
      >
        <Tabs.List grow={orientation === 'horizontal'} mb="lg">
          {STEPS.map((s, i) => (
            <Tabs.Tab key={s.value} value={s.value}>
              {`${String(i + 1)}. ${s.label}`}
              {s.value === 'defender' && (
                <>
                  {' '}
                  <span className={classes.facing}>
                    {form.against === 'common' ? 'Common targets' : defenderName(form.defender)}
                  </span>
                </>
              )}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {/* Starting over also empties the pickers. */}
        <div className={classes.stepBody} key={fresh.unitKey}>
          <Tabs.Panel value="attacker">{attacker}</Tabs.Panel>
          <Tabs.Panel value="defender">{defender}</Tabs.Panel>
          <Tabs.Panel value="result">{result}</Tabs.Panel>
          <Group justify="space-between" mt="lg" className={classes.stepNav}>
            {back ? (
              <Button
                variant="default"
                onClick={() => {
                  setStep(back.value);
                }}
              >
                {`Back: ${back.label}`}
              </Button>
            ) : (
              <span />
            )}
            {undo === null ? (
              <Button
                variant="subtle"
                className={classes.startOver}
                disabled={form === fresh}
                onClick={startOver}
              >
                Start over
              </Button>
            ) : (
              <Button
                variant="subtle"
                className={classes.startOver}
                onClick={() => {
                  setForm(undo);
                }}
              >
                Undo start over
              </Button>
            )}
            {next && (
              <Button
                onClick={() => {
                  setStep(next.value);
                  toTop();
                }}
              >
                {`Next: ${next.label}`}
              </Button>
            )}
          </Group>
        </div>
      </Tabs>
      {/* Away from the result, its headline numbers stay at the bottom. */}
      {step !== 'result' && common !== null && (
        <CommonSummary outcome={common} onShow={showResult} />
      )}
      {step !== 'result' && outcome !== null && (
        <ResultSummary
          outcome={outcome}
          target={defenderName(settled.defender)}
          onShow={showResult}
        />
      )}
    </Stack>
  );
}
