<script lang="ts">
  import Skeleton from '../../svelte/Skeleton.svelte';
  import SkeletonBox from '../../svelte/SkeletonBox.svelte';
  import SkulletProvider from '../../svelte/SkulletProvider.svelte';
  import { SAMPLE, type Options, type User } from './app';

  let { nonce, theme, box, sample }: Options & { sample: boolean } = $props();
  let user = $state<User | null>(null);

  export function set(next: User | null) {
    user = next;
  }
</script>

<SkulletProvider {nonce} {theme}>
  <Skeleton id="user" data={user} sample={sample ? SAMPLE : undefined}>
    {#snippet children(shown)}
      <div class="card">
        <p style:width={sample ? undefined : '120px'} style:height={sample ? undefined : '30px'}>{shown.name}</p>
      </div>
    {/snippet}
  </Skeleton>
  {#if box}<SkeletonBox width={80} height={20} />{/if}
</SkulletProvider>
