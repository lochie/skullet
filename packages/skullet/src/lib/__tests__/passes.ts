/** Undoes what `countPasses` patched. */
export const restores: (() => void)[] = [];

/** Counts layouts forced: reads of the page with a write since the one before. */
export function countPasses() {
  let passes = 0;
  const writes = new MutationObserver(() => (written = true));
  let written = false;
  const watch = (node: Node) =>
    writes.observe(node, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
  const patch = (on: object, name: string, kind: "value" | "get") => {
    const own = Object.getOwnPropertyDescriptor(on, name)!;
    const original = own[kind] as (...args: unknown[]) => unknown;
    Object.defineProperty(on, name, {
      ...own,
      [kind](this: unknown, ...args: unknown[]) {
        if (writes.takeRecords().length || written) passes++;
        written = false;
        return original.apply(this, args);
      },
    });
    restores.push(() => Object.defineProperty(on, name, own));
  };
  patch(Element.prototype, "getBoundingClientRect", "value");
  patch(Element.prototype, "getClientRects", "value");
  patch(Range.prototype, "getClientRects", "value");
  patch(HTMLElement.prototype, "offsetWidth", "get");
  patch(HTMLElement.prototype, "offsetHeight", "get");

  // It can put an element in a layer of its own, which lays it out again
  const { animate } = Element.prototype;
  Element.prototype.animate = function (...args) {
    written = true;
    return animate.apply(this, args);
  };
  restores.push(() => (Element.prototype.animate = animate));

  const { attachShadow } = Element.prototype;
  Element.prototype.attachShadow = function (init) {
    const root = attachShadow.call(this, init);
    watch(root);
    return root;
  };
  restores.push(() => {
    Element.prototype.attachShadow = attachShadow;
    writes.disconnect();
  });
  watch(document.body);
  return () => passes;
}
