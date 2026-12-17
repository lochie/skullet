import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import type { Options } from "./app";
import { create } from "./vue";

export const render = (options: Options) =>
  renderToString(create(createSSRApp, options, !options.bare));
