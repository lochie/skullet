<script lang="ts">
  import { onMount } from 'svelte';

  // Whatever shape an app's data is
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let { user, ran, bad = false }: { user: any; ran: string[]; bad?: boolean } = $props();
  let open = $state(false);

  onMount(() => {
    ran.push('mount');
    return () => ran.push('destroy');
  });
  $effect(() => {
    ran.push('effect');
    fetch(`/person-${user.id}`).catch(() => {});
  });
  const late = () => {
    if (bad) throw new Error('Bad');
    return 'See all';
  };
</script>

<article class={['card', user.kind]}>
  <img src={user.photo} alt="Photo" />
  <h3>{user.name}</h3>
  <p>{open ? 'Open' : user.bio}</p>
  <a href={`/users/${user.id}`} onclick={() => (open = true)}>{late()}</a>
</article>
