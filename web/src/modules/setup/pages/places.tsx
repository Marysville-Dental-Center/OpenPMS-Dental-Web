// SPDX-License-Identifier: AGPL-3.0-or-later
// Four small lists: each by the word in the address, or all of them.
import { useAddress } from "../../../app/address";
import styles from "../lists/Lists.module.css";
import { Counties, Sites, States, ZipCodes } from "../lists/Places";
import { SetupFrame } from "../SetupFrame";

const views = { sites: Sites, counties: Counties, "zip-codes": ZipCodes, states: States } as const;

export default function PlacesPage() {
  const [{ view }] = useAddress();
  const One = Object.hasOwn(views, view ?? "") ? views[view as keyof typeof views] : undefined;
  return (
    <SetupFrame>
      {One ? (
        <One key={view} />
      ) : (
        <div className={styles.places}>
          <Sites />
          <ZipCodes />
          <Counties />
          <States />
        </div>
      )}
    </SetupFrame>
  );
}
