// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Manage > E-mail: the practice's addresses, templates, autographs, and the layout of formatted emails.
import { useAddress } from "../../../app/address";
import { Segments } from "../../../ui/Segments";
import styles from "../Setup.module.css";
import { Addresses } from "./EmailAddresses";
import { Autographs, Master, Templates } from "./EmailTexts";

const views = {
  addresses: { text: "Addresses", Page: Addresses },
  templates: { text: "Templates", Page: Templates },
  autographs: { text: "Autographs", Page: Autographs },
  master: { text: "Master Template", Page: Master },
} as const;
type View = keyof typeof views;

export function Email() {
  const [address, setAddress] = useAddress();
  const view: View = Object.hasOwn(views, address.view ?? "") ? (address.view as View) : "addresses";
  const { Page } = views[view];
  return (
    <>
      <div className={styles.line}>
        <Segments
          label="Part"
          value={view}
          segments={(Object.keys(views) as View[]).map((value) => ({ value, text: views[value].text }))}
          onChange={(next) => setAddress({ view: next === "addresses" ? undefined : next })}
        />
      </div>
      <Page />
    </>
  );
}
