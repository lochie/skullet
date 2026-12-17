import { ATTR_GHOST, ATTR_PANE, Reveal, type RevealMode } from "../lib";

// Importable on a server, where there's no HTMLElement to extend
const Base =
  typeof HTMLElement === "undefined"
    ? (class {} as typeof HTMLElement)
    : HTMLElement;

/** A reveal in plain HTML: its children start as a skeleton with `loading`, as content without. */
export class SkulletReveal extends Base {
  private reveal: Reveal | null = null;

  connectedCallback() {
    if (this.reveal) return;
    const content = document.createDocumentFragment();
    content.append(...this.restore().childNodes);
    this.reveal = new Reveal(this, {
      id: this.id || undefined,
      reveal: (this.getAttribute("reveal") as RevealMode | null) ?? undefined,
      label: this.getAttribute("label") ?? undefined,
      remember: this.getAttribute("remember") !== "false",
      nonce: this.nonce || undefined,
      onReveal: () => this.dispatchEvent(new Event("reveal")),
    });
    if (this.hasAttribute("loading")) this.reveal.load(content);
    else this.reveal.show(content);
  }

  disconnectedCallback() {
    // A move reconnects within the task; only a removal stays out
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.reveal?.destroy();
      this.reveal = null;
    });
  }

  /** Shows a skeleton measured from `content`, rendered from sample data, or else the shape last shown. */
  load(content?: Node | string) {
    this.setAttribute("loading", "");
    if (this.reveal) this.reveal.load(content);
    else if (content) this.replaceChildren(content);
  }

  show(content: Node | string) {
    this.removeAttribute("loading");
    if (this.reveal) this.reveal.show(content);
    else this.replaceChildren(content);
  }

  // Put back after a removal, it starts again from the pane it last showed
  private restore(): Element {
    const panes = [...this.children].filter((child) =>
      child.hasAttribute(ATTR_PANE),
    );
    const pane = panes.at(-1);
    if (!pane) return this;
    panes.forEach((child) => child.remove());
    return pane.querySelector(`:scope > * > [${ATTR_GHOST}]`) ?? pane;
  }
}

if (
  typeof customElements !== "undefined" &&
  !customElements.get("skullet-reveal")
) {
  customElements.define("skullet-reveal", SkulletReveal);
}

declare global {
  interface HTMLElementTagNameMap {
    "skullet-reveal": SkulletReveal;
  }
}
