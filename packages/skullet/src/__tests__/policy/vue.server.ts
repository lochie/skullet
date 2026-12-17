import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import type { Options } from "./app";
import { page } from "./vue";

export const render = (options: Options) =>
  renderToString(createSSRApp(page(options, true)));
