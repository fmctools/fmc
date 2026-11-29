<script lang="ts">
  // The Watch Pro 2's animated image (0x82, type 2). Duration and the two angles are what the
  // firmware's parser is known to read as such; the other fields it reads are shown raw, by
  // offset, until tests on a watch say what they do.
  import { Input } from "$lib/shared/components/input";
  import { animIssues, animOf, withAnimBody, type Anim } from "../../core/document/proc";
  import type { Layer } from "../../core/document/doc";
  import { t } from "../../i18n-inspector";
  import { num, set } from "./patch";

  const { layer }: { layer: Layer } = $props();
  const anim = $derived(animOf(layer));
  const issues = $derived(anim ? animIssues(anim) : []);

  const put = (patch: Partial<Anim>) => {
    const extra = withAnimBody(layer, patch);

    if (extra) set(layer.id, { extra } as Partial<Layer>);
  };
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

{#if anim}
  <p class="type-caption hint-xs">{$t.animHint}</p>
  <div class="row">
    <Input
      label={$t.animDuration}
      type="number"
      min={0}
      max={65535}
      value={String(anim.duration)}
      onChange={(v) => put({ duration: u16(v) })}
    />
  </div>
  <div class="row">
    <Input
      label={$t.animStart}
      type="number"
      min={-360}
      max={360}
      value={deg(anim.start)}
      onChange={(v) => put({ start: Math.max(-3600, Math.min(3600, tenths(v))) })}
    />
    <Input
      label={$t.animEnd}
      type="number"
      min={-360}
      max={360}
      value={deg(anim.end)}
      onChange={(v) => put({ end: Math.max(-3600, Math.min(3600, tenths(v))) })}
    />
  </div>
  {#each issues as i (i)}
    <p class="type-caption hint-xs warn">{$t.animIssue[i]}</p>
  {/each}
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
  </div>
{/if}

<style>
  .warn {
    color: var(--color-error);
  }
  .raw {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.375rem;
  }
</style>
