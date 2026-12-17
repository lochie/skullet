import { flushSync, hydrate, mount } from "svelte";
import type { App, User } from "./app";
import Page from "./Page.svelte";

export const app: App = {
  mount(target, options, hydrating) {
    const props = { ...options, sample: hydrating && !options.bare };
    const page = (hydrating ? hydrate : mount)(Page, { target, props }) as {
      set: (user: User | null) => void;
    };
    flushSync();
    return (user) => flushSync(() => page.set(user));
  },
};
