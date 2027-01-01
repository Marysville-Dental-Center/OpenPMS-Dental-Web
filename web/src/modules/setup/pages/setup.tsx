// SPDX-License-Identifier: AGPL-3.0-or-later
// All settings on one page, under their old names and in their old order; Lists and Tools on the same page.
import type { PageProps } from "../../../app/built";
import { Link } from "../../../app/Link";
import { type Entry, goneFrom, groupsOf, type Part, parts } from "../entries";
import styles from "../Setup.module.css";
import { Gone, SetupFrame } from "../SetupFrame";

export default function Setup({ page }: PageProps) {
  const part: Part = parts.find((one) => one.toLowerCase() === page) ?? "Setup";
  const groups = groupsOf(part);
  const gone = goneFrom(part);
  const side = (
    <nav aria-label="Parts of Setup" className={styles.side}>
      {parts.map((one) => (
        <Link
          key={one}
          to={`/${one.toLowerCase()}`}
          className={styles.entry}
          aria-current={one === part ? "page" : undefined}
        >
          {one}
        </Link>
      ))}
      <h2>In this part</h2>
      <ul>
        {groups.map(({ title }) => (
          <li key={title}>
            <button
              type="button"
              className={styles.entry}
              onClick={() => {
                const card = document.getElementById(idOf(title));
                card?.scrollIntoView?.({ block: "start" });
                card?.querySelector<HTMLElement>("a")?.focus();
              }}
            >
              {title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
  return (
    <SetupFrame title={part} side={side}>
      <div className={styles.cards}>
        {groups.map(({ title, entries }) => (
          <section key={title} id={idOf(title)} aria-label={title}>
            <h2>{title}</h2>
            <ul>
              {entries.map((entry) => (
                <One key={entry.name} {...entry} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {gone.length > 0 && (
        <details className={styles.gone}>
          <summary>{`No longer needed (${gone.length})`}</summary>
          <Gone rows={gone} />
        </details>
      )}
    </SetupFrame>
  );
}

const idOf = (title: string) => `part-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;

const One = ({ name, address, elsewhere, isBuilt }: Entry) => (
  <li>
    <Link to={address}>{name}</Link>
    {elsewhere && <span className={styles.where}>{` · in ${elsewhere}`}</span>}
    {!isBuilt && <span className={styles.where}> · Windows app</span>}
  </li>
);
