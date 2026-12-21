<script lang="ts">
  // One emoji pack: what it is, its licence in full, and how to get it onto the watch — over the
  // App Loader's install channel (slot 0xFD), or with wp2apps from a computer.
  import { BackBtn } from "$lib/shared/components/back-btn";
  import { Badge } from "$lib/shared/components/badge";
  import { Button } from "$lib/shared/components/button";
  import { Icon } from "$lib/shared/components/icon";
  import { Page } from "$lib/shared/components/page";
  import { Prose } from "$lib/shared/components/prose";
  import { Skeleton } from "$lib/shared/components/skeleton";
  import { StatStrip } from "$lib/shared/components/stat-strip";
  import { bytes, day } from "$lib/shared/lib/format";
  import { bleModel } from "$lib/modules/device/model";
  import { storeModel } from "../model";
  import { t } from "../i18n";

  interface Props {
    id: string;
  }
  const { id }: Props = $props();

  const {
    $emojiPack: pack,
    $emojiPackLoading: loading,
    $emojiFetching: fetching,
    $emojiWrongWatch: wrongWatch,
    $emojiMinStub: minStub,
    $imageErr: fetchErr,
    emojiPackRequested,
    emojiInstallRequested,
    emojiFileUrl,
  } = storeModel;
  const {
    $bleInfo: watch,
    $connecting: connecting,
    $installing: installing,
    $installProgress: installProgress,
    $emojiInstalled: installed,
    $installError: installError,
    connectRequested,
  } = bleModel;
  const busy = $derived($installing || $fetching);
  const error = $derived($fetchErr || $installError);

  $effect(() => {
    emojiPackRequested(id);
  });

  const stats = $derived(
    $pack
      ? [
          { label: $t.emojiCount, value: String($pack.glyphs) },
          { label: $t.size, value: bytes($pack.size) },
          ...($pack.version ? [{ label: $t.version, value: $pack.version }] : []),
        ]
      : [],
  );
</script>

<svelte:head><title>{$t.emojiPackTitle($pack?.name)}</title></svelte:head>

<Page>
  <div class="detail">
    <BackBtn href="/emoji" />

    {#if $pack}
      <header class="head">
        <span class="pack-icon"><Icon name="emoji_emotions" size={40} /></span>
        <div class="identity">
          <h1 class="type-display">{$pack.name}</h1>
          {#if $pack.summary}<p class="summary">{$pack.summary}</p>{/if}
          {#if !$pack.published}<div><Badge warn>{$t.draft}</Badge></div>{/if}
          <p class="by type-small">
            {#if $pack.author}{$pack.author} ·{/if} CMF Watch Pro 2
          </p>
        </div>
      </header>

      <!-- Download and Install side by side; Install goes over the App Loader's own channel -->
      <section class="act">
        <div class="buttons">
          <Button
            size="large"
            kind="secondary"
            href={emojiFileUrl($pack, true)}
            disabled={!$pack.file}
          >
            <Icon name="download" size={22} />
            {$t.download}
          </Button>
          {#if !$watch}
            <Button size="large" onClick={() => connectRequested()} disabled={$connecting}>
              <Icon name="bluetooth" size={22} />
              {$connecting ? $t.connecting : $t.connect}
            </Button>
          {:else}
            <Button
              size="large"
              onClick={() => emojiInstallRequested()}
              disabled={!$pack.file || busy || Boolean($wrongWatch)}
            >
              <Icon name="install_desktop" size={22} />
              {$t.install}
            </Button>
          {/if}
        </div>
        {#if $wrongWatch === "model"}
          <p class="err" role="alert">{$t.emojiWrongModel($watch?.name ?? $t.unnamed)}</p>
        {:else if $wrongWatch === "stub"}
          <p class="err" role="alert">
            {$t.emojiNeedsStub($minStub)} <a href="/firmware">{$t.emojiUpdateLink}</a>
          </p>
        {:else if $wrongWatch === "stock"}
          <p class="muted type-caption">
            {$t.stockBefore} <a href="/firmware">{$t.stockLink}</a>{$t.stockAfter}
          </p>
        {/if}
        {#if $installing}
          <div class="progress">
            <div class="progress-row type-caption">
              <span>{$t.installingOnWatch}</span>
              <span class="pct type-mono">{$installProgress ?? 0}%</span>
            </div>
            <progress max="100" value={$installProgress ?? 0}></progress>
          </div>
        {/if}
        {#if $installed}
          <p class="ok">
            <Icon name="check_circle" size={20} />
            {$t.emojiInstalled}
          </p>
        {/if}
        {#if error}<p class="err">{error}</p>{/if}
        <p class="muted type-caption">{$t.emojiSlow}</p>
      </section>

      <StatStrip items={stats} />

      {#if $pack.description}
        <section>
          <Prose source={$pack.description} />
        </section>
      {/if}

      <!-- the attribution travels with the pack (Twemoji is CC-BY 4.0): shown in full, unfolded -->
      <section class="licence">
        <h2 class="type-subtitle">{$t.licence}</h2>
        <p>{$pack.licence}</p>
      </section>

      <details class="more">
        <summary class="type-subtitle">{$t.details}</summary>
        <div class="more-body">
          <p>
            {$t.emojiCli} <code>wp2apps</code>:
            <code class="cmd">wp2apps emoji install {$pack.file} --address … --reboot</code>
          </p>
          {#if $pack.source}
            <div class="links">
              <Button kind="secondary" href={$pack.source} external>
                <Icon name="code" size={20} />
                {$t.source}
              </Button>
            </div>
          {/if}
        </div>
      </details>

      <p class="dates type-caption">
        <Icon name="calendar_today" size={14} />
        {$t.updated(day($pack.updated))}
      </p>
    {:else if $loading}
      <div class="head">
        <Skeleton width="5rem" height="5rem" round />
        <div class="identity">
          <Skeleton width="60%" height="1.75rem" />
          <Skeleton width="85%" height="1rem" />
        </div>
      </div>
      <Skeleton height="3rem" />
      <Skeleton height="4rem" />
    {:else}
      <p class="empty">{$t.emojiNotFound}</p>
    {/if}
  </div>
</Page>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    max-width: 40rem;
    margin: 0 auto;
    padding: 1rem 1rem 2rem;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 1rem;
  }
  .pack-icon {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 5.5rem;
    height: 5.5rem;
    border-radius: 50%;
    background: oklch(from var(--color-text) l c h / 8%);
  }
  .identity {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }
  h1 {
    margin: 0;
    overflow-wrap: anywhere;
  }
  h2 {
    margin: 0;
  }
  .summary,
  .by {
    margin: 0;
  }
  .by {
    color: oklch(from var(--color-text) l c h / 55%);
  }
  .act {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;

    p {
      margin: 0;
    }
    a {
      color: inherit;
      text-underline-offset: 0.2em;
    }
  }
  .buttons {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }
  .progress {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }
  .progress-row {
    display: flex;
    justify-content: space-between;
  }
  .pct {
    font-variant-numeric: tabular-nums;
  }
  progress {
    width: 100%;
    height: 0.375rem;
    accent-color: var(--color-accent);
  }
  .ok {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }
  .err {
    color: var(--color-error);
  }
  .muted {
    color: oklch(from var(--color-text) l c h / 55%);
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .licence p {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: oklch(from var(--color-text) l c h / 75%);
  }
  .more {
    border-top: 1px solid oklch(from var(--color-text) l c h / 10%);

    summary {
      padding: 0.875rem 0;
      cursor: pointer;
    }
    p {
      margin: 0;
    }
  }
  .more-body {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding-bottom: 0.5rem;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .cmd {
    display: block;
    margin-block: 0.375rem;
    padding: 0.5rem 0.625rem;
    overflow-x: auto;
    white-space: nowrap;
    border-radius: calc(var(--border-radius) / 2);
    background: oklch(from var(--color-text) l c h / 8%);
    border: 1px solid oklch(from var(--color-text) l c h / 12%);
  }
  .dates {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.375rem;
    margin: 0;
    color: oklch(from var(--color-text) l c h / 55%);
  }
  .empty {
    padding: 4rem 0;
    text-align: center;
    color: oklch(from var(--color-text) l c h / 55%);
  }
</style>
