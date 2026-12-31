<script lang="ts">
  // "Fork of <face> by <author>": a link to the original, or to its author once the face is gone.
  import { Icon } from "$lib/shared/components/icon";
  import { creditHref, type ForkCredit } from "../../lib/forks";
  import { t } from "../../i18n";

  interface Props {
    credit: ForkCredit;
  }
  const { credit }: Props = $props();
</script>

<a class="credit type-small" href={creditHref(credit)}>
  <Icon name="fork_right" size={18} />
  <span>{$t.forkOf(credit.face?.name, credit.author || $t.unknown)}</span>
</a>

<style>
  .credit {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    max-width: 100%;
    text-decoration: none;
    color: oklch(from var(--color-text) l c h / 55%);

    span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    @media (hover: hover) {
      &:hover {
        color: var(--color-text);
      }
    }
  }
</style>
