<script lang="ts">
  import { getContext } from 'svelte';
  import type { Writable } from 'svelte/store';
  import { shared } from './store.svelte';

  // Whatever shape an app's data is
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let { user, does }: { user: any; does: string } = $props();

  type Team = { name: string; once: string; rename: (name: string) => void };
  const team = getContext<Team>('team');
  const count = getContext<Writable<unknown>>('count');
  const t = getContext<(key: string) => string>('t');
  const name = `${user.name}`;
  if (does === 'once') team.once ||= name;
  if (does === 'method') team.rename(name);
  if (does === 'store') count.set(name);
  if (does === 'update') count.update(() => name);
  if (does === 'translate') t(name);
  if (does === 'module') {
    shared.once ||= name;
    shared.last = name;
  }
</script>

<p>{t('Name')}, {team.name}, {$count}</p>
<b>{user.name}</b>
{#if does === 'module'}<i>{shared.once}</i>{/if}
