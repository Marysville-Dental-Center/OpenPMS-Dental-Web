// SPDX-License-Identifier: AGPL-3.0-or-later
// The form as a phone has it: a list of headers, texts and fields with their captions, in an order of their own (SheetEditMobileCtrl.cs). One chooses an entry
// or one of its boxes here, and sets its words beside it, as on the paper.
import { useRef, useState } from "react";
import { Button } from "../../../../ui/Button";
import { TextField } from "../../../../ui/Field";
import { EditList } from "../../EditList";
import type { Draft } from "./draft";
import styles from "./Editor.module.css";
import { choicesOf } from "./forms";
import { asOnPaper, boxCaption, type Entry, entriesOf, withBoxAt, withOrder, withTextOnPhone } from "./onPhone";
import { fieldName, kindOfField } from "./rules";
import type { DeskWork } from "./useDesk";

const nameOf = ({ caption, items }: Entry): string => {
  const [first] = items;
  const words = caption.trim().replace(/\s+/g, " ");
  return (words.length > 60 ? `${words.slice(0, 60)}…` : words) || (first ? fieldName(first.field) : "");
};

export function Phone({
  work,
  draft,
  language,
  readOnly,
}: {
  work: DeskWork;
  draft: Draft;
  language: string;
  readOnly: boolean;
}) {
  const entries = entriesOf(draft, language);
  const numbers = useRef(new Map<string, number>());
  const numberOf = ({ key }: Entry): number => {
    const all = numbers.current;
    if (!all.has(key)) all.set(key, all.size + 1);
    return all.get(key) ?? 0;
  };
  /** What had no place in the order of the Tab key, until somebody has moved it. */
  const [unplaced, setUnplaced] = useState<ReadonlySet<string>>(new Set());
  const [header, setHeader] = useState("");
  const lacking = entries.filter(({ isLacking }) => isLacking).length;

  const order = (next: readonly number[]) => {
    const byNumber = new Map(entries.map((entry) => [numberOf(entry), entry.key]));
    const keys = next.flatMap((number) => byNumber.get(number) ?? []);
    // The one that was moved is the one that the others close up around.
    const before = entries.map(({ key }) => key);
    const from = before.findIndex((key, at) => key !== keys[at]);
    const moved = before
      .filter((key) => key !== before[from])
      .every((key, at) => key === keys.filter((one) => one !== before[from])[at])
      ? before[from]
      : keys[from];
    setUnplaced((now) => new Set([...now].filter((key) => key !== moved)));
    work.arrange(
      (now) => withOrder(now, language, keys),
      `${nameOf(entries.find(({ key }) => key === moved) ?? (entries[0] as Entry))}: place ${keys.indexOf(moved ?? "") + 1} of ${keys.length}`,
    );
  };
  const asPaper = () => {
    const next = asOnPaper(draft, language);
    setUnplaced(new Set(next.unplaced));
    work.arrange(
      (now) => asOnPaper(now, language).draft,
      next.unplaced.length === 0
        ? "In the order of the Tab key now"
        : `In the order of the Tab key now. ${next.unplaced.length} without a place in it stand first, to be moved`,
    );
  };
  const add = () => {
    if (!header.trim()) return;
    work.addHeader(header.trim());
    setHeader("");
  };
  return (
    <>
      <div className={styles.tools}>
        {!readOnly && (
          <>
            <TextField
              label="New header"
              value={header}
              maxLength={255}
              onChange={setHeader}
              onKeyDown={(event) => event.key === "Enter" && add()}
            />
            <Button icon="add" onPress={add} {...(!header.trim() && { why: "Write its words first." })}>
              Add header
            </Button>
          </>
        )}
        <Button {...(readOnly && { needs: "Setup" })} onPress={asPaper}>
          As on the paper
        </Button>
      </div>
      <p role="status" className={styles.told}>
        {work.told}
      </p>
      <p className={styles.quiet}>
        {`${entries.length} ${entries.length === 1 ? "entry" : "entries"}${lacking > 0 ? `, ${lacking} without a caption` : ""}. A phone shows them one below the other. Fixed texts are there when their card says so.`}
      </p>
      <div className={styles.phone}>
        <EditList
          label="The form on a phone"
          rows={entries}
          rowKey={numberOf}
          nameOf={nameOf}
          {...(!readOnly && {
            onOrder: order,
            menu: (entry: Entry) => menuOf(entry, work, language),
          })}
          columns={[
            {
              id: "entry",
              head: "On the phone",
              kind: "show",
              show: (entry) => <OnPhone entry={entry} work={work} isUnplaced={unplaced.has(entry.key)} />,
            },
          ]}
        />
      </div>
    </>
  );
}

function menuOf({ items, kind }: Entry, work: DeskWork, language: string) {
  const [first] = items;
  if (!first) return [];
  if (kind === "header")
    return [{ text: "Delete header", isDanger: true, onSelect: () => work.removeKeys([first.key]) }];
  if (kind === "text")
    return [
      {
        text: "Not on phones",
        onSelect: () => work.arrange((now) => withTextOnPhone(now, first.key, false), "The text isn't on phones now"),
      },
    ];
  const boxes = items.slice(1).map(({ key, field }) => ({
    text: `${boxCaption(field) || fieldName(field)} further up`,
    onSelect: () => work.arrange((now) => withBoxAt(now, language, key, -1), `${boxCaption(field)}: one place up`),
  }));
  return [...boxes, { text: "What it has", onSelect: () => work.choose(new Set([first.key])) }];
}

function OnPhone({ entry, work, isUnplaced }: { entry: Entry; work: DeskWork; isUnplaced: boolean }) {
  const { items, kind, caption, isLacking } = entry;
  const [first] = items;
  if (!first) return null;
  const { field } = first;
  const isChosen = (key: string) => work.keys.has(key);
  const pick = (key: string) => () => work.choose(new Set([key]));
  const isBoxes = field.FieldType === "CheckBox";
  return (
    <div className={`${styles.entry} ${kind === "header" ? styles.phoneHead : ""}`}>
      <button type="button" aria-pressed={isChosen(first.key)} onClick={pick(first.key)}>
        {caption.trim() || (
          <span className={styles.quiet}>{`${kindOfField(field.FieldType)} ${field.FieldName || ""}`.trim()}</span>
        )}
        {field.IsRequired && " *"}
      </button>
      {isBoxes ? (
        <ul>
          {items.map(({ key, field: box }) => (
            <li key={key}>
              <button type="button" aria-pressed={isChosen(key)} onClick={pick(key)}>
                <span aria-hidden="true">{kind === "one" ? "○ " : "□ "}</span>
                {boxCaption(box) || <span className={styles.fault}>No caption</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : kind === "field" ? (
        <span className={styles.quiet}>
          {field.FieldType === "ComboBox"
            ? choicesOf(field).options.join(" · ") || "No choices"
            : kindOfField(field.FieldType)}
        </span>
      ) : null}
      {isLacking && !isBoxes && <span className={styles.fault}>No caption yet</span>}
      {isUnplaced && <span className={styles.fault}>It has no place in the order of the Tab key: move it.</span>}
    </div>
  );
}
