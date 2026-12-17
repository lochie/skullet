import { render as renderPage } from "svelte/server";
import type { Options } from "./app";
import Page from "./Page.svelte";

export const render = async (options: Options) =>
  renderPage(Page, { props: { ...options, sample: !options.bare } }).body;
