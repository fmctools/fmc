<script lang="ts">
  // Over the shelf: somebody made a new version of one of your faces and is waiting for a word.
  // One at a time, the longest-waiting first — answering it brings up the next.
  import { fileUrl } from "$lib/shared/api";
  import { Icon } from "$lib/shared/components/icon";
  import { marketModel } from "../../model";
  import { t } from "../../i18n";

  const { $suggestions: suggestions } = marketModel;
  const first = $derived($suggestions[0]);
</script>

{#if first}
  <a class="inbox" href="/market/{first.id}">
    <img src={fileUrl(first, "preview")} alt="" />
    <span class="text">
      <strong>
        {$t.suggestionTitle(
          first.expand?.owner?.name || $t.unknown,
          first.expand?.forked_from?.name || $t.watchface,
        )}
      </strong>
      <span class="type-caption">
        {$suggestions.length > 1 ? $t.suggestionsMore($suggestions.length - 1) : first.fork_note}
      </span>
    </span>
    <span class="dot"></span>
    <Icon name="chevron_right" size={22} />
  </a>
{/if}

<style>
  .inbox {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    /* the shelf's own gutter: watchface-list pads by 1rem, 0.75rem on a phone */
    margin: 1rem 1rem 0;
    padding: 0.5rem 0.75rem;
    border-radius: var(--border-radius-tile);
    color: var(--color-text);
    background: oklch(from var(--color-text) l c h / 7%);
    text-decoration: none;
    transition: background-color 0.15s ease;

    @media (hover: hover) {
      &:hover {
        background: oklch(from var(--color-text) l c h / 10%);
      }
    }
    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    @media (max-width: 767px) {
      margin: 0.75rem 0.75rem 0;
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
    flex: 1;
    flex-direction: column;
    min-width: 0;

    span {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      color: oklch(from var(--color-text) l c h / 60%);
    }
  }
  .dot {
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--color-accent);
  }
</style>
