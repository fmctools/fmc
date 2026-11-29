// Where the Watch Pro 2's animated image (0x82, type 2) sits at a given value and moment.
//
// A port of the stock app firmware (1.0.0.73) read from a disassembly and checked against the
// firmware's own code run in an emulator. Which parts are read from code and which are inferred
// is marked; tests/doc-anim.test.ts compares orbitAt with every row of the firmware's output.
//
//  - Position from an angle (0x1004BAE0, CONFIRMED). The angle is a float32, tenths / 10. Only for
//    180 < a <= 360 degrees. Each branch takes its own base before scaling by the constant 3.14
//    (a double), so no single formula covers both:
//        a <= 270:  t = a - 180   x = off4 + R - trunc(R sin rad)   y =  trunc(R cos rad)
//        a  > 270:  t = a - 270   x = off4 + R - trunc(R cos rad)   y = -trunc(R sin rad)
//        rad = (t * 3.14) / 180, R = off16 as s16; 270 -> (off4, 0); 360 -> (off4 + R, -R)
//    trunc is toward zero and x and y are summed and stored as 16-bit integers. For any other
//    angle nothing is written and the image keeps the position it had. The image is only moved,
//    never rotated.
//  - Value to end angle (parser 0x100DB31E, CONFIRMED): for a source other than 0 and |v| <= 99,
//    end = start + (end - start) * |v| / 100, truncating; otherwise the full range.
//  - The sweep (timer 0x100DF2EC, CONFIRMED): one step per callback, the first 12 do nothing, then
//    a linear walk from the start angle to that end in `duration / 18` steps, no easing; flags
//    bit 0 repeats. INFERRED: the integer arithmetic of one step (truncating, like the value
//    mapping) and the callback period, FRAME_MS: the firmware asks for 10 ms but a watch showed
//    about 2 s for duration 2000, so the handler's rate (about one pass per frame) sets it.
//  - Orbit mode needs flags bits 7 and 3 (0x88). Other modes are not modelled: the image stays
//    at (off4, off6).
import type { Anim } from "../document/proc";

export interface AnimPlace {
  dx: number;
  dy: number;
}

const FRAME_MS = 18;
const DELAY_TICKS = 12;
const PI = 3.14; // the firmware's own constant, a double

const f32 = Math.fround;
/** 16-bit two's complement, as the firmware stores x and y. */
const s16 = (n: number) => (n << 16) >> 16;

/** The parser wraps both angles into +-3600 by adding or subtracting a turn. */
const wrap = (a: number) => {
  while (a > 3600) a -= 3600;
  while (a < -3600) a += 3600;
  return a;
};

/** The firmware's position for an angle in tenths of a degree, relative to the layer; null for an
 *  angle it ignores. Exact against the firmware's output for every angle 1801..3600. */
export function orbitAt(a: Anim, tenths: number): AnimPlace | null {
  const deg = f32(f32(tenths) / 10);

  if (!(deg > 180 && deg <= 360)) return null;
  const R = a.raw16;
  let r4: number;
  let r3: number;

  if (deg <= 270) {
    if (deg === 270) {
      r4 = -R;
      r3 = 0;
    } else {
      const rad = (f32(deg - 180) * PI) / 180;

      r4 = -Math.trunc(R * Math.sin(rad));
      r3 = -Math.trunc(R * Math.cos(rad));
    }
  } else if (deg === 360) {
    r4 = 0;
    r3 = R;
  } else {
    const rad = (f32(deg - 270) * PI) / 180;

    r4 = -Math.trunc(R * Math.cos(rad));
    r3 = Math.trunc(R * Math.sin(rad));
  }
  return { dx: s16((R & 0xffff) + (a.raw4 & 0xffff) + r4), dy: s16(-r3) };
}

/**
 * @param value what the layer's source reads, or null when it has none (source 0)
 * @param sinceWake ms since the screen woke, or Infinity at rest
 */
export function animPlace(a: Anim, value: number | null, sinceWake: number): AnimPlace {
  const initial = { dx: a.raw4, dy: a.raw6 };

  if ((a.flags & 0x88) !== 0x88) return initial;
  const start = wrap(a.start);
  const full = wrap(a.end);
  const v = value === null ? 100 : Math.abs(Math.trunc(value));
  const end = v <= 99 ? start + Math.trunc(((full - start) * v) / 100) : full;
  const steps = Math.floor(a.duration / 18);
  const angleAt = (k: number) =>
    steps <= 0 || k >= steps
      ? end
      : k <= 0
        ? start
        : start + Math.trunc(((end - start) * k) / steps);
  let k = Math.floor(sinceWake / FRAME_MS) - DELAY_TICKS;

  if (a.flags & 1 && steps > 0 && Number.isFinite(k) && k > 0) k %= steps + 1;
  const now = orbitAt(a, angleAt(k));

  if (now) return now;
  // an angle the watch ignores writes nothing: the image keeps the last position it was given,
  // or where it was created (the start angle's, else off4 and off6)
  for (let j = Math.min(k, steps) - 1; j > 0; j--) {
    const was = orbitAt(a, angleAt(j));

    if (was) return was;
  }
  return orbitAt(a, start) ?? initial;
}
