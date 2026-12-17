import {
  act,
  createElement,
  StrictMode,
  Suspense,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { createApp, h, nextTick, ref } from "vue";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { forgetShapes, Reveal } from "..";
import { storeShapes } from "../shapes";
import {
  Skeleton as ReactSkeleton,
  SkeletonSuspense as ReactSuspense,
} from "../../react";
import { Skeleton as VueSkeleton } from "../../vue/Skeleton";
import { SkeletonSuspense as VueSuspense } from "../../vue/Suspense";
import Fields from "../../svelte/__tests__/Fields.svelte";
import "../../element";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

customElements.define(
  "x-field",
  class extends HTMLElement {
    static formAssociated = true;
    constructor() {
      super();
      this.attachInternals().setFormValue("custom");
    }
  },
);

// The same names as the page's own, all of it wrong to submit
const FIELDS = [
  { tag: "input", type: "hidden", name: "csrf", value: "copy" },
  { tag: "input", name: "email", required: true },
  { tag: "input", type: "checkbox", name: "agree", checked: true },
  { tag: "input", type: "radio", name: "plan", value: "free", checked: true },
  { tag: "textarea", name: "bio" },
  { tag: "select", name: "size" },
  { tag: "fieldset", name: "set" },
  { tag: "x-field", name: "custom" },
  { tag: "button", name: "go", value: "copy" },
];

const markup = `<p>Content</p>${FIELDS.map(
  ({ tag, ...rest }) =>
    `<${tag} ${Object.entries(rest)
      .map(([name, value]) => (value === true ? name : `${name}="${value}"`))
      .join(" ")}>${tag === "input" ? "" : `</${tag}>`}`,
).join("")}`;

const fragment = (html = markup) => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return document.importNode(template.content, true);
};

/** A form, or only a box, with fields of its own around the stage; the second radio was picked by hand. */
function page(tag = "form") {
  const outer = document.body.appendChild(document.createElement(tag));
  outer.innerHTML = `<div class="stage"></div>
    <input type="hidden" name="csrf" value="real"><input name="email" required value="a@b">
    <input type="radio" name="plan" value="free"><input type="radio" name="plan" value="pro">
    <button name="go" value="real">Go</button>`;
  const pro = outer.querySelector<HTMLInputElement>(":scope > [value=pro]")!;
  pro.checked = true;
  return {
    outer: outer as HTMLFormElement,
    pro,
    stage: outer.querySelector<HTMLElement>(".stage")!,
  };
}

const OWN = { csrf: "real", email: "a@b", plan: "pro" };
const data = (form: HTMLFormElement) =>
  [...new FormData(form)].map(([name, value]) => `${name}=${String(value)}`);
const OWN_DATA = Object.entries(OWN).map((pair) => pair.join("="));

const untouched = ({ outer, pro }: ReturnType<typeof page>) => {
  expect(data(outer)).toEqual(OWN_DATA);
  expect(outer.checkValidity()).toBe(true);
  expect(outer.elements).toHaveLength(5);
  expect(pro.checked).toBe(true);
};

type Step = {
  load: () => unknown;
  show: () => unknown;
  end?: () => void;
};

const react = (
  stage: HTMLElement,
  ui: (loading: boolean) => ReactNode,
  initial = false,
): Step => {
  const root = createRoot(stage);
  const render = (loading: boolean) => () =>
    act(() => root.render(ui(loading)));
  if (!initial) render(false)();
  return {
    load: render(true),
    show: render(false),
    end: () => act(() => root.unmount()),
  };
};
const reactFields = () =>
  createElement(
    "div",
    null,
    createElement("p", null, "Content"),
    ...FIELDS.map(({ tag, value, checked, ...rest }, key) =>
      createElement(tag, {
        key,
        ...rest,
        ...(value && (tag === "button" ? { value } : { defaultValue: value })),
        ...(checked && { defaultChecked: true }),
      }),
    ),
  );
const vueFields = () =>
  h("div", [
    h("p", "Content"),
    ...FIELDS.map(({ tag, ...rest }) => h(tag, rest)),
  ]);

const pending = () => {
  let done = () => {};
  let ready = false;
  const promise = new Promise<void>((resolve) => {
    done = () => {
      ready = true;
      resolve();
    };
  });
  return { promise, done: () => done(), ready: () => ready };
};

const SOURCES: Record<string, (stage: HTMLElement) => Step | Promise<Step>> = {
  "a remembered shape"(stage) {
    const reveal = new Reveal(stage, { id: "fields" });
    reveal.show(fragment());
    return {
      load: () => reveal.load(),
      show: () => reveal.show(fragment()),
      end: () => reveal.destroy(),
    };
  },
  "a stored shape"(stage) {
    document.head.insertAdjacentHTML(
      "beforeend",
      `<style data-test>[name=plan], [value=free], [checked], [required], [name=email], [name=csrf], [type=radio] {}</style>`,
    );
    const reveal = new Reveal(stage, { id: "fields" });
    reveal.show(fragment());
    storeShapes();
    reveal.show("");
    reveal.destroy();
    forgetShapes({ persisted: false });
    stage.replaceChildren();
    const next = new Reveal(stage, { id: "fields" });
    return {
      load: () => next.load(),
      show: () => next.show(fragment()),
      end: () => next.destroy(),
    };
  },
  "a sample"(stage) {
    const reveal = new Reveal(stage, {});
    return {
      load: () => reveal.load(fragment()),
      show: () => reveal.show(fragment()),
      end: () => reveal.destroy(),
    };
  },
  "nodes shown afterwards"(stage) {
    const reveal = new Reveal(stage, {});
    const content = document.createElement("div");
    content.append(fragment());
    return {
      load: () => reveal.load(content),
      show: () => reveal.show(content),
      end: () => reveal.destroy(),
    };
  },
  "the custom element"(stage) {
    const element = document.createElement("skullet-reveal");
    stage.append(element);
    return {
      load: () => element.load(fragment()),
      show: () => element.show(fragment()),
    };
  },
  "React, children": (stage) =>
    react(
      stage,
      (loading) =>
        createElement(
          StrictMode,
          null,
          createElement(ReactSkeleton, { loading } as never, reactFields()),
        ),
      true,
    ),
  "React, remembered": (stage) =>
    react(stage, (loading) =>
      createElement(
        ReactSkeleton,
        { loading, id: "fields" } as never,
        loading ? null : reactFields(),
      ),
    ),
  "React, a sample": (stage) =>
    react(
      stage,
      (loading) =>
        createElement(ReactSkeleton<string>, {
          data: loading ? null : "b",
          sample: "a",
          children: reactFields,
        }),
      true,
    ),
  "React, a refetch": (stage) =>
    react(stage, (loading) =>
      createElement(ReactSkeleton<string>, {
        data: "a",
        loading,
        children: reactFields,
      }),
    ),
  async "React Suspense"(stage) {
    const { promise, done, ready } = pending();
    const Content = () => {
      if (!ready()) throw promise;
      return reactFields();
    };
    const { load, end } = react(
      stage,
      () =>
        createElement(
          ReactSuspense,
          { skeleton: reactFields() } as never,
          createElement(Content),
        ),
      true,
    );
    return {
      load,
      show: () =>
        act(async () => {
          done();
          await promise;
        }),
      end,
    };
  },
  Vue(stage) {
    const loading = ref(true);
    const app = createApp({
      render: () =>
        h(VueSkeleton, { loading: loading.value }, { default: vueFields }),
    });
    return {
      load: () => app.mount(stage),
      show: () => {
        loading.value = false;
        return nextTick();
      },
      end: () => app.unmount(),
    };
  },
  "Vue Suspense"(stage) {
    const { promise, done } = pending();
    const Content = {
      async setup() {
        await promise;
        return vueFields;
      },
    };
    const app = createApp({
      render: () =>
        h(VueSuspense, null, {
          default: () => h(Content),
          skeleton: vueFields,
        }),
    });
    return {
      load: () => app.mount(stage),
      show: async () => {
        done();
        await vi.waitFor(() =>
          expect(
            stage.querySelector(
              "[skullet-pane]:not(:has([skullet-loading])) p",
            ),
          ).not.toBeNull(),
        );
      },
      end: () => app.unmount(),
    };
  },
  Svelte(stage) {
    const app = mount(Fields, {
      target: stage,
      props: { fields: FIELDS },
    }) as { set: (loading: boolean) => void };
    flushSync();
    const set = (loading: boolean) => () => {
      app.set(loading);
      flushSync();
    };
    return { load: set(true), show: set(false), end: () => unmount(app) };
  },
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  document.body.replaceChildren();
  for (const style of document.querySelectorAll("[data-test]")) style.remove();
  forgetShapes();
  vi.restoreAllMocks();
});

/** Once content that was on screen first has faded out from behind the skeleton. */
const alone = async (stage: HTMLElement) => {
  const panes = () => stage.querySelectorAll("[skullet-pane]").length;
  for (let i = 0; i < 8 && panes() !== 1; i++) await act(() => wait(700));
  expect(panes()).toBe(1);
};

describe.each(Object.keys(SOURCES))("a skeleton from %s", (source) => {
  it("takes no part in the form around it, loading or leaving", async () => {
    const all = page();
    const { outer, pro, stage } = all;
    const { load, show, end } = await SOURCES[source]!(stage);
    // Content shown first has a checked radio, as any would; the visitor picks again
    pro.checked = true;
    await load();
    await Promise.resolve();
    expect(pro.checked).toBe(true);
    await alone(stage);
    const loading = stage.querySelector("[skullet-loading]")!;
    expect(loading.querySelector("input")).not.toBeNull();
    untouched(all);

    const submitted = new Promise<SubmitEvent>((resolve) =>
      outer.addEventListener("submit", (event) => {
        event.preventDefault();
        resolve(event);
      }),
    );
    outer.querySelector<HTMLElement>(":scope > [name=email]")!.focus();
    await userEvent.keyboard("{Enter}");
    const { submitter } = await submitted;
    expect((submitter as HTMLButtonElement).value).toBe("real");

    // A reveal straight after typing is instant, with nothing leaving
    await act(() => wait(450));
    await show();
    await Promise.resolve();
    // Both are up: only the content's own fields have joined
    const joined = () => [...outer.elements].filter((e) => stage.contains(e));
    const leaving = stage.querySelector("[skullet-exiting]");
    expect(leaving).not.toBeNull();
    expect(joined()).toHaveLength(FIELDS.length);
    expect(joined().some((field) => leaving!.contains(field))).toBe(false);

    await act(() => wait(900));
    expect(stage.querySelector("[skullet-loading]")).toBeNull();
    expect(joined()).toHaveLength(FIELDS.length);
    expect(stage.querySelector("[form]")).toBeNull();
    expect(outer.checkValidity()).toBe(false);
    stage.querySelector<HTMLInputElement>("[name=email]")!.value = "c@d";
    expect(outer.checkValidity()).toBe(true);
    expect(data(outer)).toEqual(
      expect.arrayContaining([
        "csrf=copy",
        "email=c@d",
        "agree=on",
        "plan=free",
        "custom=custom",
      ]),
    );
    end?.();
  });

  it("leaves a radio outside any form as it was picked", async () => {
    const { pro, stage } = page("div");
    const { load, show, end } = await SOURCES[source]!(stage);
    pro.checked = true;
    await load();
    await Promise.resolve();
    expect(pro.checked).toBe(true);
    await alone(stage);
    expect(pro.checked).toBe(true);
    const copy = stage.querySelector<HTMLInputElement>(
      "[skullet-loading] [type=radio]",
    )!;
    expect(copy.checked).toBe(true);
    await show();
    end?.();
  });
});

it("leaves what the visitor picked in content hidden behind its own skeleton", async () => {
  const { promise, done, ready } = pending();
  let suspended = false;
  const Content = () => {
    if (suspended && !ready()) throw promise;
    return createElement(
      "div",
      null,
      ...["free", "pro"].map((value) =>
        createElement("input", {
          key: value,
          type: "radio",
          name: "plan",
          value,
          defaultChecked: value === "free",
        }),
      ),
    );
  };
  const form = document.body.appendChild(document.createElement("form"));
  const root = createRoot(form);
  const render = () =>
    act(() =>
      root.render(
        createElement(
          ReactSuspense,
          { id: "plans" } as never,
          createElement(Content),
        ),
      ),
    );
  render();
  form.querySelector<HTMLInputElement>("[value=pro]")!.checked = true;
  suspended = true;
  render();
  await act(() => wait(50));
  expect(form.querySelector("[skullet-snapshot] [type=radio]")).not.toBeNull();
  expect(data(form)).toEqual(["plan=pro"]);
  await act(async () => {
    done();
    await promise;
  });
  expect(data(form)).toEqual(["plan=pro"]);
  act(() => root.unmount());
});

describe("a form the skeleton holds", () => {
  const FORM = `<form id="checkout"><input name="plan" value="copy"><button>Go</button></form>`;

  it("can't be submitted from outside it, and gives way to the real one at once", async () => {
    const stage = document.body.appendChild(document.createElement("div"));
    const button = document.body.appendChild(document.createElement("button"));
    button.setAttribute("form", "checkout");
    const submits: Event[] = [];
    const note = (event: Event) => {
      submits.push(event);
      event.preventDefault();
    };
    document.body.addEventListener("submit", note);
    const reveal = new Reveal(stage, {});
    reveal.load(fragment(FORM));
    button.click();
    expect(submits).toHaveLength(0);

    const pane = reveal.show(fragment(FORM));
    expect(stage.querySelector("[skullet-exiting]")).not.toBeNull();
    button.click();
    expect(submits.map(({ target }) => target)).toEqual([
      pane.querySelector("form"),
    ]);
    document.body.removeEventListener("submit", note);
    reveal.destroy();
  });
});

it("keeps what page CSS selects a field by", async () => {
  const { stage } = page();
  const reveal = new Reveal(stage, {});
  reveal.load(fragment());
  await Promise.resolve();
  const loading = stage.querySelector("[skullet-loading]")!;
  for (const selector of [
    "[name=email]:required:invalid",
    "[name=agree]:checked",
    "[name=plan]:checked:enabled",
    "textarea[name=bio]:last-of-type",
  ]) {
    expect(loading.querySelector(selector), selector).not.toBeNull();
  }
  reveal.destroy();
});

it("sets apart a field that comes later, or whose form is written back", async () => {
  const all = page();
  const reveal = new Reveal(all.stage, {});
  reveal.load(fragment());
  await Promise.resolve();
  const ghost = all.stage.querySelector("[skullet-ghost]")!;
  ghost.append(fragment(`<input name="late" value="1">`));
  ghost.querySelector("[name=email]")!.removeAttribute("form");
  await Promise.resolve();
  untouched(all);
  reveal.destroy();
});

it("settles when one skeleton holds another", async () => {
  const all = page();
  const root = createRoot(all.stage);
  act(() =>
    root.render(
      createElement(
        ReactSkeleton,
        { loading: true } as never,
        createElement(
          Suspense,
          null,
          createElement(
            ReactSkeleton,
            { loading: true } as never,
            reactFields(),
          ),
        ),
      ),
    ),
  );
  const writes = vi.spyOn(Element.prototype, "setAttribute");
  await act(() => wait(100));
  const forms = writes.mock.calls.filter(([name]) => name === "form");
  expect(forms.length).toBeLessThan(FIELDS.length * 2);
  untouched(all);
  act(() => root.unmount());
});
