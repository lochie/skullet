import {
  camelize,
  cloneVNode,
  Comment,
  createApp,
  createSSRApp,
  defineComponent,
  effectScope,
  Fragment,
  getCurrentInstance,
  h,
  inject,
  isVNode,
  KeepAlive,
  mergeProps,
  onMounted,
  render,
  shallowRef,
  Static,
  Suspense,
  Text,
  Transition,
  vShow,
  watchPostEffect,
  type AppContext,
  type Component,
  type ComponentOptions,
  type EffectScope,
  type FunctionalComponent,
  type PropType,
  type Slot,
  type VNode,
  type VNodeChild,
} from "vue";
import { renderToString } from "#vue-server";
import {
  ATTR_STANDIN,
  cleanHTML,
  cleanMarkup,
  giveUp,
  hasShape,
  isStandIn,
  makeStandIn,
  MARK,
  type Markup,
} from "../lib";

/*
 * A slot fed data is called with a stand-in (see standin.ts in lib). A component in what it gives is made by
 * Vue, but as a copy of itself: its own `setup` is called from a render function, where Vue ignores every
 * lifecycle hook, and nothing it renders is mounted. Each leaves its markup behind, for `fill` to gather.
 */

type Props = Record<string, unknown>;

/** Markup yet to come, from a component Vue is still to make. */
type Hole = { hole: { found: Found[] } };
type Found = Markup | Hole | { tag: string; attrs: Props; kids: Found[] };

type Run = {
  scopes: EffectScope[];
  /** Components met in what's being read, to be made next. */
  met: VNode[];
  failed: boolean;
};

const WRAPPERS = new Set<unknown>([KeepAlive, Suspense, Transition]);

const NEVER = Object.fromEntries(
  "beforeMount mounted beforeUpdate updated activated deactivated beforeUnmount unmounted errorCaptured renderTracked renderTriggered serverPrefetch"
    .split(" ")
    .map((name) => [name, undefined]),
);

const slotsOf = ({ children }: VNode): Record<string, Slot> => {
  if (!children) return {};
  return typeof children === "object" && !Array.isArray(children)
    ? (children as Record<string, Slot>)
    : { default: () => children as VNode[] };
};

// Still there, as a component can ask whether anyone listens
const unheard = () => {};

/** `props` with no listener of the page's, which made-up data must never reach. */
const withoutListeners = (props: Props): Props =>
  Object.fromEntries(
    Object.entries(props).map(([name, value]) => [
      name,
      /^on[^a-z]/.test(name) ? unheard : value,
    ]),
  );

/** What a node was given, without what Vue keeps for itself, and with what its scoped styles match by. */
const givenTo = ({ props, scopeId }: VNode): Props => ({
  ...Object.fromEntries(
    Object.entries(withoutListeners(props ?? {})).filter(
      ([name]) => !/^(key$|ref$|ref_|onVnode)/.test(name),
    ),
  ),
  ...(scopeId && { [scopeId]: "" }),
});

/** As Vue passes on what a component doesn't declare, to the one element it renders. */
function passOn(found: Found[], attrs: Props) {
  const [only] = found;
  if (found.length === 1 && typeof only === "object" && "tag" in only) {
    only.attrs = mergeProps(only.attrs, attrs);
  }
  return found;
}

function callFunctional(node: VNode, run: Run): Found[] {
  const type = node.type as FunctionalComponent;
  const declared = type.props as string[] | Props | undefined;
  const names =
    declared && (Array.isArray(declared) ? declared : Object.keys(declared));
  const given = givenTo(node);
  const props: Props = {};
  const attrs: Props = {};
  for (const [name, value] of Object.entries(given)) {
    const key = camelize(name);
    if (names?.includes(key)) props[key] = value;
    else attrs[name] = value;
  }
  const found = read(
    type(names ? props : given, {
      attrs,
      slots: slotsOf(node),
      emit: unheard,
    } as never),
    run,
  );
  if (type.inheritAttrs === false) return found;
  const { class: className, style } = attrs;
  return passOn(found, names ? attrs : { class: className, style });
}

function read(node: unknown, run: Run): Found[] {
  if (node == null || typeof node === "boolean") return [];
  if (isStandIn(node)) return [MARK];
  if (typeof node === "string" || typeof node === "number") {
    return [String(node)];
  }
  if (Array.isArray(node)) return node.flatMap((each) => read(each, run));
  if (!isVNode(node)) return giveUp();

  const { type, children } = node;
  if (type === Comment) return [];
  if (type === Static) return [{ raw: node }];
  if (type === Fragment || type === Text) return read(children, run);
  if (WRAPPERS.has(type)) return read(slotsOf(node).default?.(), run);
  if (isStandIn(type)) return giveUp();
  if (typeof type === "function") return callFunctional(node, run);
  if (typeof type !== "string") {
    const hole: Hole["hole"] = { found: [] };
    run.met.push(
      h(
        copyOf(type as ComponentOptions, hole, run),
        givenTo(node),
        slotsOf(node),
      ),
    );
    return [{ hole }];
  }

  // `h(tag, text)` with a stand-in for text, which Vue takes for props
  if (isStandIn(node.props)) return [{ tag: type, attrs: {}, kids: [MARK] }];

  const { textContent, ...attrs } = givenTo(node);
  if (node.dirs?.some(({ dir, value }) => dir === vShow && !value)) {
    attrs.style = [attrs.style, { display: "none" }];
  }
  const html = attrs.innerHTML;
  if (isStandIn(html)) delete attrs.innerHTML;
  const kids = read(isStandIn(html) ? html : (textContent ?? children), run);
  return [{ tag: type, attrs: mergeProps(attrs), kids }];
}

// Checks would be of made-up data, and a validator is the author's to run on their own
function unchecked(props: ComponentOptions["props"]) {
  if (!props || Array.isArray(props)) return props;
  const casts = new Set<unknown>([Boolean, String, Function]);
  return Object.fromEntries(
    Object.entries(props as Props).map(([name, rule]) => {
      const { type, default: fallback } = (
        rule && typeof rule === "object" && !Array.isArray(rule)
          ? rule
          : { type: rule }
      ) as { type?: unknown; default?: unknown };
      const types = [type].flat().filter((each) => casts.has(each));
      const kept = types.length ? { type: types } : {};
      return [
        name,
        fallback === undefined ? kept : { ...kept, default: fallback },
      ];
    }),
  );
}

/** `type` as a component that only leaves what it renders in `hole`. */
function copyOf(type: ComponentOptions, hole: Hole["hole"], run: Run) {
  // What either brings has hooks of its own, and an async one waits on a request
  if (type.mixins || type.extends || type.name === "AsyncComponentWrapper") {
    giveUp();
  }
  const props = unchecked(type.props);

  const reading = (render: (...args: unknown[]) => unknown, attrs: Props) =>
    function (this: unknown, ...args: unknown[]) {
      if (run.failed) return null;
      const outer = run.met;
      run.met = [];
      const found = read(render.apply(this, args), run);
      hole.found = type.inheritAttrs === false ? found : passOn(found, attrs);
      const { met } = run;
      run.met = outer;
      return met;
    };

  return defineComponent({
    name: type.name,
    inheritAttrs: false,
    props: props as never,
    emits: type.emits as never,
    setup(given: Props, { slots, attrs }) {
      let made: VNode | undefined;
      const make = () => {
        const scope = effectScope(true);
        run.scopes.push(scope);
        const context = { slots, attrs, emit: unheard, expose: () => {} };
        const state = scope.run(() => type.setup?.(given, context as never));
        if (typeof (state as Promise<unknown>)?.then === "function") {
          (state as Promise<unknown>).then(undefined, () => {});
          giveUp();
        }
        const render = typeof state === "function" ? state : type.render;
        if (!render) giveUp();
        const drawn = reading(render as never, attrs);
        return h(
          {
            ...type,
            ...NEVER,
            props,
            inheritAttrs: false,
            setup: () => (typeof state === "function" ? drawn : state),
            render: typeof state === "function" ? undefined : drawn,
          } as Component,
          { ...given, ...attrs },
          slots,
        );
      };
      return () => (run.failed ? null : (made ??= make()));
    },
  } as ComponentOptions);
}

const fill = (found: Found[]): Markup[] =>
  found.flatMap((each): Markup[] => {
    if (typeof each === "string" || "raw" in each) return [each];
    if ("hole" in each) return fill(each.hole.found);
    return [{ ...each, kids: fill(each.kids) }];
  });

const toNode = (node: Markup): VNodeChild => {
  if (typeof node === "string") return node;
  if ("raw" in node) return node.raw as VNode;
  return h(node.tag, node.attrs, node.kids.map(toNode));
};

/**
 * An app of its own to draw in, with the page's components and directives. Asking for what the page's app
 * provides, or plugins put on it, throws: made-up data written to a store or the page's title would stay.
 */
function apart(
  make: typeof createApp,
  context: AppContext,
  content: () => VNodeChild,
) {
  const asked = new Set<string | symbol>();
  const state = { failed: false, asked };
  const deny = () => {
    state.failed = true;
    return giveUp();
  };
  const refuse = (from: object, to: object) => {
    for (const key of Reflect.ownKeys(from)) {
      if (key in to || /DEVTOOLS/.test(String(key))) continue;
      Object.defineProperty(to, key, { get: deny });
    }
  };

  const app = make({
    setup() {
      // Refused, not left out, as Pinia would then find the page's by a global of its own
      const others = new Proxy(
        {},
        {
          has(_, key) {
            if (key in context.provides) return true;
            asked.add(key);
            return false;
          },
          get: deny,
        },
      );
      Object.setPrototypeOf(getCurrentInstance()!.appContext.provides, others);
      return content;
    },
  });
  refuse(context.app, app);
  refuse(context.config.globalProperties, app.config.globalProperties);
  const { components, directives } = context;
  for (const name in components) app.component(name, components[name]!);
  for (const name in directives) app.directive(name, directives[name]!);
  app.config.warnHandler = () => {};
  app.config.errorHandler = () => {
    state.failed = true;
  };
  return { app, state };
}

/** Whether a component around the skeleton provides any of these, which what was drawn went without. */
const missed = (asked: Set<string | symbol>) =>
  [...asked].some((key) => inject<unknown>(key, MARK) !== MARK);

type Drawn<T> = { result: T; asked: Set<string | symbol> };

/** Draws `slot` in the browser: what it gives is made out of the page, and taken apart once it's been read. */
function draw(slot: Slot, context: AppContext): Drawn<Markup[]> {
  const { value, close } = makeStandIn({ callable: false });
  const run: Run = { scopes: [], met: [], failed: false };
  let found: Found[] = [];
  const { app, state } = apart(createApp, context, () => {
    found = read(slot({ data: value }), run);
    return run.met;
  });
  const { asked } = state;
  app.config.errorHandler = () => {
    run.failed = true;
    close();
  };
  let result: Markup[] = [];
  try {
    // With an instance current, hooks and `inject` would be that one's
    if (getCurrentInstance()) giveUp();
    app.mount(document.createElement("div"));
    for (const scope of run.scopes) scope.stop();
    if (!run.failed && !state.failed) result = cleanMarkup(fill(found));
    app.unmount();
  } catch {
    result = [];
  }
  return { result: close() ? result : [], asked };
}

/** `node` as Vue's server can render it, with no listener of the page's on anything in it. */
function quiet<T>(node: T): T {
  if (isStandIn(node)) return node;
  if (Array.isArray(node)) return node.map(quiet) as T;
  if (!isVNode(node)) return node;
  const copy = cloneVNode(node) as VNode & { ssContent?: VNode | null };
  if (copy.props && !isStandIn(copy.props)) {
    copy.props = withoutListeners(copy.props);
  }
  const { children } = copy;
  if (Array.isArray(children)) copy.children = quiet(children);
  else if (children && typeof children === "object" && !isStandIn(children)) {
    copy.children = Object.fromEntries(
      Object.entries(children).map(([name, slot]) => [
        name,
        // With the data alone, as given a place to write to a compiled one gives no nodes back
        typeof slot === "function"
          ? (data: unknown) => quiet(slot(data))
          : slot,
      ]),
    );
  }
  if (copy.ssContent) copy.ssContent = quiet(copy.ssContent);
  return copy as T;
}

/** Draws `slot` on the server, where Vue compiles a template to write HTML. */
async function drawHTML(
  slot: Slot,
  context: AppContext,
): Promise<Drawn<string>> {
  // Out of `setup`, or a render function's `inject` would be the page's
  await null;
  const { value, close } = makeStandIn({ callable: false });
  const { app, state } = apart(createSSRApp, context, () =>
    quiet(slot({ data: value })),
  );
  const { asked } = state;
  try {
    const result = cleanHTML(await renderToString(app));
    return { result: close() && !state.failed ? result : "", asked };
  } catch {
    close();
    return { result: "", asked };
  }
}

/** Once for each skeleton. */
export const StandIn = defineComponent({
  name: "SkeletonStandIn",
  props: {
    slot: { type: Function as PropType<Slot>, required: true },
    id: String,
    remember: { type: Boolean, default: undefined },
    /** In server HTML, or hydrating it. */
    served: Boolean,
  },
  setup({ slot, id, remember, served }) {
    const { appContext } = getCurrentInstance()!;
    if (served) {
      // Hydration leaves the server's markup as it is, so no component is called again
      if (typeof window !== "undefined") {
        return () => h("div", { [ATTR_STANDIN]: "" });
      }
      return drawHTML(slot, appContext).then(({ result, asked }) => () => {
        const innerHTML = missed(asked) ? "" : result;
        return h("div", { [ATTR_STANDIN]: "", innerHTML });
      }) as never;
    }
    if (id !== undefined && remember !== false && hasShape(id)) {
      return () => null;
    }
    const root = shallowRef<Element>();
    let drawn: Drawn<Markup[]>;
    // Still before paint; any sooner, mounting an app would run the page's mounted hooks early
    watchPostEffect(() => (drawn = draw(slot, appContext)));
    // At once, as the skeleton is measured next
    onMounted(() => {
      if (!missed(drawn.asked)) {
        render(h(Fragment, drawn.result.map(toNode)), root.value!);
      }
    });
    return () => h("div", { ref: root, [ATTR_STANDIN]: "" });
  },
});
