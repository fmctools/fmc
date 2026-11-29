// Where the Watch Pro 2's animated image (0x82, type 2) sits at a given value and moment.
//
// ponytail: still a model, kept in this one function. Seen on a watch (Sun Circle): the sun's
// stop position runs bottom to top as daylight % goes 0 to 100 and the sun leaves the screen at
// the top; then the moon does the same on night %. Its art is a full-face disc. On wake the image also sweeps up from the
// bottom over `duration`.
// The model that fits: angles (body 12/14, 0.1 degree) are clockwise from straight up, so ~270
// points left and the pivot sits far to the image's right; the image rides a circle of radius
// `raw16` PIXELS about it. 3817 px over 264.5..275.4 degrees is ~725 px of travel, more than the
// screen, which is why the sun can leave it. The art is undisplaced at 270 (checked against the
// real art: value 0 is the disc rising at the bottom, 100 leaving at the top). Not modelled: the image also turns by the swept angle
// about the pivot (invisible for a round sun). Replace the body, not the callers, once tests A..D
// on a watch pin the raw fields down.
import type { Anim } from "../document/proc";
import { SCREEN } from "./screen";

export interface AnimPlace {
  dx: number;
  dy: number;
}

/** Angle 270 degrees, clockwise from up: the pivot level with the image. */
const LEVEL = (270 * Math.PI) / 180;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (k: number) => 1 - (1 - k) ** 3;

/**
 * @param value 0..100, what the layer's source reads
 * @param sinceWake ms since the screen woke, or Infinity at rest
 */
export function animPlace(a: Anim, value: number, sinceWake: number): AnimPlace {
  const k = clamp01(value / 100);
  const rad = (tenths: number) => (tenths / 10) * (Math.PI / 180);
  const r = a.raw16;
  const from = rad(a.start);
  const to = rad(a.end);
  const at = from + (to - from) * k;
  // The art sits where it was drawn when the pivot is level with it, angle 270 (straight left).
  // That is the middle of Sun Circle's 264.5..275.4, so value 50 is "centred", 0 is the disc just
  // rising at the bottom and 100 is it leaving at the top.
  const rest = {
    dx: r * (Math.sin(at) - Math.sin(LEVEL)),
    dy: -r * (Math.cos(at) - Math.cos(LEVEL)),
  };
  const swept = a.duration > 0 ? easeOut(clamp01(sinceWake / a.duration)) : 1;

  // before it arrives the image is a full screen below its resting place
  return { dx: rest.dx, dy: rest.dy + (1 - swept) * SCREEN };
}
