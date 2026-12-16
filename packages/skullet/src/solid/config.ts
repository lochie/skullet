import {
  createComponent,
  createContext,
  createEffect,
  createRenderEffect,
  type Element as SolidElement,
} from "solid-js";
import { isServer } from "@solidjs/web";
import {
  setDebug,
  skulletCSS,
  type RevealMode,
  type SkulletMode,
  type SkulletText,
  type SkulletTheme,
} from "../lib";

export type SkulletConfig = {
  /** Set on the stylesheet skullet renders, for a Content Security Policy. */
  nonce?: string;
  theme?: SkulletTheme;
  mode?: SkulletMode;
  /** Set to `false` to store no shapes and draw from none, for everything inside. */
  remember?: boolean;
  /** Where text bars run: from `top` (ascender, cap-height, x-height) down to `bottom` (baseline, descender). */
  text?: SkulletText;
  /** How content replaces its skeleton: `smart` (the default), `together`, `sequence`, `sweep`, or a `RevealSpec` of your own. */
  reveal?: RevealMode;
  /** Outlines every reveal with where its skeleton came from and whether anything moved. */
  debug?: boolean;
};

export const SkulletContext = createContext<SkulletConfig | null>(null);

/** Settings for every skullet component inside. */
export function SkulletProvider(
  props: SkulletConfig & { children?: SolidElement },
): SolidElement {
  createEffect(
    () => props.debug,
    (debug) => {
      if (debug !== undefined && !isServer) setDebug(debug);
    },
  );

  const context = createComponent(SkulletContext, {
    // The props object itself, so components inside read every change
    value: props,
    get children() {
      return props.children;
    },
  });
  if (isServer) return context;

  const style = document.createElement("style");
  createRenderEffect(
    () => [props.nonce, skulletCSS(props)] as const,
    ([nonce, css]) => {
      if (nonce) style.nonce = nonce;
      style.textContent = css;
    },
  );
  return [style, context];
}
