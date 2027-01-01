// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures of the insurance cards that the patient took with the form, above its lines, to compare with what was read from them
// (the four pictures of FormSheetImport). Each opens whole in a tab of its own, and they fold away when the lines need the room.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useFile } from "../../../app/files";
import { useRights } from "../../../app/rights";
import { shortDate } from "../../../ui/dates";
import { Locked } from "../../../ui/States";
import { useAddressOf } from "../fill/Pictures";
import styles from "./Import.module.css";

type Card = Schemas["PatientFormImportWindow"]["InsuranceCards"][number];
const sides: readonly (readonly [Card["ImageCaptureType"], string])[] = [
  ["PrimaryInsFront", "Primary, front"],
  ["PrimaryInsBack", "Primary, back"],
  ["SecondaryInsFront", "Secondary, front"],
  ["SecondaryInsBack", "Secondary, back"],
];

export function Cards({ cards }: { cards: readonly Card[] }) {
  const { isKnown, missing } = useRights();
  // Of each side the one from which the lines are filled in too.
  const shown = sides.flatMap(([side, name]) => {
    const card = cards.find((one) => one.ImageCaptureType === side);
    return card ? [{ card, name }] : [];
  });
  if (shown.length === 0 || !isKnown) return null;
  const blocked = missing("ImagingModule");
  return (
    <section className={styles.cards} aria-label="Insurance cards">
      <details open>
        <summary>Insurance cards</summary>
        {blocked.needs || blocked.why ? (
          <Locked {...blocked} />
        ) : (
          <div className={styles.sides}>
            {shown.map(({ card, name }) => (
              <Picture key={card.DocNum} card={card} name={name} />
            ))}
          </div>
        )}
      </details>
    </section>
  );
}

function Picture({ card: { DocNum, DateCreated }, name }: { card: Card; name: string }) {
  const { file, error, isReading } = useFile("getDocumentFile", { Path: { DocNum } });
  const address = useAddressOf(file);
  const [isBroken, setBroken] = useState(false);
  const words = [name, shortDate(DateCreated?.slice(0, 10))].filter(Boolean).join(" · ");
  return (
    <figure className={styles.card}>
      {address && !isBroken ? (
        <a href={`/images/${DocNum}`} target="_blank" rel="noopener">
          <img src={address} alt={`Insurance card: ${name}`} onError={() => setBroken(true)} />
        </a>
      ) : (
        <span className={styles.none}>{error || isBroken ? "Can't be shown here" : isReading ? "Loading" : ""}</span>
      )}
      <figcaption>{words}</figcaption>
    </figure>
  );
}
