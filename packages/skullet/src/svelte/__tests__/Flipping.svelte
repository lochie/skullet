<script lang="ts">
  import SkulletProvider from '../SkulletProvider.svelte';
  import Skeleton from '../Skeleton.svelte';
  import type { RevealMode } from '../../lib';

  type User = { name: string; bio: string };
  type State = { data?: User | null; error?: string; loading?: boolean };

  let {
    reveal,
    initial = {},
    onreveal,
  }: { reveal?: RevealMode; initial?: State; onreveal?: () => void } = $props();
  // svelte-ignore state_referenced_locally
  let current = $state.raw<State>(initial);

  export function set(next: State) {
    current = next;
  }
</script>

<SkulletProvider {reveal}>
  <div style="width: 320px">
    <Skeleton
      data={current.data ?? null}
      error={current.error}
      loading={current.loading}
      sample={{ name: 'Ada Lovelace', bio: 'Wrote the first algorithm.' }}
      {onreveal}
    >
      {#snippet children(u)}
        <div style="padding: 16px">
          <h3 style="margin: 0">{u.name}</h3>
          <p style="margin: 4px 0">{u.bio}</p>
          <button>Follow</button>
        </div>
      {/snippet}
      {#snippet errorMessage(error)}
        <p>Could not load: {error}</p>
        <button>Try again</button>
      {/snippet}
    </Skeleton>
  </div>
</SkulletProvider>
<p>Below</p>
