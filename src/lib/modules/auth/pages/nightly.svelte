<script lang="ts">
  // Nightly builds: what they are, what they can do to a watch, and the switch. Signed out, the
  // sign-in form sits in the switch's place, so a shared link needs no detour through /login.
  import { Button } from "$lib/shared/components/button";
  import { Card } from "$lib/shared/components/card";
  import { Checkbox } from "$lib/shared/components/checkbox";
  import { Icon } from "$lib/shared/components/icon";
  import { Notice } from "$lib/shared/components/notice";
  import { Page } from "$lib/shared/components/page";
  import LoginForm from "../components/login-form.svelte";
  import { authModel, nightlyModel } from "../model";
  import { t } from "../i18n";

  const { $user: user } = authModel;
  const {
    $nightly: nightly,
    $nightlyAccepted: accepted,
    $nightlyErr: err,
    $nightlySaving: saving,
    nightlyOpened,
    nightlyAcceptedSet,
    nightlySet,
  } = nightlyModel;

  nightlyOpened();
</script>

<svelte:head><title>{$t.nightlyPageTitle}</title></svelte:head>

<Page>
  <article>
    <h1 class="type-title">{$t.nightlyTitle}</h1>
    <p class="lead">{$t.nightlyLead}</p>
    <ul>
      {#each $t.nightlyFacts as fact (fact)}<li>{fact}</li>{/each}
    </ul>

    <section>
      {#if !$user}
        <p class="signin">{$t.nightlySignIn}</p>
        <Card><LoginForm /></Card>
      {:else if $nightly === "off"}
        <Notice tone="error" icon="warning">{$t.nightlyRisk}</Notice>
        <label class="accept">
          <Checkbox checked={$accepted} onChange={(v) => nightlyAcceptedSet(v)} />
          <span>{$t.nightlyAccept}</span>
        </label>
        <Button size="large" disabled={!$accepted || $saving} onClick={() => nightlySet(true)}>
          <Icon name="science" size={22} />
          {$t.nightlyTurnOn}
        </Button>
      {:else}
        <Notice icon="check_circle">
          {$t.nightlyIsOn}
          {#snippet detail()}
            {$nightly === "moderator" ? $t.nightlyModerator : $t.nightlyIsOnDetail}
          {/snippet}
        </Notice>
        <Button size="large" href="/firmware">{$t.nightlyOpenFirmware}</Button>
        {#if $nightly === "on"}
          <Button kind="ghost" disabled={$saving} onClick={() => nightlySet(false)}>
            {$t.nightlyTurnOff}
          </Button>
        {/if}
      {/if}
      {#if $err}<Notice tone="error">{$err}</Notice>{/if}
    </section>
  </article>
</Page>

<style>
  article {
    max-width: 40rem;
    margin: 0 auto;
    padding: 2rem 1rem 3rem;
  }
  h1 {
    margin: 0 0 0.5rem;
  }
  .lead {
    margin: 0 0 1.25rem;
    color: oklch(from var(--color-text) l c h / 75%);
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 0;
    padding-left: 1.25rem;

    li::marker {
      color: oklch(from var(--color-text) l c h / 45%);
    }
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    margin-top: 2rem;
  }
  .signin {
    margin: 0;
  }
  .accept {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    cursor: pointer;
  }
</style>
