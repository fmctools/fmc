import type { RecordModel } from "pocketbase";

/** Minimum number of consecutive rapid uploads from one creator before collapsing. */
export const BURST_MIN_COUNT = 4;
/** Maximum gap between adjacent uploads in the same burst (1 hour). */
export const BURST_WINDOW_MS = 60 * 60 * 1000;

export interface BurstOptions {
  minBurst?: number;
  windowMs?: number;
}

export interface CollapsedFeed {
  items: RecordModel[];
  /** Number of additional faces collapsed behind a kept card, keyed by its record id. */
  moreByOwner: ReadonlyMap<string, number>;
}

const createdMs = (wf: RecordModel): number => {
  const raw = typeof wf.created === "string" ? wf.created : "";
  const ms = Date.parse(raw.includes("T") ? raw : raw.replace(" ", "T"));

  return Number.isNaN(ms) ? 0 : ms;
};

/**
 * Collapses consecutive rapid uploads from the same creator in the "Newest" shelf so a quick
 * batch cannot flood the front page. Assumes `items` are sorted newest-first (`-created`).
 *
 * When a creator has at least `minBurst` (default 4) consecutive uploads where adjacent items
 * are within `windowMs` (default 1 hour), only the newest card is kept and the rest are folded
 * into a `+N` count on that card. Smaller runs, gaps longer than `windowMs`, or intervening
 * uploads from another creator stay uncollapsed.
 */
export function collapseCreatorBursts(
  items: readonly RecordModel[],
  { minBurst = BURST_MIN_COUNT, windowMs = BURST_WINDOW_MS }: BurstOptions = {},
): CollapsedFeed {
  const out: RecordModel[] = [];
  const moreByOwner = new Map<string, number>();

  let run: RecordModel[] = [];
  let runOwner = "";
  let lastAt = 0;

  const flush = () => {
    if (!run.length) return;
    if (runOwner && run.length >= minBurst) {
      out.push(run[0]);
      moreByOwner.set(run[0].id, run.length - 1);
    } else {
      out.push(...run);
    }
    run = [];
    runOwner = "";
    lastAt = 0;
  };

  for (const wf of items) {
    const owner = typeof wf.owner === "string" ? wf.owner : "";
    const at = createdMs(wf);

    if (owner && owner === runOwner && at > 0 && lastAt > 0 && Math.abs(lastAt - at) <= windowMs) {
      run.push(wf);
      lastAt = at;
      continue;
    }

    flush();
    run = [wf];
    runOwner = owner;
    lastAt = at;
  }

  flush();
  return { items: out, moreByOwner };
}
