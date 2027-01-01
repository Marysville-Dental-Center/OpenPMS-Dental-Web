// SPDX-License-Identifier: AGPL-3.0-or-later
// What each class has to do in each course (FormReqNeededs, FormReqNeededEdit). The Windows app saves the whole list at once; here each
// requirement is a save of its own, and copying and deleting several are one save of the list.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Panel } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { classText, courseText } from "./grades";
import { classChoices, courseChoices } from "./Lists";
import { Part, Table } from "./Part";
import { Loaded, Record } from "./Record";
import { personText } from "./Requirements";
import styles from "./School.module.css";

type Needed = Schemas["ReqNeeded"];
const columns: readonly Column<Needed>[] = [
  { id: "description", head: "Description", width: 300, grow: 1, text: ({ Descript }) => Descript ?? "" },
];
const isSame = (one: Needed, other: Needed) =>
  one.Descript === other.Descript &&
  one.SchoolClassNum === other.SchoolClassNum &&
  one.SchoolCourseNum === other.SchoolCourseNum;

export function Requirements() {
  const memory = useQueryClient();
  const ask = useAsk();
  const tell = useTell();
  const [{ class: wantedClass, course: wantedCourse }, setAddress] = useAddress();
  const { lists, error, refetch } = useLists("SchoolClasses", "SchoolCourses");
  const answer = useApi("getAllReqNeededs", {}, { old: { types: ["reqneeded.*"] } });
  const { open, close } = useSidePanel();
  const blocked = useRights().missing("Setup");
  const { save, isSaving } = useSave("replaceReqNeededs");
  const SchoolClassNum = Number(wantedClass) || (lists?.SchoolClasses[0]?.SchoolClassNum ?? 0);
  const SchoolCourseNum = Number(wantedCourse) || (lists?.SchoolCourses[0]?.SchoolCourseNum ?? 0);
  const all = answer.data?.data.Items ?? [];
  const rows = all
    .filter((one) => one.SchoolClassNum === SchoolClassNum && one.SchoolCourseNum === SchoolCourseNum)
    .toSorted((one, other) => (one.Descript ?? "").localeCompare(other.Descript ?? "", "en"));
  const isChosen = SchoolClassNum > 0 && SchoolCourseNum > 0;
  const needsBoth = isChosen ? {} : { why: "Please select a Class and Course first." };
  /** With the version that the question was about: what somebody else changed since is refused. */
  // newest: no field is typed in here, and what goes is made of the rows of this same read
  const store = async (Items: readonly Needed[], done: string, etag = answer.data?.etag) => {
    const saved = await save(
      {
        Body: {
          Items: Items.map(
            ({ ReqNeededNum = null, Descript = "", SchoolClassNum: of = null, SchoolCourseNum: at = null }) => ({
              ReqNeededNum,
              Descript,
              SchoolClassNum: of,
              SchoolCourseNum: at,
            }),
          ),
        },
      },
      { etag: etag ?? undefined },
    );
    void memory.invalidateQueries({ queryKey: ["getAllReqNeededs"] });
    tell(saved.ok ? { kind: "done", text: done } : { kind: "danger", text: troubleOf(saved.error).title });
    return saved.ok;
  };
  const removeAll = async () => {
    const isSure = await ask({
      title: `Delete all ${rows.length} requirements of this class in this course?`,
      text: "Students who have them already keep them.",
      yes: "Delete",
      isDanger: true,
    });
    if (isSure)
      await store(
        all.filter((one) => !rows.includes(one)),
        "The requirements are deleted.",
      );
  };
  const show = (num: number | null) =>
    void open(<NeededPanel num={num} of={{ SchoolClassNum, SchoolCourseNum }} all={all} onClose={close} />, {
      name: `requirement ${num ?? "new"}`,
    });
  // The panel stays open when somebody else has changed the list, and then goes by the list as it is read again.
  // newest: the copies stand beside all rows of this same read, so nothing of anybody's is written over
  const newest = useRef({ all, rows, etag: answer.data?.etag });
  newest.current = { all, rows, etag: answer.data?.etag };
  const copy = () =>
    lists &&
    void open(
      <CopyPanel
        classes={classChoices(lists.SchoolClasses)}
        courses={courseChoices(lists.SchoolCourses)}
        from={{ SchoolClassNum, SchoolCourseNum }}
        count={rows.length}
        onCopy={async (to) => {
          const { all, rows, etag } = newest.current;
          const made = rows
            .map(({ Descript = "" }) => ({ Descript, ...to }))
            .filter((one) => !all.some((each) => isSame(each, one)));
          const isDone = made.length === 0 || (await store([...all, ...made], `Copied: ${made.length}`, etag));
          if (isDone)
            setAddress({ class: String(to.SchoolClassNum), course: String(to.SchoolCourseNum) }, { replace: true });
          return isDone;
        }}
        onClose={close}
      />,
      { name: "copy requirements" },
    );
  return (
    <Part
      title="Requirements Needed"
      isReady={lists !== undefined && answer.data !== undefined}
      error={answer.error ?? error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      buttons={
        <>
          <Button {...blocked} {...(rows.length === 0 && { why: "There is nothing to copy." })} onPress={copy}>
            Copy to another class
          </Button>
          <Button
            kind="danger"
            busy={isSaving}
            {...blocked}
            {...(rows.length === 0 && { why: "There is nothing to delete." })}
            onPress={() => void removeAll()}
          >
            Delete All
          </Button>
        </>
      }
      add={{ ...blocked, ...needsBoth, onPress: () => show(null) }}
    >
      <div className={styles.filters}>
        <PickField
          label="Class"
          value={SchoolClassNum || null}
          choices={classChoices(lists?.SchoolClasses ?? [])}
          onChange={(next) => setAddress({ class: String(next) }, { replace: true })}
        />
        <PickField
          label="Course"
          value={SchoolCourseNum || null}
          choices={courseChoices(lists?.SchoolCourses ?? [])}
          onChange={(next) => setAddress({ course: String(next) }, { replace: true })}
        />
      </div>
      <Table
        label="Requirements Needed"
        rows={rows}
        columns={columns}
        keyOf={({ ReqNeededNum }) => ReqNeededNum ?? 0}
        onOpen={({ ReqNeededNum }) => show(ReqNeededNum ?? 0)}
        empty={isChosen ? "This class needs nothing in this course yet." : "There is no class or no course yet."}
      />
    </Part>
  );
}

type Of = { SchoolClassNum: number; SchoolCourseNum: number };

function NeededPanel({
  num,
  of,
  all,
  onClose,
}: {
  num: number | null;
  of: Of;
  all: readonly Needed[];
  onClose: () => void;
}) {
  const blocked = useRights().missing("Setup");
  const { lists } = useLists("SchoolClasses", "SchoolCourses", "Providers");
  const creating = useSave("createReqNeeded", { record: "the requirement" });
  const updating = useSave("updateReqNeeded");
  const deleting = useSave("deleteReqNeeded");
  const read = async (ReqNeededNum: number) => {
    const { data, etag } = await readNow("getReqNeeded", { Path: { ReqNeededNum } });
    return { fields: { Descript: data.Descript ?? "" }, etag: etag ?? undefined };
  };
  const ofClass = lists?.SchoolClasses.find((one) => one.SchoolClassNum === of.SchoolClassNum);
  const course = lists?.SchoolCourses.find((one) => one.SchoolCourseNum === of.SchoolCourseNum);
  return (
    <Loaded num={num} blank={{ Descript: "" }} read={read} title="Requirement" onClose={onClose}>
      {(stored) => (
        <Record<{ Descript: string }>
          title={num === null ? "New Requirement" : "Requirement"}
          about={[ofClass && classText(ofClass), course && courseText(course)].filter(Boolean).join(", ")}
          num={num}
          stored={stored}
          blocked={blocked}
          check={({ Descript }) => ({
            Descript: !Descript.trim()
              ? "Please enter a description first."
              : all.some((one) => one.ReqNeededNum !== num && isSame(one, { Descript, ...of }))
                ? "Requirement already exists."
                : null,
          })}
          send={(mine, changes, etag) =>
            num === null
              ? creating.save({ Body: { ...mine, ...of } })
              : updating.save({ Path: { ReqNeededNum: num }, Body: changes }, { etag })
          }
          readAgain={() => read(num ?? 0)}
          erase={{
            title: "Delete this Requirement?",
            text: async () => {
              const { data } = await readNow("listReqStudents", { Query: { ReqNeededNum: num ?? 0, Limit: 1_000 } });
              const done = new Set(data.Items.flatMap((one) => (one.DateCompleted ? (one.ProvNum ?? []) : [])));
              const names = (lists?.Providers ?? []).filter((one) => done.has(one.ProvNum)).map(personText);
              const keep = "Students who have it already keep it, with their grades.";
              return names.length === 0 ? keep : `${keep} Completed by: ${names.join("; ")}.`;
            },
            send: (etag) => deleting.save({ Path: { ReqNeededNum: num ?? 0 } }, { etag }),
          }}
          lists={["getAllReqNeededs"]}
          done="The requirement is saved."
          onClose={onClose}
        >
          {({ mine, take, faults }, readOnly) => (
            <TextField
              label="Description"
              required
              maxLength={255}
              value={mine.Descript}
              fault={faults.Descript}
              readOnly={readOnly}
              onChange={take("Descript")}
            />
          )}
        </Record>
      )}
    </Loaded>
  );
}

function CopyPanel({
  classes,
  courses,
  from,
  count,
  onCopy,
  onClose,
}: {
  classes: readonly { value: number; text: string }[];
  courses: readonly { value: number; text: string }[];
  from: Of;
  count: number;
  onCopy: (to: Of) => Promise<boolean>;
  onClose: () => void;
}) {
  const [to, setTo] = useState(from);
  const [isBusy, setBusy] = useState(false);
  const isItself = to.SchoolClassNum === from.SchoolClassNum && to.SchoolCourseNum === from.SchoolCourseNum;
  const copy = async () => {
    setBusy(true);
    try {
      if (await onCopy(to)) onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel
      title="Copy requirements"
      about={`${count} of this class in this course`}
      message={
        <Bar kind="info">What is there already stays. One that is there with the same description isn't copied.</Bar>
      }
      buttons={
        <Button
          kind="primary"
          busy={isBusy}
          why={isItself ? "Choose another class or course." : undefined}
          onPress={() => void copy()}
        >
          Copy
        </Button>
      }
      hasCancel
      onClose={onClose}
    >
      <PickField
        label="To class"
        value={to.SchoolClassNum}
        choices={classes}
        onChange={(SchoolClassNum) => SchoolClassNum && setTo({ ...to, SchoolClassNum })}
      />
      <PickField
        label="To course"
        value={to.SchoolCourseNum}
        choices={courses}
        onChange={(SchoolCourseNum) => SchoolCourseNum && setTo({ ...to, SchoolCourseNum })}
      />
    </Panel>
  );
}
