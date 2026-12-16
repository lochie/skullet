import { affects, createMemo, refresh } from "solid-js";
import { Skeleton } from "skullet/solid";

const LOCHIE = { name: "Lochie Axon", role: "Design engineer" };

const getUser = () =>
  new Promise((resolve) => setTimeout(() => resolve(LOCHIE), 1500));

export function App() {
  const user = createMemo(() => getUser());
  const reload = () => {
    affects(user);
    refresh(user);
  };

  return (
    <div class="container">
      <Skeleton id="user" data={user()} sample={LOCHIE}>
        {(user) => (
          <div class="card">
            <div class="avatar" />
            <div>
              <div class="name">{user().name}</div>
              <div class="role">{user().role}</div>
            </div>
          </div>
        )}
      </Skeleton>
      <button onClick={reload}>Reload</button>
    </div>
  );
}
