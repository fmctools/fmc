<script lang="ts">
  import { Select } from "$lib/shared/components/select";
  import { Slider } from "$lib/shared/components/slider";
  import { Button } from "$lib/shared/components/button";
  import { Icon } from "$lib/shared/components/icon";
  import { framesOf, type ImageId, type Layer } from "../../core/document/doc";
  import { frameLabelsOf } from "../../core/document/sources";
  import { crownFrames, procOf } from "../../core/document/proc";
  import { editorModel } from "../../model";
  import { t, sourcePick } from "../../i18n-inspector";
  import { set } from "./patch";
  import FrameThumb from "./frame-thumb.svelte";
  import DragGrip from "../DragGrip.svelte";

  const { layer }: { layer: Layer } = $props();
  const {
    $doc: doc,
    $cache: cache,
    replaceImageRequested,
    frameMoved,
    glyphDialogOpened,
    ringImageAdded,
    $progressLine: progressLine,
    progressLineColored,
    framesReplaceRequested,
  } = editorModel;

  // native HTML5 drag & drop over the frame list, same shape as TreePanel's layer reorder; the
  // grip drives the same drag by touch, and the row isn't natively draggable while it's held
  let dragIdx = $state<number | null>(null);
  let ringFile = $state<HTMLInputElement | null>(null);
  let setFiles = $state<HTMLInputElement | null>(null);
  /** The frame a long set shows (see LIST_MAX). */
  let shown = $state(0);
  // past this a set is scrubbed rather than listed: a weekday or a digit set stays a list to
  // reorder, Briqbot's 159 clip frames or a 101-step progress line don't
  const LIST_MAX = 24;
  let setFolder = $state<HTMLInputElement | null>(null);

  function onSet(e: Event & { currentTarget: HTMLInputElement }) {
    const files = [...(e.currentTarget.files ?? [])];

    e.currentTarget.value = ""; // the same pick again must fire again
    if (files.length) framesReplaceRequested({ id: layer.id, files });
  }
  let dropIdx = $state<number | null>(null);
  let gripping = $state(false);

  function onGripEnd(ok: boolean) {
    if (ok && dragIdx !== null && dropIdx !== null)
      frameMoved({ id: layer.id, from: dragIdx, to: dropIdx });
    dragIdx = dropIdx = null;
    gripping = false;
  }

  // a fresh layer object arrives on every edit, so plain deriveds are enough here
  const images = $derived(framesOf(layer));
  const proc = $derived(procOf(layer));
  const frameLabels = $derived(frameLabelsOf(layer));
  // the 0x5f body is already decoded on a SlotLayer — no hex to pick apart
  const slotInfo = $derived(
    layer.kind === "slot" ? { activeIdx: layer.active, ids: layer.metrics } : null,
  );
  const slotOptions = $derived(
    slotInfo?.ids.map((id, i) => ({
      value: String(i),
      label: sourcePick($t, id),
    })) ?? [],
  );

  const setSlotActive = (active: number) => set(layer.id, { active } as Partial<Layer>);
</script>

{#if slotInfo}
  <div class="group">
    <span class="type-label muted-label">{$t.shownMetric}</span>
    <Select
      value={String(slotInfo.activeIdx)}
      options={slotOptions}
      onChange={(v) => setSlotActive(+v)}
    />
  </div>
{/if}
{#if images?.length && slotInfo}
  <!-- 0x85 images aren't a value-indexed set: [0] is the on-watch "tap to configure"
       placeholder, [1..count] are the companion-app picker icons, one per metric of
       the 0x5f list — see drawSlotPlaceholder in lib/render.ts -->
  <div class="group">
    <span class="type-label muted-label">{$t.placeholder}</span>
    <div class="images">{@render thumb(images[0])}</div>
    <p class="type-caption hint-xs">{$t.placeholderHint}</p>
  </div>
{:else if images && images.length > 1}
  <!-- A multi-frame widget is indexed BY VALUE (images[value % count]), so the order is
       data, not decoration — a set imported in the wrong order shows the wrong day/month
       on the watch. Listed with its index (and, where the format fixes them, the value
       each slot must hold) and reorderable by drag. -->
  <div class="group">
    <span class="type-label muted-label"
      >{proc || crownFrames(layer) ? $t.framesBySlot : $t.framesByValue}</span
    >
    <!-- a set is made in one go, not frame by frame: files, a folder or a zip, in name order -->
    <input
      bind:this={setFiles}
      type="file"
      accept="image/*,.zip"
      multiple
      hidden
      onchange={onSet}
    />
    <input bind:this={setFolder} type="file" webkitdirectory hidden onchange={onSet} />
    <div class="row">
      <Button size="small" kind="secondary" onClick={() => setFiles?.click()}>
        <Icon name="photo_library" size={18} />
        {$t.replaceAllFrames}
      </Button>
      <span class="tool-slot" title={$t.fromFolder}>
        <Button size="small" kind="secondary" onClick={() => setFolder?.click()}>
          <Icon name="folder_open" size={18} />
        </Button>
      </span>
    </div>
    <p class="type-caption hint-xs">{$t.replaceAllHint}</p>
    {#if images.length > LIST_MAX}
      <!-- a clip's 159 frames are a set, not a list to read: one frame at a time, picked on a
           slider, so the inspector holds one thumbnail whatever the count -->
      {@const at = Math.min(shown, images.length - 1)}
      <div class="row scrub">
        <Slider min={0} max={images.length - 1} value={at} onInput={(v) => (shown = v)} />
        <span class="frame-idx type-caption type-mono">{at}/{images.length - 1}</span>
      </div>
      <div class="row">
        {#key images[at]}<FrameThumb id={images[at]} size={6} />{/key}
        {#if frameLabels?.[at]}<span class="thumb-cap type-caption">{frameLabels[at]}</span>{/if}
      </div>
    {:else}
      <div class="frames">
        {#each images as ri, i}
          <div
            class="frame-row"
            class:dragging={dragIdx === i}
            data-idx={i}
            draggable={!gripping}
            role="listitem"
            ondragstart={(e) => {
              dragIdx = i;
              e.dataTransfer?.setData("text/plain", ""); // Firefox needs a payload to start a drag
            }}
            ondragover={(e) => {
              if (dragIdx !== null && dragIdx !== i) {
                e.preventDefault();
                dropIdx = i;
              }
            }}
            ondrop={(e) => {
              e.preventDefault();
              if (dragIdx !== null && dropIdx === i)
                frameMoved({ id: layer.id, from: dragIdx, to: i });
              dragIdx = dropIdx = null;
            }}
            ondragend={() => (dragIdx = dropIdx = null)}
          >
            <DragGrip
              rows=".frame-row"
              size={14}
              always
              onStart={() => {
                dragIdx = i;
                gripping = true;
              }}
              onMove={(row) => {
                const at = row ? Number(row.dataset.idx) : null;

                dropIdx = at === dragIdx ? null : at;
              }}
              onEnd={onGripEnd}
            />
            <span class="frame-idx type-caption type-mono">{i}</span>
            <!-- small: a set runs to dozens of frames, and the list is read for its order -->
            <FrameThumb id={ri} size={2.25} />
            {#if frameLabels}<span class="thumb-cap type-caption">{frameLabels[i] ?? ""}</span>{/if}
            {#if dropIdx === i}
              <!-- own element, not a row border: the line marks the gap the frame lands in -->
              <span class="drop-line" class:below={i > (dragIdx ?? -1)}></span>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
{:else if images.length}
  <div class="images">
    {#each images as ri}{@render thumb(ri)}{/each}
  </div>
{/if}

<!-- A ring is the one widget that draws with no art at all (the stroked 0x5a fallback), so it is
     also the one that has nothing to click to give it some. Once it has a bitmap it clips to the
     filled sector like any 0x5b ring, and the thumbnail above takes over. -->
{#if layer.kind === "ring" && !images.length}
  <div class="group">
    <span class="type-label muted-label">{$t.ringArt}</span>
    <!-- hidden input + a real Button, same as the tree panel's own add-image control -->
    <input
      bind:this={ringFile}
      type="file"
      accept="image/*"
      hidden
      onchange={(e) => {
        const file = e.currentTarget.files?.[0];

        if (file) ringImageAdded({ id: layer.id, file });
      }}
    />
    <Button size="small" kind="secondary" onClick={() => ringFile?.click()}>
      <Icon name="add_photo_alternate" size={18} />
      {$t.useRingBitmap}
    </Button>
    <p class="type-caption hint-xs">{$t.ringArtHint}</p>
  </div>
{/if}

{#if $progressLine?.id === layer.id}
  <div class="group">
    <span class="type-label muted-label">{$t.progressColor}</span>
    <!-- onchange, not oninput: every pick redraws all 101 frames and is one undo step -->
    <input
      class="swatch"
      type="color"
      value={$progressLine.color}
      aria-label={$t.progressColor}
      onchange={(e) => progressLineColored({ id: layer.id, color: e.currentTarget.value })}
    />
  </div>
{/if}

{#if !proc && (layer.kind === "number" || layer.kind === "image" || frameLabels)}
  <div class="row">
    <Button size="small" kind="secondary" onClick={() => glyphDialogOpened(layer.id)}>
      <Icon name="text_fields" size={18} />
      {$t.regenFromFont}
    </Button>
  </div>
{/if}

{#snippet thumb(id: ImageId)}
  <FrameThumb {id} />
{/snippet}

<style>
  .frames {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }
  .frame-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    border-radius: var(--border-radius);
    padding: 0.125rem 0.25rem;
    cursor: grab;

    @media (hover: hover) {
      &:hover {
        background: oklch(from var(--color-text) l c h / 6%);
      }
    }
    &.dragging {
      opacity: 0.4;
    }
  }
  /* sits in the 2px gap between rows, so no row is resized or outlined while dragging */
  .drop-line {
    position: absolute;
    inset-inline: 0;
    top: -2px;
    height: 0.125rem;
    border-radius: 1px;
    background: var(--color-accent);

    &.below {
      top: auto;
      bottom: -2px;
    }
  }
  .scrub > :global(:first-child) {
    flex: 1;
  }
  .scrub .frame-idx {
    width: auto;
  }
  .frame-idx {
    width: 1rem;
    flex-shrink: 0;
    color: oklch(from var(--color-text) l c h / 55%);
  }
  .images {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .swatch {
    display: block;
    width: 1.875rem;
    height: 1.875rem;
    padding: 0;
    border: 1px solid oklch(from var(--color-text) l c h / 12%);
    border-radius: var(--border-radius);
    background: transparent;
    cursor: pointer;
  }
  .thumb-cap {
    text-align: center;
    color: oklch(from var(--color-text) l c h / 55%);
  }
</style>
