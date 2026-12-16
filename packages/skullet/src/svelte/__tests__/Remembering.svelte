<script lang="ts">
  import Skeleton from '../Skeleton.svelte';

  type User = { name: string };
  let user = $state<User>({ name: 'Ada' });
  let remember = $state<boolean | undefined>(undefined);
  let id = $state('profile');

  export function set(next: { user?: User; remember?: boolean; id?: string }) {
    if (next.user) user = next.user;
    if ('remember' in next) remember = next.remember;
    if (next.id) id = next.id;
  }
</script>

<Skeleton {id} data={user} {remember}>
  {#snippet children(user: User)}
    <p>{user.name}</p>
  {/snippet}
</Skeleton>
