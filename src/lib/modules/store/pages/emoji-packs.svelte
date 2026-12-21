<script lang="ts">
  // The Emoji shelf: fonts that replace the watch's notification emoji (cmf-watch-sdk
  // docs/emoji.md). A Watch Pro 2 with the App Loader stub takes one over Bluetooth.
  import { Text } from "$lib/shared/components/text";
  import { Badge } from "$lib/shared/components/badge";
  import { Icon } from "$lib/shared/components/icon";
  import { Page } from "$lib/shared/components/page";
  import { Skeleton } from "$lib/shared/components/skeleton";
  import { StoreTabs } from "$lib/shared/components/store-tabs";
  import { bytes } from "$lib/shared/lib/format";
  import { storeModel } from "../model";
  import { t } from "../i18n";

  const {
    $emojiPacks: packs,
    $emojiPacksLoading: loading,
    $storeErr: storeErr,
    emojiPacksRequested,
  } = storeModel;

  emojiPacksRequested();
</script>

<svelte:head><title>{$t.emojiTitle}</title></svelte:head>

<Page>
  {#snippet header()}
    <div class="bar"><StoreTabs /></div>
  {/snippet}

  <div class="shelf">
    <div class="note">
      <Icon name="emoji_emotions" size={24} />
      <span class="text">
        <span class="type-subtitle">{$t.emojiNoteTitle}</span>
        <span class="desc type-small">{$t.emojiNoteDesc}</span>
      </span>
    </div>

    {#if $storeErr}<Text as="p" variant="caption" tone="error">{$storeErr}</Text>{/if}

    <ul class="grid">
      {#if $loading && !$packs.length}
        {#each Array(2) as _, i (i)}
          <li class="card skeleton">
            <Skeleton width="50%" height="1.25rem" />
            <Skeleton width="85%" height="0.875rem" />
          </li>
        {/each}
      {:else}
        {#each $packs as pack (pack.id)}
          <li>
            <a class="card" href="/emoji/{pack.id}">
              <div class="cover"><Icon name="emoji_emotions" size={48} /></div>
              <div class="body">
                <div class="title-row">
                  <h2 class="type-heading">{pack.name}</h2>
                  {#if pack.version}<span class="version type-caption type-mono"
                      >{pack.version}</span
                    >{/if}
                </div>
                {#if pack.summary}<p class="desc type-small">{pack.summary}</p>{/if}
                <div class="badges">
                  {#if !pack.published}<Badge warn>{$t.draft}</Badge>{/if}
                  <Badge quiet>{$t.emojiCount}: {pack.glyphs}</Badge>
                  <Badge quiet>{bytes(pack.size)}</Badge>
                </div>
              </div>
            </a>
          </li>
        {:else}
          <li class="empty">{$t.noEmoji}</li>
        {/each}
      {/if}
    </ul>
  </div>
</Page>

<style>
  /* the same box the other shelves give their tabs, so switching sections doesn't move them */
  .bar {
    padding: 0.75rem 1rem;
  }
  .shelf {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1rem;
  }
  .note {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    padding: 0.875rem;
    border-radius: var(--border-radius);
    background: oklch(from var(--color-text) l c h / 7%);

    > :global(.icon) {
      flex: none;
    }
  }
  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }
  .desc {
    margin: 0;
    color: oklch(from var(--color-text) l c h / 60%);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .card {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    border-radius: var(--border-radius-tile);
    background: oklch(from var(--color-text) l c h / 7%);
    color: inherit;
    text-decoration: none;
  }
  a.card {
    transition:
      background-color 0.15s ease,
      transform var(--spring-transition);

    @media (hover: hover) {
      &:hover {
        background: oklch(from var(--color-text) l c h / 9%);
      }
    }
    &:active {
      transform: scale(0.98);
    }
    &:focus-visible {
      outline: 2px solid var(--color-accent);
    }
  }
  /* no picture: the glyph on a dot grid, like a firmware card without a cover */
  .cover {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 6.5rem;
    background:
      radial-gradient(circle, oklch(from var(--color-text) l c h / 22%) 1px, transparent 1.5px) 0
        0 / 0.625rem 0.625rem,
      oklch(from var(--color-text) l c h / 4%);
  }
  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.375rem;
    padding: 0.875rem;
  }
  .title-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
  }
  h2 {
    margin: 0;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .version {
    flex: none;
    color: oklch(from var(--color-text) l c h / 55%);
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: auto;
    padding-top: 0.5rem;
  }
  .skeleton {
    gap: 0.5rem;
    padding: 0.875rem;
  }
  .empty {
    grid-column: 1 / -1;
    padding: 4rem 0;
    text-align: center;
    color: oklch(from var(--color-text) l c h / 55%);
  }
  @media (max-width: 767px) {
    .bar {
      padding: 0.5rem 0.75rem;
    }
    .shelf {
      gap: 0.75rem;
      padding: 0.75rem;
    }
    .grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
    }
  }
</style>
