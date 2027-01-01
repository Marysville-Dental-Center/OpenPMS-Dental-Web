// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the form: what is chosen, with both ends of its conditions; everything that can't be meant so; and what two people have changed at once.
import type { ReactNode } from "react";
import { Button } from "../../../../ui/Button";
import { Card, Facts } from "../../../../ui/Card";
import { hangingOn, type Mark, parentsOf, signerUse, useWords, whenText } from "./conditions";
import { type Clash, changesOf, type FieldDef, type Item } from "./draft";
import styles from "./Editor.module.css";
import { words } from "./faults";
import { isList } from "./ListQuestion";
import { isKnown, kindOf, titleOf } from "./layout";
import { isQuestion } from "./QuestionCard";
import type { DeskWork } from "./useDesk";

/** Ways to other fields. */
const Ways = ({ items, onGo }: { items: readonly Item[]; onGo: (key: string) => void }) => (
  <ul className={styles.ways}>
    {items.map((item) => (
      <li key={item.key}>
        <Button kind="link" onPress={() => onGo(item.key)}>
          {titleOf(item)}
        </Button>
      </li>
    ))}
  </ul>
);

const yes = (is: boolean | undefined) => (is ? "Yes" : "");
const factsOf = ({ field }: Item) => [
  { name: "Db Link", value: field.DbLink ?? "" },
  { name: "Choices", value: field.FieldType === "RadioButtons" ? (field.PickListVis ?? "").split("|").join(", ") : "" },
  { name: "Required", value: yes(field.IsRequired) },
  { name: "Locked", value: yes(field.IsLocked) },
  { name: "Auto Import", value: yes(field.AutoImport) },
  { name: "Prefill from Guarantor", value: yes(field.PrefillFromGuar) },
  {
    name: "Width",
    value: field.Width ? `${field.Width}${field.IsWidthPercentage ? "%" : ""}` : "",
  },
  { name: "Reportable Name", value: field.ReportableName ?? "" },
  { name: "Font Scale", value: field.FontScale && field.FontScale !== 100 ? `${field.FontScale}%` : "" },
];

export function ChosenCard({
  desk,
  marks,
  onGo,
}: {
  desk: DeskWork;
  marks: readonly Mark[];
  onGo: (key: string) => void;
}) {
  const { chosen, items } = desk;
  const [item] = chosen;
  if (!item || chosen.length > 1)
    return (
      <Card title="Field" icon="forms">
        <p className={styles.quiet}>
          {item
            ? `${chosen.length} fields are chosen. They move, are copied and deleted together.`
            : "Choose a field in the form: what it is, and what hangs on it, stands here."}
        </p>
      </Card>
    );
  const { field } = item;
  const when = whenText(item, items);
  const children = hangingOn(item, items);
  const use = signerUse(item);
  const signer = (kind: "SignerName" | "SignerRelationship") => items.find((one) => signerUse(one) === kind);
  const told = marks.filter(({ key }) => key === item.key);
  return (
    <Card title={titleOf(item)} icon="forms">
      <p className={styles.quiet}>
        {isKnown(field)
          ? kindOf(field)
          : `Kept as it is: a field of a kind that this page doesn't know (${kindOf(field)})`}
      </p>
      {told.map(({ text }) => (
        <p key={text} className={styles.fault}>
          {text}
        </p>
      ))}
      {when && (
        <Part title="Shows when">
          <p>{when}.</p>
          <Ways items={parentsOf(item, items).filter((one) => one !== item)} onGo={onGo} />
        </Part>
      )}
      {children.length > 0 && (
        <Part title={children.length === 1 ? "1 field hangs on it" : `${children.length} fields hang on it`}>
          <Ways items={children} onGo={onGo} />
        </Part>
      )}
      {use && <p>{`This answer is ${useWords[use]}, where patients fill forms in their own app.`}</p>}
      {field.FieldType === "SigBox" && (
        <Part title="Who signs">
          {signer("SignerName") || signer("SignerRelationship") ? (
            <Ways
              items={[signer("SignerName"), signer("SignerRelationship")].flatMap((one) => one ?? [])}
              onGo={onGo}
            />
          ) : (
            <p className={styles.quiet}>No text box says who signs.</p>
          )}
        </Part>
      )}
      {!isQuestion(field) && !isList(field) && <Facts facts={factsOf(item)} />}
      {!isQuestion(field) && !isList(field) && field.FieldType !== "PageBreak" && (
        <p className={styles.quiet}>What it says and asks is still changed in the Windows app.</p>
      )}
    </Card>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={styles.part}>
    <h3>{title}</h3>
    {children}
  </section>
);

/** All of it at once, and the way to each. */
export const ListCard = ({
  title,
  about,
  marks,
  onGo,
}: {
  title: string;
  about?: string;
  marks: readonly Mark[];
  onGo: (key: string) => void;
}) => (
  <Card title={title} icon="alert">
    {about && <p className={styles.quiet}>{about}</p>}
    <ul className={styles.ways}>
      {marks.map(({ key, text }) => (
        <li key={`${key} ${text}`}>
          <Button kind="link" onPress={() => onGo(key)}>
            {text}
          </Button>
        </li>
      ))}
    </ul>
  </Card>
);

// ---- Two people -----------------------------------------------------------------------------------------------------------------------

const said = (value: unknown): string =>
  value === true
    ? "Yes"
    : value === false
      ? "No"
      : value === null || value === undefined || value === ""
        ? "—"
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
function changed(was: FieldDef, now: FieldDef | null): string {
  if (!now) return "Deleted";
  return Object.entries(changesOf(was, now))
    .filter(([name]) => name !== "EFormFieldDefNum")
    .map(([name, value]) => `${name}: ${said(value)}`)
    .join(", ");
}
const named = (clash: Clash): string =>
  clash.of === "property"
    ? (words[clash.name] ?? clash.name)
    : clash.of === "order"
      ? "The order of the fields"
      : `${kindOf(clash.was)} ${titleOf({ key: clash.id, field: clash.was })}`;

export const ClashesCard = ({
  clashes,
  onSettle,
}: {
  clashes: readonly Clash[];
  onSettle: (clash: Clash, isMine: boolean) => void;
}) => (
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
          const what = named(clash);
          const [mine, theirs] =
            clash.of === "order"
              ? ["As you moved them", "As they stand here now"]
              : clash.of === "field"
                ? [changed(clash.was, clash.mine), changed(clash.was, clash.theirs)]
                : [said(clash.mine), said(clash.theirs)];
          return (
            <tr key={clash.id}>
              <th scope="row">{what}</th>
              <td>
                <p>{mine}</p>
                <Button onPress={() => onSettle(clash, true)}>
                  Keep yours<span className="only-read">{`: ${what}`}</span>
                </Button>
              </td>
              <td>
                <p>{theirs}</p>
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
