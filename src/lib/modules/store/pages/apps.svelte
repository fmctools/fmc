<script lang="ts">
  // The Apps shelf: installable .wp2app packages, filtered by catalog device.
  import { tick } from "svelte";
  import { fade } from "svelte/transition";
  import { SearchInput } from "$lib/shared/components/search-input";
  import { Menu, MenuItem } from "$lib/shared/components/menu";
  import { DEVICES } from "$lib/modules/market/lib/devices";
  import { t as filtersText } from "$lib/modules/market/i18n";
  import type { AppSort } from "../model/apps-view.model";
  import {
    APP_CATEGORIES,
    APP_COMPANIONS,
    resolveCatalog,
    type AppCategory,
    type AppCompanion,
  } from "../lib/app-catalog";
  import { Text } from "$lib/shared/components/text";
  import { Badge } from "$lib/shared/components/badge";
  import { Icon } from "$lib/shared/components/icon";
  import { Page } from "$lib/shared/components/page";
  import { Skeleton } from "$lib/shared/components/skeleton";
  import { StoreTabs } from "$lib/shared/components/store-tabs";
  import { fileUrl } from "$lib/shared/api";
  import { compact } from "$lib/shared/lib/format";
  import { MAKE_AN_APP } from "../lib/links";
  import { FIGOS_DEVICE } from "$lib/modules/device/lib/figos";
  import { storeModel } from "../model";
  import { t } from "../i18n";

  const {
    $apps: apps,
    $appsView: appsView,
    $shownApps: shown,
    appsViewPatched,
    $appsLoading: loading,
    $storeErr: storeErr,
    $appsOnWatch: onWatch,
    $watchShelf: watchShelf,
    appsRequested,
  } = storeModel;

  appsRequested();
  const filters = $derived([
    {
      id: "device",
      name: $filtersText.device,
      value: $appsView.device,
      options: [
        { value: "", label: $filtersText.allDevices },
        ...DEVICES.filter((d) => d.value === "watch_pro_2" || d.value === "watch_3_pro"),
      ],
      pick: (device: string) => appsViewPatched({ device }),
    },
    {
      id: "os",
      name: $filtersText.os,
      value: $appsView.os,
      // a Watch Pro 2 running the figOS firmware: its own apps, and no others
      options: [
        { value: "", label: $filtersText.stockOs },
        { value: FIGOS_DEVICE, label: "figOS" },
      ],
      pick: (os: string) => appsViewPatched({ os }),
    },
    {
      id: "category",
      name: $t.category,
      value: $appsView.category,
      options: [
        { value: "", label: $t.allCategories },
        ...APP_CATEGORIES.map((category) => ({ value: category, label: $t.categories[category] })),
      ],
      pick: (category: string) => appsViewPatched({ category: category as AppCategory | "" }),
    },
    {
      id: "companion",
      name: $t.companion,
      value: $appsView.companion,
      options: [
        { value: "", label: $t.anyCompanion },
        ...APP_COMPANIONS.map((companion) => ({
          value: companion,
          label: $t.companions[companion],
        })),
      ],
      pick: (companion: string) => appsViewPatched({ companion: companion as AppCompanion | "" }),
    },
    {
      id: "sort",
      name: $filtersText.sort,
      value: $appsView.sort,
      options: [
        { value: "new", label: $filtersText.newest },
        { value: "downloads", label: $filtersText.mostDownloaded },
        { value: "name", label: $t.nameAZ },
      ],
      pick: (sort: string) => appsViewPatched({ sort: sort as AppSort }),
    },
  ]);
  let pane = $state<string | null>(null);
  const current = $derived(filters.find((filter) => filter.id === pane));
  const filtered = $derived(
    $appsView.device !== "" ||
      $appsView.os !== "" ||
      $appsView.category !== "" ||
      $appsView.companion !== "" ||
      $appsView.sort !== "new",
  );
  const narrowed = $derived(
    Boolean($appsView.query.trim()) ||
      $appsView.device !== "" ||
      $appsView.os !== "" ||
      $appsView.category !== "" ||
      $appsView.companion !== "",
  );
  let scroller = $state<HTMLElement | null>(null);
  let restoring = true;

  $effect(() => {
    if ($loading || !scroller || !restoring) return;
    let cancelled = false;
    const scrollTop = $appsView.scrollTop;

    tick().then(() => {
      if (cancelled || !scroller) return;
      scroller.scrollTop = scrollTop;
      restoring = false;
    });
    return () => {
      cancelled = true;
    };
  });
  $effect(() => {
    if (scroller && $appsView.scrollTop === 0) scroller.scrollTop = 0;
  });
</script>

<svelte:head><title>{$t.appsTitle}</title></svelte:head>

<Page
  bind:scroller
  onscroll={() => {
    if (!restoring && scroller) appsViewPatched({ scrollTop: scroller.scrollTop });
  }}
>
  {#snippet header()}
    <div class="toolbar">
      <StoreTabs />
      <div class="find">
        <SearchInput
          label={$t.searchApps}
          bind:value={() => $appsView.query, (query) => appsViewPatched({ query })}
        />
        <Menu align="end">
          {#snippet trigger({ open, toggle })}
            <button
              type="button"
              class="filter"
              class:open
              title={$filtersText.filters}
              aria-label={$filtersText.filters}
              onclick={() => {
                pane = null;
                toggle();
              }}
            >
              <Icon name="tune" size={22} />
              {#if filtered}<span class="dot"></span>{/if}
            </button>
          {/snippet}
          {#key pane}
            <div class="pane" in:fade={{ duration: 180 }}>
              {#if current}
                <MenuItem stay onClick={() => (pane = null)}>
                  <Icon name="arrow_back" size={20} /><span class="type-label">{current.name}</span>
                </MenuItem>
                {#each current.options as opt (opt.value)}
                  <MenuItem
                    checked={opt.value === current.value}
                    onClick={() => current.pick(opt.value)}>{opt.label}</MenuItem
                  >
                {/each}
              {:else}
                {#each filters as filter (filter.id)}
                  <MenuItem stay onClick={() => (pane = filter.id)}>
                    <span class="filter-name">{filter.name}</span>
                    <span class="filter-value"
                      >{filter.options.find((opt) => opt.value === filter.value)?.label}</span
                    >
                    <Icon name="chevron_right" size={20} />
                  </MenuItem>
                {/each}
              {/if}
            </div>
          {/key}
        </Menu>
      </div>
    </div>
  {/snippet}

  <div class="shelf">
    {#if $watchShelf === "figos"}
      <!-- a figOS watch is shown figOS apps only, and the firmware shelf has nothing for it -->
      <div class="loader-note">
        <Icon name="memory" size={20} class="glyph" />
        <span class="text">
          <span class="title type-button-small">{$t.figosNoteTitle}</span>
          <span class="desc type-small">{$t.figosNoteDesc}</span>
        </span>
      </div>
    {:else}
      <!-- an app does nothing on a watch without the loader, so that comes before the list -->
      <a class="loader-note" href="/firmware">
        <Icon name="memory" size={20} class="glyph" />
        <span class="text">
          <span class="title type-button-small">{$t.loaderNoteTitle}</span>
          <span class="desc type-small">{$t.loaderNoteDesc}</span>
        </span>
        <Icon name="chevron_right" size={20} class="go" />
      </a>
    {/if}

    {#if $storeErr}<Text as="p" variant="caption" tone="error">{$storeErr}</Text>{/if}

    <ul class="list">
      {#if $loading && !$apps.length}
        {#each Array(6) as _, i (i)}
          <li class="row skeleton">
            <Skeleton width="3.5rem" height="3.5rem" round />
            <div class="text">
              <Skeleton width="45%" height="1rem" />
              <Skeleton width="80%" height="0.75rem" />
            </div>
          </li>
        {/each}
      {:else}
        {#each $shown as app (app.id)}
          {@const catalog = resolveCatalog(app)}
          <li>
            <a class="row" href="/apps/{app.id}">
              {#if app.icon}
                <img class="app-icon" src={fileUrl(app, "icon")} alt="" loading="lazy" />
              {:else}
                <span class="app-icon letter type-title">{app.name.slice(0, 1).toUpperCase()}</span>
              {/if}
              <span class="text">
                <span class="title type-subtitle">{app.name}</span>
                {#if app.summary}<span class="desc type-small">{app.summary}</span>{/if}
                <span class="meta type-caption">
                  {#if app.version}<span>v{app.version}</span>{/if}
                  <Badge quiet>{$t.categories[catalog.category]}</Badge>
                  <Badge quiet>{$t.companions[catalog.companion]}</Badge>
                  {#if $onWatch[app.id] === "update"}
                    <Badge>{$t.updateBadge}</Badge>
                  {:else if $onWatch[app.id] === "installed"}
                    <Badge quiet>{$t.installed}</Badge>
                  {/if}
                  <span class="count">
                    <Icon name="download" size={14} />
                    {compact(app.downloads)}
                  </span>
                </span>
              </span>
              <Icon name="chevron_right" size={24} class="go" />
            </a>
          </li>
        {:else}
          <li class="empty">
            <p role="status">{narrowed ? $t.noMatchingApps : $t.noApps}</p>
            {#if narrowed}
              <button
                type="button"
                class="reset"
                onclick={() =>
                  appsViewPatched({ query: "", device: "", os: "", category: "", companion: "" })}
                >{$t.clearFilters}</button
              >
            {/if}
          </li>
        {/each}
        <!-- the shelf is the fmctools/apps repository: a merged PR there is an app
             here — so the way in is the shelf's own last card, an empty slot to fill -->
        <li>
          <a class="row make" href={MAKE_AN_APP} target="_blank" rel="noopener noreferrer">
            <span class="app-icon slot"><Icon name="add" size={28} /></span>
            <span class="text">
              <span class="title type-subtitle">{$t.makeApp}</span>
              <span class="desc type-small">
                {$t.makeAppDesc}
              </span>
            </span>
            <Icon name="open_in_new" size={22} class="go" />
          </a>
        </li>
      {/if}
    </ul>
  </div>
</Page>

<style>
  /* the same box the faces page gives its tabs, so switching sections doesn't move them */
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
  }
  .toolbar > :global(.tabs) {
    margin-inline-end: auto;
  }
  .find {
    display: flex;
    gap: 0.5rem;
    width: 17rem;

    > :global(.search) {
      flex: 1;
      min-width: 0;
    }
  }
  /* a square control the height of the field beside it */
  .filter {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: var(--control-height);
    height: var(--control-height);
    padding: 0;
    border: none;
    border-radius: var(--border-radius);
    color: var(--color-text);
    background: oklch(from var(--color-text) l c h / 7%);
    cursor: pointer;
    transition: background-color 0.15s ease;

    @media (hover: hover) {
      &:hover {
        background: oklch(from var(--color-text) l c h / 10%);
      }
    }
    &.open {
      background: oklch(from var(--color-text) l c h / 14%);
    }
    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
  }
  .dot {
    position: absolute;
    top: 0.5rem;
    inset-inline-end: 0.5rem;
    width: 0.375rem;
    height: 0.375rem;
    border-radius: 50%;
    background: var(--color-accent);
  }
  /* the filter menu: two rows, each opening its own list in place */
  .pane {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 15rem;
  }
  .filter-name {
    flex: 1;
  }
  .filter-value {
    color: oklch(from var(--color-text) l c h / 55%);
    white-space: nowrap;
  }

  /* A phone gets two rows: store sections, then search and filters. */
  @media (max-width: 767px) {
    .toolbar {
      --control-height: 2.75rem;
      gap: 0.5rem;
      padding: 0.5rem 0.75rem;
    }
    .toolbar > :global(.tabs) {
      flex: 1 1 100%;
    }
    .find {
      flex: 1 1 100%;
      width: auto;
    }
  }

  .reset {
    border: 0;
    border-radius: var(--border-radius);
    padding: 0.75rem 1rem;
    background: oklch(from var(--color-text) l c h / 7%);
    color: var(--color-text);
    cursor: pointer;
  }
  .reset:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .shelf {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1rem;
  }
  .list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr));
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    padding: 0.875rem;
    border-radius: var(--border-radius-tile);
    background: oklch(from var(--color-text) l c h / 7%);
    color: inherit;
    text-decoration: none;
  }
  /* a note about the shelf, not an item on it: no tile fill like the apps', a dotted outline
     and a bare red glyph, two short lines */
  .loader-note {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.625rem 0.75rem 0.625rem 1rem;
    border-radius: var(--border-radius-tile);
    border: 2px dotted oklch(from var(--color-text) l c h / 18%);
    background: transparent;
    color: inherit;
    text-decoration: none;

    :global(.glyph) {
      flex: none;
      color: var(--color-accent);
    }
    .desc {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }
  a.row,
  a.loader-note {
    height: 100%;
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
  .loader-note {
    height: auto;
  }
  /* the watch draws app icons as discs (see docs/app-icons.md in cmf-watch-sdk) — so do we */
  .app-icon {
    flex: none;
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 50%;
    object-fit: cover;
    background: oklch(from var(--color-text) l c h / 8%);

    &.letter {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: oklch(from var(--color-text) l c h / 60%);
    }
  }
  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }
  .title {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .desc {
    color: oklch(from var(--color-text) l c h / 60%);
  }
  .row .desc {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.625rem;
    margin-top: 0.25rem;
    color: oklch(from var(--color-text) l c h / 50%);
  }
  .count {
    display: inline-flex;
    align-items: center;
    gap: 0.125rem;
  }
  .row :global(.go),
  .loader-note :global(.go) {
    flex: none;
    color: oklch(from var(--color-text) l c h / 40%);
  }
  .skeleton .text {
    gap: 0.5rem;
  }
  .empty {
    grid-column: 1 / -1;
    padding: 4rem 0;
    text-align: center;
    color: oklch(from var(--color-text) l c h / 55%);
  }
  @media (max-width: 767px) {
    .shelf {
      gap: 0.75rem;
      padding: 0.75rem;
    }
    .list {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  /* the way in for authors: an empty slot at the end of the shelf, outlined instead of
     filled so it doesn't read as one more app */
  a.row.make {
    background: none;
    border: 2px dashed oklch(from var(--color-text) l c h / 16%);

    @media (hover: hover) {
      &:hover {
        background: oklch(from var(--color-text) l c h / 4%);
      }
    }
  }
  .app-icon.slot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: oklch(from var(--color-text) l c h / 60%);
  }
</style>
