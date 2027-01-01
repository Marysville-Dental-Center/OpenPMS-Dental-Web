// SPDX-License-Identifier: AGPL-3.0-or-later
// What a page is made of: its title row, cards on the quiet ground, and within them names with their values.
import { type ReactNode, useId, useState } from "react";
import { Button } from "./Button";
import styles from "./Card.module.css";
import type { IconName } from "./Icon";
import { Tile } from "./Mark";

/** The first row of a page: what it is, filters or views beside it, and at the right what one can do. */
export function PageHead({
  title,
  about,
  children,
  actions,
}: {
  title: string;
  /** A few quiet words behind the title: how many, since when. */
  about?: ReactNode;
  /** Beside the title: the way to another day, Segments, a filter. */
  children?: ReactNode;
  /** One filled button at most, two others, and a menu with the rest. */
  actions?: ReactNode;
}) {
  return (
    <header className={styles.pageHead}>
      <div className={styles.begin}>
        <h1>{title}</h1>
        {children}
        {about && <span className={styles.about}>{about}</span>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}

/** One subject on a page. */
export function Card({
  title,
  icon,
  level = 2,
  actions,
  isFlush,
  children,
}: {
  title: string;
  /** In a tile before the title, for a card that one looks for. */
  icon?: IconName;
  /** Of the heading: 2 on a page, 3 below a heading of the page. */
  level?: 2 | 3;
  /** What can be done with the thing in this card. */
  actions?: ReactNode;
  /** For a list that reaches from edge to edge. */
  isFlush?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const Heading = `h${level}` as const;
  return (
    <section className={`${styles.card} ${isFlush ? styles.flush : ""}`} aria-labelledby={id}>
      <div className={styles.head}>
        <div className={styles.begin}>
          {icon && <Tile icon={icon} />}
          <Heading id={id}>{title}</Heading>
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export interface Fact {
  name: string;
  /** Nothing, or an empty text: the line shows only with "Show all". */
  value: ReactNode;
}

const isEmpty = ({ value }: Fact) => value === null || value === undefined || value === "" || value === false;

/** Small names with their values beside them. Those without a value are left out until somebody asks for all. */
export function Facts({
  facts,
  isWide,
}: {
  facts: readonly Fact[];
  /** Two beside each other where there is room: for a card over the whole page. */
  isWide?: boolean;
}) {
  const [isAll, setAll] = useState(false);
  const empty = facts.filter(isEmpty).length;
  const shown = isAll ? facts : facts.filter((fact) => !isEmpty(fact));
  return (
    <div className={`${styles.facts} ${isWide ? styles.two : ""}`}>
      {shown.length > 0 && (
        <dl>
          {shown.map((fact) => (
            <div key={fact.name}>
              <dt>{fact.name}</dt>
              <dd>{isEmpty(fact) ? <span className={styles.about}>Nothing entered</span> : fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {empty > 0 && (
        <Button kind="subtle" onPress={() => setAll(!isAll)}>
          {isAll ? "Show only what is entered" : `Show all (${empty} more)`}
        </Button>
      )}
    </div>
  );
}
