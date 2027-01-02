<script lang="ts">
  import { editorModel } from "../model";
  import { t } from "../i18n";
  import { crownIndex, stepsToFrame } from "../core/document/crown";
  const { $sim: sim, crownTurned: turn } = editorModel;
  let { count, overlay = false }: { count: number; overlay?: boolean } = $props();
  const frame = $derived(crownIndex($sim.crown, count));
  const seek = (index: number) => turn(stepsToFrame($sim.crown, count, index));
  let lastY = 0;
  let wheelDelta = 0;

  function wheel(e: WheelEvent) {
    if (e.ctrlKey || !e.deltaY) return;
    e.preventDefault();
    wheelDelta += e.deltaMode ? Math.sign(e.deltaY) * 40 : e.deltaY;
    if (Math.abs(wheelDelta) >= 40) {
      turn(-Math.sign(wheelDelta));
      wheelDelta = 0;
    }
  }
  function drag(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const steps = Math.trunc((lastY - e.clientY) / 6);

    if (steps) {
      lastY -= steps * 6;
      turn(steps);
    }
  }
  function key(e: KeyboardEvent) {
    switch (e.key) {
      case "ArrowRight":
      case "ArrowUp":
        turn(1);
        break;
      case "ArrowLeft":
      case "ArrowDown":
        turn(-1);
        break;
      case "Home":
        seek(0);
        break;
      case "End":
        seek(count - 1);
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  }
</script>

{#if overlay}
  <div
    class="crown"
    role="slider"
    tabindex="0"
    aria-label={$t.crown}
    aria-orientation="vertical"
    aria-valuemin={1}
    aria-valuemax={count}
    aria-valuenow={frame + 1}
    title={$t.crownHint}
    onpointerdown={(e) => {
      if (e.isPrimary && e.button === 0) {
        lastY = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }}
    onpointermove={drag}
    onkeydown={key}
    onwheel={wheel}
  >
    {#if $sim.showCrownIndicator}
      <svg aria-hidden="true" viewBox="-50 -50 100 100">
        <circle r="37" fill="none" stroke="#ffffffb0" stroke-width="5" />
        <circle r="37" fill="none" stroke="#0a0a0a" stroke-width="2.5" />
        <circle
          cy="-37"
          r="7"
          transform={"rotate(" + $sim.crown.turns * 15 + ")"}
          fill="var(--color-accent)"
          stroke="white"
          stroke-width="2.5"
        />
      </svg>
    {/if}
  </div>
{:else}
  <label class="type-caption">
    <span>{frame + 1} / {count}</span>
    <input
      type="range"
      min="0"
      max={count - 1}
      value={frame}
      aria-label={$t.crown}
      aria-valuetext={String(frame + 1)}
      oninput={(e) => seek(e.currentTarget.valueAsNumber)}
      onwheel={wheel}
      onkeydown={key}
    />
  </label>
  <p class="type-caption hint-xs">{$t.crownHint}</p>
{/if}

<style>
  .crown {
    position: absolute;
    left: 96%;
    top: 23%;
    transform: translate(-50%, -50%);
    width: max(11%, 2.75rem);
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    cursor: ns-resize;
    touch-action: none;
    user-select: none;
    border-radius: 50%;
  }
  .crown svg {
    width: 100%;
    pointer-events: none;
  }
  .crown:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  label {
    display: grid;
    gap: 0.5rem;
  }
  input {
    width: 100%;
    accent-color: var(--color-text);
  }
</style>
