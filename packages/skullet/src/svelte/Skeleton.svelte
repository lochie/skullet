<script lang="ts" generics="T">
  import { createRawSnippet, getContext, onMount, untrack, type Snippet } from 'svelte';
  import {
    addStyles,
    ATTR_LAYER,
    ATTR_GHOST,
    ATTR_LOADING,
    ATTR_OWN,
    ATTR_PANE,
    ATTR_REVEAL,
    ATTR_SNAPSHOT,
    ATTR_STATUS,
    boxOf,
    exitDuration,
    fadeIn,
    fadeOut,
    Ghost,
    inlineScriptTag,
    keepChoices,
    Memory,
    prefersReducedMotion,
    removeStyles,
    type GhostOptions,
    type MemoryOptions,
    type PaneBox,
    type RevealMode,
    shapeEra,
  } from '../lib';
  import StandIn from './StandIn.svelte';

  type Props = {
    /** Shows the skeleton, even over `data`. With `data`, it also shows while there is none. */
    loading?: boolean;
    /** Loading while `null`, `undefined` or a promise yet to settle; handed to `children`. */
    data?: T | null | PromiseLike<T>;
    /** Stands in for `data` to draw the skeleton before any has loaded. */
    sample?: T;
    /** Remembers the shape under this key across visits. */
    id?: string;
    /** Read to screen readers while loading, in place of the skeleton — "Loading profile". */
    label?: string;
    empty?: boolean;
    error?: unknown;
    /** Called once content has come in over a skeleton. */
    onreveal?: () => void;
    children?: Snippet<[T]>;
    skeleton?: Snippet;
    emptyMessage?: Snippet;
    errorMessage?: Snippet<[unknown]>;
    class?: string;
    style?: string;
  };

  let props: Props = $props();

  // Set by SkulletProvider, when there is one
  const config =
    getContext<
      | {
          nonce?: string;
          reveal?: RevealMode;
          remember?: boolean;
          boot?: { sent: boolean };
        }
      | undefined
    >('skullet') ?? {};

  // The full script once a page where a provider keeps count — claimed when first rendered, the skeletons after it send a stub
  let tag: string | undefined;
  // Not {@html}, which Trusted Types refuses: Svelte parses a snippet's HTML under its own policy
  const script = createRawSnippet(() => ({ render: scriptTag }));
  function scriptTag() {
    if (tag === undefined) {
      const stub = !!config.boot?.sent;
      if (config.boot) config.boot.sent = true;
      tag = inlineScriptTag(config.nonce, stub);
    }
    return tag;
  }

  // Data-driven when `data` is bound at all, even to null
  const driven = $derived('data' in props);

  // A promise is loading until it settles, then its value, or its error
  const pending = (value: unknown): value is PromiseLike<T> =>
    typeof (value as PromiseLike<T> | null)?.then === 'function';
  let settled = $state.raw<{ from: unknown; value?: T; error?: unknown } | null>(null);
  $effect(() => {
    const source = props.data;
    if (!pending(source)) return;
    source.then(
      (value) => {
        if (props.data === source) settled = { from: source, value };
      },
      (error) => {
        if (props.data === source) settled = { from: source, error: error ?? true };
      },
    );
  });
  const ours = $derived(settled?.from === props.data ? settled : null);
  const data = $derived(
    (pending(props.data) ? (ours?.value ?? null) : props.data) as T | null | undefined,
  );
  const error = $derived(props.error ?? ours?.error);

  const remember = $derived(props.remember ?? config.remember);

  // The last data shown, so a reload's skeleton has its exact shape — of the same `id` only
  let last: { id?: string; data: T; era: number } | null = null;
  $effect(() => {
    if (data != null) last = { id: props.id, data, era: shapeEra() };
  });

  // A snippet fed data has nothing to render without it, so that's a skeleton too
  const loading = $derived(
    !!props.loading ||
      (driven && data == null && !error && !props.empty),
  );
  const real = $derived(
    data ??
      (last && last.id === props.id && last.era === shapeEra()
        ? last.data
        : null),
  );
  const shown = $derived(real ?? props.sample);

  const key = $derived(
    loading ? 'skeleton' : error ? 'error' : props.empty ? 'empty' : 'content',
  );

  // A new object each change: keyed by name, Svelte would resume a pane still leaving, popped out and faded
  const showing = $derived({ key });

  const view = $derived({
    key,
    data,
    error,
    shown,
    id: props.id,
    label: props.label,
    exact: real != null,
    remember,
  });

  // What one pane shows, as it last was once it's leaving: Svelte updates a pane's insides before it stops them
  function held() {
    const own = untrack(() => showing);
    let last = untrack(() => view);
    return () => (showing === own ? (last = view) : last);
  }

  // The pane on screen, and the memory of its shape when it's content
  let current: HTMLElement | null = null;
  let remembered: Memory | null = null;
  const boxes = new WeakMap<Element, PaneBox>();

  // The pane on screen and the one before it, so content knows whether it replaced a skeleton
  let shownKey: string | null = null;
  let fromKey: string | null = null;

  // Before Svelte swaps the branch, while measuring can't trip scroll anchoring
  $effect.pre(() => {
    key;
    untrack(() => {
      fromKey = shownKey;
      shownKey = key;
      if (key === 'skeleton') keepChoices();
      if (!current?.isConnected) return;
      remembered?.save();
      boxes.set(current, boxOf(current));
    });
  });

  // Svelte plays no intro for a reveal's first pane, so its arrival is started here
  let first = true;
  function track(node: HTMLElement) {
    current = node;
    if (first) fadeIn(node, config.reveal, { initial: true });
    first = false;
  }

  onMount(() => {
    addStyles(config.nonce);
    return removeStyles;
  });

  // The fades are the core's; Svelte only needs to know how long to keep the node
  const duration = () => (prefersReducedMotion() ? 0 : exitDuration(config.reveal));

  function enter(node: HTMLElement) {
    const revealing = key === 'content' && fromKey === 'skeleton';
    fadeIn(node, config.reveal).then(() => {
      if (revealing) props.onreveal?.();
    });
    return { duration: duration() };
  }

  function exit(node: HTMLElement) {
    fadeOut(node, boxes.get(node));
    return { duration: duration() };
  }

  function ghost(node: HTMLElement, options: GhostOptions) {
    let controller = new Ghost(node, { ...options, nonce: config.nonce, settle: true });
    return {
      update(next: GhostOptions) {
        const names = Object.keys(next) as (keyof GhostOptions)[];
        if (names.every((name) => next[name] === options[name])) return;
        options = next;
        controller.destroy();
        controller = new Ghost(node, { ...next, nonce: config.nonce, settle: true });
      },
      destroy: () => controller.destroy(),
    };
  }

  function memory(node: HTMLElement, options: MemoryOptions) {
    const controller = new Memory(node, options);
    remembered = controller;
    return {
      update: (next: MemoryOptions) => controller.update(next),
      destroy: () => {
        controller.destroy();
        if (remembered === controller) remembered = null;
      },
    };
  }
</script>

{#snippet render(value: T | null | undefined)}
  {#if !driven}
    {@render props.children?.(value as T)}
  {:else if value != null}
    {@render props.children?.(value)}
  {/if}
{/snippet}

<div
  {...{ [ATTR_REVEAL]: '' }}
  aria-busy={loading || undefined}
  class={props.class}
  style={props.style}
>
  {#key showing}
    {@const pane = held()}
    <div {...{ [ATTR_PANE]: '' }} use:track in:enter out:exit>
      {#if pane().key === 'skeleton'}
        {#if pane().label}
          <span {...{ [ATTR_STATUS]: '' }}>{pane().label}</span>
        {/if}
        {#if props.skeleton}
          <div {...{ [ATTR_OWN]: '' }} aria-hidden="true" inert>{@render props.skeleton()}</div>
        {:else}
          <!-- Snapshot and bones are Ghost's to fill, never Svelte's -->
          <div
            {...{ [ATTR_LOADING]: '' }}
            aria-hidden="true"
            inert
            use:ghost={{
              id: pane().id,
              exact: pane().exact,
              refetch: pane().data != null,
              remember: pane().remember,
            }}
          >
            {#if driven && pane().shown == null}
              <StandIn children={props.children} id={pane().id} remember={pane().remember} />
            {:else}
              <div {...{ [ATTR_GHOST]: '' }}>{@render render(pane().shown)}</div>
            {/if}
            <div {...{ [ATTR_SNAPSHOT]: '' }}></div>
            <div {...{ [ATTR_LAYER]: '' }}></div>
          </div>
          {@render script()}
        {/if}
      {:else if pane().key === 'error'}
        {@render props.errorMessage?.(pane().error)}
      {:else if pane().key === 'empty'}
        {#if props.emptyMessage}
          {@render props.emptyMessage()}
        {:else}
          {@render render(pane().data)}
        {/if}
      {:else}
        <div
          use:memory={{
            id: pane().id,
            data: pane().data,
            rendered: driven,
            sample: props.sample !== undefined,
            remember: pane().remember,
          }}
        >
          {@render render(pane().data)}
        </div>
      {/if}
    </div>
  {/key}
</div>
