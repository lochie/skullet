// @ts-expect-error -- whichever framework's the bundle is for
import { app as chosen } from "app";
import * as lib from "../../lib";
import type { App, Options, User } from "./app";

const app: App = chosen;

// What the test drives, from outside the page's policy
Object.assign(window, {
  lib,
  start: (options: Options, hydrate: boolean) => {
    const set = app.mount(document.getElementById("root")!, options, hydrate);
    Object.assign(window, { set, stop: app.unmount });
  },
});

declare global {
  interface Window {
    lib: typeof lib;
    start: (options: Options, hydrate: boolean) => void;
    set: (user: User | null) => void;
    stop: () => void;
    violations: string[];
  }
}
