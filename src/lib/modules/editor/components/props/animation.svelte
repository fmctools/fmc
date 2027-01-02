<script lang="ts">
  // The Watch Pro 2's animated image (0x82, type 2). The top of this section is the simple
  // controls: an effect, a direction, a speed, the travel and a repeat switch. They can only write
  // values inside ANIM_LIMITS, and the type word is not theirs to write at all (encodeAnim always
  // says 2), so nothing here can produce a widget type the watch's table does not hold.
  // The raw fields, read by the firmware but not yet confirmed on a watch, sit folded under
  // "advanced" and keep their offsets as names until tests on a watch say what they do.
  // Above them, a timeline plays or scrubs the motion on its own clock, apart from the simulator's.
  import CrownControl from "../CrownControl.svelte";
  import { Input } from "$lib/shared/components/input";
  import { Slider } from "$lib/shared/components/slider";
  import { Switch } from "$lib/shared/components/switch";
  import { Tabs } from "$lib/shared/components/tabs";
  import { Button } from "$lib/shared/components/button";
  import { Icon } from "$lib/shared/components/icon";
  import {
    crownFrames,
    ANIM_LIMITS,
    ANIM_PRESETS,
    STOCK_ANIM,
    animIssues,
    animLoops,
    animOf,
    animRises,
    presetOf,
    safeAnim,
    type Anim,
  } from "../../core/document/proc";
  import type { Layer } from "../../core/document/doc";
  import { animEndMs, animPath } from "../../core/render/anim";
  import { editorModel } from "../../model";
  import { t } from "../../i18n-inspector";
  import { num } from "./patch";

  const { animPatched, animSectionClosed, simPatched, $sim: sim, $animValue: value } = editorModel;

  const { layer }: { layer: Layer } = $props();
  const anim = $derived(animOf(layer));
  const issues = $derived(anim ? animIssues(anim) : []);
  const preset = $derived(anim ? presetOf(anim) : null);
  const presetInfo = $derived(ANIM_PRESETS.find((p) => p.id === preset));

  // the timeline: a wake replayed now, or the canvas held at a moment (and a value) by hand
  const end = $derived(anim ? animEndMs(anim) : 0);
  const scrub = $derived($sim.scrub);
  const play = () => simPatched({ wakeAt: Date.now(), scrub: null });
  const follow = () => simPatched({ scrub: null });
  const at = (ms: number) => simPatched({ scrub: { ms, value: scrub?.value ?? null } });
  const valueAt = (v: number) => simPatched({ scrub: { ms: scrub?.ms ?? end, value: v } });
  // a held canvas is let go once this layer's controls leave the screen: another layer picked,
  // the panel switched, the phone's sheet closed. Keyed on the id, so an edit doesn't let go
  const animId = $derived(anim ? layer.id : null);

  $effect(() => {
    if (animId === null) return;
    return () => animSectionClosed();
  });

  // the motion drawn on a square just big enough for it (and the point it starts from), 10% margin
  const path = $derived(anim ? animPath(anim) : []);
  const view = $derived.by(() => {
    const xs = [0, ...path.map((p) => p.dx)];
    const ys = [0, ...path.map((p) => p.dy)];
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const size = Math.max(x1 - x0, y1 - y0, 1) * 1.2;

    return {
      x: (x0 + x1) / 2 - size / 2,
      y: (y0 + y1) / 2 - size / 2,
      size,
      w: x1 - x0,
      h: y1 - y0,
    };
  });

  const GROUPS = ["slide", "arc"] as const;
  // a card's picture: the preset's own motion, fitted into 0..40 keeping its proportions
  const thumb = (patch: Partial<Anim>) => {
    const pts = animPath({ ...STOCK_ANIM, ...patch }, 24);
    const xs = pts.map((p) => p.dx);
    const ys = pts.map((p) => p.dy);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const k = 40 / Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 1);

    return pts
      .map((p) => `${((p.dx - x0) * k).toFixed(1)},${((p.dy - y0) * k).toFixed(1)}`)
      .join(" ");
  };

  // bumped after a clamped write, so a field that landed on the value it already had is redrawn
  let shown = $state(0);

  const put = (patch: Partial<Anim>) => animPatched({ id: layer.id, patch });
  // the simple controls go through safeAnim; the advanced fields write what they are given
  const putSafe = (patch: Partial<Anim>) => put(safeAnim(patch));
  // tenths of a degree on file, degrees on screen
  const deg = (v: number) => String(v / 10);
  const tenths = (s: string) => Math.round(num(s) * 10);

  // the s16 fields wrap to what a body byte pair can hold
  const s16 = (s: string) => ((num(s) & 0xffff) << 16) >> 16;
  const u16 = (s: string) => num(s) & 0xffff;

  const RAW: { key: keyof Anim; off: number; signed: boolean }[] = [
    { key: "raw4", off: 4, signed: true },
    { key: "raw6", off: 6, signed: true },
    { key: "raw8", off: 8, signed: true },
    { key: "raw10", off: 10, signed: true },
    { key: "raw16", off: 16, signed: true },
    { key: "raw18", off: 18, signed: true },
  ];
</script>

{#if crownFrames(layer)}
  <CrownControl count={crownFrames(layer)} />
{:else if anim}
  <p class="type-caption hint-xs">{$t.animHint}</p>

  <div class="row">
    <Button size="small" kind="secondary" onClick={play}>
      <Icon name="play_arrow" size={18} />
      {$t.animPlay}
    </Button>
    <Button size="small" kind="ghost" disabled={!scrub} onClick={follow}>
      <Icon name="sync" size={18} />
      {$t.animFollow}
    </Button>
  </div>
  <span class="type-label muted-label">{$t.animAt}</span>
  <Slider min={0} max={Math.max(end, 1)} step={10} value={scrub?.ms ?? end} onInput={at} />
  {#if $value !== null}
    <span class="type-label muted-label">{$t.animValue}</span>
    <Slider min={0} max={100} step={1} value={$value} onInput={valueAt} />
  {/if}

  <span class="type-label muted-label">{$t.animPresets}</span>
  {#each GROUPS as g (g)}
    <span class="type-caption hint-xs">{$t.animGroup[g]}</span>
    <div class="gallery">
      {#each ANIM_PRESETS.filter((p) => p.group === g) as p (p.id)}
        <button
          type="button"
          class="card type-caption"
          class:on={preset === p.id}
          aria-pressed={preset === p.id}
          onclick={() => putSafe(p.patch)}
        >
          <svg viewBox="-2 -2 44 44" aria-hidden="true">
            <polyline
              points={thumb(p.patch)}
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span>{$t.animPreset[p.id]}</span>
        </button>
      {/each}
    </div>
  {/each}
  <p class="type-caption hint-xs">{$t.animNoFade}</p>
  {#if presetInfo}
    <p class="type-caption hint-xs">{presetInfo.proven ? $t.animProven : $t.animUntested}</p>
  {/if}

  {#if path.length > 1}
    <span class="type-label muted-label">{$t.animPath}</span>
    <svg
      class="path"
      viewBox="{view.x} {view.y} {view.size} {view.size}"
      role="img"
      aria-label={$t.animPath}
    >
      <polyline
        points={path.map((p) => `${p.dx},${p.dy}`).join(" ")}
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        vector-effect="non-scaling-stroke"
      />
      <circle cx={path[0].dx} cy={path[0].dy} r={view.size / 28} fill="currentColor" />
      <circle
        cx={path[path.length - 1].dx}
        cy={path[path.length - 1].dy}
        r={view.size / 28}
        fill="none"
        stroke="currentColor"
        stroke-width={view.size / 80}
      />
    </svg>
    <p class="type-caption hint-xs">{$t.animTravel(Math.round(view.w), Math.round(view.h))}</p>
    <!-- render.ts draws the frame at the layer's x/y plus animPlace's dx/dy: the art never shows
         where it sits on the frame, only shifted by the path -->
    <p class="type-caption hint-xs">{$t.animArtHint}</p>
  {/if}

  <span class="type-label muted-label">{$t.animDirection}</span>
  <Tabs
    full
    items={[
      { value: "rises", label: $t.animRises },
      { value: "sets", label: $t.animSets },
    ]}
    value={animRises(anim) ? "rises" : "sets"}
    onChange={(v) => {
      if ((v === "rises") !== animRises(anim)) putSafe({ start: anim.end, end: anim.start });
    }}
  />

  <span class="type-label muted-label">{$t.animSpeed}: {(anim.duration / 1000).toFixed(1)}</span>
  <Slider
    min={ANIM_LIMITS.durationMin}
    max={ANIM_LIMITS.durationMax}
    step={100}
    value={Math.min(Math.max(anim.duration, ANIM_LIMITS.durationMin), ANIM_LIMITS.durationMax)}
    onInput={(v) => putSafe({ duration: v })}
  />

  {#key shown}
    <div class="row">
      <Input
        label={$t.animStart}
        type="number"
        min={180.1}
        max={360}
        step={0.1}
        value={deg(anim.start)}
        onChange={(v) => {
          putSafe({ start: tenths(v) });
          shown++;
        }}
      />
      <Input
        label={$t.animEnd}
        type="number"
        min={180.1}
        max={360}
        step={0.1}
        value={deg(anim.end)}
        onChange={(v) => {
          putSafe({ end: tenths(v) });
          shown++;
        }}
      />
    </div>
  {/key}

  <label class="loop type-small">
    <span>{$t.animLoop}</span>
    <Switch
      checked={animLoops(anim)}
      label={$t.animLoop}
      onChange={(on) => put({ flags: on ? anim.flags | 1 : anim.flags & ~1 })}
    />
  </label>
  <p class="type-caption hint-xs">{$t.animLoopHint}</p>

  {#each issues as i (i)}
    <p class="type-caption hint-xs warn">{$t.animIssue[i]}</p>
  {/each}

  <Button size="small" kind="ghost" onClick={() => put(STOCK_ANIM)}>{$t.animReset}</Button>

  <details class="advanced">
    <summary class="type-label muted-label">{$t.animAdvanced}</summary>
    <p class="type-caption hint-xs">{$t.animAdvancedHint}</p>
    <Input
      label={$t.animDuration}
      type="number"
      min={0}
      max={65535}
      value={String(anim.duration)}
      onChange={(v) => put({ duration: u16(v) })}
    />
    <span class="type-label muted-label">{$t.animRaw}</span>
    <div class="raw">
      {#each RAW as f (f.key)}
        <Input
          label={`+${f.off}`}
          type="number"
          value={String(anim[f.key])}
          onChange={(v) => put({ [f.key]: f.signed ? s16(v) : u16(v) })}
        />
      {/each}
      <Input
        label={$t.animFlags}
        type="number"
        min={0}
        max={255}
        value={String(anim.flags)}
        onChange={(v) => put({ flags: num(v) & 0xff })}
      />
    </div>
  </details>
{/if}

<style>
  .row {
    display: flex;
    gap: 0.5rem;
  }
  .warn {
    color: var(--color-error);
  }
  .gallery {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.375rem;
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    padding: 0.375rem 0.25rem;
    border: 0;
    border-radius: var(--border-radius);
    background: oklch(from var(--color-text) l c h / 7%);
    color: var(--color-text);
    text-align: center;
    cursor: pointer;

    & svg {
      width: 2.25rem;
      height: 2.25rem;
    }
    &.on {
      outline: 2px solid var(--color-text);
    }
  }
  .path {
    width: 100%;
    max-height: 9rem;
    aspect-ratio: 1;
    border-radius: var(--border-radius);
    background: oklch(from var(--color-text) l c h / 7%);
    color: var(--color-text);
  }
  .loop {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .advanced {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;

    & summary {
      cursor: pointer;
    }
  }
  .raw {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.375rem;
  }
</style>
