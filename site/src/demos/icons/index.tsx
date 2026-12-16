import { Skeleton } from "skullet/react";

import styles from "./styles.module.scss";
import { Mascot } from "@/components/mascot";
import { useLoad } from "../parts/use-load";

const ICONS = {
  calendar: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="3" />
      <path d="M8 2.5v4M16 2.5v4M3 10h18M8 15h3" />
    </>
  ),
  photos: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <circle cx="8.75" cy="8.75" r="1.75" />
      <path d="M3.5 17.5l4.5-4 3.5 3 4.5-5 4.5 4.5" />
    </>
  ),
  mail: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="3" />
      <path d="M3.5 7.5l8.5 6 8.5-6" />
    </>
  ),
  location: (
    <>
      <path d="M12 21.5c4.5-4.5 7-8 7-11.5a7 7 0 1 0-14 0c0 3.5 2.5 7 7 11.5z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  chevron: <path d="M9 6l6 6-6 6" />,
};

type IconName = keyof typeof ICONS;

const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {ICONS[name]}
  </svg>
);

type Access = { icon: IconName; label: string; hint: string };

const ACCESS: Access[] = [
  { icon: "calendar", label: "Calendar", hint: "Add events" },
  { icon: "photos", label: "Photos", hint: "Selected albums" },
  { icon: "mail", label: "Mail", hint: "Send a weekly summary" },
  { icon: "location", label: "Location", hint: "While using the app" },
];

export const IconsDemo = () => {
  const access = useLoad(ACCESS, 1200);

  return (
    <div>
      <Skeleton data={access} sample={ACCESS} label="Loading app access">
        {(access) => (
          <div className={styles.access}>
            <div className={styles.app}>
              <Mascot size={112} still />
              <span className={styles.name}>Skullet</span>
            </div>
            <ul className={styles.list}>
              {access.map(({ icon, label, hint }) => (
                <li key={label}>
                  <Icon name={icon} />
                  <div className={styles.text}>
                    <span className={styles.label}>{label}</span>
                    <span className={styles.hint}>{hint}</span>
                  </div>
                  <span className={styles.chevron}>
                    <Icon name="chevron" size={16} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Skeleton>
    </div>
  );
};
