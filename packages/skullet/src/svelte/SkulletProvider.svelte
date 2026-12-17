<script lang="ts">
  import { createRawSnippet, getContext, setContext, type Snippet } from 'svelte';
  import {
    setDebug,
    themeStyleTag,
    type SkulletMode,
    type SkulletText,
    type SkulletTheme,
    type RevealMode,
  } from '../lib';

  type Props = {
    /** Set on the inline script and stylesheets skullet renders, for a Content Security Policy. */
    nonce?: string;
    theme?: SkulletTheme;
    mode?: SkulletMode;
    /** Where text bars run: from `top` (ascender, cap-height, x-height) down to `bottom` (baseline, descender). */
    text?: SkulletText;
    /** How content replaces its skeleton: `smart` (the default), `together`, `sequence`, `sweep`, or a `RevealSpec` of your own. */
    reveal?: RevealMode;
    /** Outlines every reveal with where its skeleton came from and whether anything moved. */
    debug?: boolean;
    /** Set to `false` to store no shapes and draw from none, for everything inside. */
    remember?: boolean;
    children?: Snippet;
  };

  let props: Props = $props();

  const outer = getContext<{ nonce?: string } | undefined>('skullet');
  const nonce = $derived(props.nonce ?? outer?.nonce);
  const tag = $derived(themeStyleTag(props, nonce));
  // Not {@html}, which Trusted Types refuses: Svelte parses a snippet's HTML under its own policy
  const raw = createRawSnippet((html: () => string) => ({ render: html }));

  // Getters, so components inside read every change; `boot` counts, per server render, whether the full inline script has gone out
  const boot = { sent: false };
  setContext('skullet', {
    boot,
    get nonce() {
      return nonce;
    },
    get reveal() {
      return props.reveal;
    },
    get remember() {
      return props.remember;
    },
  });

  $effect(() => {
    if (props.debug !== undefined) setDebug(props.debug);
  });
</script>

{#key tag}
  {#if tag}{@render raw(tag)}{/if}
{/key}
{@render props.children?.()}
