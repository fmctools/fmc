<script lang="ts">
  import { Icon } from "$lib/shared/components/icon";
  import type { ImageId } from "../../core/document/doc";
  import { editorModel } from "../../model";
  import { thumbURL } from "./patch";
  import { t } from "../../i18n-inspector";

  interface Props {
    id: ImageId;
    /** Longest side, in rem — the frame list wants small, a slot's metric row wants bigger. */
    size?: number;
  }

  const { id, size = 3.5 }: Props = $props();
  const { $doc: doc, $cache: cache, replaceImageRequested, clearImageRequested } = editorModel;

  const asset = $derived($doc?.images.get(id));
  const bitmap = $derived($cache.get(id)?.bitmap);

  // the decoded bitmap drawn at thumbnail size: no full-size canvas and no PNG encode per frame,
  // which is what made a 159-frame widget (Briqbot) stall the inspector
  function draw(c: HTMLCanvasElement) {
    const w = asset?.w || 1,
      h = asset?.h || 1;
    const k = Math.min(1, (size * 16 * devicePixelRatio) / Math.max(w, h));

    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.style.width = `${c.width / devicePixelRatio / 16}rem`;
    if (bitmap) c.getContext("2d")?.drawImage(bitmap, 0, 0, c.width, c.height);
  }

  function download() {
    const a = document.createElement("a");

    a.href = thumbURL($doc?.images, $cache, id);
    a.download = `${id}.png`;
    a.click();
  }
</script>

<div class="thumb-wrap">
  <label
    title={$t.replaceTitle(`${id} · ${asset?.w}×${asset?.h} · cf${asset?.cf}`)}
    class="thumb"
    style="--max: {size}rem"
  >
    <canvas {@attach draw} aria-label={id}></canvas>
    <input
      type="file"
      accept="image/*"
      hidden
      onchange={(e) => {
        const file = e.currentTarget.files?.[0];

        if (file) replaceImageRequested({ id, file });
      }}
    />
  </label>
  <button title={$t.downloadPng} onclick={download} class="dl-btn">
    <Icon name="download" size={14} />
  </button>
  <!-- a transparent frame in a value-indexed set = the widget blinks off on that value -->
  <button title={$t.clearFrame} onclick={() => clearImageRequested({ id })} class="dl-btn clear">
    <Icon name="ink_eraser" size={14} />
  </button>
</div>

<style>
  .thumb-wrap {
    position: relative;
    flex-shrink: 0;
  }
  .thumb {
    display: block;
    cursor: pointer;
    border-radius: 0.375rem;
    overflow: hidden;
    /* chequerboard, so a transparent icon doesn't read as a missing one */
    background: repeating-conic-gradient(
        oklch(from var(--color-text) l c h / 15%) 0 25%,
        oklch(from var(--color-text) l c h / 8%) 0 50%
      )
      0 0 / 0.75rem 0.75rem;

    canvas {
      display: block;
      max-width: var(--max);
      max-height: var(--max);
    }
  }
  .dl-btn {
    position: absolute;
    top: 0.125rem;
    inset-inline-end: 0.125rem;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.125rem;
    border: none;
    border-radius: 0.25rem;
    background: oklch(from var(--color-background) l c h / 80%);
    color: var(--color-text);
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s ease;
  }
  .dl-btn.clear {
    top: auto;
    bottom: 0.125rem;
  }
  .dl-btn:focus-visible {
    opacity: 1;
  }
  @media (hover: hover) {
    .thumb-wrap:hover .dl-btn {
      opacity: 1;
    }
  }
</style>
