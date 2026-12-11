// Each kit's colour (the top bar's kit chip, D3.1's kit panels): Rascal's place copper,
// Squint's volt, any later kit's the violet of the tokens, as the old tree gave them
// (carried from ui/src/components/kitTone.ts).
export type Tone = "copper" | "volt" | "unsure";

/** The tone of the kit at this place in hello's list. */
export function kitTone(index: number): Tone {
  if (index === 0) return "copper";
  if (index === 1) return "volt";
  return "unsure";
}
