<script lang="ts">
  import {
    createRawSnippet,
    getAllContexts,
    mount,
    onMount,
    unmount,
    type Snippet,
  } from 'svelte';
  import { render } from '#svelte-server';
  import {
    ATTR_GHOST,
    ATTR_STANDIN,
    cleanDrawn,
    cleanHTML,
    hasShape,
    keepChoices,
    makeReader,
    makeStandIn,
  } from '../lib';
  import Self from './StandIn.svelte';

  type Props = {
    children?: Snippet<[never]>;
    /** Given to `children`, in the copy that's drawn from and thrown away. */
    value?: unknown;
    id?: string;
    remember?: boolean;
  };

  let props: Props = $props();
  const context = getAllContexts();

  function draw<T>(read: (options: { props: Props; context: typeof context }) => T) {
    const { value, close } = makeStandIn({ addresses: true });
    let refused = false;
    const reader = makeReader(() => (refused = true));
    // Skullet's own as it is
    const readable = new Map(
      [...context].map(([key, given]) => [key, key === 'skullet' ? given : reader(given)]),
    );
    const given = { children: props.children, value };
    try {
      const drawn = read({ props: given, context: readable });
      return close() && !refused ? drawn : null;
    } catch {
      close();
      return null;
    }
  }

  const drawHTML = () => draw((options) => cleanHTML(render(Self, options).body)) ?? '';
  const drawNodes = () =>
    draw((options) => {
      const target = document.createElement('div');
      const copy = mount(Self, { ...options, target, intro: false });
      try {
        return cleanDrawn(target);
      } finally {
        // Effects wait for a flush, so none run once it's out again
        unmount(copy);
      }
    }) ?? [];

  // Svelte's only as it's rendered: hydration leaves the server's markup as it is
  let ghost: Element | undefined;
  const holder = createRawSnippet(() => ({
    render: () =>
      typeof window === 'undefined'
        ? `<div ${ATTR_GHOST}><div ${ATTR_STANDIN}>${drawHTML()}</div></div>`
        : `<div ${ATTR_GHOST}></div>`,
    setup: (element) => {
      ghost = element;
    },
  }));

  // Not while hydrating, which mounting a copy would break
  onMount(() => {
    const { id, remember } = props;
    if (!ghost || ghost.firstChild) return;
    if (id !== undefined && remember !== false && hasShape(id)) return;
    const nodes = drawNodes();
    keepChoices();
    ghost.append(...nodes);
  });
</script>

{#if 'value' in props}
  {@render props.children?.(props.value as never)}
{:else}
  {@render holder()}
{/if}
