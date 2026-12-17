import type { Browser, Page } from "playwright";
import type { Options } from "./app";

export declare const FRAMEWORKS: Record<Framework, string>;
export type Framework =
  | "react 18"
  | "react 19"
  | "vue"
  | "svelte"
  | "vanilla"
  | "element";

export type Served = {
  framework: Framework;
  policy: string;
  options: Options;
  /** Server-rendered from a sample, then hydrated. */
  server?: boolean;
  /** The page loads styles.css itself. */
  css?: boolean;
  /** Put in the page's body as it's parsed. */
  body?: string;
};

export declare function underPolicy<T>(
  browser: Browser,
  served: Served,
  drive: (page: Page) => Promise<T>,
): Promise<{
  result: T;
  violations: string[];
  errors: string[];
  requests: string[];
}>;

export declare function svelteServer(
  file: string,
): Promise<(props: object) => string>;
