// SPDX-License-Identifier: AGPL-3.0-or-later
// All that stood in the menu Tools: what belongs here, what is somewhere else now, and what nobody needs any more.
import { useState } from "react";
import { Link } from "../../app/Link";
import { usePatient } from "../../app/patient";
import { addressFor, isBuilt, menuOf, type OldEntry } from "../../app/places";
import { Card, PageHead } from "../../ui/Card";
import { TextField } from "../../ui/Field";
import { groups } from "./entries";
import styles from "./Tools.module.css";

/** Everything of the menu that isn't one of these pages itself. */
function restOfMenu(): { moved: readonly OldEntry[]; gone: readonly OldEntry[] } {
  const own = new Set(groups.flatMap(({ tools }) => tools.map(({ address }) => address)));
  const { parts, gone } = menuOf("Tools");
  const entries = parts.flatMap((part) => part.entries);
  return { moved: entries.filter((one) => !own.has(addressFor(one.place, one.now) ?? "")), gone };
}

export function AllTools() {
  const [typed, setTyped] = useState("");
  const { PatNum } = usePatient();
  const wanted = typed.trim().toLowerCase();
  const fits = (...texts: string[]) => texts.join(" ").toLowerCase().includes(wanted);
  const { moved, gone } = restOfMenu();
  const shown = groups
    .map(({ title, tools }) => ({ title, tools: tools.filter(({ name }) => fits(title, name)) }))
    .filter(({ tools }) => tools.length > 0);
  const elsewhere = moved.filter(({ name, now }) => fits(name, now));
  const over = gone.filter(({ name, now }) => fits(name, now));
  return (
    <div className={styles.page}>
      <PageHead title="Tools">
        <nav aria-label="Parts of Setup" className={styles.ways}>
          <Link to="/setup">Setup</Link>
          <Link to="/lists">Lists</Link>
          <Link to="/tools" aria-current="page">
            Tools
          </Link>
        </nav>
        <TextField
          label="Filter Tools"
          labelHidden
          type="search"
          placeholder="Filter"
          letters={24}
          value={typed}
          onChange={setTyped}
        />
      </PageHead>
      {shown.length + elsewhere.length + over.length === 0 && (
        <p>Nothing in Tools has these words. The search at the top looks everywhere.</p>
      )}
      <div className={styles.cards}>
        {shown.map(({ title, tools }) => (
          <Card key={title} title={title}>
            <ul className={styles.plain}>
              {tools.map(({ name, address }) => (
                <li key={address}>
                  <Link to={address}>{name}</Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
        {elsewhere.length > 0 && (
          <Card title="Somewhere else now">
            <ul className={styles.plain}>
              {elsewhere.map(({ name, now, was, place }) => (
                <li key={was}>
                  <Link to={addressFor(place, now, PatNum) ?? "/"}>{name}</Link>
                  <p className={styles.quiet}>{`${now}${isBuilt(place) ? "" : " · Windows app"}`}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {over.length > 0 && (
          <Card title="No longer needed">
            <ul className={styles.plain}>
              {over.map(({ name, now, was }) => (
                <li key={was}>
                  {name}
                  <p className={styles.quiet}>{now}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
