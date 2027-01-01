// SPDX-License-Identifier: AGPL-3.0-or-later
// Claim Form Edit (FormClaimFormEdit.cs, FormClaimFormItemEdit.cs): where each field stands on a claim form, all saved together.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useUnsaved } from "../../../app/panel";
import { PaperView } from "../../../app/paper";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { ChoiceField, SwitchField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import styles from "../claim-form/ClaimForm.module.css";
import { fieldNames } from "../claim-form/fields.data";
import { bodyOf, common, type Form, formFault, formOf, type Item, kindOf, withNew } from "../claim-form/form";
import { Sheet } from "../claim-form/Sheet";
import { usePrintForm } from "../claim-form/usePrintForm";

const list = "/setup/insurance/claim-forms";
type View = "fields" | "claim" | "paper";
/** Those that the web server prints in their own widths. */
const fonts = ["Arial", "Times New Roman", "Courier New"];

export default function ClaimFormEditor({ number = 0 }: PageProps) {
  const answer = useApi("getClaimFormWhole", { Path: { ClaimFormNum: number } }, { isOn: number > 0 });
  if (answer.error)
    return (
      <div className={styles.page}>
        <PageHead title="Claim Form Edit" about={<Link to={list}>Claim Forms</Link>} />
        <p role="alert">{faultText(answer.error)}</p>
      </div>
    );
  if (number > 0 && !answer.data) return <Loading />;
  return (
    <Editor
      key={number}
      number={number}
      first={formOf(answer.data?.data ?? {})}
      firstEtag={answer.data?.etag ?? null}
    />
  );
}

function Editor({ number, first, firstEtag }: { number: number; first: Form; firstEtag: string | null }) {
  const [start, setStart] = useState(first);
  const [etag, setEtag] = useState(firstEtag);
  const [form, setForm] = useState(first);
  const [marked, setMarked] = useState<readonly number[]>([]);
  const [view, setView] = useState<View>("fields");
  const [typed, setTyped] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const { save, isSaving } = useSave("saveClaimForm");
  const { missing, may } = useRights();
  const { history } = useRouter();
  const again = useListsAgain();
  const { print, paper } = usePrintForm(number);
  const isFilled = view === "claim";
  const readOnly = !may("Setup");
  const isChanged = !next && JSON.stringify(form) !== JSON.stringify(start);
  useUnsaved(isChanged);
  useEffect(() => {
    if (next) history.push(next);
  }, [next, history]);
  const items = form.items.filter(({ key }) => marked.includes(key));
  const put = (more: Partial<Form>) => {
    setForm({ ...form, ...more });
    setFault(null);
  };
  const putItems = (more: Partial<Item>) =>
    put({ items: form.items.map((one) => (marked.includes(one.key) ? { ...one, ...more } : one)) });
  const remove = () => {
    put({ items: form.items.filter(({ key }) => !marked.includes(key)) });
    setMarked([]);
  };
  const store = async () => {
    const wrong = formFault(form);
    setFault(wrong);
    if (wrong) return;
    const saved = await save({ Body: bodyOf(form, number) }, { etag });
    again("ClaimForms");
    if (!saved.ok) return setFault(faultText(saved.error));
    if (number === 0) return setNext(`${list}/${saved.data.ClaimFormNum}`);
    // One goes on with it: new fields have their numbers now.
    const stored = formOf(saved.data);
    setStart(stored);
    setForm(stored);
    setEtag(saved.etag);
    setMarked([]);
  };
  const words = typed.trim().toLowerCase();
  const found = form.items.filter(({ field, picture }) => (picture || field).toLowerCase().includes(words));
  return (
    <div className={styles.page}>
      <PageHead
        title="Claim Form Edit"
        about={
          <>
            <Link to={list}>Claim Forms</Link>
            {` > ${start.Description || "New"}`}
          </>
        }
        actions={
          <>
            {/* The paper has a Print of its own. */}
            {view !== "paper" && (
              <Button
                {...(number === 0 && { why: "Save it first" })}
                onPress={() => {
                  const wrong = formFault(form);
                  setFault(wrong);
                  if (!wrong) print(form, isFilled);
                }}
              >
                Print
              </Button>
            )}
            <Button onPress={() => setNext(list)}>{isChanged ? "Cancel" : "Close"}</Button>
            <Button
              kind="primary"
              busy={isSaving}
              {...missing("Setup")}
              {...(!readOnly && !isChanged && { why: "Nothing has changed" })}
              onPress={() => void store()}
            >
              Save
            </Button>
          </>
        }
      >
        <Segments
          label="What the form shows"
          value={view}
          segments={[
            { value: "fields", text: "Fields" },
            { value: "claim", text: "With a claim" },
            ...(number > 0 ? [{ value: "paper" as const, text: "As printed" }] : []),
          ]}
          onChange={setView}
        />
      </PageHead>
      {fault && <p role="alert">{fault}</p>}
      {paper}
      <div className={styles.cards}>
        <Card title="Items" level={2}>
          <TextField label="Find" labelHidden type="search" placeholder="Items" value={typed} onChange={setTyped} />
          <ul className={styles.items}>
            {found.map(({ key, field, picture }) => (
              <li key={key}>
                <button
                  type="button"
                  aria-pressed={marked.includes(key)}
                  onClick={(event) => {
                    const isMore = event.ctrlKey || event.metaKey;
                    setMarked(
                      !isMore ? [key] : marked.includes(key) ? marked.filter((one) => one !== key) : [...marked, key],
                    );
                  }}
                >
                  {picture || field || "No field"}
                </button>
              </li>
            ))}
          </ul>
          {!readOnly && (
            <Button
              icon="add"
              onPress={() => {
                const added = withNew(form);
                put(added.form);
                setMarked([added.key]);
                setView("fields");
              }}
            >
              Add
            </Button>
          )}
        </Card>
        <section aria-label="The form" className={styles.middle}>
          {view === "paper" ? (
            <PaperView
              key={etag}
              paper={{ ClaimForm: number }}
              title="Claim form"
              log={[{ Kind: "ClaimForm", ClaimFormNum: number }]}
              note={
                isChanged
                  ? "This is the form as it is stored. What you have changed shows once it is saved."
                  : "Drawn as a claim is printed, with the name of each field in its place."
              }
            />
          ) : (
            <>
              <Sheet
                form={form}
                marked={marked}
                isFilled={isFilled}
                readOnly={readOnly}
                onMark={setMarked}
                onChange={(next) => {
                  setForm(next);
                  setFault(null);
                }}
              />
              <p className={styles.note}>
                {isFilled
                  ? "An invented claim, without the lines of a form that is bought printed."
                  : "Drag what is marked, or move it with the arrow keys, with Shift by 10. With Ctrl one marks several. 100 are one inch."}
              </p>
            </>
          )}
        </section>
        <div className={styles.stack}>
          {items.length > 0 && view === "fields" && (
            <Selected key={marked.join(" ")} items={items} readOnly={readOnly} onChange={putItems} onRemove={remove} />
          )}
          <FormCard form={form} readOnly={readOnly} onChange={put} />
        </div>
      </div>
    </div>
  );
}

/** A number as it is typed; what isn't one counts as 0, as in the old window. */
function NumberField({
  label,
  hint,
  value,
  isWhole = false,
  readOnly,
  onChange,
}: {
  label: string;
  hint?: string;
  /** Nothing: several that differ. */
  value: number | null;
  isWhole?: boolean;
  readOnly: boolean;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <TextField
      label={label}
      hint={hint}
      inputMode={isWhole ? "numeric" : "decimal"}
      readOnly={readOnly}
      value={typed ?? (value === null ? "" : String(value))}
      onChange={(text) => {
        setTyped(text);
        if (text.trim()) onChange(Number(text) || 0);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

function Selected({
  items,
  readOnly,
  onChange,
  onRemove,
}: {
  items: readonly Item[];
  readOnly: boolean;
  onChange: (more: Partial<Item>) => void;
  onRemove: () => void;
}) {
  const [only] = items;
  const field = common(items, "field");
  const number = (name: "x" | "y" | "width" | "height", label: string) => (
    <NumberField
      label={label}
      value={common(items, name)}
      readOnly={readOnly}
      onChange={(value) => onChange({ [name]: value })}
    />
  );
  return (
    <Card title={items.length > 1 ? `${items.length} selected items` : "Selected item"} level={2}>
      {items.length === 1 && only && (
        <>
          {!only.picture && (
            <PickField
              label="Field Name"
              none="Choose one"
              readOnly={readOnly}
              value={only.field || null}
              choices={(fieldNames.includes(only.field) || !only.field ? fieldNames : [only.field, ...fieldNames]).map(
                (name) => ({ value: name, text: name }),
              )}
              onChange={(name) => onChange({ field: name ?? "" })}
            />
          )}
          <TextField
            label={only.field === "FixedText" ? "Text" : "Format String"}
            hint={field && kindOf(field) === "date" ? "Dates need one, like MM/dd/yyyy" : undefined}
            maxLength={255}
            readOnly={readOnly}
            value={only.format}
            onChange={(format) => onChange({ format })}
          />
          <TextField
            label="Image File Name"
            hint="Instead of a field: a picture among the practice's claim form files"
            maxLength={255}
            readOnly={readOnly}
            value={only.picture}
            onChange={(picture) => onChange({ picture })}
          />
        </>
      )}
      <div className={styles.pair}>
        {number("x", "X Pos")}
        {number("y", "Y Pos")}
        {number("width", "Width")}
        {number("height", "Height")}
      </div>
      <p className={styles.note}>A width or height of 0 is no limit.</p>
      {!readOnly && (
        <div>
          <Button kind="danger" onPress={onRemove}>
            Delete
          </Button>
        </div>
      )}
    </Card>
  );
}

function FormCard({
  form,
  readOnly,
  onChange,
}: {
  form: Form;
  readOnly: boolean;
  onChange: (more: Partial<Form>) => void;
}) {
  const number = (name: "Width" | "Height" | "OffsetX" | "OffsetY" | "FontSize", label: string) => (
    <NumberField
      label={label}
      isWhole={name !== "FontSize"}
      value={form[name]}
      readOnly={readOnly}
      onChange={(value) => onChange({ [name]: value })}
    />
  );
  const why = readOnly ? "You may look at it only." : undefined;
  return (
    <Card title="Form" level={2}>
      <TextField
        label="Description"
        required
        maxLength={50}
        readOnly={readOnly}
        value={form.Description}
        onChange={(Description) => onChange({ Description })}
      />
      <div className={styles.pair}>
        {number("Width", "Form Width")}
        {number("Height", "Form Height")}
        {number("OffsetX", "Offset X")}
        {number("OffsetY", "Offset Y")}
        <ChoiceField
          label="Font"
          readOnly={readOnly}
          value={form.FontName}
          choices={[...new Set([...fonts, form.FontName])].map((name) => ({ value: name, text: name }))}
          onChange={(FontName) => onChange({ FontName: FontName ?? "Arial" })}
        />
        {number("FontSize", "Font Size")}
      </div>
      <SwitchField
        label="Print Images"
        why={why}
        checked={form.PrintImages}
        onChange={(PrintImages) => onChange({ PrintImages })}
      />
      <SwitchField
        label="Is Hidden"
        why={why}
        checked={form.IsHidden}
        onChange={(IsHidden) => onChange({ IsHidden })}
      />
    </Card>
  );
}
