// SPDX-License-Identifier: AGPL-3.0-or-later
// What two people have changed at the same time, side by side, until somebody has chosen for each what stays.
import { Button } from "../../../../ui/Button";
import { Card } from "../../../../ui/Card";
import { type Clash, changesOf, type FieldDef } from "./draft";
import styles from "./Editor.module.css";
import { fieldName, kindOfField, propertyNames } from "./rules";

const said = (value: unknown): string =>
  value === true
    ? "Yes"
    : value === false
      ? "No"
      : value === null || value === undefined || value === ""
        ? "—"
        : String(value);

/** Only what is different from what it was. */
function changed(was: FieldDef, now: FieldDef | null): string {
  if (!now) return "Deleted";
  return Object.entries(changesOf(was, now))
    .filter(([name]) => name !== "SheetFieldDefNum" && name !== "SheetDefNum")
    .map(([name, value]) => `${name}: ${said(value)}`)
    .join(", ");
}

const named = (clash: Clash): string =>
  clash.of === "property"
    ? (propertyNames[clash.name] ?? clash.name)
    : `${kindOfField(clash.was.FieldType)} ${fieldName(clash.was)}`;

export function Clashes({
  clashes,
  onSettle,
}: {
  clashes: readonly Clash[];
  onSettle: (clash: Clash, isMine: boolean) => void;
}) {
  return (
    <Card title="You both changed this" icon="alert">
      <table className={styles.clashes}>
        <thead>
          <tr>
            <th scope="col">What</th>
            <th scope="col">Yours</th>
            <th scope="col">Theirs</th>
          </tr>
        </thead>
        <tbody>
          {clashes.map((clash) => {
            const isField = clash.of === "field";
            const what = named(clash);
            return (
              <tr key={clash.id}>
                <th scope="row">{what}</th>
                <td>
                  <p>{isField ? changed(clash.was, clash.mine) : said(clash.mine)}</p>
                  <Button onPress={() => onSettle(clash, true)}>
                    Keep yours<span className="only-read">{`: ${what}`}</span>
                  </Button>
                </td>
                <td>
                  <p>{isField ? changed(clash.was, clash.theirs) : said(clash.theirs)}</p>
                  <Button onPress={() => onSettle(clash, false)}>
                    Take theirs<span className="only-read">{`: ${what}`}</span>
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
