// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MouseEvent } from "react";
import { Icon, type IconName } from "./Icon";
import styles from "./Tabs.module.css";

export interface Tab {
  text: string;
  icon?: IconName;
  /** Each tab is a page with an address, so that Ctrl and the middle button open it beside. */
  address: string;
  /** The key that leads there. */
  keys?: string;
}

/** The parts of one record. They are links: Tab and Enter, as everywhere on the web. */
export function Tabs({
  label,
  tabs,
  now,
  onGo,
}: {
  label: string;
  tabs: readonly Tab[];
  /** The address of the one that shows. */
  now: string | undefined;
  onGo: (address: string) => void;
}) {
  const follow = (event: MouseEvent, address: string) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onGo(address);
  };
  return (
    <nav aria-label={label} className={styles.tabs}>
      {tabs.map(({ text, icon, address, keys }) => (
        <a
          key={address}
          href={address}
          className={styles.tab}
          aria-current={address === now ? "page" : undefined}
          aria-keyshortcuts={keys}
          onClick={(event) => follow(event, address)}
        >
          {icon && <Icon name={icon} />}
          {text}
        </a>
      ))}
    </nav>
  );
}
