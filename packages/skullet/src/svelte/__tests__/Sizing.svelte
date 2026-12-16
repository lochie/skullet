<script lang="ts">
  import { onMount } from 'svelte';
  import Skeleton from '../Skeleton.svelte';

  let width = $state(0);
  let element: HTMLElement;
  onMount(() => {
    width = element.parentElement!.offsetWidth / 2;
  });
</script>

<div style="width: 320px">
  <Skeleton loading>
    <div bind:this={element} style="width: {width}px; height: 20px; background: #eee"></div>
  </Skeleton>
</div>
