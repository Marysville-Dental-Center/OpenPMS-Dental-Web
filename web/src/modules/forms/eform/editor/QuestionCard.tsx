// SPDX-License-Identifier: AGPL-3.0-or-later
// What a field asks, and where its answer belongs: the windows FrmEFormTextBoxEdit, …DateFieldEdit, …CheckBoxEdit, …RadioButtonsEdit and …SigBoxEdit
// as a card beside the form.
import { useRef } from "react";
import { useApi } from "../../../../app/data";
import { useLists } from "../../../../app/lists";
import { Button } from "../../../../ui/Button";
import { Card } from "../../../../ui/Card";
import { useChoose } from "../../../../ui/Dialog";
import { CheckField, ChoiceField, NoteField, TextField } from "../../../../ui/Field";
import { PickField } from "../../../../ui/PickField";
import { hangingOn, type OfPractice, practiceSigner, signerUse, type useWords } from "./conditions";
import type { FieldDef, Item } from "./draft";
import styles from "./Editor.module.css";
import { type Kinds, kindFor, type Link, linkOf } from "./kinds";
import {
  type Followers,
  followersOfChoice,
  followersOfLabel,
  hasOwnChoices,
  keptRows,
  mustBeAnswered,
  rowsOf,
  withAutoImport,
  withField,
  withLabel,
  withLink,
  withReportableName,
  withRows,
  withSigner,
  withUse,
  withWords,
} from "./question";
import type { LayoutWork } from "./useLayout";

const asks: readonly (string | undefined)[] = ["TextField", "DateField", "CheckBox", "RadioButtons", "SigBox"];
/** Whether what it asks is changed here. */
export const isQuestion = ({ FieldType }: FieldDef): boolean => asks.includes(FieldType);

interface Props {
  work: LayoutWork;
  item: Item;
  kinds: Kinds;
  readOnly: boolean;
}

export function QuestionCard({ work, item, kinds, readOnly }: Props) {
  const { change } = work;
  const { key, field } = item;
  const of = kindFor(kinds.kind, field);
  const link = linkOf(of, field);
  const put = (to: (field: FieldDef) => FieldDef, typing?: string) =>
    change(
      (was) => ({ ...was, items: was.items.map((one) => (one.key === key ? { key, field: to(one.field) } : one)) }),
      typing ? { typing } : {},
    );
  const set = (members: Partial<FieldDef>) => change((was) => ({ ...was, items: withField(was.items, key, members) }));
  const kind = field.FieldType;
  const isSignature = kind === "SigBox";
  const mayBeRequired = kind !== "CheckBox" || (link?.CanBeRequired ?? false);
  const isHeld = Boolean(field.AutoImport) && mustBeAnswered(field);
  const use = signerUse(item);
  return (
    <Card title="Question" icon="edit">
      <LabelField key={key} work={work} item={item} readOnly={readOnly} />
      {!isSignature && <LinkField work={work} item={item} kinds={kinds} link={link} readOnly={readOnly} put={put} />}
      {kind === "RadioButtons" && (
        <Choices key={`choices ${key}`} work={work} item={item} link={link} readOnly={readOnly} />
      )}
      <div className={styles.checks}>
        <CheckField
          label="Required"
          checked={field.IsRequired ?? false}
          readOnly={readOnly || isHeld || (!mayBeRequired && !field.IsRequired)}
          onChange={(IsRequired) => set({ IsRequired })}
        />
        {isHeld && <p className={styles.quiet}>It is required, as its answer goes into the chart by itself.</p>}
        {kind === "CheckBox" && !mayBeRequired && (
          <p className={styles.quiet}>
            A check box can be required only for no allergies and no problems: then one checks it, or names one.
          </p>
        )}
        {!isSignature && (link?.CanAutoImport || field.AutoImport) && (
          <CheckField
            label="Auto Import"
            checked={field.AutoImport ?? false}
            readOnly={readOnly || !link}
            onChange={(isOn) => put((was) => withAutoImport(was, isOn))}
          />
        )}
        {kind === "TextField" && (link?.CanPrefillFromGuar || field.PrefillFromGuar) && (
          <CheckField
            label="Prefill from Guarantor"
            checked={field.PrefillFromGuar ?? false}
            readOnly={readOnly || !link}
            onChange={(PrefillFromGuar) => set({ PrefillFromGuar })}
          />
        )}
        {(kind === "TextField" || kind === "CheckBox") && (
          <CheckField
            label="Locked, so that a patient can't change it"
            checked={field.IsLocked ?? false}
            readOnly={readOnly}
            onChange={(IsLocked) => set({ IsLocked })}
          />
        )}
        {kind === "TextField" && (
          <CheckField
            label="Text wraps"
            checked={field.IsTextWrap ?? false}
            readOnly={readOnly}
            onChange={(IsTextWrap) => set({ IsTextWrap })}
          />
        )}
      </div>
      {isSignature && (
        <ChoiceField
          label="Signed by"
          hint="Where patients fill forms in their own app"
          value={practiceSigner(field) ?? ""}
          choices={[
            { value: "", text: "The patient, or who signs for them" },
            { value: "dentist", text: "The practice: dentist" },
            { value: "witness", text: "The practice: witness" },
            { value: "staff", text: "The practice: staff" },
          ]}
          readOnly={readOnly}
          onChange={(next) => put((was) => withSigner(was, next === "" ? null : (next as OfPractice)))}
        />
      )}
      {(!isSignature || field.ReportableName) && (
        <TextField
          label="Reportable Name"
          hint={
            isSignature
              ? "By its end the app knows who signs"
              : "For reports about answers that belong nowhere in the chart"
          }
          maxLength={255}
          value={field.ReportableName ?? ""}
          readOnly={readOnly}
          onChange={(name) => put((was) => withReportableName(was, name), `name ${key}`)}
        />
      )}
      {kind === "TextField" && (
        <ChoiceField
          label="Used as"
          hint="Where patients fill forms in their own app"
          value={use ?? ""}
          choices={[
            { value: "", text: "None" },
            { value: "SignerName", text: "Signer's name" },
            { value: "SignerRelationship", text: "Signer's relationship" },
          ]}
          readOnly={readOnly}
          onChange={(next) => put((was) => withUse(was, next === "" ? null : (next as keyof typeof useWords)))}
        />
      )}
    </Card>
  );
}

/** Who follows a word while somebody types. What was undone, or chosen anew, is looked up again. */
export function useFollowers() {
  const last = useRef<{ text: string; followers: Followers } | null>(null);
  return {
    now: (text: string, look: () => Followers) => (last.current?.text === text ? last.current.followers : look()),
    keep: (text: string, followers: Followers) => {
      last.current = { text, followers };
    },
    forget: () => {
      last.current = null;
    },
  };
}

export function LabelField({ work, item, readOnly }: Omit<Props, "kinds">) {
  const { draft, change, base } = work;
  const { key, field } = item;
  const typed = useFollowers();
  const text = field.ValueLabel ?? "";
  const count = hangingOn(item, draft.items).length;
  const isOther = base.fields.some(
    (was) => was.EFormFieldDefNum === field.EFormFieldDefNum && (was.ValueLabel ?? "") !== text,
  );
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only hears that the text was left
    <div onBlur={typed.forget}>
      <NoteField
        kind={null}
        label="Label"
        rows={Math.min(6, Math.max(2, Math.ceil(text.length / 38)))}
        value={text}
        readOnly={readOnly}
        onChange={(given) => {
          // Of a question about insurance the words are kept with the sign between them.
          const next = field.FieldType === "InsPick" ? given.replaceAll("|", "") : given;
          const followers = typed.now(text, () => followersOfLabel(draft.items, item));
          typed.keep(next, withLabel(draft.items, key, next, followers).followers);
          change((was) => ({ ...was, items: withLabel(was.items, key, next, followers).items }), {
            typing: `label ${key}`,
          });
        }}
      />
      {count > 0 && (
        <p className={styles.quiet}>
          {`${count === 1 ? "1 field hangs" : `${count} fields hang`} on it by this label, and ${count === 1 ? "goes" : "go"} along when it changes.`}
        </p>
      )}
      {isOther && field.Translations.length > 0 && (
        <p className={styles.quiet}>Its texts in other languages stay as they are. Look at them too.</p>
      )}
    </div>
  );
}

// ---- Where the answer belongs -----------------------------------------------------------------------------------------------------------

/** The names of the practice's allergies or problems: only for a link that needs one. */
function useNames(prefix: string | undefined): readonly string[] | null {
  const allergies = useApi(
    "listAllergyDefs",
    { Query: { Limit: 1000 } },
    { isOn: prefix === "allergy:", old: { types: ["allergydef.*"] } },
  );
  // The practice's problems can be many: only where they are wanted. Preferences are there in any case.
  const { lists } = useLists(prefix === "problem:" ? "DiseaseDefs" : "Prefs");
  if (prefix === "problem:")
    return lists?.DiseaseDefs?.flatMap((one) => (one.IsHidden ? [] : (one.DiseaseName ?? []))) ?? null;
  if (prefix !== "allergy:") return null;
  return allergies.data?.data.Items.flatMap((one) => (one.IsHidden ? [] : (one.Description ?? []))) ?? null;
}
const collate = new Intl.Collator("en-US", { sensitivity: "base" }).compare;

function LinkField({
  item,
  kinds,
  link,
  readOnly,
  put,
}: Props & { link: Link | undefined; put: (to: (field: FieldDef) => FieldDef, typing?: string) => void }) {
  const choose = useChoose();
  const { field } = item;
  const now = field.DbLink ?? "";
  const of = kindFor(kinds.kind, field);
  const name = link?.NeedsName ? now.slice(link.DbLink.length) : "";
  const names = useNames(link?.NeedsName ? link.DbLink : undefined);
  const isMissing = names !== null && name !== "" && !names.some((one) => collate(one, name) === 0);
  const wordsOf = ({ DbLink, Label }: Link) =>
    DbLink === ""
      ? "None"
      : DbLink === "allergy:"
        ? "An allergy"
        : DbLink === "problem:"
          ? "A problem"
          : Label && Label !== DbLink
            ? `${DbLink} (${Label})`
            : DbLink;
  const take = async (DbLink: string) => {
    const next = of?.Links.find((one) => one.DbLink === DbLink);
    if (!next) return;
    let keeps = false;
    if (field.FieldType === "RadioButtons" && next.Choices.length > 0 && hasOwnChoices(field, link)) {
      const answer = await choose({
        title: "Take the choices of this link?",
        text: "The choices here were made by hand. What is stored in the chart for each goes by the link.",
        choices: [
          { value: "take", label: "Take the usual choices" },
          { value: "keep", label: "Keep those that are here" },
        ],
      });
      if (!answer) return;
      keeps = answer === "keep";
    }
    put((was) => withLink(was, next, "", keeps));
  };
  if (!of)
    return (
      <div>
        <TextField label="Db Link" value={now || "None"} readOnly onChange={() => {}} />
        {!readOnly && (
          <p className={styles.quiet}>
            {kinds.why
              ? `Where an answer belongs can't be chosen here yet. ${kinds.why}`
              : "Reading where answers can belong…"}
            {kinds.retry && (
              <Button kind="link" onPress={kinds.retry}>
                Try again
              </Button>
            )}
          </p>
        )}
      </div>
    );
  return (
    <>
      <PickField
        label="Db Link"
        hint="Where the answer belongs in the chart"
        value={link?.DbLink ?? now}
        choices={[
          ...of.Links.map((one) => ({ value: one.DbLink, text: wordsOf(one) })),
          ...(link ? [] : [{ value: now, text: `${now} (not offered any more)` }]),
        ]}
        readOnly={readOnly}
        onChange={(next) => next !== null && void take(next)}
      />
      {link?.NeedsName && (
        <PickField
          label={link.DbLink === "allergy:" ? "Allergy" : "Problem"}
          none="Choose one of the practice's list"
          value={name || null}
          choices={[
            ...[...new Set(names ?? [])].toSorted(collate).map((one) => ({ value: one, text: one })),
            ...(name && !names?.includes(name) ? [{ value: name, text: name }] : []),
          ]}
          fault={isMissing ? "It isn't in the practice's list any more." : null}
          readOnly={readOnly}
          onChange={(next) => next !== null && put((was) => withLink(was, link, next, true))}
        />
      )}
    </>
  );
}

// ---- Choices ---------------------------------------------------------------------------------------------------------------------------

function Choices({ work, item, link, readOnly }: Omit<Props, "kinds"> & { link: Link | undefined }) {
  const { draft, change } = work;
  const { key, field } = item;
  const typed = useFollowers();
  const rows = rowsOf(field);
  const isLinked = Boolean(field.DbLink);
  const put = (to: (kept: ReturnType<typeof keptRows>) => Parameters<typeof withRows>[1]) =>
    change((was) => ({
      ...was,
      items: was.items.map((one) =>
        one.key === key ? { key, field: withRows(one.field, to(keptRows(one.field))) } : one,
      ),
    }));
  const fresh = { shown: "", stored: "", from: null };
  const swapped = (kept: ReturnType<typeof keptRows>, at: number) => {
    const [one, other] = [kept[at], kept[at + 1]];
    return one && other ? [...kept.slice(0, at), other, one, ...kept.slice(at + 2)] : kept;
  };
  return (
    <fieldset className={styles.choices} onBlur={typed.forget}>
      <legend>Choices</legend>
      {rows.map(({ shown, stored }, at) => {
        const which = `Choice ${at + 1}`;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: two can have the same words, and a place is all that one has
          <div key={at} className={styles.choice}>
            <TextField
              label={which}
              value={shown}
              readOnly={readOnly}
              onChange={(given) => {
                const next = given.replaceAll("|", "");
                const text = `${at} ${shown}`;
                const followers = typed.now(text, () => followersOfChoice(draft.items, item, at));
                typed.keep(`${at} ${next}`, withWords(draft.items, key, at, next, followers).followers);
                change((was) => ({ ...was, items: withWords(was.items, key, at, next, followers).items }), {
                  typing: `choice ${key} ${at}`,
                });
              }}
            />
            {isLinked && (
              <ChoiceField
                label={`Stored for ${which.toLowerCase()}`}
                hint={stored === "" ? "It changes nothing in the chart" : undefined}
                value={stored}
                choices={[
                  { value: "", text: "Nothing" },
                  ...(link?.StoredValues ?? []).filter(Boolean).map((value) => ({ value, text: value })),
                  ...(stored && !link?.StoredValues.includes(stored) ? [{ value: stored, text: stored }] : []),
                ]}
                readOnly={readOnly || !link}
                onChange={(next) =>
                  put((kept) => kept.map((row) => (row.from === at ? { ...row, stored: next } : row)))
                }
              />
            )}
            {!readOnly && (
              <div className={styles.tools}>
                <Button
                  kind="subtle"
                  {...(at === 0 && { why: "It is the first one." })}
                  onPress={() => put((kept) => swapped(kept, at - 1))}
                >
                  Up<span className="only-read">{`: ${which}`}</span>
                </Button>
                <Button
                  kind="subtle"
                  {...(at === rows.length - 1 && { why: "It is the last one." })}
                  onPress={() => put((kept) => swapped(kept, at))}
                >
                  Down<span className="only-read">{`: ${which}`}</span>
                </Button>
                <Button
                  kind="subtle"
                  {...(rows.length <= 2 && { why: "There have to be at least two." })}
                  onPress={() => put((kept) => kept.filter(({ from }) => from !== at))}
                >
                  Delete<span className="only-read">{`: ${which}`}</span>
                </Button>
              </div>
            )}
          </div>
        );
      })}
      {!readOnly && (
        <Button icon="add" onPress={() => put((kept) => (kept.length === 0 ? [fresh, fresh] : [...kept, fresh]))}>
          Add a choice
        </Button>
      )}
    </fieldset>
  );
}
