import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { Skeleton, SkeletonBox, SkulletProvider } from "../../react";
import { SAMPLE, type App, type Options, type User } from "./app";

let mounted: Root;
let set: (user: User | null) => void;

export const Page = ({
  nonce,
  theme,
  box,
  styles,
  sample,
}: Options & { sample: boolean }) => {
  const [user, setUser] = useState<User | null>(null);
  set = (next) => flushSync(() => setUser(next));
  return (
    <SkulletProvider nonce={nonce} theme={theme} styles={styles}>
      <Skeleton id="user" data={user} sample={sample ? SAMPLE : undefined}>
        {(shown) => (
          <div className="card">
            <p style={sample ? undefined : { width: 120, height: 30 }}>
              {shown.name}
            </p>
          </div>
        )}
      </Skeleton>
      {box && <SkeletonBox width={80} height={20} />}
    </SkulletProvider>
  );
};

export const app: App = {
  mount(root, options, hydrate) {
    const page = <Page {...options} sample={hydrate && !options.bare} />;
    if (hydrate) flushSync(() => void hydrateRoot(root, page));
    else {
      mounted = createRoot(root);
      mounted.render(page);
    }
    return (user) => set(user);
  },
  unmount: () => mounted.unmount(),
};
