// SPDX-License-Identifier: AGPL-3.0-or-later
// Import: what a filled sheet says beside what the chart has, and what is ticked goes to the chart in one save (docs/pages/patient-forms.md).
// It stands in the place of the patient's list of forms, which has opened the patient.
import { useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { Empty, Failed, Loading } from "../../../ui/States";
import { wentWrong } from "../fill/saves";
import { isImportable } from "../list";
import { listOf } from "../reading";
import styles from "./Import.module.css";
import { type Around, bodyOf, changedSince, type Edits, hasNewInsurance, isNew, type Row, rowsOf } from "./rows";
import { ValueField } from "./ValueField";

const title = "Import";
const needed = ["Referrals", "Medications", "DiseaseDefs", "Prefs"] as const;

interface Place {
  PatNum: number;
  SheetNum: number;
  /** It is done: back to the list of forms. */
  onClose: () => void;
}

export function ImportSheet(place: Place) {
  const { PatNum, SheetNum } = place;
  const { lists, error: listError, refetch } = useLists(...needed);
  const sheet = useApi("getSheetWhole", { Path: { SheetNum } }, { old: { types: ["sheet.*"], PatNum } });
  const chart = useApi("getPatientFormImport", { Path: { PatNum }, Query: { SheetNum } });
  const today = useToday();
  const { Sheet, Fields } = sheet.data?.data ?? {};
  const now = chart.data?.data;
  // Only for a word about names that look alike: nothing waits for it.
  const definitions = useApi(
    "listAllergyDefs",
    { Query: { Limit: 1000, IsHidden: false } },
    { isOn: Sheet?.SheetType === "MedicalHistory", old: { types: ["allergydef.*"] } },
  );
  const allergies = definitions.data?.data.Items;
  const around = useMemo(
    (): Around | null =>
      Sheet && Fields && now && lists
        ? {
            sheet: Sheet,
            fields: Fields,
            chart: now,
            lists: { ...lists, allergies: (allergies ?? []).map((one) => one.Description ?? "") },
            region: prefOf(lists.Prefs, "LanguageAndRegion"),
            today,
          }
        : null,
    [Sheet, Fields, now, lists, allergies, today],
  );
  const words = (heading: string, text: string) => (
    <Shell PatNum={PatNum}>
      <Empty title={heading}>
        <p>{text}</p>
      </Empty>
    </Shell>
  );
  const error = (sheet.data ? null : sheet.error) ?? (chart.data ? null : chart.error) ?? listError;
  const isGone = error instanceof ApiError && error.status === 404;
  if (isGone || (Sheet && (Sheet.IsDeleted || Sheet.PatNum !== PatNum)))
    return words("This patient has no such sheet", "It may have been deleted, or the number in the address is wrong.");
  if (Sheet && !isImportable({ SheetNum, SheetType: Sheet.SheetType } as Parameters<typeof isImportable>[0]))
    return words("This sheet can't be imported", "Only patient form and medical history sheets can be imported.");
  if (error) {
    const trouble = troubleOf(error);
    const again = () => {
      refetch();
      if (sheet.error) void sheet.refetch();
      if (chart.error) void chart.refetch();
    };
    return (
      <Shell PatNum={PatNum}>
        <Failed title={trouble.title} request={trouble.request} onRetry={again}>
          <p>{trouble.text}</p>
        </Failed>
      </Shell>
    );
  }
  if (!around || !Sheet)
    return (
      <Shell PatNum={PatNum}>
        <Loading>Reading the form</Loading>
      </Shell>
    );
  const about = [Sheet.Description, shortDate(Sheet.DateTimeSheet?.slice(0, 10))].filter(Boolean).join(", ");
  return <Answers {...place} around={around} about={about} />;
}

function Shell({
  about,
  actions,
  PatNum,
  children,
}: {
  about?: string;
  actions?: React.ReactNode;
  PatNum: number;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.page}>
      <PageHead title={title} about={about} actions={actions}>
        <Link to={`/patients/${PatNum}/forms`} className={styles.back}>
          ‹ Forms
        </Link>
      </PageHead>
      {children}
    </div>
  );
}

type Message =
  | { is: "refused"; text: string }
  /** Nobody knows whether it was saved. Retry finds out, and nothing else can be done before. */
  | { is: "open"; text: string };

function Answers({ PatNum, SheetNum, onClose, around, about }: Place & { around: Around; about: string }) {
  const memory = useQueryClient();
  const tell = useTell();
  const { may } = useRights();
  const { save, isSaving } = useSave("importPatientForm", { hasOwnRule: true });
  const [edits, setEdits] = useState<Edits>({});
  const [changing, setChanging] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [isInsuranceDone, setInsuranceDone] = useState(false);
  const [isLooking, setLooking] = useState(false);
  const lost = useRef<Parameters<typeof save> | null>(null);
  const rows = useMemo(() => rowsOf(around, edits), [around, edits]);

  const isOpen = message?.is === "open";
  const isBusy = isSaving || isLooking;
  useUnsaved(Object.keys(edits).length > 0 || isOpen);

  const count = rows.filter(isNew).length;
  const isFaulty = rows.some((row) => row.isTicked && row.fault);
  const hasInsurance = hasNewInsurance(rows);
  const isDone = !hasInsurance || isInsuranceDone;
  const archived =
    !may("ArchivedPatientEdit") &&
    around.chart.Members.some(({ PatStatus }) => PatStatus === "Archived") &&
    rows.some(({ kind, isTicked }) => kind === "family" && isTicked);

  const edit = (key: string, change: Edits[string]) => {
    setMessage(null);
    setEdits((now) => ({ ...now, [key]: { ...now[key], ...change } }));
  };
  const chartOf = { Path: { PatNum }, Query: { SheetNum } };
  const readAnew = () => void memory.invalidateQueries({ queryKey: ["getPatientFormImport", chartOf], exact: true });
  const refuse = (error: unknown) => {
    const { title: what, text } = troubleOf(error);
    setMessage({ is: "refused", text: `Nothing was imported. ${[what, text].filter(Boolean).join(". ")}` });
  };

  const send = async (...sent: Parameters<typeof save>) => {
    const answer = await save(...sent);
    if (answer.ok) {
      lost.current = null;
      const leftOut = answer.data.Health?.NotImported ?? [];
      if (leftOut.length > 0) tell({ kind: "warning", text: `Imported, but for: ${leftOut.join(" ")}` });
      else tell({ kind: "done", text: "Imported" });
      onClose();
      return;
    }
    const is = wentWrong(answer.error, lost.current !== null);
    lost.current = is === "open" ? sent : null;
    if (is === "open") {
      setMessage({ is, text: "The server hasn't answered. It may be imported already: Retry finds out." });
      return;
    }
    if (is === "refused") {
      refuse(answer.error);
      return;
    }
    // Nobody can say it any more. So the lines begin again with what the chart has now: what has arrived is no news then.
    setEdits({});
    setChanging(null);
    readAnew();
    void memory.invalidateQueries({ queryKey: ["getPatientForms", listOf(PatNum).inputs], exact: true });
    setMessage({
      is: "refused",
      text: "It may have been imported. The lines show what the chart has now: look at them before you import again.",
    });
  };

  const importNow = async () => {
    if (isBusy || isOpen) return;
    if (isFaulty) {
      setMessage({ is: "refused", text: "Please fix data entry errors first." });
      return;
    }
    setMessage(null);
    setChanging(null);
    setLooking(true);
    try {
      // What a colleague has changed since it was read isn't written over unseen.
      const { data } = await ask("getPatientFormImport", chartOf);
      const others = changedSince(rows, rowsOf({ ...around, chart: data }, edits));
      if (others.length > 0) {
        readAnew();
        const names = others.map(({ name }) => name).join(", ");
        setMessage({
          is: "refused",
          text: `Nothing was imported. Somebody else has changed this meanwhile: ${names}. Look at it, and import again.`,
        });
        return;
      }
    } catch (error) {
      refuse(error);
      return;
    } finally {
      setLooking(false);
    }
    const Body = bodyOf(SheetNum, rows, around, { isDone });
    await send({ Path: { PatNum }, Body }, { screens: [listOf(PatNum)] });
  };

  const sections = [...new Set(rows.map(({ section }) => section))];
  const isAnyToDo = count > 0 || isDone;
  return (
    <Shell
      about={about}
      PatNum={PatNum}
      actions={
        <>
          <Button onPress={() => window.open(`/forms/${SheetNum}?PatNum=${PatNum}`, "_blank", "noopener")}>
            Show form
          </Button>
          <Button
            kind="primary"
            busy={isBusy}
            why={
              isOpen
                ? "Find out first whether it is imported: Retry."
                : isAnyToDo
                  ? undefined
                  : "No rows are set for import."
            }
            onPress={() => void importNow()}
          >
            {count === 0 ? "Mark as imported" : count === 1 ? "Import 1 answer" : `Import ${count} answers`}
          </Button>
        </>
      }
    >
      <div className={styles.bars}>
        {message && (
          <Bar
            kind={isOpen ? "warning" : "danger"}
            {...(isOpen
              ? {
                  actions: (
                    <Button busy={isSaving} onPress={() => void (lost.current && send(...lost.current))}>
                      Retry
                    </Button>
                  ),
                }
              : { onClose: () => setMessage(null) })}
          >
            {message.text}
          </Bar>
        )}
        {archived && <Bar kind="info">Archived patients in the family will not be updated.</Bar>}
        {hasInsurance && (
          <Bar
            kind="info"
            actions={
              <CheckField
                label="The insurance is done"
                checked={isInsuranceDone}
                onChange={setInsuranceDone}
                readOnly={isOpen}
              />
            }
          >
            Insurance can't be imported here yet: use the Windows app. Until it is done, the form stays among those to
            import.
          </Bar>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty title="Nothing on this form can be imported">
          <p>None of its fields belongs to the chart.</p>
        </Empty>
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: what is scrolled has to be reached by key
        <section className={styles.frame} aria-label="Answers of the form" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Current Value</th>
                <th scope="col">Entered Value</th>
                <th scope="col">Import Value</th>
                <th scope="col">Do Import</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((section) => (
                <Fragment key={section}>
                  <tr className={styles.section}>
                    <th scope="colgroup" colSpan={5}>
                      {section}
                    </th>
                  </tr>
                  {rows
                    .filter((row) => row.section === section)
                    .map((row) => (
                      <Line
                        key={row.key}
                        row={row}
                        around={around}
                        PatNum={PatNum}
                        isShut={isOpen || isBusy}
                        isChanging={changing === row.key}
                        onChanging={(isOn) => setChanging(isOn ? row.key : null)}
                        onEdit={(change) => edit(row.key, change)}
                      />
                    ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </Shell>
  );
}

const none = <span className={styles.none}>None</span>;

function Line({
  row,
  around,
  PatNum,
  isShut,
  isChanging,
  onChanging,
  onEdit,
}: {
  row: Row;
  around: Around;
  PatNum: number;
  isShut: boolean;
  isChanging: boolean;
  onChanging: (isOn: boolean) => void;
  onEdit: (change: Edits[string]) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const wasChanging = useRef(false);
  const { name, kind, nowText, given, valueText, isTicked, why, fault, hint } = row;
  const isFixed = kind === "shown" || kind === "family";
  // The keyboard comes back to where it was.
  useEffect(() => {
    if (wasChanging.current && !isChanging) button.current?.focus();
    wasChanging.current = isChanging;
  }, [isChanging]);
  const isPicked = kind === "medication" || kind === "referral";
  return (
    <tr className={isNew(row) ? styles.ticked : undefined}>
      <th scope="row">{name}</th>
      <td>{row.masked ? <Masked field={row.masked} text={nowText} PatNum={PatNum} /> : nowText || none}</td>
      <td>{given === null ? <span className={styles.none}>Not asked</span> : given || none}</td>
      <td>
        {isFixed ? (
          valueText
        ) : isChanging && !isShut ? (
          <ValueField
            row={row}
            around={around}
            onDone={(value) => {
              if (value !== null) onEdit({ value, isTicked: undefined });
              onChanging(false);
            }}
          />
        ) : (
          <button
            ref={button}
            type="button"
            className={`${styles.value} ${isNew(row) ? styles.isNew : ""} ${fault ? styles.fault : ""}`}
            aria-disabled={isShut || undefined}
            onClick={() => !isShut && onChanging(true)}
          >
            <span className="only-read">{`Change ${name}: `}</span>
            {valueText || (isPicked && given ? <span className={styles.choose}>Choose</span> : none)}
          </button>
        )}
        {(hint || (kind === "shown" && why)) && <p className={styles.hint}>{hint ?? why}</p>}
      </td>
      <td className={styles.box}>
        {kind !== "shown" && (
          <label>
            <span className="only-read">{`Import ${name}`}</span>
            <input
              type="checkbox"
              aria-disabled={why || isShut ? true : undefined}
              title={why}
              checked={isTicked}
              onChange={(event) => !why && !isShut && onEdit({ isTicked: event.target.checked })}
            />
          </label>
        )}
      </td>
    </tr>
  );
}

const views = {
  SSN: { permission: "PatientSSNView", word: "SSN" },
  Birthdate: { permission: "PatientDOBView", word: "birthdate" },
} as const;

/** Masked until somebody who may asks for it. Each look is an entry in the security log, which the API writes. */
function Masked({ field, text, PatNum }: { field: keyof typeof views; text: string; PatNum: number }) {
  const tell = useTell();
  const { may } = useRights();
  const { save, isSaving } = useSave("showPatientField");
  const [seen, setSeen] = useState<string | null>(null);
  const view = async () => {
    const answer = await save({ Path: { PatNum }, Body: { Field: field, Place: "FormImport" } });
    if (answer.ok) setSeen(field === "SSN" ? (answer.data.SSN ?? "") : shortDate(answer.data.Birthdate));
    else {
      const { title: what, text: more } = troubleOf(answer.error);
      tell({ kind: "danger", text: [what, more].filter(Boolean).join(". ") });
    }
  };
  return (
    <span className={styles.masked}>
      {seen ?? text}
      {may(views[field].permission) && (
        <Button kind="subtle" busy={isSaving} onPress={() => (seen === null ? void view() : setSeen(null))}>
          {seen === null ? "View" : "Hide"}
          <span className="only-read">{` ${views[field].word}`}</span>
        </Button>
      )}
    </span>
  );
}
