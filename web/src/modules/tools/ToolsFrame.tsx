// SPDX-License-Identifier: AGPL-3.0-or-later
// Around every page of the Tools: its title, and at the left the others.
import { useLocation } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { Link } from "../../app/Link";
import { troubleOf } from "../../app/problems";
import { type Blocked, blockedText } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { Icon } from "../../ui/Icon";
import { Empty, Failed } from "../../ui/States";
import { groups } from "./entries";
import styles from "./Tools.module.css";

export function ToolsFrame({
  title,
  actions,
  isFull,
  blocked,
  children,
}: {
  title: string;
  actions?: ReactNode;
  /** For a page that is one long list. */
  isFull?: boolean;
  /** Who lacks the right gets its name in the place of the page. */
  blocked?: Blocked;
  children?: ReactNode;
}) {
  const path = useLocation({ select: (location) => location.pathname });
  const why = blocked && blockedText(blocked);
  const list = useRef<HTMLElement>(null);
  // The list is longer than most windows: it begins where one is.
  useEffect(() => {
    // In braces: newer browsers give a promise back.
    list.current?.querySelector("[aria-current]")?.scrollIntoView?.({ block: "nearest" });
  }, []);
  return (
    <div className={`${styles.page} ${isFull ? styles.full : ""}`}>
      <PageHead title={title} actions={!why && actions} />
      <div className={styles.parts}>
        <nav ref={list} aria-label="Tools" className={styles.side}>
          <Link to="/tools" className={`${styles.entry} ${styles.back}`}>
            <Icon name="left" />
            All of Tools
          </Link>
          {groups.map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h2>{group.title}</h2>
              <ul>
                {group.tools.map(({ name, address }) => (
                  <li key={address}>
                    <Link to={address} className={styles.entry} aria-current={address === path ? "page" : undefined}>
                      {name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <div className={styles.column}>
          {why ? (
            <Empty title="You may not do this">
              <p>{why}</p>
            </Empty>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}

/** What couldn't be read, with the way to try again. */
export function Trouble({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} {...(onRetry && { onRetry })}>
      <p>{text}</p>
    </Failed>
  );
}
