import { HoverHint } from '../../components/HoverHint';

export function WastedDamageHint({ children }: { children: string }) {
  return (
    <HoverHint
      width={240}
      hint="Averaged across all rolls. Includes damage beyond a model’s remaining wounds and damage after the target unit is wiped."
    >
      {children}
    </HoverHint>
  );
}
