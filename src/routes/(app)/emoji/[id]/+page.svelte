<script lang="ts">
  import { page } from "$app/state";
  import { EmojiPackPage } from "$lib/modules/store/pages";
</script>

<EmojiPackPage id={page.params.id ?? ""} />
