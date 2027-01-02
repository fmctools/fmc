<script lang="ts">
  // A fork offered to the original's author, on the fork's own page — so the author looks at it
  // the way they'd look at any face: ticking, always-on, or put on their watch. The author gets
  // the question; the maker gets how it's going, and the way out of waiting.
  import type { RecordModel } from "pocketbase";
  import { fileUrl } from "$lib/shared/api";
  import { Button } from "$lib/shared/components/button";
  import { Icon } from "$lib/shared/components/icon";
  import { marketModel } from "../../model";
  import { forkCredit } from "../../lib/forks";
  import { t } from "../../i18n";

  interface Props {
    wf: RecordModel;
    /** the signed-in user is the author it was sent to */
    reviewing: boolean;
  }
  const { wf, reviewing }: Props = $props();

  const {
    $answering: answering,
    $publishToggling: publishing,
    suggestionAnswered,
    publishToggleRequested,
  } = marketModel;

  // missing once the original is deleted or unpublished
  const original = $derived(wf.expand?.forked_from as RecordModel | undefined);
  const face = $derived(original?.name || $t.watchface);
  const author = $derived(forkCredit(wf)?.author || $t.unknown);
  const maker = $derived(wf.expand?.owner?.name || $t.unknown);
  const status = $derived(
    wf.suggestion === "pending" && !wf.forked_from ? "gone" : (wf.suggestion as string),
  );

  function accept() {
    if (confirm($t.confirmAccept(face))) suggestionAnswered({ wf, answer: "accept" });
  }
</script>

<section class="panel">
  <h2 class="type-subtitle">
    {#if reviewing}{$t.suggestionTitle(maker, face)}
    {:else if status === "pending"}{$t.waitingFor(author)}
    {:else if status === "accepted"}{$t.acceptedBy(author)}
    {:else if status === "declined"}{$t.declinedBy(author)}
    {:else}{$t.originalGone}{/if}
  </h2>
  <!-- once accepted the two are the same face -->
  {#if original && status !== "accepted"}
    <div class="versions">
      <figure>
        <img src={fileUrl(original, "preview")} alt={original.name} />
        <figcaption class="type-label">{$t.versionNow}</figcaption>
      </figure>
      <Icon name="arrow_forward" size={22} />
      <figure>
        <img src={fileUrl(wf, "preview")} alt={wf.name} />
        <figcaption class="type-label">{$t.versionNew}</figcaption>
      </figure>
    </div>
  {/if}

  <div class="text">
    {#if wf.fork_note}<blockquote>{wf.fork_note}</blockquote>{/if}
    <p class="type-caption">
      {#if reviewing}{$t.reviewLead(maker)}
      {:else if status === "pending"}{$t.waitingLead}
      {:else if status === "accepted"}{$t.acceptedLead(face)}
      {:else}{$t.stillYours(author)}{/if}
    </p>
  </div>

  <div class="actions">
    {#if reviewing}
      <Button disabled={$answering} onClick={accept}>
        <Icon name="check" size={20} />
        {$t.accept}
      </Button>
      <Button
        kind="secondary"
        disabled={$answering}
        onClick={() => suggestionAnswered({ wf, answer: "decline" })}
      >
        {$t.decline}
      </Button>
    {:else if status === "accepted"}
      {#if original}
        <Button kind="secondary" href="/market/{original.id}">{$t.open(face)}</Button>
      {/if}
    {:else}
      <Button kind="secondary" disabled={$publishing} onClick={() => publishToggleRequested(wf)}>
        {$t.publishAsOwn}
      </Button>
    {/if}
  </div>
  {#if reviewing && original}
    <!-- accepting overwrites the only copy the store has -->
    <a class="backup type-caption" href={fileUrl(original, "bin")} download="{face}.bin">
      {$t.keepCurrent}
    </a>
  {/if}
</section>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1rem;
    border-radius: var(--border-radius-tile);
    background: oklch(from var(--color-text) l c h / 7%);
  }
  .versions {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    color: oklch(from var(--color-text) l c h / 55%);
  }
  figure {
    display: flex;
    flex: 0 1 8rem;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    margin: 0;

    img {
      width: 100%;
      aspect-ratio: 1;
      object-fit: cover;
      border-radius: 50%;
      background: oklch(0 0 0);
    }
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    overflow-wrap: anywhere;
  }
  h2 {
    overflow-wrap: anywhere;
  }
  h2,
  p,
  blockquote {
    margin: 0;
  }
  p {
    color: oklch(from var(--color-text) l c h / 55%);
  }
  blockquote {
    padding-inline-start: 0.75rem;
    border-inline-start: 2px solid var(--color-accent);
    white-space: pre-line;
  }
  .actions {
    display: flex;
    gap: 0.5rem;

    > :global(*) {
      flex: 1;
      min-width: 0;
    }
  }
  .backup {
    align-self: center;
    color: oklch(from var(--color-text) l c h / 55%);
  }
</style>
