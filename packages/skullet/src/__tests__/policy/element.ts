import { SkulletReveal } from "../../element";
import { applyTheme, createSkeletonBox } from "../../lib";
import { type App } from "./app";
import { card } from "./vanilla";

export const app: App = {
  mount(root, { nonce, theme, box }) {
    if (theme) applyTheme(theme, undefined, { nonce });
    const reveal = new SkulletReveal();
    reveal.id = "user";
    if (nonce) reveal.setAttribute("nonce", nonce);
    reveal.setAttribute("loading", "");
    root.append(reveal);
    if (box) {
      root.append(createSkeletonBox({ width: 80, height: 20 }, { nonce }));
    }
    return (user) => {
      if (user) reveal.show(card(user));
      else reveal.load();
    };
  },
};
