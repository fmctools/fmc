<script lang="ts">
  import { fileUrl } from "$lib/shared/api";
  import { Button } from "$lib/shared/components/button";
  import { Dialog } from "$lib/shared/components/dialog";
  import { SearchInput } from "$lib/shared/components/search-input";
  import { Text } from "$lib/shared/components/text";
  import { day } from "$lib/shared/lib/format";
  import { creditFrom } from "../../lib/forks";
  import { linkModel, marketModel } from "../../model";
  import { t } from "../../i18n";

  const {
    $linking: linking,
    $linkQuery: query,
    $linkMatches: matches,
    $linkPick: pick,
    $linkErr: err,
    $linkPending: pending,
    linkClosed,
    linkQuerySet,
    linkPicked,
    linkSubmitted,
  } = linkModel;
  const { $marketLoading: loading } = marketModel;

  // a fork picked as the original stands for its own original, as the server does it
  const credit = $derived($pick && creditFrom($pick));
</script>

<Dialog open={Boolean($linking)} title={$t.linkToOriginal} onClose={() => linkClosed()}>
  <div class="body">
    <p class="lead type-caption">{$t.linkLead}</p>
    <SearchInput bind:value={() => $query, (q) => linkQuerySet(q)} placeholder={$t.linkSearch} />
    <ul>
      {#each $matches as wf (wf.id)}
        <li>
          <button
            type="button"
            class:on={$pick?.id === wf.id}
            aria-pressed={$pick?.id === wf.id}
            onclick={() => linkPicked(wf)}
          >
            <img src={fileUrl(wf, "preview")} alt="" loading="lazy" />
            <span class="text">
              <span class="name">{wf.name}</span>
              <span class="type-caption">
                {wf.expand?.owner?.name || $t.unknown} · {day(wf.created)}
              </span>
            </span>
          </button>
        </li>
      {:else}
        <li class="empty type-caption">{$loading ? $t.linkLoading : $t.nothingHere}</li>
      {/each}
    </ul>
    <div aria-live="polite">
      {#if $err}
        <Text variant="caption" tone="error">{$err}</Text>
      {:else if credit && $linking}
        <p class="type-caption">
          {$linking.name} → {$t.forkOf(credit.face?.name, credit.author || $t.unknown)}
        </p>
      {/if}
    </div>
  </div>
  {#snippet actions()}
    <Button kind="secondary" onClick={() => linkClosed()}>{$t.cancel}</Button>
    <Button disabled={!$pick || $pending} onClick={() => linkSubmitted()}>{$t.link}</Button>
  {/snippet}
</Dialog>

<style>
  .body {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .lead,
  .empty {
    color: oklch(from var(--color-text) l c h / 55%);
  }
  /* a fixed height, so the dialog doesn't jump while the search narrows the list */
  ul {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    height: 16rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }
  .empty {
    margin: auto;
  }
  button {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    padding: 0.5rem;
    border: none;
    border-radius: var(--border-radius);
    font: inherit;
    text-align: start;
    color: var(--color-text);
    background: none;
    cursor: pointer;

    @media (hover: hover) {
      &:hover {
        background: oklch(from var(--color-text) l c h / 7%);
      }
    }
    &.on {
      background: oklch(from var(--color-text) l c h / 14%);
    }
    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: -2px;
    }
  }
  img {
    flex: none;
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
    object-fit: cover;
    background: oklch(0 0 0);
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;

    span {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .type-caption {
      color: oklch(from var(--color-text) l c h / 55%);
    }
  }
</style>
