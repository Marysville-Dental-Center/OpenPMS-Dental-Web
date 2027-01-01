// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup, Lists, Reports, Tools, Help: a page with everything that stood in the menu, in its old order, and a field that filters it.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { TextField } from "../ui/Field";
import { Segments } from "../ui/Segments";
import { Link } from "./Link";
import styles from "./MenuPage.module.css";
import { usePatient } from "./patient";
import { addressFor, isBuilt, type MenuName, menuOf, type OldEntry, placeOf } from "./places";

/** They stand together behind the gear. */
const settings = (["Setup", "Lists", "Tools"] as const).map((name) => ({ value: name, text: name }));

export function MenuPage({ name }: { name: MenuName }) {
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const { PatNum } = usePatient();
  const { parts, gone } = menuOf(name);
  useEffect(() => field.current?.focus(), []);

  const wanted = filter.trim().toLowerCase();
  const fits = (entry: OldEntry, title = "") => `${title} ${entry.name} ${entry.now}`.toLowerCase().includes(wanted);
  const shown = parts
    .map(({ title, entries }) => ({ title, entries: entries.filter((entry) => fits(entry, title)) }))
    .filter(({ entries }) => entries.length > 0);
  const goneShown = gone.filter((entry) => fits(entry));
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1>{name}</h1>
        {(name === "Setup" || name === "Lists" || name === "Tools") && (
          <Segments
            label="Part"
            value={name}
            segments={settings}
            onChange={(next) => router.history.push(`/${next.toLowerCase()}`)}
          />
        )}
        <TextField
          ref={field}
          label={`Filter ${name}`}
          labelHidden
          type="search"
          placeholder="Filter"
          letters={24}
          value={filter}
          onChange={setFilter}
        />
      </header>
      {shown.length === 0 && goneShown.length === 0 && (
        <p>{`Nothing in ${name} has these words. The search at the top looks everywhere.`}</p>
      )}
      <div className={styles.parts}>
        {shown.map(({ title, entries }) => (
          <section key={title} aria-label={title}>
            <h2>{title}</h2>
            <ul>
              {entries.map((entry) => (
                <li key={entry.was}>
                  <Link to={addressFor(entry.place, entry.now, PatNum) ?? "/"}>{entry.name}</Link>
                  {!isBuilt(entry.place) && <span className={styles.mark}>Windows app</span>}
                  {/* Somewhere else than in this menu: say where, so that one goes there directly the next time. */}
                  {!entry.now.startsWith(name) && placeOf(entry.place) && (
                    <span className={styles.moved}>{`Now: ${entry.now}`}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {goneShown.length > 0 && (
        <details className={styles.gone} open={wanted !== ""}>
          <summary>{`No longer needed (${goneShown.length})`}</summary>
          <dl>
            {goneShown.map((entry) => (
              <div key={entry.was}>
                <dt>{entry.name}</dt>
                <dd>{entry.now}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}
