// Preview state only. A frame can be on either leg of the sequence, so keep
// the phase for each length as well as the net rotation of the physical dial.
export interface Crown {
  readonly turns: number;
  readonly phases: Readonly<Record<number, number>>;
}
export const restingCrown: Crown = { turns: 0, phases: {} };

export function crownIndex(crown: Crown, count: number): number {
  const phase = crown.phases[count] ?? 0;

  return Math.min(phase, 2 * count - 1 - phase);
}

/** Watch Pro 2 1.0.0.73, observed in QEMU. The last frame lasts two steps.
 *  At the first frame only the negative direction visits both copies.
 *  For three frames, from rest: + gives 1 2 3 3 2 1 2, - gives 1 1 2 3 3 2 1.
 *  A long drag must give the same result as individual turns. */
export function turnCrown(crown: Crown, counts: readonly number[], steps: number): Crown {
  if (!steps) return crown;
  const phases = { ...crown.phases };

  for (const count of counts) {
    const phase = crown.phases[count] ?? 0;
    const period = count * 2;

    phases[count] =
      steps > 0
        ? (Math.min(phase, period - 2) + steps) % (period - 1)
        : (((phase + steps) % period) + period) % period;
  }
  return { turns: crown.turns + steps, phases };
}

/** Scrubbing the slider selects an absolute frame even on the return leg. */
export function stepsToFrame(crown: Crown, count: number, index: number): number {
  const direction = (crown.phases[count] ?? 0) >= count ? -1 : 1;

  return direction * (index - crownIndex(crown, count));
}
