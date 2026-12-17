import {
  createApp,
  createElementVNode,
  defineComponent,
  getCurrentInstance,
  h,
  inject,
  nextTick,
  onBeforeMount,
  onBeforeUnmount,
  onMounted,
  onUnmounted,
  onUpdated,
  provide,
  reactive,
  ref,
  resolveComponent,
  Transition,
  vShow,
  watch,
  watchEffect,
  withDirectives,
  type App,
  type Component,
  type VNodeChild,
} from "vue";
import { bonesIn } from "@skullet/test-cases";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forgetShapes } from "../../lib";
import { Skeleton } from "../Skeleton";

// Whatever shape an app's data is
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let app: App | null = null;
let container: HTMLElement;

beforeEach(() => {
  container = document.body.appendChild(document.createElement("div"));
  container.style.width = "320px";
});

afterEach(() => {
  app?.unmount();
  app = null;
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
});

const show = (
  slot: (data: Any) => VNodeChild,
  props: object = {},
  set: (app: App) => void = () => {},
) => {
  const state = reactive<{ data: unknown }>({ data: null });
  app = createApp({
    render: () =>
      h(
        Skeleton,
        { data: state.data, ...props },
        { default: ({ data }: Any) => slot(data) },
      ),
  });
  set(app);
  app.mount(container);
  return state;
};

const ghost = () => container.querySelector("[skullet-ghost]")!;
const drawn = () => ghost().querySelector("[skullet-standin]") ?? ghost();
const html = () =>
  drawn()
    .innerHTML.replace(/<!--.*?-->/g, "")
    .replace(/ skullet-(dummy|covered)="[^"]*"/g, "");
const fellBack = () =>
  ghost().hasAttribute("skullet-inactive") && !drawn().childElementCount;

// As Vue compiles a file's template in development, with `setup` giving an object
const Card = defineComponent({
  props: { user: { type: Object, required: true }, big: Boolean },
  setup(props: Any) {
    const open = ref(false);
    return { props, open };
  },
  render(_ctx: Any, _cache: Any, $props: Any, $setup: Any) {
    return createElementVNode(
      "article",
      { class: ["card", $props.user.kind] },
      [
        createElementVNode("img", { src: $props.user.photo, alt: "Photo" }),
        createElementVNode("h3", null, $props.user.name),
        createElementVNode("p", null, $setup.open ? "Open" : $props.user.bio),
        createElementVNode(
          "a",
          { href: `/users/${$props.user.id}` },
          "See all",
        ),
      ],
    );
  },
} as Any) as Component;

it("draws the components a slot gives its data to", async () => {
  const error = vi.spyOn(console, "error");
  const warn = vi.spyOn(console, "warn");
  show((users) =>
    h("ul", [
      users.map((user: Any) =>
        h("li", { key: user.id }, [h(Card, { user, class: "wide" })]),
      ),
    ]),
  );
  const card = `<article class="card wide"><img alt=""><h3></h3><p></p><a>See all</a></article>`;
  await nextTick();
  expect(html()).toBe(`<ul>${`<li>${card}</li>`.repeat(3)}</ul>`);
  expect(bonesIn(container).length).toBeGreaterThan(9);
  const names = [...ghost().querySelectorAll("h3")].map((each) =>
    each.getAttribute("skullet-dummy"),
  );
  expect(new Set(names).size).toBe(3);
  expect(error).not.toHaveBeenCalled();
  const warned = warn.mock.calls.filter(([text]) => !/flags/.test(`${text}`));
  expect(warned).toEqual([]);
});

it("goes through slots, functions, directives and what nothing provides", async () => {
  const Panel = defineComponent({
    setup: (_, { slots }) => {
      const title = inject("title", "Team");
      return () => h("section", [h("h2", {}, title), slots.default?.()]);
    },
  });
  const Line = ({ text }: { text: string }) => h("span", {}, text);
  show(
    (data) =>
      h(Transition, null, () =>
        h(resolveComponent("Panel"), null, () => [
          h(Line, { text: data.text }),
          withDirectives(h("b", "Hidden"), [[vShow, false]]),
        ]),
      ),
    {},
    (app) => app.component("Panel", Panel),
  );
  await nextTick();
  expect(html()).toBe(
    `<section><h2>Team</h2><span></span><b style="display: none;">Hidden</b></section>`,
  );
});

it("falls back when one asks for the page's app, or for what's provided around it, writing nothing there", async () => {
  const error = vi.spyOn(console, "error");
  const wrote: string[] = [];
  const asks: Record<string, () => string[] | null> = {
    // Pinia finds its own by a global when none is provided
    provided: () => inject("store", null) ?? wrote,
    swallowed: () => {
      try {
        return inject<string[]>("store")!;
      } catch {
        return null;
      }
    },
    plugin: () => (getCurrentInstance()!.appContext.app as Any).$site ?? wrote,
    global: () =>
      getCurrentInstance()!.appContext.config.globalProperties.$store ?? wrote,
    around: () => inject("around", null),
  };
  for (const [name, ask] of Object.entries(asks)) {
    for (const when of ["setup", "render"]) {
      const write = (user: Any) => ask()?.push(`${user.name}`);
      const Writer = defineComponent({
        props: ["user"],
        setup(props) {
          if (when === "setup") write(props.user);
          return () => {
            if (when === "render") write(props.user);
            return h("p", props.user.name);
          };
        },
      });
      const state = reactive<{ data: unknown }>({ data: null });
      const slot = { default: ({ data }: Any) => h(Writer, { user: data }) };
      app = createApp({
        setup() {
          provide("around", wrote);
          return () => h(Skeleton, { data: state.data }, slot);
        },
      }).provide("store", wrote);
      Object.defineProperty(app, "$site", { get: () => wrote });
      app.config.globalProperties.$store = wrote;
      app.mount(container);
      await nextTick();
      expect(fellBack(), `${name} in ${when}`).toBe(true);
      expect(wrote).toEqual([]);
      state.data = { name: "Ada" };
      await nextTick();
      expect(container.textContent).toContain("Ada");
      expect(new Set(wrote)).toEqual(new Set(["Ada"]));
      wrote.length = 0;
      app.unmount();
    }
  }
  expect(error).not.toHaveBeenCalled();
});

it("leaves the page's own hooks to run once it's in the document", async () => {
  const at: boolean[] = [];
  const First = defineComponent({
    setup() {
      const root = ref<HTMLElement>();
      onMounted(() => at.push(root.value!.isConnected));
      return () => h("i", { ref: root });
    },
  });
  app = createApp({
    render: () =>
      h("div", [
        h(First),
        h(
          Skeleton,
          { data: null },
          { default: ({ data }: Any) => h(Card, { user: data }) },
        ),
      ]),
  });
  app.mount(container);
  await nextTick();
  expect(at).toEqual([true]);
  expect(html()).toContain("<article");
});

it("gives what's provided to content drawn from a sample", async () => {
  const Title = defineComponent({
    props: ["user"],
    setup(props) {
      const team = inject("team");
      return () => h("p", `${props.user.name}, ${team}`);
    },
  });
  show(
    (user) => h(Title, { user }),
    { sample: { name: "Ada" } },
    (app) => app.provide("team", "Design"),
  );
  await nextTick();
  expect(html()).toBe("<p>Ada, Design</p>");
});

it("runs no hook of a component drawn without data, and leaves no watcher behind", async () => {
  const ran: string[] = [];
  const source = ref(0);
  const Hooked = defineComponent({
    props: ["user"],
    setup() {
      onBeforeMount(() => ran.push("beforeMount"));
      onMounted(() => ran.push("mounted"));
      onUpdated(() => ran.push("updated"));
      onBeforeUnmount(() => ran.push("beforeUnmount"));
      onUnmounted(() => ran.push("unmounted"));
      watch(source, () => ran.push("watch"));
      watchEffect(() => ran.push(`effect ${source.value}`));
      watchEffect(() => ran.push("post"), { flush: "post" });
      return {};
    },
    mounted: () => ran.push("mounted option"),
    unmounted: () => ran.push("unmounted option"),
    render(_ctx: Any, _cache: Any, $props: Any) {
      return h("p", $props.user.name);
    },
  } as Any) as Component;
  const state = show((user) => h(Hooked, { user }));
  await nextTick();
  source.value++;
  await nextTick();
  expect(html()).toBe("<p></p>");
  // Vue runs it as it's made
  expect(ran).toEqual(["effect 0"]);

  ran.length = 0;
  state.data = { name: "Ada" };
  await nextTick();
  expect(ran).toEqual([
    "effect 1",
    "beforeMount",
    "post",
    "mounted",
    "mounted option",
  ]);
});

it("falls back when one throws, waits or never ends, with nothing in the console", async () => {
  const error = vi.spyOn(console, "error");
  const handler = vi.fn();
  const cases: Record<string, (data: Any) => VNodeChild> = {
    setup: (user) =>
      h(
        defineComponent({
          props: ["user"],
          setup: (props) => {
            new Intl.DateTimeFormat().format(new Date(props.user.joined));
            return () => h("p");
          },
        }),
        { user },
      ),
    render: (user) =>
      h("div", [
        h("img", { src: user.photo }),
        h(
          defineComponent({
            setup: () => () => h("p", user.joined.boom()),
          }),
        ),
      ]),
    waiting: () =>
      h(defineComponent({ setup: async () => () => h("p", "Late") })),
    endless: (node) => {
      const Nested: Component = defineComponent({
        props: ["node"],
        setup: (props) => () =>
          h("div", [h(Nested, { node: props.node.next })]),
      });
      return h(Nested, { node });
    },
    loop: (node) => {
      for (let at = node; at; at = at.next);
      return h("p");
    },
  };
  for (const [name, slot] of Object.entries(cases)) {
    show(slot, {}, (app) => (app.config.errorHandler = handler));
    await nextTick();
    expect(fellBack(), name).toBe(true);
    expect(bonesIn(container), name).toHaveLength(3);
    app!.unmount();
  }
  expect(handler).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
});

it("asks for nothing while there's no data", async () => {
  performance.clearResourceTimings();
  show((user) =>
    h("div", [h("img", { src: `/${user.photo}.png` }), h(Card, { user })]),
  );
  await new Promise((done) => setTimeout(done, 100));
  const asked = performance
    .getEntriesByType("resource")
    .map(({ name }) => name);
  expect(asked.filter((name) => /%E2%81%A[BD]/i.test(name))).toEqual([]);
});

it("calls no listener of the page's until there's real data", async () => {
  const heard: unknown[] = [];
  const Picker = defineComponent({
    props: { user: Object, onSave: Function },
    emits: ["pick"],
    setup(props: Any, { emit, attrs }: Any) {
      watch(
        () => props.user.id,
        (id) => emit("pick", id),
        { immediate: true },
      );
      attrs.onHover?.(props.user.id);
      props.onSave(props.user.id);
      return () => h("b", props.user.name);
    },
  } as Any) as Component;
  const Plain = ({ user, onPick }: Any) => (onPick(user.id), h("i", user.name));
  const listen = (id: unknown) => heard.push(id);
  const state = show((user) =>
    h("div", [
      h(Picker, { user, onPick: listen, onHover: listen, onSave: listen }),
      h(Plain, { user, onPick: listen }),
    ]),
  );
  await nextTick();
  expect(html()).toMatch(/^<div><b>.*<\/b><i>.*<\/i><\/div>$/);
  expect(heard).toEqual([]);
  state.data = { id: 7, name: "Ada" };
  await nextTick();
  expect(heard).toEqual([7, 7, 7, 7]);
});

it("calls the slot with nothing made up when there's something better", async () => {
  const seen: unknown[] = [];
  const slot = (data: Any) => (seen.push(data.name), h("p", data.name));
  const state = show(slot, { sample: { name: "Sample" }, id: "person" });
  state.data = { name: "Ada" };
  await nextTick();
  state.data = null;
  await nextTick();
  expect(seen.every((name) => typeof name === "string")).toBe(true);
});

it("leaves nothing that can be read in a module's store, nor the page's title", async () => {
  document.title = "Team";
  const store = { once: "", last: "" };
  const Writer = defineComponent({
    props: ["user"],
    setup(props) {
      store.last = document.title = `${props.user.name}`;
      store.once ||= store.last;
      return () => h("p", `${props.user.name} ${store.once}`);
    },
  });
  const state = show((user) => h(Writer, { user }));
  await nextTick();
  expect(document.title).toBe("Team");
  expect(store.once).not.toMatch(/[\x20-\x7e]/);
  state.data = { name: "Ada" };
  await nextTick();
  expect([store.last, document.title]).toEqual(["Ada", "Ada"]);
  expect(container.textContent).toMatch(/Ada [^\x20-\x7e]*$/);
});
