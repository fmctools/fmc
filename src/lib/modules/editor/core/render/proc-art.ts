// Placeholder art for a Watch 3 Pro widget made from scratch (types 5..7): the image list each one
// reads, in the order and at the sizes the vendor's faces use, so the stub has something to draw
// until the user drops their own art on the frames. The indices are proc-scene.ts's (a port of
// the stub's wfproc.rs); the sizes were read off Briqbot, DataPulse and Luminous Beam, none of
// whose pixels are copied here.
import { CALORIES, CLIPS, PANELS } from "../document/proc";
import { CLIP_RANGES } from "./proc-scene";

const INK = "#fff";
const FAINT = "rgb(255 255 255 / 25%)";
const FONT = "Geist, system-ui, sans-serif";

function canvas(w: number, h: number) {
  const c = new OffscreenCanvas(w, h);

  return [c, c.getContext("2d")!] as const;
}

function label(w: number, h: number, text: string, size = h - 4) {
  const [c, cx] = canvas(w, h);

  cx.fillStyle = INK;
  cx.font = `600 ${size}px ${FONT}`;
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  cx.fillText(text, w / 2, h / 2 + 1, w);
  return c;
}

const digits = (w: number, h: number) => Array.from({ length: 10 }, (_, d) => label(w, h, `${d}`));
const hours = (fn: (h: number) => string) => Array.from({ length: 24 }, (_, h) => fn(h));

/** Type 5: one frame per index of the stub's three clips, a sweep across each and its number. */
export const CLIP_SIZE = 200;

function clip(i: number) {
  const k = CLIP_RANGES.findIndex(([, last]) => i <= last);
  const [first, last] = CLIP_RANGES[k];
  const [c, cx] = canvas(CLIP_SIZE, CLIP_SIZE);
  const mid = CLIP_SIZE / 2;

  cx.lineWidth = 12;
  cx.lineCap = "round";
  cx.strokeStyle = FAINT;
  cx.beginPath();
  cx.arc(mid, mid, mid - 10, 0, 2 * Math.PI);
  cx.stroke();
  cx.strokeStyle = INK;
  cx.beginPath();
  cx.arc(
    mid,
    mid,
    mid - 10,
    -Math.PI / 2,
    -Math.PI / 2 + (2 * Math.PI * (i - first)) / (last - first),
  );
  cx.stroke();
  cx.fillStyle = INK;
  cx.font = `600 96px ${FONT}`;
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  cx.fillText(`${k + 1}`, mid, mid + 4);
  return c;
}

/** Type 6's weather list of 88: 27 icons by weather code, digits, degree, minus, "now", then the
 *  hours as 12- and 24-hour labels. The codes' meaning isn't pinned down, so an icon is its code. */
function weather() {
  const icons = Array.from({ length: 27 }, (_, code) => {
    const [c, cx] = canvas(40, 40);

    cx.strokeStyle = INK;
    cx.lineWidth = 2;
    cx.beginPath();
    cx.arc(20, 20, 18, 0, 2 * Math.PI);
    cx.stroke();
    cx.drawImage(label(40, 40, `${code}`, 18), 0, 0);
    return c;
  });

  return [
    ...icons,
    ...digits(14, 18),
    label(14, 18, "°"),
    label(14, 18, "-"),
    label(40, 28, "Now", 18),
    ...hours((h) => `${h % 12 || 12}${h < 12 ? "AM" : "PM"}`).map((s) => label(60, 28, s, 18)),
    ...hours((h) => `${h}`.padStart(2, "0")).map((s) => label(40, 28, s, 18)),
  ];
}

/** The plot's axis: a baseline under the 24 hour bars and four hour marks. */
function axis(twelve: boolean) {
  const [c, cx] = canvas(306, 121);
  const marks = twelve ? ["12A", "6A", "12P", "6P", "12A"] : ["0", "6", "12", "18", "24"];

  cx.fillStyle = FAINT;
  cx.fillRect(10, 81, 285, 1);
  cx.fillStyle = INK;
  cx.font = `600 14px ${FONT}`;
  cx.textAlign = "center";
  cx.textBaseline = "top";
  marks.forEach((m, i) => cx.fillText(m, 14 + (277 * Math.min(6 * i, 23)) / 23, 88));
  return c;
}

/** The images of a new widget's list, in list order. */
export function procArt(type: number, panel = 0): OffscreenCanvas[] {
  if (type === CLIPS) return Array.from({ length: CLIP_RANGES.at(-1)![1] + 1 }, (_, i) => clip(i));
  if (type === PANELS)
    return panel === 0
      ? weather()
      : [...digits(16, 18), axis(false), axis(true), label(16, 18, "-")];
  if (type === CALORIES) return digits(16, 24);
  return [];
}
