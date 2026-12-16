import { Fragment } from "react";
import { Skeleton } from "skullet/react";

import styles from "./styles.module.scss";
import { useLoad } from "../parts/use-load";
import { Demo } from "@/components/demo";

type Event = { time: string; title: string };

const DAY: Event[] = [
  { time: "07:00", title: "Morning swim" },
  { time: "09:30", title: "Stand-up" },
  { time: "12:00", title: "Lunch with Ada" },
  { time: "15:00", title: "Design review" },
];

const Schedule = () => {
  const events = useLoad(DAY, 1200);

  return (
    <Skeleton data={events} sample={DAY}>
      {(events) => (
        <table className={styles.schedule}>
          <tbody>
            {events.map((event, i) => (
              <Fragment key={event.time}>
                {i > 0 && (
                  <tr skullet-ignore="" className={styles.rule}>
                    <td colSpan={2}>
                      {/* An element with no children is hidden while loading, line and all */}
                      <span />
                    </td>
                  </tr>
                )}
                <tr>
                  <th scope="row">{event.time}</th>
                  <td>{event.title}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </Skeleton>
  );
};

/** Rows that only draw a line: ignored, they stay as thin loading as loaded. */
export const SpacersDemo = () => (
  <Demo hint="Click to reload">
    <Schedule />
  </Demo>
);
