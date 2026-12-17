import { applyTheme, createSkeletonBox, Reveal } from "../../lib";
import { type App, type User } from "./app";

export const card = ({ name }: User) => {
  const element = document.createElement("div");
  element.className = "card";
  const text = element.appendChild(document.createElement("p"));
  Object.assign(text.style, { width: "120px", height: "30px" });
  text.textContent = name;
  return element;
};

export const app: App = {
  mount(root, { nonce, theme, box }) {
    if (theme) applyTheme(theme, undefined, { nonce });
    const host = root.appendChild(document.createElement("div"));
    const reveal = new Reveal(host, { id: "user", nonce });
    reveal.load();
    if (box) {
      root.append(createSkeletonBox({ width: 80, height: 20 }, { nonce }));
    }
    return (user) => {
      if (user) reveal.show(card(user));
      else reveal.load();
    };
  },
};
