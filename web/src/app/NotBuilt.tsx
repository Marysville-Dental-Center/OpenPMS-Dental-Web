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
export function OldNamesOf({ place, address }: { place: Place; address?: string | undefined }) {
  const names = useOldNames();
  const module = modules.find((one) => one.place === place.id);
  const old = oldEntriesOf(place.id, address);
  // On one page of many, such as Setup > Appointments > Operatories, the buttons of all the others say nothing.
  const isOne = address !== undefined && old.length === 1 && place.address.includes("{");
  const entries = isOne ? [] : (names?.entries ?? []).filter(([, , id]) => id === place.id);
  const windows = isOne ? [] : (names?.windows ?? []).filter(([, id]) => id === place.id);
  return (
    <div className={styles.old}>
      {module && <p>In the bar at the side: {module.short}</p>}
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

export function NotBuilt({ place, name, address }: { place: Place; name: string; address?: string | undefined }) {
  return (
    <div className={styles.page}>
      <h1>{name}</h1>
      <p>{place.what}.</p>
      {isBuilt(place.id) ? (
        <p>This is here, but has no page of its own.</p>
      ) : (
        <p className={styles.notice}>
          <strong>Not here yet: use the Windows app.</strong> There it is at:
        </p>
      )}
      <OldNamesOf place={place} address={address} />
    </div>
  );
}

/** For what has no address, and as the answer to "where is ...?". */
export function Where({ id }: { id: string }) {
  const place = placeOf(id);
  return place ? <NotBuilt place={place} name={place.title} /> : <NoPage />;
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
