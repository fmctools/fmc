<script lang="ts">
  import { Dialog } from "$lib/shared/components/dialog";
  import { Button } from "$lib/shared/components/button";
  import { Field } from "$lib/shared/components/field";
  import { Input } from "$lib/shared/components/input";
  import { Select } from "$lib/shared/components/select";
  import { Tabs } from "$lib/shared/components/tabs";
  import { Textarea } from "$lib/shared/components/textarea";
  import { authModel } from "$lib/modules/auth/model";
  import { marketModel } from "$lib/modules/market/model";
  import { ForkCredit } from "$lib/modules/market/components/fork-credit";
  import { DEVICES } from "$lib/modules/market/lib/devices";
  import { common } from "$lib/shared/i18n";
  import { editorModel } from "../model";
  import { t as marketT } from "$lib/modules/market/i18n";
  import { t } from "../i18n";

  const { $user: user } = authModel;
  const {
    publishRequested,
    $savePending: busy,
    $publishDialogOpen: open,
    $publishForm: form,
    $publishEditing: editing,
    $publishReady: ready,
    $forkCredit: credit,
    $canSuggest: canSuggest,
    publishFormPatched,
    publishDialogClosed,
  } = marketModel;
  const { buildCurrentBin, previewBlob, $animated: animated } = editorModel;

  const deviceOptions = $derived([
    { value: "", label: $t.selectWatch },
    ...DEVICES.map((d) => ({ value: d.value, label: d.label })),
  ]);

  const suggesting = $derived($form.as === "suggestion");

  async function publish() {
    if (!$user) return;
    publishRequested({
      name: $form.name,
      description: $form.description,
      device: $form.device,
      ownerId: $user.id,
      published: !suggesting,
      suggestNote: suggesting ? $form.note.trim() : undefined,
      animated: $animated,
      bin: await buildCurrentBin(),
      preview: await previewBlob(),
    });
  }
</script>

<Dialog
  open={$open}
  title={$editing ? $t.editDetails : $t.publishToMarket}
  onClose={() => publishDialogClosed()}
>
  <!-- a fork has two ways out: back to the original's author, or onto the shelf by itself -->
  {#if $canSuggest}
    <div class="as">
      <Tabs
        full
        value={$form.as}
        items={[
          { value: "suggestion", label: $t.suggestToAuthor },
          { value: "own", label: $t.ownFork },
        ]}
        onChange={(as) => publishFormPatched({ as: as === "own" ? "own" : "suggestion" })}
      />
    </div>
  {/if}
  {#if suggesting && $credit?.face}
    <p class="desc type-caption">
      {$t.suggestLead($credit.face.name, $credit.author || $marketT.unknown)}
    </p>
    <Field label={$t.whatChanged}>
      <Textarea
        value={$form.note}
        rows={3}
        maxlength={500}
        placeholder={$t.whatChangedHint}
        onInput={(note) => publishFormPatched({ note })}
      />
    </Field>
  {:else}
    {#if !$editing}
      <p class="desc type-caption">{$t.visibleToEveryone}</p>
    {/if}
    {#if $credit}
      <div class="credit"><ForkCredit credit={$credit} /></div>
    {/if}
    <div class="fields">
      <Field label={$t.name}>
        <Input
          value={$form.name}
          maxlength={100}
          onInput={(name) => publishFormPatched({ name })}
        />
      </Field>
      <Field label={$common.watch} hint={$t.watchHint}>
        <Select
          value={$form.device}
          options={deviceOptions}
          onChange={(device) => publishFormPatched({ device })}
        />
      </Field>
      <Field label={$t.description} hint={$t.descriptionHint}>
        <Textarea
          value={$form.description}
          rows={3}
          maxlength={1000}
          onInput={(description) => publishFormPatched({ description })}
        />
      </Field>
    </div>
  {/if}
  {#snippet actions()}
    <Button kind="secondary" onClick={() => publishDialogClosed()}>{$t.cancel}</Button>
    <Button kind="primary" disabled={$busy || !$ready} onClick={publish}>
      {$busy ? $t.uploading : suggesting ? $t.sendSuggestion : $editing ? $t.save : $t.publish}
    </Button>
  {/snippet}
</Dialog>

<style>
  .desc {
    margin: 0 0 0.75rem;
    color: oklch(from var(--color-text) l c h / 55%);
  }
  .as {
    margin-bottom: 0.75rem;
  }
  .credit {
    margin-bottom: 0.75rem;
  }
  .fields {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
</style>
