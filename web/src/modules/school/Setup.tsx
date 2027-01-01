// SPDX-License-Identifier: AGPL-3.0-or-later
// Which user group students and instructors get (FormDentalSchoolSetup), and what was given out to a student (FormDispensary).
import { useState } from "react";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useAsk, useChoose } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { PickField } from "../../ui/PickField";
import { classText, shown } from "./grades";
import { classChoices } from "./Lists";
import { Part, Table } from "./Part";
import { personText } from "./Requirements";
import styles from "./School.module.css";

const refusals: Readonly<Record<string, (who: string) => string>> = {
  last_admin: (who) => `The ${who} there are can't be moved: nobody would be left with the permission Security Admin.`,
  school_group_admin: () => "A user group with the Security Admin permission is not for students or instructors.",
  central_user: (who) =>
    `The ${who} there are can't be moved: some are users of the Central Manager, where their user groups are changed.`,
};
const refusalText = (code: string, who: string) => refusals[code]?.(who) ?? `The ${who} there are can't be moved.`;

export function Groups() {
  const { lists, error, refetch } = useLists("UserGroups", "Prefs");
  return (
    <Part title="Dental School Setup" isReady={lists !== undefined} error={error} onRetry={refetch}>
      <OneGroup isInstructor={false} />
      <OneGroup isInstructor />
    </Part>
  );
}

function OneGroup({ isInstructor }: { isInstructor: boolean }) {
  const who = isInstructor ? "instructors" : "students";
  const { lists } = useLists("UserGroups", "Prefs");
  const { missing } = useRights();
  const needsSetup = missing("Setup");
  const blocked = needsSetup.needs ? needsSetup : missing("SecurityAdmin");
  const ask = useAsk();
  const choose = useChoose();
  const tell = useTell();
  const { save, isSaving } = useSave("setDentalSchoolUserGroup", { hasOwnRule: true });
  const pref = isInstructor ? "SecurityGroupForInstructors" : "SecurityGroupForStudents";
  const stored = Number(lists?.Prefs.find((one) => one.PrefName === pref)?.ValueString) || null;
  const [chosen, setChosen] = useState<number | null>(null);
  const now = chosen ?? stored;
  const say = (error: unknown) => tell({ kind: "danger", text: troubleOf(error).title });
  const store = async () => {
    if (now === null) return;
    const Body = { IsInstructor: isInstructor, UserGroupNum: now, MoveUsers: true };
    const tried = await save({ Body: { ...Body, IsDryRun: true } });
    if (!tried.ok) return say(tried.error);
    const { Count, Refusals = [] } = tried.data;
    if (Refusals.includes("school_group_admin"))
      return tell({ kind: "danger", text: refusalText("school_group_admin", who) });
    let MoveUsers = false;
    if (Refusals.length > 0) {
      const isSure = await ask({
        title: "Save only the new default user group?",
        text: Refusals.map((code) => refusalText(code, who)).join("\n"),
        yes: "Save",
      });
      if (!isSure) return;
    } else {
      const answer = await choose({
        title: `Update all existing ${who} to this user group?`,
        text: `Users who would get it in place of the user groups they have: ${Count}`,
        choices: [
          { value: "all", label: `Yes, all existing ${who} too` },
          { value: "new", label: `No, only for new ${who}` },
        ],
      });
      if (answer === null) return;
      MoveUsers = answer === "all";
    }
    const saved = await save({ Body: { ...Body, MoveUsers } });
    if (!saved.ok) return say(saved.error);
    setChosen(null);
    tell({ kind: "done", text: MoveUsers ? `Saved, and users moved: ${saved.data.Count}` : "Saved for new ones." });
  };
  return (
    <Card title={isInstructor ? "Instructors" : "Students"}>
      <div className={styles.filters}>
        <PickField
          label={`User group of new ${who}`}
          value={now}
          none="None chosen"
          readOnly={Boolean(blocked.needs)}
          choices={(lists?.UserGroups ?? []).map((one) => ({ value: one.UserGroupNum, text: one.Description }))}
          onChange={setChosen}
        />
        <Button
          busy={isSaving}
          {...blocked}
          {...(chosen === null || chosen === stored ? { why: "It is the group already." } : {})}
          onPress={() => void store()}
        >
          {`Save for ${who}`}
        </Button>
      </div>
    </Card>
  );
}

interface Given {
  DispSupplyNum?: number;
  DateDispensed?: string | null;
  Descript: string;
  DispQuantity?: number;
  Note?: string;
}
const columns: readonly Column<Given>[] = [
  {
    id: "date",
    head: "Date Dispensed",
    width: 120,
    text: ({ DateDispensed }) => shortDate(DateDispensed),
    sortBy: ({ DateDispensed }) => DateDispensed ?? "",
  },
  { id: "description", head: "Description", width: 200, grow: 1, text: ({ Descript }) => Descript },
  { id: "quantity", head: "Qty", width: 60, align: "right", text: ({ DispQuantity }) => shown(DispQuantity ?? 0) },
  { id: "note", head: "Note", width: 200, grow: 1, text: ({ Note }) => Note ?? "" },
];

export function Dispensary() {
  const { lists, error, refetch } = useLists("Providers", "SchoolClasses");
  const [ofClass, setClass] = useState<number | null>(null);
  const [ProvNum, setStudent] = useState<number | null>(null);
  const answer = useApi("listDispSuppliesShown", { Query: { ProvNum: ProvNum ?? 0 } }, { isOn: ProvNum !== null });
  const students = (lists?.Providers ?? []).filter(
    (one) => one.SchoolClassNum && !one.IsInstructor && (!ofClass || one.SchoolClassNum === ofClass),
  );
  const classOf = (num: number | null) => {
    const found = lists?.SchoolClasses.find((one) => one.SchoolClassNum === num);
    return found ? ` (${classText(found)})` : "";
  };
  return (
    <Part
      title="Dispensary"
      isReady={lists !== undefined && (ProvNum === null || answer.data !== undefined)}
      error={answer.error ?? error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
    >
      <div className={styles.filters}>
        <PickField
          label="Class"
          canBeNone
          none="All"
          value={ofClass}
          choices={classChoices(lists?.SchoolClasses ?? [])}
          onChange={(next) => {
            setClass(next);
            setStudent(null);
          }}
        />
        <PickField
          label="Student"
          value={ProvNum}
          none="Choose a student"
          choices={students.map((one) => ({
            value: one.ProvNum,
            text: `${personText(one)}${classOf(one.SchoolClassNum)}`,
            isHidden: one.IsHidden,
          }))}
          onChange={setStudent}
        />
      </div>
      <Table
        label="Dispensed supplies"
        rows={ProvNum === null ? [] : (answer.data?.data.Items ?? [])}
        columns={columns}
        keyOf={({ DispSupplyNum }) => DispSupplyNum ?? 0}
        empty={
          ProvNum === null ? "Choose a student to see what was given to them." : "Nothing was given to this student."
        }
      />
    </Part>
  );
}
