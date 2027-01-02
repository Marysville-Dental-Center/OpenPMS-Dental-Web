// SPDX-License-Identifier: AGPL-3.0-or-later
// Cards with settings, and the bar that saves what was changed in them: for Preferences, and for other pages of Setup that are made like it.
import { useState } from "react";
import { Link } from "../../../app/Link";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { groupsOf } from "../entries";
import { pagesShown, rowOf } from "./edit";
import { useInfos } from "./infos";
import styles from "./Preferences.module.css";
import { addressOfPage, noLanguage } from "./pages";
import type { Group, Row, Way } from "./rows";
import { Setting } from "./Setting";
import { Snapshots } from "./Snapshots";
import type { Preferences as Settings } from "./usePreferences";

export const Groups = ({ groups, settings }: { groups: readonly Group[]; settings: Settings }) => (
  <div className={styles.groups}>
    {groups.map((group) => (
      <Card key={group.title} title={group.title} level={3}>
        <Rows group={group} settings={settings} />
      </Card>
    ))}
  </div>
);

export function Rows({ group: { hint, rows }, settings }: { group: Group; settings: Settings }) {
  return (
    // One thing in the card, so that its lines lie close together.
    <div>
      {hint && <p className={styles.hint}>{hint}</p>}
      {rows.map((row) =>
        row.kind === "way" ? <To key={row.text} {...row} /> : <Choice key={row.name} row={row} settings={settings} />,
      )}
    </div>
  );
}

function Choice({ row, settings }: { row: Row; settings: Settings }) {
  const { lists, draft, faults, isLocked, lockOf, valueNow, change } = settings;
  const info = useInfos()[row.name];
  if (!lists) return null;
  const none = rowOf(noLanguage) as Row;
  return (
    <>
      <Setting
        row={row}
        value={valueNow(row)}
        before={draft[row.name] && (draft[row.name]?.before ?? row.without ?? "")}
        fault={faults[row.name]}
        why={lockOf(row)}
        practice={lists}
        info={info}
        onChange={(value) => void change(row, value)}
        other={{ value: valueNow(none), onChange: (value) => void change(none, value) }}
      />
      {row.name === "ClaimSnapshotRunTime" && <Snapshots see={settings.see} />}
      {row.name === "PatientPhoneUsePhonenumberTable" && !isLocked && (
        <div className={styles.way}>
          <span>The numbers of all patients</span>
          <Button busy={settings.isSyncing} onPress={() => void settings.syncPhones()}>
            Sync
          </Button>
        </div>
      )}
    </>
  );
}

const entries = groupsOf("Setup").flatMap((group) => group.entries);
function To({ text, to }: Way) {
  const entry = entries.find(({ name }) => name === to);
  return (
    <p className={styles.way}>
      <span>{text}</span>
      {entry && <Link to={entry.address}>{entry.name}</Link>}
    </p>
  );
}

/** At the foot, as soon as something was changed. */
export function Changed({ settings }: { settings: Settings }) {
  const { draft, faults, see, isSaving, save, discard } = settings;
  const [isTold, setTold] = useState(false);
  const count = Object.keys(draft).length;
  if (count === 0) return null;
  const wrong = Object.keys(faults);
  const places = wrong.map((name) => {
    const page = pagesShown(see).find(({ groups }) =>
      groups.some(({ rows }) => rows.some((row) => row.kind !== "way" && row.name === name)),
    );
    return { name, text: rowOf(name)?.text ?? name, page };
  });
  return (
    <section aria-label="What you changed" className={styles.bar} data-foot="">
      <strong role="status">{`${count} changed`}</strong>
      {isTold && places.length > 0 && (
        <span className={styles.fault}>
          {places.map(({ name, text, page }) => (
            <span key={name}>{page ? <Link to={addressOfPage(page)}>{text}</Link> : text} </span>
          ))}
          must be fixed first.
        </span>
      )}
      <Button
        kind="primary"
        busy={isSaving}
        onPress={() => {
          setTold(true);
          void save();
        }}
      >
        Save
      </Button>
      <Button onPress={discard}>Discard</Button>
    </section>
  );
}
