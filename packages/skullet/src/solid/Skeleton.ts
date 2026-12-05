import {
  createComponent,
  createEffect,
  createRoot,
  isPending,
  Loading,
  onCleanup,
  untrack,
  useContext,
  type Accessor,
  type Element as SolidElement,
} from "solid-js";
import { insert, isServer } from "@solidjs/web";
import { Reveal } from "../lib";
import { SkulletContext } from "./config";

export interface SkeletonProps<T> {
  /** Shows the skeleton, even over `data`. */
  loading?: boolean;
  /** Usually an async memo's value. A skeleton while it's not ready, `null` or `undefined`, and while a new value is pending. */
  data?: T | null;
  /** Stands in for `data` to draw the skeleton before any has loaded. */
  sample?: T;
  /** Remembers the shape under this key across visits. Read once. */
  id?: string;
  /** Set to `false` to neither store this shape nor draw from a stored one. Read once. */
  remember?: boolean;
  /** Read to screen readers while loading, in place of the skeleton — "Loading profile". Read once. */
  label?: string;
  /** Called once content has come in over a skeleton. */
  onReveal?: () => void;
  children: (data: Accessor<T>) => SolidElement;
}

/** A skeleton of its children while `data` loads, then a crossfade to them. Client-only. */
export function Skeleton<T>(props: SkeletonProps<T>): SolidElement {
  if (isServer) return null;

  const config = useContext(SkulletContext);
  const host = document.createElement("div");
  const reveal = new Reveal(host, {
    id: props.id,
    label: props.label,
    reveal: config?.reveal,
    remember: props.remember ?? config?.remember,
    onReveal: () => props.onReveal?.(),
  });
  const driven = "data" in props;
  const data = () => props.data as T;

  // Rendered once and kept live; its first read of `data` waits under its own boundary, not the page's
  const content = document.createElement("div");
  const waiting = document.createElement("template");
  insert(
    content,
    createComponent(Loading, {
      fallback: waiting,
      get children() {
        return props.children(data);
      },
    }),
  );

  let dispose: (() => void) | undefined;
  const sample = () => {
    dispose?.();
    if (props.sample === undefined) return undefined;
    return createRoot((done) => {
      dispose = done;
      const node = document.createElement("div");
      insert(
        node,
        props.children(() => props.sample as T),
      );
      return node;
    });
  };

  let state: "loading" | "shown";
  const show = () => {
    if (state === "shown") return;
    reveal.show(content, {
      data: untrack(data),
      rendered: driven,
      sample: props.sample !== undefined,
    });
    state = "shown";
  };
  const load = () => {
    if (state === "loading") return;
    // A skeleton over what was on screen takes its exact shape
    if (state === "shown")
      reveal.load(content.cloneNode(true), { exact: true, refetch: true });
    else reveal.load(sample());
    state = "loading";
  };

  const ready = !content.contains(waiting) && untrack(data) != null;
  if (untrack(() => props.loading) || (driven && !ready)) load();
  else show();

  createEffect(
    () =>
      !!props.loading ||
      (driven && (isPending(() => props.data) || props.data == null)),
    (loading) => (loading ? load() : show()),
  );
  onCleanup(() => {
    dispose?.();
    reveal.destroy();
  });

  return host;
}
