import type { SkulletTheme } from "../../lib";

export const NONCE = "r4nd0m";

export type User = { name: string };

export const BASE = "rgb(1, 2, 3)";

export type Options = {
  nonce?: string;
  theme?: SkulletTheme;
  box?: boolean;
  styles?: boolean;
  /** No sample on the server either: React draws the content without data. */
  bare?: boolean;
};

/** One app in each framework: a skeleton with no sample on the client, so it's drawn from memory, and with one on the server. */
export type App = {
  mount: (
    root: HTMLElement,
    options: Options,
    hydrate: boolean,
  ) => (user: User | null) => void;
  unmount?: () => void;
};

export const SAMPLE: User = { name: "Ada Lovelace" };

const colors = { base: BASE, highlight: "white" };
export const THEME: SkulletTheme = { light: colors, dark: colors };
