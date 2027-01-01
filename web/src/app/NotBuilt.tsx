// SPDX-License-Identifier: AGPL-3.0-or-later
// A place that isn't here yet stands where it will be, and says where it is in the Windows app. So nobody searches in vain.
import { useEffect, useState } from "react";
import { Link } from "./Link";
import styles from "./NotBuilt.module.css";
import { isBuilt, modules, oldEntriesOf, type Place, placeOf } from "./places";

type OldNames = typeof import("./old-names.data");

/** The buttons and windows of the Windows app. A large table, so it comes when somebody needs it. */
export function useOldNames(isNeeded = true): OldNames | null {
  const [names, setNames] = useState<OldNames | null>(null);
  useEffect(() => {
    if (!isNeeded) return;
    let isHere = true;
    import("./old-names.data").then(
      (loaded) => isHere && setNames(loaded),
      () => {},
    );
    return () => {
      isHere = false;
    };
  }, [isNeeded]);
  return names;
}

/** What a place was called in the Windows app, and where it is there. */
export function OldNamesOf({
  place,
  address,
  lead,
}: {
  place: Place;
  address?: string | undefined;
  /** Stands above them, where there are any. */
  lead?: string;
}) {
  const names = useOldNames();
  const module = modules.find((one) => one.place === place.id);
  const old = oldEntriesOf(place.id, address);
  // On one page of many, such as Setup > Appointments > Operatories, the buttons of all the others say nothing.
  const isOne = address !== undefined && old.length === 1 && place.address.includes("{");
  const entries = isOne ? [] : (names?.entries ?? []).filter(([, , id]) => id === place.id);
  const windows = isOne ? [] : (names?.windows ?? []).filter(([, id]) => id === place.id);
  if (!module && old.length + entries.length + windows.length === 0) return null;
  return (
    <div className={styles.old}>
      {lead && <p>{lead}</p>}
      {module && <p>In the bar at the left: {module.short}</p>}
      {old.length > 0 && (
        <ul>
          {old.map((entry) => (
            <li key={entry.was}>{entry.was}</li>
          ))}
        </ul>
      )}
      {entries.length > 0 && (
        <details>
          <summary>{`Buttons and menus (${entries.length})`}</summary>
          <dl>
            {entries.map(([where, name, , now]) => (
              <div key={`${where} ${name}`}>
                <dt>{`${where}: ${name}`}</dt>
                <dd>{now}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {windows.length > 0 && (
        <details>
          <summary>{`Windows (${windows.length})`}</summary>
          <dl>
            {windows.map(([title, , does]) => (
              <div key={`${title} ${does}`}>
                <dt>{title}</dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}

export function NotBuilt({
  place,
  name,
  address,
  isPart,
}: {
  place: Place;
  name: string;
  address?: string | undefined;
  /** It stands in a panel, which has the name as its heading. */
  isPart?: boolean | undefined;
}) {
  return (
    <div className={isPart ? styles.part : styles.page}>
      {!isPart && <h1>{name}</h1>}
      <p>{place.what}.</p>
      {isBuilt(place.id) ? (
        <p>This is here, but has no page of its own.</p>
      ) : (
        <p className={styles.notice}>
          <strong>Not here yet: use the Windows app.</strong>
        </p>
      )}
      <OldNamesOf place={place} address={address} {...(!isBuilt(place.id) && { lead: "There it is at:" })} />
    </div>
  );
}

/** For what has no address, and as the answer to "where is ...?". */
export function Where({ id, isPart }: { id: string; isPart?: boolean }) {
  const place = placeOf(id);
  return place ? <NotBuilt place={place} name={place.title} isPart={isPart} /> : <NoPage />;
}

export const NoPage = () => (
  <div className={styles.page}>
    <h1>There is no such page</h1>
    <p>
      The address may be old or typed wrong. The search at the top finds every page, also by its old name. Or go to the{" "}
      <Link to="/appointments/book">appointment book</Link>.
    </p>
  </div>
);
