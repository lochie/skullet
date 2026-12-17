import { act, type ReactNode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { bonesIn } from "@skullet/test-cases";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forgetShapes } from "../../lib";
import { mask } from "../../lib/visit";
import { Skeleton } from "../Skeleton";
import { renderStandIn } from "../standin";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// Whatever shape an app's data is
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Render = (data: Any) => ReactNode;

let root: Root | null = null;
let container: HTMLElement;

const render = (ui: ReactNode) => act(() => root!.render(ui));
const ghost = () => container.querySelector("[skullet-ghost]")!;
const fellBack = () =>
  ghost().hasAttribute("skullet-inactive") && !ghost().childElementCount;
const html = (fn: Render) => {
  const node = renderStandIn(fn);
  return node === null ? null : renderToString(<>{node}</>);
};

let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  error = vi.spyOn(console, "error");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  container = document.body.appendChild(document.createElement("div"));
  container.style.width = "340px";
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  expect(error).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
});

it("draws a function's own markup, with three rows to a list", async () => {
  render(
    <Skeleton data={null as Any}>
      {(post: Any) => (
        <article>
          <h2>{post.title}</h2>
          <p>{post.body}</p>
          <ul>
            {post.tags.map((tag: Any) => (
              <li key={tag.id}>{tag.name.toUpperCase()}</li>
            ))}
          </ul>
        </article>
      )}
    </Skeleton>,
  );
  await Promise.resolve();
  expect(ghost().innerHTML).toBe(
    "<article><h2></h2><p></p><ul><li></li><li></li><li></li></ul></article>",
  );
  expect(ghost().hasAttribute("skullet-inactive")).toBe(false);
  expect(bonesIn(container).length).toBeGreaterThan(5);
});

it("takes made-up values out of attributes, and keeps the rest", () => {
  expect(
    html((user) => (
      <a
        href={`/users/${encodeURIComponent(user.id)}`}
        id={user.id}
        title="Profile"
        className={`row is-${user.status}`}
        style={{ width: `${user.score * 10}%`, color: "red" }}
        onClick={() => user.open()}
      >
        <img src={user.avatar} alt={user.name} width={40} height={40} />
      </a>
    )),
  ).toBe(
    `<a title="Profile" class="row" style="color:red"><img width="40" height="40" alt=""/></a>`,
  );
  expect(
    html((user) => (
      <input value={user.name} checked={false} onChange={() => {}} />
    )),
  ).toBe(`<input/>`);
});

it("keeps fixed words beside made-up ones, and fills a div that has only those", () => {
  expect(html((user) => <p>Joined {user.year}</p>)).toContain("Joined ");
  expect(html((user) => <p>{`${user.first} ${user.last}`}</p>)).toBe("<p></p>");
  expect(html((user) => <p>${user.price * 2}</p>)).toBe("<p></p>");
  expect(html((user) => <div>{user.name}</div>)).toBe(
    "<div>000000 00000</div>",
  );
});

it("never gives a component a stand-in, in any form", () => {
  const seen = vi.fn();
  const Spy = (props: Record<string, unknown>) => {
    seen(props);
    return null;
  };
  const cases: Render[] = [
    (user) => <Spy user={user} />,
    (user) => <Spy id={user.id} />,
    (user) => <Spy path={`/users/${user.id}`} />,
    (user) => <Spy total={user.count + 1} size={user.count * 2} />,
    (user) => <Spy options={{ deep: [user.id] }} />,
    (user) => <Spy load={() => user.id} />,
    (user) => <Spy>{user.name}</Spy>,
    (user) => (
      <p>
        <Spy {...{ date: new Date(user.date) }} />
      </p>
    ),
  ];
  for (const each of cases) {
    render(
      <Skeleton key={String(each)} data={null as Any}>
        {each}
      </Skeleton>,
    );
    expect(fellBack(), String(each)).toBe(true);
  }
  expect(seen).not.toHaveBeenCalled();
});

it("keeps a component that needs no data", () => {
  const Card = ({ children }: { children?: ReactNode }) => (
    <section>{children}</section>
  );
  expect(
    html((user) => (
      <Card>
        <h3>{user.name}</h3>
      </Card>
    )),
  ).toBe("<section><h3></h3></section>");
});

it.each<[string, Render]>([
  [
    "throws",
    () => {
      throw new Error("No");
    },
  ],
  ["formats a date", (post) => <p>{new Date(post.date).toISOString()}</p>],
  [
    "follows fields for ever",
    (node) => {
      while (node) node = node.next;
      return <p />;
    },
  ],
  [
    "loops on a field",
    (queue) => {
      while (queue.length) queue.pop();
      return <p />;
    },
  ],
  [
    "catches the limit and carries on",
    (queue) => {
      try {
        while (queue.length) queue.pop();
      } catch {
        return <p>Fine</p>;
      }
    },
  ],
  [
    "draws a tree of itself",
    function tree(node: Any): ReactNode {
      return <ul>{node.children.map((child: Any) => tree(child))}</ul>;
    },
  ],
  [
    "makes too much",
    () => Array.from({ length: 5000 }, () => <br key="same" />),
  ],
])("falls back to the generic lines when it %s", (_, each) => {
  render(<Skeleton data={null as Any}>{each}</Skeleton>);
  expect(fellBack()).toBe(true);
});

it("calls the function with nothing made up when there's something better", async () => {
  const made = vi.fn();
  const name = (user: Any) => {
    if (typeof user === "function") made();
    return <p>{user.name}</p>;
  };
  const ada = { name: "Ada" };

  render(
    <Skeleton data={null as Any} sample={ada}>
      {name}
    </Skeleton>,
  );
  expect(ghost().textContent).toBe("Ada");

  const ui = (data: Any) => (
    <Skeleton key="shown" id="user" data={data}>
      {name}
    </Skeleton>
  );
  render(ui(ada));
  render(ui(null));
  expect(ghost().textContent).toBe("Ada");

  // Away and back, so only the remembered shape is left
  render(null);
  render(ui(null));
  expect(container.querySelector("[skullet-snapshot]")!.textContent).toBe(
    mask("Ada"),
  );
  expect(made).not.toHaveBeenCalled();
});

it("hydrates what the server drew", () => {
  const ui = (
    <Skeleton id="served" data={null as Any}>
      {(user: Any) => (
        <div className={user.kind}>
          <h3>{user.name}</h3>
          <p>
            {user.city}, joined {user.year}
          </p>
        </div>
      )}
    </Skeleton>
  );
  const server = document.body.appendChild(document.createElement("div"));
  server.innerHTML = renderToString(ui);
  error.mockClear(); // React's, for rendering a layout effect as a server would
  const drawn = server.querySelector("[skullet-ghost]")!;
  const before = drawn.innerHTML;
  expect(before).toContain("<h3></h3>");
  let hydrated: Root;
  act(() => {
    hydrated = hydrateRoot(server, ui);
  });
  expect(server.querySelector("[skullet-ghost]")).toBe(drawn);
  expect(drawn.innerHTML).toBe(before);
  act(() => hydrated.unmount());
});
