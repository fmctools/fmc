// Where the Watch Pro 2's animated image (0x82, type 2) sits at a given value and moment.
//
// A port of the stock app firmware (1.0.0.73) read from a disassembly and checked against the
// firmware's own code run in an emulator. Which parts are read from code and which are inferred
// is marked; tests/doc-anim.test.ts compares this with the firmware's output, row by row.
//
//  - Position from an angle (0x1004BAE0, CONFIRMED). The angle is a float32 in degrees. Only for
//    180 < a <= 360. Each branch takes its own base before scaling by the constant 3.14 (a
//    double), so no single formula covers both:
//        a <= 270:  t = a - 180   x = off4 + R - trunc(R sin rad)   y =  trunc(R cos rad)
//        a  > 270:  t = a - 270   x = off4 + R - trunc(R cos rad)   y = -trunc(R sin rad)
//        rad = (t * 3.14) / 180, R = off16 as s16; 270 -> (off4, 0); 360 -> (off4 + R, -R)
//    trunc is toward zero and x and y are summed and stored as 16-bit integers. For any other
//    angle nothing is written and the image keeps the position it had. The image is only moved,
//    never rotated.
//  - Value to end angle (parser 0x100DB31E, CONFIRMED): for a source other than 0 and |v| <= 99,
//    end = start + (end - start) * |v| / 100, an integer division truncating toward zero;
//    otherwise the full range.
//  - The sweep (timer 0x100DF2EC, CONFIRMED): one step per callback and the first 12 do nothing.
//    Step k (1..) of N = duration / 18 is, all in float32 (0x100DF39A):
//        deg = ((float)((end - start) * k) / (float)N + (float)start) / 10
//    a fractional angle, not rounded to tenths; at k >= N it snaps to end / 10. No easing. Flags
//    bit 0 repeats it.
//  - Not known: the callback period, FRAME_MS. The firmware asks its timer for 10 ms, but a step
//    runs once per LVGL timer pass, and a watch showed about 2 s for duration 2000, so a pass
//    about every frame (18 ms) is assumed. INFERRED; the display service that drives it was not
//    traced.
//  - Orbit mode needs flags bits 7 and 3 (0x88). Other modes are not modelled: the image stays
//    at (off4, off6).
import type { Anim } from "../document/proc";

export interface AnimPlace {
  dx: number;
  dy: number;
}

export const FRAME_MS = 18;
const DELAY_TICKS = 12;
/** ms after wake at which the motion has run its last step: the start delay plus every step. */
export const animEndMs = (a: Anim) => (Math.floor(a.duration / FRAME_MS) + DELAY_TICKS) * FRAME_MS;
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

/** The firmware's position for an angle in degrees as a float32, relative to the layer; null for
 *  an angle it ignores. */
export function orbitAtDeg(a: Anim, angle: number): AnimPlace | null {
  const deg = f32(angle);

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

/** The same for an angle in tenths of a degree (how the body stores them). */
export const orbitAt = (a: Anim, tenths: number) => orbitAtDeg(a, f32(f32(tenths) / 10));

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
  // the angle in degrees after step k: float32 throughout, as the timer callback computes it
  const degAt = (k: number) =>
    k >= steps || steps <= 0
      ? f32(f32(end) / 10)
      : k <= 0
        ? f32(f32(start) / 10)
        : f32(f32(f32(f32((end - start) * k) / f32(steps)) + f32(start)) / 10);
  let k = Math.floor(sinceWake / FRAME_MS) - DELAY_TICKS;

  if (a.flags & 1 && steps > 0 && Number.isFinite(k) && k > 0) k %= steps + 1;
  const now = orbitAtDeg(a, degAt(k));

  if (now) return now;
  // an angle the watch ignores writes nothing: the image keeps the last position it was given,
  // or where it was created (the start angle's, else off4 and off6)
  for (let j = Math.min(k, steps) - 1; j > 0; j--) {
    const was = orbitAtDeg(a, degAt(j));

    if (was) return was;
  }
  return orbitAtDeg(a, degAt(0)) ?? initial;
}

/** Where the image goes between value 0 and value 100 at full sweep: the firmware's position at
 *  `steps` + 1 evenly spaced angles from the start to the end angle, relative to the layer's place.
 *  Angles the watch ignores are left out, as it leaves the image where it was. Empty unless the
 *  flags orbit. A picture of the motion, not of its timing. */
export function animPath(a: Anim, steps = 48): AnimPlace[] {
  if ((a.flags & 0x88) !== 0x88) return [];
  const out: AnimPlace[] = [];
  const s = wrap(a.start);
  const e = wrap(a.end);

  for (let i = 0; i <= steps; i++) {
    const p = orbitAt(a, s + Math.trunc(((e - s) * i) / steps));

    if (p) out.push(p);
  }
  return out;
}

/** The middle of a motion's bounding box, rounded to whole pixels; the origin when it has none. */
function centreOf(a: Anim): AnimPlace {
  // sampled low angle to high, so a motion and its reverse have the same middle
  const lo = Math.min(wrap(a.start), wrap(a.end));
  const hi = Math.max(wrap(a.start), wrap(a.end));
  const pts = animPath({ ...a, start: lo, end: hi }, 24);

  if (!pts.length) return { dx: 0, dy: 0 };
  const xs = pts.map((p) => p.dx);
  const ys = pts.map((p) => p.dy);

  return {
    dx: Math.round((Math.min(...xs) + Math.max(...xs)) / 2),
    dy: Math.round((Math.min(...ys) + Math.max(...ys)) / 2),
  };
}

/** How far to move a layer so that swapping its motion `from` -> `to` keeps the motion centred
 *  where it was. Whole pixels, so going there and back lands exactly where it started. */
export function keepCentre(from: Anim, to: Anim): AnimPlace {
  const was = centreOf(from);
  const now = centreOf(to);

  return { dx: was.dx - now.dx, dy: was.dy - now.dy };
}
