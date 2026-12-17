<script lang="ts">
  import Skeleton from '../Skeleton.svelte';

  type Field = { tag: string } & Record<string, unknown>;

  let { fields, form = false }: { fields: Field[]; form?: boolean } = $props();
  let loading = $state(false);

  export function set(next: boolean) {
    loading = next;
  }
</script>

<Skeleton id="fields" {loading}>
  <svelte:element this={form ? 'form' : 'div'} class="own">
    <p>Content</p>
    {#each fields as { tag, ...rest }}
      <svelte:element this={tag} {...rest}></svelte:element>
    {/each}
  </svelte:element>
</Skeleton>
