<script lang="ts">
  import { setContext } from 'svelte';
  import Skeleton from '../Skeleton.svelte';
  import Reader from './Reader.svelte';

  type Props = { does: string; given: Record<string, unknown> };
  let { does, given }: Props = $props();
  // svelte-ignore state_referenced_locally
  for (const name in given) setContext(name, given[name]);
  let user = $state.raw<{ name: string } | null>(null);

  export function set(next: { name: string }) {
    user = next;
  }
</script>

<Skeleton data={user}>
  {#snippet children(shown)}<Reader user={shown} {does} />{/snippet}
</Skeleton>
