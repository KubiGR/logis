import { HoverHint } from '../../components/HoverHint';

const medianAndAverage =
  'At least half the rolls slay the median number of models or fewer. The average uses every roll and can be fractional.';

export function ModelsSlainHint({ breakdown = false }: { breakdown?: boolean }) {
  const lead = breakdown
    ? 'Each weapon’s top number shows how much it raises the running median.'
    : 'The top number is the median.';
  return (
    <HoverHint width={260} hint={`${lead} ${medianAndAverage}`}>
      Models slain
    </HoverHint>
  );
}
