<script lang="ts">
  import Skeleton from '../Skeleton.svelte';

  let { markup }: { markup: string } = $props();
  let open = false;
</script>

<Skeleton data={null}>
  {#snippet children(user: { name: string; photo: string })}
    <!-- A comment -->
    <h2 hidden={open} class="name">{user.name}</h2>
    <input type="checkbox" checked disabled />
    <br /><img src="/logo.png" width="40" height="30" alt="Logo" onload={() => {}} />
    <svg viewBox="0 0 8 8"><title>Icon</title><path d="M0 0h8v8z" /><linearGradient id="fade" /></svg>
    <p title={'"a" <b> & \'c\''} style="color: red; font-family: &quot;A;B&quot;">Fixed &amp; &lt;b&gt;</p>
    {#if !open}<textarea rows="2">Typed &lt;i&gt;</textarea>{/if}
    {@html markup}
  {/snippet}
</Skeleton>
