<script lang="ts">
  import { onMount } from 'svelte';
  import type { User } from './app';

  let { user }: { user: User } = $props();

  onMount(() => {
    document.body.dataset.mounted = 'yes';
  });
</script>

<div class="card"><img src={`/${user.name}.png`} alt="" /><p>{user.name}</p></div>
