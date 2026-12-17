import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { bonesIn } from "@skullet/test-cases";
import { createApp, h, nextTick, ref } from "vue";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetShapes, Reveal } from "..";
import {
  recallShape,
  recallStored,
  rememberShape,
  storeShapes,
} from "../shapes";
import { hash, restore } from "../snapshot";
import { Skeleton as ReactSkeleton } from "../../react";
import { Skeleton as VueSkeleton } from "../../vue/Skeleton";
import Fields from "../../svelte/__tests__/Fields.svelte";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = "skullet:shapes";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const fragment = (markup: string) => {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template.content;
};

const place = () => {
  const element = document.body.appendChild(document.createElement("div"));
  element.style.width = "400px";
  return element;
};

const reported = vi.fn();
beforeEach(() => {
  reported.mockClear();
  vi.spyOn(window, "reportError").mockImplementation(reported);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  document.body.replaceChildren();
  forgetShapes();
  vi.restoreAllMocks();
});

const visit = (markup: string) => {
  const root = place();
  const reveal = new Reveal(root, { id: "shape" });
  reveal.show(fragment(markup));
  storeShapes();
  reveal.destroy();
  root.remove();
  forgetShapes({ persisted: false });
};

const plant = (markup: string) => {
  visit("<p>a</p>");
  const all = JSON.parse(localStorage.getItem(KEY)!);
  all.shapes[hash("shape")] = markup;
  localStorage.setItem(KEY, JSON.stringify(all));
};

const on = `oncontentvisibilityautostatechange="window.ran++"`;
const page = window as unknown as { ran: number };
const fetched = (name: string) =>
  performance.getEntriesByType("resource").some((e) => e.name.includes(name));

const attributesOf = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "attributes",
)!.get!;

/** Every attribute that runs or loads, read past any field. */
const unsafe = (root: ParentNode): string[] =>
  [...root.querySelectorAll("*")].flatMap((element) => [
    ...[...(attributesOf.call(element) as NamedNodeMap)]
      .filter(({ name, value }) => /^on/i.test(name) || /url\(/i.test(value))
      .map(({ name, value }) => `${name}=${value}`),
    ...(element instanceof HTMLTemplateElement ? unsafe(element.content) : []),
  ]);

describe("a form whose fields are named like its properties", () => {
  it("runs and fetches nothing from a shape written into storage", async () => {
    page.ran = 0;
    plant(
      `<form style="content-visibility:auto;background:url(/planted.png)" ${on}><input name="attributes"><input name="attributes"><p>1</p></form>`,
    );
    const root = place();
    new Reveal(root, { id: "shape" }).load();
    await wait(400);
    expect(root.querySelector("[skullet-snapshot] form")).not.toBeNull();
    expect(page.ran).toBe(0);
    expect(fetched("planted.png")).toBe(false);
    expect(unsafe(root.querySelector("[skullet-snapshot]")!)).toEqual([]);
  });

  it("fetches nothing from a planted style that's applied by script", async () => {
    plant(
      `<form skullet-style="background:url(/planted-style.png)"><input name="attributes"><input name="style"><p>1</p></form>`,
    );
    new Reveal(place(), { id: "shape" }).load();
    await wait(400);
    expect(fetched("planted-style.png")).toBe(false);
  });

  it.each([false, true])(
    "keeps its inline size in a shape, across visits: %s",
    (stored) => {
      const fields = "style getAttribute setAttribute removeAttribute"
        .split(" ")
        .map((name) => `<input name="${name}">`)
        .join("");
      const root = place();
      root.append(
        fragment(`<form style="width: 123px;">${fields}<p>Ada</p></form>`),
      );
      rememberShape("shape", root);
      storeShapes();
      const kept = stored ? recallStored("shape") : recallShape("shape");
      const shown = place();
      shown.append(restore(kept!, stored));
      expect(shown.firstElementChild!.clientWidth).toBe(123);
    },
  );

  it("makes no markup of the text in a style", async () => {
    page.ran = 0;
    const root = place();
    const style = document.createElement("style");
    style.textContent = `.kept::before { content: "</b>" } </style><form style="content-visibility:auto;background:url(/styled.png)" ${on}><input name="attributes"><input name="attributes">x</form>`;
    const text = document.createElement("p");
    text.textContent = "Ada";
    text.className = "kept";
    const content = document.createElement("div");
    content.append(style, text);
    const reveal = new Reveal(root, { id: "shape" });
    reveal.show(content);
    reveal.load();
    await wait(400);
    const shape = root.querySelector("[skullet-snapshot]")!;
    expect(shape.querySelector("form")).toBeNull();
    expect(page.ran).toBe(0);
    expect(fetched("styled.png")).toBe(false);
    expect(
      getComputedStyle(shape.querySelector(".kept")!, "::before").content,
    ).toBe(`"</b>"`);
  });

  const bad = `style="background:url(/x)" onfocus="1"`;
  const NAMES =
    "attributes localName nodeType getAttribute removeAttribute removeAttributeNode setAttribute replaceWith remove style querySelectorAll children constructor toString __proto__ prototype";
  const both = (names: string, field = "input", attribute = "name") =>
    names
      .split(" ")
      .map((name) => `<${field} ${attribute}="${name}"></${field}>`.repeat(2))
      .join("");
  it.each([
    ["every name at once", `<form ${bad}>${both(NAMES)}</form>`],
    ["ids", `<form ${bad}>${both(NAMES, "input", "id")}</form>`],
    ["one of each", `<form ${bad}>${NAMES.split(" ").map((name) => `<input name="${name}">`).join("")}</form>`], // prettier-ignore
    ...["button", "select", "textarea", "output", "fieldset", "object", "img"].map((tag) => [tag, `<form ${bad}>${both(NAMES, tag)}</form>`]), // prettier-ignore
    ["fields named for a form elsewhere", `<form id="f" ${bad}></form><input form="f" name="attributes"><input form="f" name="attributes">`], // prettier-ignore
    ["a form the parser closes late", `<table><form ${bad}><tr><td><input name="attributes"><input name="attributes"></table>`], // prettier-ignore
    ["a form in a form", `<form ${bad}><div></form><form ${bad}><input name="attributes"><input name="attributes"></form></div>`], // prettier-ignore
    ["a form in svg", `<svg><foreignObject><form ${bad}>${both(NAMES)}</form></foreignObject><form ${bad}><input name="attributes"></form></svg>`], // prettier-ignore
    ["a form in math", `<math><mtext><form ${bad}>${both(NAMES)}</form></mtext><mglyph><style><!--</style><form ${bad}></math>`], // prettier-ignore
    ["a template", `<form ${bad}>${both(NAMES)}<template><form ${bad}></form></template></form><svg><template ${bad}></template></svg>`], // prettier-ignore
    ["other cases", `<FORM STYLE="background:URL(/x)" oNfOcUs="1">${both(NAMES)}${both(NAMES.toUpperCase())}</FORM>`], // prettier-ignore
  ])("is cleaned all the same: %s", (_, markup) => {
    expect(unsafe(restore(markup!, true))).toEqual([]);
    const session = unsafe(restore(markup!));
    expect(session.filter((each) => /^on/i.test(each))).toEqual([]);
  });

  it("is cleaned of a handler whose name keeps its capitals", () => {
    const root = place();
    const child = root.appendChild(document.createElement("p"));
    child.setAttributeNS(null, "onClick", "1");
    rememberShape("shape", root);
    expect(recallShape("shape")).not.toMatch(/onclick/i);
  });
});

const NAMES = [
  "attributes",
  "children",
  "classList",
  "style",
  "removeAttribute",
  "getBoundingClientRect",
  "childNodes",
  "hasAttribute",
  "shadowRoot",
  "parentElement",
  "firstElementChild",
  "matches",
  "closest",
  "textContent",
  "localName",
  "nodeType",
  "className",
  "animate",
  "id",
];

describe("fields named like a form's properties", () => {
  // `x` is wrapped twice: the form's own parent and its children are walked too
  const markup = (name: string) =>
    `<div class="top"><form class="own" style="color: red; background: #eee"><p>Content</p><p>More</p><input name="${name}"><button>Go</button></form></div>`;

  const measured = (name: string) => {
    const root = place();
    const reveal = new Reveal(root, { reveal: "sequence" });
    reveal.load(fragment(markup(name)));
    return Promise.resolve().then(() =>
      bonesIn(root).map((bone) => {
        const { left, top, width, height } = bone.getBoundingClientRect();
        const origin = root.getBoundingClientRect();
        return [left - origin.left, top - origin.top, width, height];
      }),
    );
  };

  it.each(NAMES)("%s: measured, remembered and stored", async (name) => {
    expect(await measured(name)).toEqual(await measured("plain"));
    document.body.replaceChildren();

    visit(markup(name));
    const stored = recallStored("shape");
    expect(stored).toContain("<form");
    expect(stored).not.toContain("name=");

    const root = place();
    const reveal = new Reveal(root, { id: "shape", reveal: "sequence" });
    reveal.show(fragment(markup(name)));
    reveal.load();
    await Promise.resolve();
    expect(root.querySelector("[skullet-snapshot] form")).not.toBeNull();
    reveal.show(fragment(markup(name)));
    reveal.destroy();
    expect(reported).not.toHaveBeenCalled();
  });

  it.each(["children", "parentElement"])(
    "%s: a skeleton inside the form",
    async (name) => {
      const root = place();
      root.innerHTML = `<form style="position: relative"><input name="${name}"><div skullet-debug></div></form>`;
      const reveal = new Reveal(root.querySelector("div")!, {});
      reveal.load(fragment("<p>Ada</p>"));
      reveal.show(fragment("<p>Ada</p>"));
      await wait(50);
      expect(reported).not.toHaveBeenCalled();
      reveal.destroy();
    },
  );
});

type Mounted = {
  load: (loading: boolean) => unknown;
  end: () => void;
};
const MOUNTS: Record<
  string,
  (stage: HTMLElement, name: string) => Mounted | Promise<Mounted>
> = {
  React(stage, name) {
    const root = createRoot(stage);
    const load = (loading: boolean) =>
      act(() =>
        root.render(
          createElement(
            "main",
            null,
            "App",
            createElement(
              ReactSkeleton,
              { loading } as never,
              name === "x-broken"
                ? createElement(name)
                : createElement(
                    "form",
                    { className: "own" },
                    createElement("p", null, "Content"),
                    createElement("input", { name }),
                  ),
            ),
          ),
        ),
      );
    load(false);
    return { load, end: () => act(() => root.unmount()) };
  },
  Vue(stage, name) {
    const loading = ref(false);
    const app = createApp({
      render: () =>
        h("main", [
          "App",
          h(
            VueSkeleton,
            { loading: loading.value },
            {
              default: () =>
                name === "x-broken"
                  ? h(name)
                  : h("form", { class: "own" }, [
                      h("p", "Content"),
                      h("input", { name }),
                    ]),
            },
          ),
        ]),
    });
    app.mount(stage);
    const load = (next: boolean) => {
      loading.value = next;
      return nextTick();
    };
    return { load, end: () => app.unmount() };
  },
  Svelte(stage, name) {
    stage.append("App");
    const broken = name === "x-broken";
    const app = mount(Fields, {
      target: stage,
      props: {
        fields: [broken ? { tag: name } : { tag: "input", name }],
        form: !broken,
      },
    }) as { set: (loading: boolean) => void };
    flushSync();
    const load = (next: boolean) => {
      app.set(next);
      flushSync();
    };
    return { load, end: () => unmount(app) };
  },
};

// Every way of reading it fails, as setting up a Memory or a Ghost could
const broken = () => {
  throw new Error("broken");
};
customElements.define(
  "x-broken",
  class extends HTMLElement {
    connectedCallback() {
      this.textContent = "Content";
    }
    get classList(): DOMTokenList {
      return broken();
    }
    getBoundingClientRect = broken;
  },
);

describe.each(Object.keys(MOUNTS))("%s", (framework) => {
  const run = async (name: string) => {
    const stage = place();
    const { load, end } = await MOUNTS[framework]!(stage, name);
    expect(stage.textContent).toContain("App");
    storeShapes();
    await load(true);
    await wait(20);
    expect(stage.querySelector("[skullet-loading]")).not.toBeNull();
    await load(false);
    await act(() => wait(900));
    expect(stage.textContent).toMatch(/^App/);
    expect(stage.querySelector("[skullet-loading]")).toBeNull();
    const pane = stage.querySelector("[skullet-pane]")!;
    expect(pane.textContent).toContain("Content");
    expect(getComputedStyle(pane).opacity).toBe("1");
    end();
  };

  it.each(NAMES.slice(0, 8))("shows a form with a field %s", async (name) => {
    await run(name);
    expect(reported).not.toHaveBeenCalled();
  });

  it("stands when a skeleton can't be set up", async () => {
    await run("x-broken");
    expect(reported).toHaveBeenCalled();
  });
});

it("is safe to use after failing to set up", async () => {
  const root = place();
  const importNode = vi
    .spyOn(Document.prototype, "importNode")
    .mockImplementation(broken);
  const attachShadow = vi
    .spyOn(Element.prototype, "attachShadow")
    .mockImplementation(broken);
  const reveal = new Reveal(root, { id: "shape", reveal: "together" });
  reveal.show("First");
  reveal.load("Sample");
  await wait(50);
  const pane = reveal.show("Second");
  await wait(600);
  expect(reported).toHaveBeenCalled();
  expect(root.textContent).toBe("Second");
  expect(getComputedStyle(pane).opacity).toBe("1");
  importNode.mockRestore();
  attachShadow.mockRestore();
  reveal.load();
  reveal.destroy();
});
