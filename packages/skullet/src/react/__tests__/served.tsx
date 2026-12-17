import type { ReactNode } from "react";
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";
import { renderToString } from "react-dom/server";
import { Skeleton } from "../Skeleton";

/* What the hydration tests render in Node, through the `serve` command, then hydrate in the browser. */

type User = { name: string; bio: string; tags: string[] };

export const log: string[] = [];
const Size = createContext("small");

const Tag = memo(function Tag({ children }: { children: ReactNode }) {
  useEffect(() => void log.push("effect"));
  return <li>{children}</li>;
});

const ProfileCard = ({ user }: { user: User }) => {
  const [open] = useState(false);
  const size = useContext(Size);
  log.push("call");
  useLayoutEffect(() => void log.push("layout effect"));
  return (
    <section className={size} style={{ padding: 10 }}>
      <img src={user.name} alt="" width={40} height={40} />
      <h3>{user.name}</h3>
      <p>{open ? user.name : user.bio}</p>
      <ul>
        {user.tags.map((tag) => (
          <Tag key={tag}>{tag}</Tag>
        ))}
      </ul>
    </section>
  );
};

export const Page = ({ user = null }: { user?: User | null }) => (
  <Skeleton id="served-page" data={user}>
    {(data) => <ProfileCard user={data} />}
  </Skeleton>
);

export const serve = () => renderToString(<Page />);
