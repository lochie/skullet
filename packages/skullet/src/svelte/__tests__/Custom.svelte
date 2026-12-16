<script lang="ts">
  import Skeleton from '../Skeleton.svelte';

  let { label }: { label?: string } = $props();
  let name = $state<string | null>(null);

  export function set(next: string | null) {
    name = next;
  }
</script>

<Skeleton data={name} {label}>
  {#snippet skeleton()}
    <p style="margin: 8px 0">Drawn by <a href="#hand">hand</a></p>
  {/snippet}
  {#snippet children(value)}
    <p style="margin: 8px 0">{value}</p>
  {/snippet}
</Skeleton>
