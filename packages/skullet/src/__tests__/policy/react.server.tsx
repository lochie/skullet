import { renderToString } from "react-dom/server";
import type { Options } from "./app";
import { Page } from "./react";

export const render = async (options: Options) =>
  renderToString(<Page {...options} sample={!options.bare} />);
