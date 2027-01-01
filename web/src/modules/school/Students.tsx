// SPDX-License-Identifier: AGPL-3.0-or-later
// The students of each class and the instructors: providers with a user of their own (FormProviderSetup in a dental school,
// FormProvStudentEdit, FormProvStudentBulkEdit). What else an instructor has stands in Setup, Providers.
import { useState } from "react";
import { ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { wordsFor } from "../../app/form";
import { type ListRows, prefOf, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button } from "../../ui/Button";
import { ColorField } from "../../ui/ColorField";
import { fromArgb, toArgb } from "../../ui/colors";
import { CheckField, Fields, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Panel } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { abbrOf, classText } from "./grades";
import { classChoices } from "./Lists";
import { Part } from "./Part";
import { Loaded, Record } from "./Record";
import { personText } from "./Requirements";
import styles from "./School.module.css";

type Person = ListRows["Providers"];
type Kind = "students" | "instructors";
const isStudent = (one: Person) => !one.IsInstructor && Boolean(one.SchoolClassNum);
const permission = { students: "AdminDentalStudents", instructors: "AdminDentalInstructors" } as const;
const group = { students: "SecurityGroupForStudents", instructors: "SecurityGroupForInstructors" } as const;
const colorOf = (one: Person) => <i className={styles.color} style={{ background: fromArgb(one.ProvColor ?? 0) }} />;

export function Students() {
  const { lists, error, refetch } = useLists("Providers", "SchoolClasses", "Userods", "Prefs");
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  const [kind, setKind] = useState<Kind>("students");
  const [schoolClass, setClass] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const [isHiddenToo, setHiddenToo] = useState(false);
  const pref = (name: string) => prefOf(lists?.Prefs ?? [], name);
  const isOff: Blocked =
    lists && pref("EasyHideDentalSchools") !== "0" ? { why: "The practice doesn't use Dental Schools." } : {};
  const classOf = (one: Person) =>
    lists?.SchoolClasses.find(({ SchoolClassNum }) => SchoolClassNum === one.SchoolClassNum);
  const words = typed.trim().toLowerCase();
  const rows = (lists?.Providers ?? []).filter(
    (one) =>
      (kind === "students" ? isStudent(one) : one.IsInstructor) &&
      (isHiddenToo || !one.IsHidden) &&
      (kind !== "students" || !schoolClass || one.SchoolClassNum === schoolClass) &&
      (!words || personText(one).toLowerCase().includes(words) || String(one.ProvNum) === words),
  );
  const columns: readonly Column<Person>[] = [
    { id: "number", head: "ProvNum", width: 80, text: ({ ProvNum }) => String(ProvNum), sortBy: (one) => one.ProvNum },
    { id: "abbr", head: "Abbr", width: 90, text: ({ Abbr }) => Abbr ?? "" },
    { id: "last", head: "Last Name", width: 130, grow: 1, text: ({ LName }) => LName ?? "" },
    { id: "first", head: "First Name", width: 130, grow: 1, text: ({ FName }) => FName ?? "" },
    ...(kind === "students"
      ? [
          {
            id: "class",
            head: "Class",
            width: 130,
            text: (one: Person) => classText(classOf(one) ?? {}),
          },
        ]
      : []),
    {
      id: "user",
      head: "User Name",
      width: 130,
      text: ({ ProvNum }) => lists?.Userods.find((one) => one.ProvNum === ProvNum)?.UserName ?? "",
    },
    { id: "color", head: "Color", width: 60, text: () => "", show: colorOf },
    ...(isHiddenToo
      ? [{ id: "hidden", head: "Hidden", width: 70, text: (one: Person) => (one.IsHidden ? "Yes" : "") }]
      : []),
  ];
  const show = (num: number | null) =>
    void open(<PersonPanel num={num} kind={kind} schoolClass={schoolClass} onClose={close} />, {
      name: `school ${kind} ${num ?? "new"}`,
    });
  const colors = (chosen: readonly Person[]) =>
    void open(<ColorsPanel key={chosen.map((one) => one.ProvNum).join()} students={chosen} onClose={close} />, {
      name: `colors of ${chosen.map((one) => one.ProvNum).join()}`,
    });
  const mayColor: Blocked = { ...missing("AdminDentalStudents"), ...isOff };
  const mayAdd: Blocked = {
    ...(pref(group[kind]) === "0" && { why: `Choose the user group for new ${kind} in User Groups first.` }),
    ...missing(permission[kind]),
    ...missing("ProviderAdd"),
    ...isOff,
  };
  return (
    <Part
      title="Students and Instructors"
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      add={{ ...mayAdd, onPress: () => show(null) }}
    >
      <div className={styles.filters}>
        <Segments
          label="Who"
          value={kind}
          segments={[
            { value: "students", text: "Students" },
            { value: "instructors", text: "Instructors" },
          ]}
          onChange={setKind}
        />
        {kind === "students" && (
          <PickField
            label="Class"
            canBeNone
            none="All"
            value={schoolClass}
            choices={classChoices(lists?.SchoolClasses ?? [])}
            onChange={setClass}
          />
        )}
        <TextField label="Name or ProvNum" value={typed} onChange={setTyped} />
        <CheckField label="Show hidden" checked={isHiddenToo} onChange={setHiddenToo} />
      </div>
      <div className={styles.list}>
        <Grid
          key={kind}
          label={kind === "students" ? "Students" : "Instructors"}
          rows={rows}
          columns={columns}
          rowKey={({ ProvNum }) => ProvNum}
          onOpen={({ ProvNum }) => show(ProvNum)}
          menu={(chosen) => [
            ...(chosen.length === 1
              ? [{ text: "Open", keys: "Enter", onSelect: () => chosen[0] && show(chosen[0].ProvNum) }]
              : []),
            ...(kind === "students" ? [{ text: "Colors", ...mayColor, onSelect: () => colors(chosen) }] : []),
          ]}
          {...(kind === "students" && {
            selection: "many" as const,
            hasChecks: true,
            actions: (chosen: readonly Person[]) => (
              <Button {...mayColor} onPress={() => colors(chosen)}>
                Colors
              </Button>
            ),
          })}
          empty={kind === "students" ? "No students here." : "No instructors here."}
        />
      </div>
    </Part>
  );
}

interface Draft {
  LName: string;
  FName: string;
  Abbr: string;
  SchoolClassNum: number | null;
  UserName: string;
}
type Whole = Schemas["ProviderWhole"];
const draftOf = ({ Provider, User }: Pick<Whole, "Provider" | "User">): Draft => ({
  LName: Provider.LName ?? "",
  FName: Provider.FName ?? "",
  Abbr: Provider.Abbr ?? "",
  SchoolClassNum: Provider.SchoolClassNum || null,
  UserName: User?.UserName ?? "",
});

function PersonPanel({
  num,
  kind,
  schoolClass,
  onClose,
}: {
  num: number | null;
  kind: Kind;
  /** That of the list: a new student is probably one of them. */
  schoolClass: number | null;
  onClose: () => void;
}) {
  const { lists } = useLists("SchoolClasses", "Userods", "Prefs", "Providers");
  const { missing } = useRights();
  const saving = useSave("saveProvider", { record: "the provider" });
  /** Until somebody writes an abbreviation themselves it follows the names, as in the Windows app. */
  const [isOwnAbbr, setOwnAbbr] = useState(num !== null);
  const isNew = num === null;
  const user = lists?.Userods.find((one) => !isNew && one.ProvNum === num);
  const isOff = lists !== undefined && prefOf(lists.Prefs, "EasyHideDentalSchools") !== "0";
  const blocked: Blocked = {
    ...missing(isNew || user ? permission[kind] : "ProviderEdit"),
    ...(isNew && missing("ProviderAdd")),
    ...(isOff && { why: "The practice doesn't use Dental Schools." }),
  };
  const read = async (ProvNum: number) => {
    const { data, etag } = await readNow("getProviderWhole", { Path: { ProvNum } });
    return { fields: draftOf(data), etag: etag ?? undefined };
  };
  const one = kind === "students" ? "Student" : "Instructor";
  const title = isNew ? `New ${one}` : one;
  const blank: Draft = { LName: "", FName: "", Abbr: "", SchoolClassNum: schoolClass, UserName: "" };
  const needed = (text: string, words: string) => (text.trim() ? null : words);
  return (
    <Loaded num={num} blank={blank} read={read} title={title} onClose={onClose}>
      {(stored) => (
        <Record<Draft>
          title={title}
          {...(!isNew && { about: `ProvNum ${num}` })}
          num={num}
          stored={stored}
          blocked={blocked}
          check={(mine, before) => ({
            LName: needed(mine.LName, "Please fill in a last name."),
            FName: needed(mine.FName, "Please fill in a first name."),
            Abbr: needed(mine.Abbr, "Please fill in an abbreviation."),
            SchoolClassNum: kind === "students" && !mine.SchoolClassNum ? "A class must be selected." : null,
            UserName:
              isNew || before.UserName
                ? (needed(mine.UserName, "Please fill in a user name.") ??
                  (mine.UserName !== mine.UserName.trimEnd() ? "User Name cannot end with white space." : null))
                : null,
          })}
          send={(mine, { UserName, ...changes }, etag) => {
            if (!isNew)
              return saving.save(
                { Body: { ProvNum: num, Provider: changes, ...(UserName && { User: { UserName } }) } },
                { etag },
              );
            const { UserName: name, SchoolClassNum, ...names } = mine;
            return saving.save({
              Body: {
                // The first of the list, as the Windows app begins with it: without one nobody could be charged.
                Provider: {
                  ...names,
                  FeeSched: null,
                  ...(kind === "students" ? { SchoolClassNum } : { IsInstructor: true }),
                },
                User: { UserName: name },
              },
            });
          }}
          readAgain={() => read(num ?? 0)}
          lists={["getReferenceData Providers", "getReferenceData Userods"]}
          done={`The ${one.toLowerCase()} is saved.`}
          onClose={onClose}
        >
          {({ mine, set, take, faults }, readOnly) => {
            const name = (change: Partial<Draft>) =>
              set({ ...change, ...(!isOwnAbbr && { Abbr: abbrOf({ ...mine, ...change }) }) });
            return (
              <Fields>
                <TextField
                  label="Last Name"
                  required
                  maxLength={100}
                  value={mine.LName}
                  fault={faults.LName}
                  readOnly={readOnly}
                  onChange={(LName) => name({ LName })}
                />
                <TextField
                  label="First Name"
                  required
                  maxLength={100}
                  value={mine.FName}
                  fault={faults.FName}
                  readOnly={readOnly}
                  onChange={(FName) => name({ FName })}
                />
                <TextField
                  label="Abbr"
                  required
                  maxLength={255}
                  value={mine.Abbr}
                  fault={faults.Abbr}
                  readOnly={readOnly}
                  onChange={(Abbr) => {
                    setOwnAbbr(true);
                    set({ Abbr });
                  }}
                />
                {kind === "students" && (
                  <PickField
                    label="Class"
                    required
                    value={mine.SchoolClassNum}
                    fault={faults.SchoolClassNum}
                    choices={classChoices(lists?.SchoolClasses ?? [])}
                    readOnly={readOnly}
                    onChange={take("SchoolClassNum")}
                  />
                )}
                <TextField
                  label="User Name"
                  required={isNew || Boolean(user)}
                  hint="They sign in with their Windows account."
                  maxLength={255}
                  value={mine.UserName}
                  fault={faults.UserName}
                  readOnly={readOnly}
                  onChange={take("UserName")}
                />
              </Fields>
            );
          }}
        </Record>
      )}
    </Loaded>
  );
}

/** "Student Bulk Edit": the same two colors for all that were chosen. */
function ColorsPanel({ students, onClose }: { students: readonly Person[]; onClose: () => void }) {
  const [first] = students;
  const tell = useTell();
  const { save, isSaving } = useSave("setProviderColors", { record: "the colors" });
  const same = (key: "ProvColor" | "OutlineColor") =>
    students.every((one) => one[key] === first?.[key]) ? (fromArgb(first?.[key] ?? 0) ?? "#ffffff") : "#ffffff";
  const [color, setColor] = useState(() => same("ProvColor"));
  const [outline, setOutline] = useState(() => same("OutlineColor"));
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isTouched, setTouched] = useState(false);
  const all = students.length === 1 ? "one student" : `${students.length} students`;
  const change = (set: (color: string) => void) => (to: string) => {
    setTouched(true);
    setTrouble(null);
    set(to);
  };
  return (
    <Panel
      title="Colors of Students"
      about={all}
      isUnsaved={isTouched}
      isSaving={isSaving}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      onSave={async () => {
        const Body = {
          ProvNums: students.map((one) => one.ProvNum),
          ProvColor: toArgb(color),
          OutlineColor: toArgb(outline),
        };
        const saved = await save({ Body });
        if (!saved.ok) {
          setTrouble(wordsFor(saved.error));
          return false;
        }
        tell({ kind: "done", text: `The colors of ${all} are saved.` });
        return true;
      }}
      onClose={onClose}
    >
      <Fields>
        <ColorField label="Appointment Color" value={color} onChange={change(setColor)} />
        <ColorField label="Highlight Outline Color" value={outline} onChange={change(setOutline)} />
      </Fields>
      <ul className={styles.names}>
        {students.map((one) => (
          <li key={one.ProvNum}>{personText(one)}</li>
        ))}
      </ul>
    </Panel>
  );
}
