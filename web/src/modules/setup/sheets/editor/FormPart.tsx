// SPDX-License-Identifier: AGPL-3.0-or-later
// What one sets of a field that is filled in: which one it is, its group or its choices, whether it is required, its place in the order, its captions
// (FormSheetFieldInput, …CheckBox, …ComboBox, …SigBox). What one box of a group has alike with the others is set for all of them (useDesk.ts).
import { useState } from "react";
import { useApi } from "../../../../app/data";
import { isPrefOn, useLists } from "../../../../app/lists";
import { useTell } from "../../../../app/notice";
import { useRights } from "../../../../app/rights";
import { useSave } from "../../../../app/saving";
import { Button } from "../../../../ui/Button";
import { CheckField, ChoiceField, TextField } from "../../../../ui/Field";
import { MenuButton } from "../../../../ui/Menu";
import { faultText, useListsAgain } from "../../asking";
import { mayBeOnPhones } from "../kinds";
import type { Def, Draft, FieldDef } from "./draft";
import styles from "./Editor.module.css";
import {
  answerOf,
  autoNoteOf,
  captionOf,
  choiceFault,
  choicesOf,
  groupNames,
  groupOf,
  hasTabOrder,
  isAutoNote,
  isMedical,
  matesOf,
  mayBeRequired,
  own,
  withAutoNote,
  withChoices,
  withTabPlace,
} from "./forms";
import { listOf, type Offered, whyNotList } from "./offered";
import { nameFor, signerOf, signers } from "./signers";
import type { DeskWork } from "./useDesk";
import { WholeField } from "./WholeField";

interface Props {
  work: DeskWork;
  field: FieldDef;
  offered: Offered;
  readOnly: boolean;
}

/** A name that counts once it stands: while one types it, half of it would be another group's. */
function NameField({
  label,
  value,
  hint,
  faultOf,
  readOnly,
  labelHidden,
  maxLength = 255,
  onChange,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  faultOf?: (text: string) => string | null;
  readOnly: boolean;
  labelHidden?: boolean;
  maxLength?: number;
  onChange: (value: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const fault = typed === null || typed === value ? null : (faultOf?.(typed) ?? null);
  const finish = () => {
    if (typed !== null && typed !== value && !fault) onChange(typed);
    setTyped(null);
  };
  return (
    <TextField
      label={label}
      labelHidden={labelHidden}
      hint={hint}
      value={typed ?? value}
      fault={fault}
      maxLength={maxLength}
      readOnly={readOnly}
      onChange={setTyped}
      onBlur={finish}
      onKeyDown={(event) => event.key === "Enter" && finish()}
    />
  );
}

/** Of a list of names the one that it has is always there, also when the server doesn't offer it. */
const withOwn = (names: readonly string[], now: string) =>
  [...new Set([...names, ...(now ? [now] : [])])].map((value) => ({
    value,
    text: value === own ? "One of your own (misc)" : value,
  }));

export function FormPart({
  def,
  draft,
  ...props
}: Props & {
  def: Def;
  draft: Draft;
}) {
  const { work, field, readOnly } = props;
  const { FieldType } = field;
  const isOnPhones = mayBeOnPhones(def);
  const mates = matesOf(draft, field).length;
  const canRequire = mayBeRequired(field) && !field.IsSigProvRestricted;
  const whyNotRequired = canRequire
    ? null
    : field.IsSigProvRestricted
      ? "Not for a signature that only providers can give."
      : FieldType === "ComboBox"
        ? "A list is never required."
        : "A box that stands alone is never required.";
  return (
    <>
      {FieldType === "InputField" && <WhichText {...props} />}
      {FieldType === "CheckBox" && <WhichBox {...props} draft={draft} />}
      {FieldType === "ComboBox" && <Choices {...props} />}
      {(FieldType === "ComboBox" || (field.FieldName ?? "").startsWith(own)) && FieldType !== "SigBox" && (
        <div className={styles.wide}>
          <NameField
            label="Reportable name"
            hint={def.SheetType === "ExamSheet" ? "By this name letters take it from an exam" : undefined}
            value={field.ReportableName ?? ""}
            faultOf={(text) =>
              def.SheetType === "ExamSheet" && /[:;]/.test(text) ? "Without a colon and a semicolon" : null
            }
            readOnly={readOnly}
            onChange={(ReportableName) => work.set({ ReportableName })}
          />
        </div>
      )}
      {(FieldType === "SigBox" || FieldType === "SigBoxPractice") && (
        <div className={`${styles.wide} ${styles.ticks}`}>
          <NameField
            label="Name"
            value={field.FieldName ?? ""}
            readOnly={readOnly}
            onChange={(FieldName) => work.set({ FieldName })}
          />
          {FieldType === "SigBox" && (
            <ChoiceField
              label="Who signs here"
              hint={signerOf(field) === "patient" ? undefined : `Name for reports: ${field.ReportableName}`}
              value={signerOf(field)}
              choices={signers}
              readOnly={readOnly}
              onChange={(signer) => work.set({ ReportableName: nameFor(field, signer) })}
            />
          )}
          <CheckField
            label="Whoever is signed in can sign with a button"
            checked={field.CanElectronicallySign ?? false}
            readOnly={readOnly}
            onChange={(CanElectronicallySign) => work.set({ CanElectronicallySign })}
          />
          <CheckField
            label="Only providers can sign"
            checked={field.IsSigProvRestricted ?? false}
            readOnly={readOnly || (field.IsRequired && !field.IsSigProvRestricted) === true}
            onChange={(IsSigProvRestricted) => work.set({ IsSigProvRestricted })}
          />
          {field.IsRequired && <p className={styles.quiet}>Not for a signature that is required.</p>}
        </div>
      )}
      <div className={styles.wide}>
        <CheckField
          label={mates > 1 ? `Required: one of these ${mates} boxes` : "Required"}
          checked={field.IsRequired ?? false}
          // What an old layout has can still be taken away.
          readOnly={readOnly || (!canRequire && !field.IsRequired)}
          onChange={(IsRequired) => work.set({ IsRequired })}
        />
        {whyNotRequired && <p className={styles.quiet}>{whyNotRequired}</p>}
      </div>
      {hasTabOrder(field) && (
        <WholeField
          key={`tab ${[...work.keys].join()}`}
          label="Place in the Tab order"
          value={field.TabOrder ?? 0}
          readOnly={readOnly}
          onChange={(place) => place >= 0 && work.edit((now, key) => withTabPlace(now, key, place), "tab")}
        />
      )}
      {isOnPhones && <Captions {...props} mates={mates} />}
    </>
  );
}

const autoNote = "AutoNote";
function WhichText({ work, field, offered, readOnly }: Props) {
  const isNote = isAutoNote(field);
  const notes = useLists("AutoNotes").lists?.AutoNotes ?? [];
  const now = autoNoteOf(field);
  const name = field.FieldName ?? "";
  // A name of one's own may have more behind it, as in old layouts.
  const names = offered.kind?.InputFields ?? [];
  return (
    <>
      <div className={styles.wide}>
        <ChoiceField
          label="Which field"
          none="Choose one"
          hint={offered.kind ? undefined : offered.why}
          value={isNote ? autoNote : name}
          choices={[...withOwn(names, isNote ? "" : name), { value: autoNote, text: "An auto note" }]}
          readOnly={readOnly || !offered.kind}
          onChange={(FieldName) =>
            work.set(
              FieldName === autoNote
                ? { ...withAutoNote(0, ""), ReportableName: "", UiLabelMobile: "" }
                : {
                    FieldName,
                    FieldValue: "",
                    UiLabelMobile: captionOf(FieldName),
                    ...(FieldName !== own && { ReportableName: "" }),
                  },
            )
          }
        />
      </div>
      {isNote && (
        <div className={styles.wide}>
          <ChoiceField
            label="Auto note"
            none="Choose one"
            value={now}
            choices={[
              ...notes.map(({ AutoNoteNum, AutoNoteName }) => ({ value: AutoNoteNum, text: AutoNoteName })),
              ...(now === 0 || notes.some(({ AutoNoteNum }) => AutoNoteNum === now)
                ? []
                : [{ value: now, text: `${name.replace(/^AutoNote: /, "")} (missing)` }]),
            ]}
            readOnly={readOnly}
            onChange={(number) =>
              work.set(
                withAutoNote(number, notes.find(({ AutoNoteNum }) => AutoNoteNum === number)?.AutoNoteName ?? ""),
              )
            }
          />
        </div>
      )}
    </>
  );
}

function WhichBox({ work, field, offered, readOnly, draft }: Props & { draft: Draft }) {
  const { FieldName = "", RadioButtonValue = "", RadioButtonGroup = "" } = field;
  const start = isMedical(field) ? FieldName.slice(0, FieldName.indexOf(":")) : FieldName;
  const boxes = offered.kind?.CheckBoxes ?? [];
  const values = boxes.find((one) => one.FieldName === start)?.Values ?? [];
  const choose = (name: string) => {
    const [value = ""] = boxes.find((one) => one.FieldName === name)?.Values ?? [];
    const isOfMedical = name === "allergy" || name === "problem";
    work.set({
      FieldName: isOfMedical ? `${name}:` : name,
      RadioButtonValue: value,
      RadioButtonGroup: "",
      UiLabelMobile: "",
      UiLabelMobileRadioButton: isOfMedical ? answerOf(value) : "",
      ...(name !== own && { ReportableName: "" }),
    });
  };
  const groups = groupNames(draft);
  const known = groups.find((one) => one !== RadioButtonGroup && one.toLowerCase() === RadioButtonGroup.toLowerCase());
  return (
    <>
      <div className={styles.wide}>
        <ChoiceField
          label="Which box"
          none="Choose one"
          hint={offered.kind ? undefined : offered.why}
          value={start}
          choices={withOwn(
            boxes.map((one) => one.FieldName),
            start,
          )}
          readOnly={readOnly || !offered.kind}
          onChange={choose}
        />
      </div>
      {isMedical(field) && <ForWhat {...{ work, field, readOnly }} start={start} />}
      {start !== own && (values.length > 1 || (values.length === 0 && RadioButtonValue)) && (
        <ChoiceField
          label="Stands for"
          none="Choose one"
          value={RadioButtonValue}
          choices={withOwn(values, RadioButtonValue).map(({ value }) => ({ value, text: answerOf(value) }))}
          readOnly={readOnly || values.length === 0}
          onChange={(value) =>
            work.set({
              RadioButtonValue: value,
              // The box says so on a phone, unless somebody has given it other words.
              ...(isMedical(field) &&
                field.UiLabelMobileRadioButton === answerOf(RadioButtonValue) && {
                  UiLabelMobileRadioButton: answerOf(value),
                }),
            })
          }
        />
      )}
      {start === own && (
        <div className={`${styles.wide} ${styles.ticks}`}>
          <NameField
            label="Group"
            hint="Of boxes with the same group only one can be checked"
            value={RadioButtonGroup}
            faultOf={(text) =>
              /[:;]/.test(text) && draft.def.SheetType === "ExamSheet" ? "Without a colon and a semicolon" : null
            }
            readOnly={readOnly}
            onChange={(name) => work.set({ RadioButtonGroup: name.trim() })}
          />
          {groups.length > 0 && !readOnly && (
            <MenuButton
              entries={groups.map((name) => ({
                text: name,
                isChecked: name === RadioButtonGroup,
                onSelect: () => work.set({ RadioButtonGroup: name }),
              }))}
            >
              Groups of this layout
            </MenuButton>
          )}
          {known && <p className={styles.quiet}>{`Capitals make no difference: it belongs to ${known}.`}</p>}
        </div>
      )}
      {groupOf(field) !== null && work.mates.size > 0 && (
        <p className={`${styles.wide} ${styles.quiet}`}>The boxes that belong to it are marked on the paper.</p>
      )}
    </>
  );
}

/** For which allergy or problem of the practice's lists. It goes by its name. */
function ForWhat({ work, field, start, readOnly }: Pick<Props, "work" | "field" | "readOnly"> & { start: string }) {
  const isAllergy = start === "allergy";
  const allergies = useApi(
    "listAllergyDefs",
    { Query: { Limit: 1000 } },
    { isOn: isAllergy, old: { types: ["allergydef.*"] } },
  );
  const { lists } = useLists("DiseaseDefs");
  const now = (field.FieldName ?? "").slice(start.length + 1);
  const all = isAllergy
    ? (allergies.data?.data.Items ?? []).map(({ Description = "", IsHidden }) => ({ name: Description, IsHidden }))
    : (lists?.DiseaseDefs ?? []).map(({ DiseaseName, IsHidden }) => ({ name: DiseaseName, IsHidden }));
  const shown = [...new Set(all.filter(({ IsHidden }) => !IsHidden).map(({ name }) => name))].toSorted((one, other) =>
    one.localeCompare(other),
  );
  const isHidden = all.some(({ name }) => name === now);
  // Of a list with more than that nobody knows here what it lacks.
  const isRead = isAllergy ? allergies.data !== undefined && !allergies.data.data.Next : lists !== undefined;
  return (
    <div className={styles.wide}>
      <ChoiceField
        label={isAllergy ? "Allergy" : "Problem"}
        none="Choose one"
        value={now}
        choices={[
          ...(now && !shown.includes(now) ? [{ value: now, text: `${now} (${isHidden ? "hidden" : "missing"})` }] : []),
          ...shown.map((value) => ({ value, text: value })),
        ]}
        readOnly={readOnly}
        onChange={(name) => work.set({ FieldName: `${start}:${name}`, UiLabelMobile: name })}
      />
      {isRead && now && !isHidden && !readOnly && <AddMedical name={now} isAllergy={isAllergy} />}
    </div>
  );
}

/** A layout that came with the program, or from a file, can name what the practice's list doesn't have: then nobody could answer it. */
function AddMedical({ name, isAllergy }: { name: string; isAllergy: boolean }) {
  const allergy = useSave("createAllergyDef");
  const problem = useSave("createDiseaseDef");
  const { missing } = useRights();
  const again = useListsAgain();
  const tell = useTell();
  const list = isAllergy ? "allergies" : "problems";
  const add = async () => {
    const saved = isAllergy
      ? await allergy.save({ Body: { Description: name } })
      : await problem.save({ Body: { DiseaseName: name } });
    if (!saved.ok) return tell({ kind: "danger", text: `${name} isn't added. ${faultText(saved.error)}` });
    if (!isAllergy) again("DiseaseDefs");
    tell({ kind: "done", text: `${name} is in the practice's list of ${list} now.` });
  };
  return (
    <div className={styles.insert}>
      <Button
        icon="add"
        busy={allergy.isSaving || problem.isSaving}
        {...missing(isAllergy ? "AllergyDefEdit" : "ProblemDefEdit")}
        onPress={() => void add()}
      >
        {`Add it to the list of ${list}`}
      </Button>
    </div>
  );
}

/** The choices of a list, in their order. */
function Choices({ work, field, offered, readOnly }: Props) {
  const [fresh, setFresh] = useState("");
  const { options } = choicesOf(field);
  const isHealthHidden = isPrefOn(useLists("Prefs").lists?.Prefs ?? [], "EasyHidePublicHealth");
  const put = (next: readonly string[]) => work.set({ FieldValue: withChoices(field, next) });
  const fault = fresh.trim() ? choiceFault(fresh, options) : null;
  const add = () => {
    if (!fresh.trim() || fault) return;
    put([...options, fresh.trim()]);
    setFresh("");
  };
  const swap = (at: number, to: number) => {
    const next = [...options];
    const [one] = next.splice(at, 1);
    if (one !== undefined) next.splice(to, 0, one);
    put(next);
  };
  return (
    <div className={`${styles.wide} ${styles.ticks}`}>
      <ol className={styles.options} aria-label="Choices">
        {options.map((option, at) => (
          <li key={option}>
            <NameField
              label={`Choice ${at + 1}`}
              labelHidden
              value={option}
              faultOf={(text) =>
                text.trim()
                  ? choiceFault(
                      text,
                      options.filter((one) => one !== option),
                    )
                  : "It needs words"
              }
              readOnly={readOnly}
              onChange={(text) => put(options.map((one) => (one === option ? text.trim() : one)))}
            />
            {!readOnly && (
              <>
                <Button
                  kind="subtle"
                  icon="up"
                  iconOnly
                  {...(at === 0 && { why: "It is the first." })}
                  onPress={() => swap(at, at - 1)}
                >
                  {`${option} up`}
                </Button>
                <Button
                  kind="subtle"
                  icon="down"
                  iconOnly
                  {...(at === options.length - 1 && { why: "It is the last." })}
                  onPress={() => swap(at, at + 1)}
                >
                  {`${option} down`}
                </Button>
                <Button
                  kind="subtle"
                  icon="delete"
                  iconOnly
                  onPress={() => put(options.filter((one) => one !== option))}
                >
                  {`Take ${option} away`}
                </Button>
              </>
            )}
          </li>
        ))}
      </ol>
      {options.length === 0 && <p className={styles.quiet}>No choices yet.</p>}
      {!readOnly && (
        <div className={styles.adding}>
          <TextField
            label="New choice"
            value={fresh}
            fault={fault}
            onChange={setFresh}
            onKeyDown={(event) => event.key === "Enter" && add()}
          />
          <Button onPress={add} {...(!fresh.trim() && { why: "Write it first." })}>
            Add
          </Button>
        </div>
      )}
      {!readOnly && (
        <MenuButton
          entries={(offered.kind?.ComboBoxLists ?? []).map((list) => ({
            text: list.Name,
            why: offered.kind ? whyNotList(offered.kind, list.Name, isHealthHidden) : undefined,
            onSelect: () => {
              const { FieldName, FieldValue = "" } = listOf(list);
              // What an old one is called stays: filling knows it by that.
              work.set({ FieldValue, ...(FieldName && { FieldName }) });
            },
          }))}
          {...(!offered.kind && { why: offered.why })}
        >
          Take one of the program's lists
        </MenuButton>
      )}
    </div>
  );
}

/** What a phone says at it. */
function Captions({ work, field, readOnly, mates }: Props & { mates: number }) {
  const isBox = field.FieldType === "CheckBox";
  const isInGroup = isBox && groupOf(field) !== null;
  return (
    <>
      {(!isBox || isInGroup) && (
        <div className={styles.wide}>
          <NameField
            label={isInGroup ? "Caption of the group on phones" : "Caption on phones"}
            hint={isInGroup && mates > 1 ? `The same for all ${mates} boxes` : undefined}
            value={field.UiLabelMobile ?? ""}
            readOnly={readOnly}
            onChange={(UiLabelMobile) => work.set({ UiLabelMobile })}
          />
        </div>
      )}
      {isBox && (
        <div className={styles.wide}>
          <NameField
            label="Caption of the box on phones"
            hint={field.RadioButtonValue ? `Without it: ${answerOf(field.RadioButtonValue)}` : undefined}
            value={field.UiLabelMobileRadioButton ?? ""}
            readOnly={readOnly}
            onChange={(UiLabelMobileRadioButton) => work.set({ UiLabelMobileRadioButton })}
          />
        </div>
      )}
    </>
  );
}
