// SPDX-License-Identifier: AGPL-3.0-or-later
// Task Options with the Task List Filter (FormTaskOptions.cs, FrmTaskFilter), and which lists may pop up (FormTaskListBlock.cs).

import { useMemo, useState } from "react";
import { useClinics } from "../../app/clinics";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { nameOf, usePatient, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useToday } from "../../ui/dates";
import { CheckField, Fields } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import type { Practice, Tree } from "./answers";
import { byClinics, byRegions, dateChoices, type Filter, filterFault, regionsOf } from "./filter";
import { allIn, type Branch, blockable, blocksBody, tick, ticked } from "./listsOf";
import { type Showing, usualSince } from "./question";
import styles from "./Tasks.module.css";

/** What a person has chosen for the tasks, kept by the server. */
export function useChosen() {
  const { UserNum } = useSession().session.User;
  const read = (FkeyType: "TaskCollapse" | "TaskBlockedMakeSound") => ({ Query: { UserNum, FkeyType } });
  const collapse = useApi("listUserOdPrefs", read("TaskCollapse"));
  const sound = useApi("listUserOdPrefs", read("TaskBlockedMakeSound"));
  const isOn = (one: typeof collapse) => one.data?.data.Items[0]?.ValueString === "1";
  return {
    isKnown: collapse.data !== undefined && sound.data !== undefined,
    isCollapsed: isOn(collapse),
    makesSound: isOn(sound),
    screens: [
      { name: "listUserOdPrefs" as const, inputs: read("TaskCollapse") },
      { name: "listUserOdPrefs" as const, inputs: read("TaskBlockedMakeSound") },
    ],
  };
}

const toggled = (all: readonly number[], one: number, isOn: boolean) =>
  isOn ? [...all, one] : all.filter((other) => other !== one);

export function OptionsPanel({
  practice,
  showing,
  filter,
  isInList,
  onApply,
  onBlocks,
  onClose,
}: {
  practice: Practice;
  showing: Showing;
  /** The filter that applies now, also when nobody has chosen it. */
  filter: Filter;
  /** Patient and dates filter only the tasks of a list. */
  isInList: boolean;
  onApply: (showing: Showing, filter: Filter | null) => void;
  onBlocks: () => void;
  onClose: () => void;
}) {
  const today = useToday();
  const clinics = useClinics(practice);
  const { PatNum } = usePatient();
  const chosen = useChosen();
  const [now, setNow] = useState(showing);
  const [by, setBy] = useState(filter);
  const [isReset, setReset] = useState(false);
  const [own, setOwn] = useState<{ isCollapsed?: boolean; makesSound?: boolean }>({});
  const [unread, setUnread] = useState<Partial<Record<"since" | "from" | "to", boolean>>>({});
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("setUserOdPrefs");
  const { rows } = usePatients([...new Set([by.patient, PatNum])].filter((one) => one !== null));
  const nameFor = (number: number | null) => {
    const row = rows?.find((one) => one.PatNum === number);
    return row ? nameOf(row) : "";
  };
  const isCollapsed = own.isCollapsed ?? chosen.isCollapsed;
  const makesSound = own.makesSound ?? chosen.makesSound;
  const isChanged = JSON.stringify([now, by, own]) !== JSON.stringify([showing, filter, {}]);
  useUnsaved(isChanged);
  const choose = (next: Filter) => {
    setBy(next);
    setReset(false);
  };

  const apply = async () => {
    const wrong = unread.since
      ? "Invalid finished task start date"
      : unread.to
        ? "Please input a valid End Date."
        : unread.from
          ? "Please input a valid Start Date."
          : filterFault(by);
    setFault(wrong);
    if (wrong) return false;
    if (isCollapsed !== chosen.isCollapsed || makesSound !== chosen.makesSound) {
      const saved = await save(
        {
          Body: {
            Items: [
              ...(isCollapsed === chosen.isCollapsed
                ? []
                : [{ FkeyType: "TaskCollapse" as const, ValueString: isCollapsed ? "1" : "0" }]),
              ...(makesSound === chosen.makesSound
                ? []
                : [{ FkeyType: "TaskBlockedMakeSound" as const, ValueString: makesSound ? "1" : "0" }]),
            ],
          },
        },
        { screens: chosen.screens },
      );
      if (!saved.ok) {
        const { title, text } = troubleOf(saved.error);
        setFault(`${title}. ${text}`);
        return false;
      }
    }
    const isSame = JSON.stringify(by) === JSON.stringify(filter);
    onApply(now, isReset || isSame ? null : by);
    onClose();
    return true;
  };
  const regions = regionsOf(practice.Defs);
  return (
    <Panel
      title="Task Options"
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onSave={apply}
      isSaving={isSaving}
      isUnsaved={isChanged}
      onClose={onClose}
      buttons={
        <Button kind="subtle" onPress={onBlocks}>
          Manage Blocks
        </Button>
      }
    >
      <div>
        <CheckField
          label="Show Finished Tasks"
          checked={now.finishedSince !== null}
          onChange={(isOn) => setNow({ ...now, finishedSince: isOn ? usualSince(today) : null })}
        />
        {now.finishedSince !== null && (
          <DateField
            label="Finished Task Start Date"
            value={now.finishedSince || null}
            onChange={(day, wrong) => {
              setNow({ ...now, finishedSince: day ?? "" });
              setUnread({ ...unread, since: wrong !== null });
            }}
          />
        )}
        <CheckField
          label="Show Archived Task Lists"
          checked={now.withArchived}
          onChange={(withArchived) => setNow({ ...now, withArchived })}
        />
        <CheckField
          label="Sort appointment type task lists by AptDateTime"
          checked={now.isByAppointment}
          onChange={(isByAppointment) => setNow({ ...now, isByAppointment })}
        />
        <CheckField
          label="Default tasks to collapsed state"
          checked={isCollapsed}
          readOnly={!chosen.isKnown}
          onChange={(is) => setOwn({ ...own, isCollapsed: is })}
        />
        <CheckField
          label="Sound of blocked popups"
          checked={makesSound}
          readOnly={!chosen.isKnown}
          onChange={(is) => setOwn({ ...own, makesSound: is })}
        />
      </div>
      <Section
        title="Task List Filter"
        actions={
          <Button
            kind="subtle"
            onPress={() => {
              setBy({ ...filter, patient: null, from: null, to: null });
              setReset(true);
            }}
          >
            Clear All
          </Button>
        }
      >
        {clinics?.isOn && (
          <fieldset className={styles.ticks}>
            <legend>Clinics</legend>
            {[...(clinics.may(0) ? [{ ClinicNum: 0, Abbr: "Unassigned" }] : []), ...clinics.shown].map(
              ({ ClinicNum, Abbr }) => (
                <CheckField
                  key={ClinicNum}
                  label={Abbr}
                  checked={by.by === "Clinic" && by.clinics.includes(ClinicNum)}
                  onChange={(isOn) => choose(byClinics(by, toggled(by.clinics, ClinicNum, isOn)))}
                />
              ),
            )}
          </fieldset>
        )}
        {clinics?.isOn && regions.length > 0 && (
          <fieldset className={styles.ticks}>
            <legend>Regions</legend>
            {regions.map(({ DefNum, ItemName }) => (
              <CheckField
                key={DefNum}
                label={ItemName}
                checked={by.by === "Region" && by.regions.includes(DefNum)}
                onChange={(isOn) => choose(byRegions(by, toggled(by.regions, DefNum, isOn)))}
              />
            ))}
          </fieldset>
        )}
        {isInList ? (
          <>
            <div className={styles.line}>
              <span className={styles.main}>Patient: {by.patient ? nameFor(by.patient) : "All"}</span>
              {by.patient ? (
                <Button onPress={() => choose({ ...by, patient: null })}>All patients</Button>
              ) : (
                <Button
                  {...(!PatNum && { why: "Please select a patient, or choose a different patient option." })}
                  onPress={() => choose({ ...by, patient: PatNum })}
                >
                  {nameFor(PatNum) ? `Only ${nameFor(PatNum)}` : "Only the selected patient"}
                </Button>
              )}
            </div>
            <Fields>
              <DateField
                label="Start Date"
                value={by.from}
                onChange={(from, wrong) => {
                  choose({ ...by, from });
                  setUnread({ ...unread, from: wrong !== null });
                }}
              />
              <DateField
                label="End Date"
                value={by.to}
                onChange={(to, wrong) => {
                  choose({ ...by, to });
                  setUnread({ ...unread, to: wrong !== null });
                }}
              />
            </Fields>
            <div className={styles.line}>
              {dateChoices(today).map(({ name, from, to }) => (
                <Button key={name} onPress={() => choose({ ...by, from, to })}>
                  {name}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <p className={styles.quiet}>Open a list to filter it by patient and date.</p>
        )}
      </Section>
    </Panel>
  );
}

const noTree: Tree = [];

export function BlocksPanel({ onClose }: { onClose: () => void }) {
  const answer = useApi("getTaskListTree", {});
  const tree = answer.data?.data.Items ?? noTree;
  const trees = useMemo(() => blockable(tree), [tree]);
  const before = useMemo(
    () => ticked(trees, new Set(tree.filter(({ IsBlocked }) => IsBlocked).map(({ TaskListNum }) => TaskListNum))),
    [trees, tree],
  );
  const [changed, setChanged] = useState<ReadonlySet<number> | null>(null);
  const { save, isSaving } = useSave("setUserOdPrefs");
  const tell = useTell();
  const blocked = changed ?? before;
  useUnsaved(changed !== null);
  const trouble = answer.error && !answer.data ? troubleOf(answer.error) : null;
  const apply = async () => {
    const saved = await save(
      { Body: blocksBody(trees, blocked) },
      { screens: [{ name: "getTaskListTree", inputs: {} }] },
    );
    if (saved.ok) {
      onClose();
      return true;
    }
    const { title, text } = troubleOf(saved.error);
    tell({ kind: "danger", text: `${title}. ${text}` });
    return false;
  };
  const draw = (level: readonly Branch[]) => (
    <ul className={styles.blocks}>
      {level.map((branch) => (
        <li key={branch.list.TaskListNum}>
          <CheckField
            label={branch.list.Descript}
            checked={blocked.has(branch.list.TaskListNum)}
            onChange={(isOn) => setChanged(tick(trees, blocked, branch, isOn))}
          />
          {branch.children.length > 0 && draw(branch.children)}
        </li>
      ))}
    </ul>
  );
  return (
    <Panel
      title="Manage Blocks"
      about="A ticked list doesn’t pop up"
      {...(trees.length > 0 && { onSave: apply })}
      isSaving={isSaving}
      isUnsaved={changed !== null}
      onClose={onClose}
      buttons={
        trees.length > 0 && (
          <>
            <Button onPress={() => setChanged(new Set(allIn(trees)))}>Select All</Button>
            <Button onPress={() => setChanged(new Set())}>Select None</Button>
          </>
        )
      }
    >
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !answer.data ? (
        <Loading />
      ) : trees.length === 0 ? (
        <Empty title="You follow no task list">
          <p>Only lists that you subscribe to pop up.</p>
        </Empty>
      ) : (
        draw(trees)
      )}
    </Panel>
  );
}
