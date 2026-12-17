<script lang="ts">
  import Skeleton from '../Skeleton.svelte';
  import Person from './Person.svelte';

  type User = { id: number; name: string };
  type Props = { ran: string[]; bad?: boolean; endless?: boolean };

  let { ran, bad, endless }: Props = $props();
  let users = $state.raw<User[] | null>(null);

  export function set(next: User[] | null) {
    users = next;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const follow = (node: any) => {
    for (let at = node; at; at = at.next);
    return '';
  };
</script>

<div style="width: 320px">
  <Skeleton data={users}>
    {#snippet children(shown)}
      <ul>
        {#each shown as user (user.id)}<li><Person {user} {ran} {bad} /></li>{/each}
      </ul>
      {#if endless}{follow(shown)}{/if}
    {/snippet}
  </Skeleton>
</div>
