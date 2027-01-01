// SPDX-License-Identifier: AGPL-3.0-or-later
// One page as the scanner gave it, turned as it will be filed.
import { useId, useState } from "react";
import { readScanPage } from "../../../api/scans";
import { wordsFor } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { Loading } from "../../../ui/States";
import { useAddress } from "../Still";
import { useLoaded } from "../useLoaded";
import type { ScannedPage } from "./pages";
import styles from "./Scan.module.css";

export function PageOfScan({
  scan,
  page,
  place,
  last,
  isFixed,
  onTurn,
  onMove,
  onLeaveOut,
}: {
  scan: string;
  page: ScannedPage;
  /** In the document, from 1. Null: it is left out. */
  place: number | null;
  /** It stands at this end of the list. */
  last: { isFirst: boolean; isLast: boolean };
  /** Nothing of it can be changed now. */
  isFixed: boolean;
  onTurn: () => void;
  onMove: (by: -1 | 1) => void;
  onLeaveOut: () => void;
}) {
  const { number, turned, isOut } = page;
  const [isLarge, setLarge] = useState(false);
  const id = useId();
  const name = `page ${number}`;
  const picture = useLoaded((signal) => readScanPage(scan, number, { signal, background: true }), "");
  return (
    <li className={`${styles.page} ${isLarge ? styles.large : ""} ${isOut ? styles.out : ""}`} aria-labelledby={id}>
      {picture.is === "here" ? (
        <button
          type="button"
          className={styles.picture}
          aria-pressed={isLarge}
          aria-label={`Show ${name} large`}
          onClick={() => setLarge(!isLarge)}
        >
          <Picture file={picture.value} turned={turned} />
        </button>
      ) : (
        <div className={styles.picture}>
          {picture.is === "waiting" ? <Loading /> : <p role="alert">{wordsFor(picture.error)}</p>}
        </div>
      )}
      <p id={id} className={styles.name}>
        <strong>{place === null ? "Left out" : `Page ${place}`}</strong>
        {place !== number && <span>{` · came as number ${number}`}</span>}
      </p>
      <span className={styles.acts}>
        {picture.is === "failed" && <Button onPress={picture.again}>Retry</Button>}
        <Button
          kind="subtle"
          icon="up"
          iconOnly
          why={last.isFirst ? "It is the first." : undefined}
          busy={isFixed}
          onPress={() => onMove(-1)}
        >{`Move ${name} up`}</Button>
        <Button
          kind="subtle"
          icon="down"
          iconOnly
          why={last.isLast ? "It is the last." : undefined}
          busy={isFixed}
          onPress={() => onMove(1)}
        >{`Move ${name} down`}</Button>
        <Button kind="subtle" busy={isFixed} aria={{ "aria-label": `Turn ${name} to the right` }} onPress={onTurn}>
          Turn
        </Button>
        <Button
          kind="subtle"
          busy={isFixed}
          aria={{ "aria-label": isOut ? `Take in ${name} again` : `Leave out ${name}` }}
          onPress={onLeaveOut}
        >
          {isOut ? "Take in" : "Leave out"}
        </Button>
      </span>
    </li>
  );
}

function Picture({ file, turned }: { file: Blob; turned: number }) {
  const address = useAddress(file);
  return address && <img src={address} alt="" data-turned={turned} />;
}
