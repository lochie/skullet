"use client";

import React from "react";
import {
  setDebug,
  SKULLET_CSS,
  skulletCSS,
  stylesLeft,
  type SkulletMode,
  type SkulletText,
  type SkulletTheme,
  type RevealMode,
} from "../lib";

export type SkulletConfig = {
  /** Set on the inline script and stylesheets skullet renders, for a Content Security Policy. */
  nonce?: string;
  /** Set to `false` where the page loads `skullet/styles.css` itself and its policy lets no other stylesheet in. React 19 only, as no other version renders one. */
  styles?: boolean;
  /** Colours for light and dark; `mode` picks between them. */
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
};

let react19: boolean | undefined;
export const isReact19 = () =>
  (react19 ??= Number(React.version.split(".")[0]) >= 19);

let inlineCSS: string | undefined;
// Rendered where the provider is, after the page's CSS: no weight, so a class given to a reveal or a box still wins
const getInlineCSS = () =>
  (inlineCSS ??= SKULLET_CSS.replace(
    /^\[skullet-(reveal|bar)\](?= \{)/gm,
    ":where($&)",
  ));

/** Whether the provider puts the stylesheet in the page: React's server drops the nonce from one it hoists, unless the app's own render call passes it. */
export const rendersStyles = (styles?: boolean, nonce?: string) =>
  isReact19() && !!nonce && styles !== false;

const Config = React.createContext<SkulletConfig>({});

/** Per server render: whether the full inline script has gone out yet, so the skeletons after it send a stub. */
export type BootRecord = { sent: boolean };
const Boot = React.createContext<BootRecord | null>(null);

export const useSkullet = () => React.useContext(Config);
export const useBoot = () => React.useContext(Boot);

/** Whether a component inside remembers shapes: its own say, then the provider's. */
export const useRemember = (own?: boolean) => {
  const { remember } = useSkullet();
  return own ?? remember;
};

/** The reveal a component inside should use. */
export const useReveal = () => useSkullet().reveal;

function InlineStyles({ nonce }: { nonce?: string }) {
  React.useInsertionEffect(() => () => stylesLeft(nonce), [nonce]);
  return (
    <style nonce={nonce} suppressHydrationWarning>
      {getInlineCSS()}
    </style>
  );
}

/** Settings for every skullet component inside — per request on the server, as a nonce must be. */
export function SkulletProvider({
  children,
  ...config
}: SkulletConfig & { children: React.ReactNode }) {
  const { debug, theme, mode, text } = config;
  const outer = useSkullet();
  const nonce = config.nonce ?? outer.nonce;
  const styles = config.styles ?? outer.styles;
  const css = skulletCSS({ theme, mode, text });
  const [boot] = React.useState<BootRecord>(() => ({ sent: false }));

  React.useEffect(() => {
    if (debug !== undefined) setDebug(debug);
  }, [debug]);

  return (
    <Config.Provider value={{ ...config, nonce, styles }}>
      <Boot.Provider value={boot}>
        {rendersStyles(styles, nonce) && nonce !== outer.nonce && (
          <InlineStyles nonce={nonce} />
        )}
        {css && (
          <style nonce={nonce} suppressHydrationWarning>
            {css}
          </style>
        )}
        {children}
      </Boot.Provider>
    </Config.Provider>
  );
}
