<script lang="ts">
  // The Animation tab. An animation here is an effect on an image layer, as in a slide deck's
  // animation pane: the list names the layers that carry one, the effect section edits the
  // selected one, and the timeline plays or scrubs it on its own clock, apart from the simulator's.
  import { PanelSection } from "$lib/shared/components/panel-section";
  import { Slider } from "$lib/shared/components/slider";
  import { Button } from "$lib/shared/components/button";
  import { Icon } from "$lib/shared/components/icon";
  import { animOf } from "../core/document/proc";
  import { animEndMs } from "../core/render/anim";
  import { editorModel } from "../model";
  import { t, sourceName } from "../i18n-inspector";
  import Animation from "./props/animation.svelte";

  const {
    $animLayers: layers,
    $animCurrent: current,
    $animValue: value,
    $sim: sim,
    select,
    simPatched,
    animPanelClosed,
  } = editorModel;

  const anim = $derived($current ? animOf($current) : null);
  const end = $derived(anim ? animEndMs(anim) : 0);
  const scrub = $derived($sim.scrub);

  // the phone's sheet closes without a rightPanelSet: let go of the canvas on the way out
  $effect(() => () => animPanelClosed());

  const play = () => simPatched({ wakeAt: Date.now(), scrub: null });
  const follow = () => simPatched({ scrub: null });
  const at = (ms: number) => simPatched({ scrub: { ms, value: scrub?.value ?? null } });
  const valueAt = (v: number) => simPatched({ scrub: { ms: scrub?.ms ?? end, value: v } });
</script>

<div class="panel type-small" data-dense>
  <PanelSection title={$t.animLayers}>
    {#if $layers.length}
      <div class="list">
        {#each $layers as l (l.id)}
          <button
            type="button"
            class="item type-small"
            class:on={l.id === $current?.id}
            onclick={() => select(l.id)}
          >
            <Icon name="wb_twilight" size={18} />
            <span
              >{l.name || (l.kind === "image" ? sourceName($t, l.meta.source) : $t.animation)}</span
            >
          </button>
        {/each}
      </div>
    {:else}
      <p class="type-caption hint-xs">{$t.animNone}</p>
    {/if}
  </PanelSection>

  {#if $current && anim}
    <PanelSection title={$t.animTimeline}>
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
    </PanelSection>
    <PanelSection title={$t.animSettings}>
      <fieldset class="fields" disabled={Boolean($current.locked)}>
        {#if $current.locked}
          <p class="type-caption hint-xs">{$t.locked}</p>
        {/if}
        <Animation layer={$current} />
      </fieldset>
    </PanelSection>
  {/if}
</div>

<style>
  .panel {
    --control-height: 1.875rem;

    display: flex;
    flex-direction: column;
  }
  .fields {
    display: contents;
    border: none;
    margin: 0;
    padding: 0;
  }
  .row {
    display: flex;
    gap: 0.5rem;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.375rem 0.5rem;
    border: 0;
    border-radius: var(--border-radius);
    background: oklch(from var(--color-text) l c h / 7%);
    color: var(--color-text);
    text-align: start;
    cursor: pointer;

    &.on {
      outline: 2px solid var(--color-text);
    }
  }
</style>
