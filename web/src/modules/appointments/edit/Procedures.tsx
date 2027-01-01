// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done at the visit: the patient's planned procedures with a box for each, and a way to plan another one. A click on a box attaches it;
// it is saved with the appointment.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { defsOf, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useOpenPanel } from "../../../app/panels";
import { hasFeature } from "../../../app/picking/server";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { areaShown, numberingOf, rangeShown, toothShown } from "../../../app/teeth";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { FindField } from "../../../ui/FindField";
import { Menu, MenuButton, type MenuEntries } from "../../../ui/Menu";
import { dollars } from "../../../ui/money";
import type { Point } from "../../../ui/popover";
import { codesIn, type EditLists, joined, numbersIn, type Procedure, rowFee, severalIn, sumsOf, ticked } from "./draft";
import styles from "./Edit.module.css";
import type { Edit } from "./useEdit";

const usual = ["Stat", "Priority", "Tth", "Surf", "Code", "Description", "Fee"];
const states: Partial<Record<NonNullable<Procedure["ProcStatus"]>, string>> = { Cn: "Cn", D: "D" };
const reasons: Record<string, string> = {
  NotAllowed: "Procedures skipped due to lack of permission to delete procedures",
  Completed: "Procedures skipped due to lack of permission to edit completed procedures",
  OrthoCase: "Procedures skipped because they are linked to one or more ortho cases",
  Preauth: "Procedures skipped because you are not allowed to delete the last procedure attached to a preauthorization",
};

export function Procedures({
  edit,
  procedures,
  lists,
  blocked,
}: {
  edit: Edit;
  procedures: readonly Procedure[];
  lists: EditLists;
  /** Why nothing may be changed here. */
  blocked: Blocked;
}) {
  const { form, AptNum } = edit;
  const { mine } = form;
  const memory = useQueryClient();
  const ask = useAsk();
  const tell = useTell();
  const saveAsking = useSaveAsking();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const deleting = useSave("deleteProcedures");
  const [menu, setMenu] = useState<{ one: Procedure; at: Point } | null>(null);
  const on = numbersIn(mine.procedures);
  const isPlanned = mine.AptStatus === "Planned";
  const numbering = numberingOf(prefOf(lists.Prefs, "UseInternationalToothNumbers"));
  const locked = blockedText(blocked);

  const chosen = lists.DisplayFields.filter(
    (one) => one.Category === (isPlanned ? "PlannedAppointmentEdit" : "AppointmentEdit"),
  ).toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const columns =
    chosen.length > 0
      ? chosen.map((one) => ({ name: one.InternalName, head: one.Description || one.InternalName }))
      : usual.map((name) => ({ name, head: name }));
  const codeOf = (one: Procedure) => lists.ProcedureCodes.find(({ CodeNum }) => CodeNum === one.CodeNum);
  const where = ({ PlannedAptNum, AptNum: number }: Procedure) => {
    const isOther = (other: number | null | undefined) => Boolean(other) && other !== AptNum;
    if (isPlanned) return isOther(PlannedAptNum) ? "(other appt) " : isOther(number) ? "(scheduled appt) " : "";
    return isOther(PlannedAptNum) ? "(planned appt) " : isOther(number) ? "(other appt) " : "";
  };
  const nameOf = (one: Procedure) => {
    const code = codeOf(one);
    return [
      `${one.ProcNumLab ? "^ ^ " : ""}${where(one)}${code?.LaymanTerm || code?.Descript || ""}`,
      one.ToothRange && `#${rangeShown(one.ToothRange, numbering)}`,
    ]
      .filter(Boolean)
      .join(" ");
  };
  const cell = (one: Procedure, name: string): string => {
    const code = codeOf(one);
    switch (name) {
      case "Stat":
        return states[one.ProcStatus ?? "TP"] ?? one.ProcStatus ?? "";
      case "Priority":
        return lists.Defs.find((each) => each.DefNum === one.Priority)?.ItemName ?? "";
      case "Code":
        return code?.ProcCode ?? "";
      case "Tth":
        return toothShown(one.ToothNum ?? "", numbering);
      case "Surf":
        return areaShown(
          { Surf: one.Surf ?? "", ToothNum: one.ToothNum ?? "", IsLingualClassV: false },
          code?.TreatArea,
          { numbering, isCanada: false },
        );
      case "Description":
        return nameOf(one);
      case "Fee":
        return dollars(rowFee(one));
      case "Abbreviation":
        return code?.AbbrDesc ?? "";
      case "Layman's Term":
        return code?.LaymanTerm ?? "";
      default:
        return "";
    }
  };
  /** A completed one of a completed appointment stays on it, where the practice has it so. */
  const isKept = (one: Procedure) =>
    one.ProcStatus === "C" &&
    form.before.AptStatus === "Complete" &&
    prefOf(lists.Prefs, "ApptPreventChangesToCompleted") === "1";
  const tick = (one: Procedure, is: boolean) =>
    edit.setWith({ procedures: ticked(mine.procedures, procedures, one.ProcNum ?? 0, is) });

  const remove = async (one: Procedure) => {
    const ProcNums = [one.ProcNum ?? 0];
    // Of what the question is about: a colleague may change it while the question stands.
    const ETags = one.ETag ? { [String(one.ProcNum)]: one.ETag } : undefined;
    const isSure = await ask({
      title: "Delete this procedure?",
      text: `${nameOf(one)}. It is deleted for good, and not only taken off this appointment.`,
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const { saved } = await saveAsking<"deleteProcedures">((Answers) =>
      deleting.save({
        Body: {
          ProcNums,
          Source: "Appointment",
          ...(AptNum > 0 && { AptNum }),
          ...(ETags && { ETags }),
          Answers: Answers as never,
        },
      }),
    );
    void memory.invalidateQueries({ queryKey: [AptNum > 0 ? "getAppointmentEdit" : "getNewAppointmentEdit"] });
    if (!saved.ok) {
      if (!isCancelled(saved.error)) tell({ kind: "danger", text: wordsFor(saved.error) });
      return;
    }
    const [skipped] = saved.data.Skipped ?? [];
    if (skipped) {
      tell({ kind: "warning", text: `${reasons[skipped.Reason] ?? skipped.Detail ?? "It was not deleted"}.` });
      return;
    }
    edit.setWith(
      { procedures: joined([...on].filter((number) => number !== one.ProcNum)) },
      procedures.filter((each) => each.ProcNum !== one.ProcNum),
    );
    tell({ kind: "done", text: "The procedure is deleted" });
  };

  const entriesOf = (one: Procedure): MenuEntries => [
    {
      text: "Edit Procedure",
      ...missing("ChartModule"),
      onSelect: () => void openPanel("procedure", { ProcNum: one.ProcNum ?? 0 }, { keepsPage: true }),
    },
    {
      text: "Delete",
      isDanger: true,
      ...(locked ? blocked : missing("ProcDelete")),
      onSelect: () => void remove(one),
    },
  ];
  const { fee } = sumsOf(procedures, on);
  return (
    <Card title="Procedures" icon="chart" isFlush>
      {form.faults.procedures && (
        <p className={styles.fault} role="alert">
          {form.faults.procedures}
        </p>
      )}
      {procedures.length === 0 ? (
        <p className={styles.none}>Nothing is planned for this patient.</p>
      ) : (
        <div className={styles.scroll} data-scrolls-sideways="">
          <table className={styles.procedures}>
            <thead>
              <tr>
                <th>
                  <span className="only-read">On this appointment</span>
                </th>
                {columns.map(({ name, head }) => (
                  <th key={name} className={name === "Fee" ? styles.right : undefined}>
                    {head}
                  </th>
                ))}
                <th>
                  <span className="only-read">More</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {procedures.map((one) => {
                const ProcNum = one.ProcNum ?? 0;
                const isOn = on.has(ProcNum);
                const kept = isKept(one);
                const name = [nameOf(one), one.ToothNum && `tooth ${toothShown(one.ToothNum, numbering)}`]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <tr
                    key={ProcNum}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setMenu({ one, at: { x: event.clientX, y: event.clientY } });
                    }}
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={name}
                        checked={isOn}
                        disabled={locked !== undefined || kept}
                        title={kept ? "Completed procedures stay on a completed appointment." : locked}
                        onChange={(event) => tick(one, event.target.checked)}
                      />
                    </td>
                    {columns.map(({ name: column }) => (
                      <td key={column} className={column === "Fee" ? styles.right : undefined}>
                        {cell(one, column)}
                      </td>
                    ))}
                    <td>
                      <MenuButton icon="more" iconOnly entries={entriesOf(one)}>
                        {`More for ${name}`}
                      </MenuButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {menu && (
        <Menu label={nameOf(menu.one)} at={menu.at} onClose={() => setMenu(null)} entries={entriesOf(menu.one)} />
      )}
      <AddRow edit={edit} procedures={procedures} lists={lists} blocked={blocked} count={on.size} fee={fee} />
    </Card>
  );
}

/** In the place of a code: all that are typed. */
const all = 0;

/** Add, the practice's quick list, and Attach All. */
function AddRow({
  edit,
  procedures,
  lists,
  blocked,
  count,
  fee,
}: {
  edit: Edit;
  procedures: readonly Procedure[];
  lists: EditLists;
  blocked: Blocked;
  count: number;
  fee: number;
}) {
  const { form, day } = edit;
  const { mine } = form;
  const [typed, setTyped] = useState("");
  const add = useAddProcedures(edit, procedures, lists);
  const quick = defsOf(lists.Defs, "ApptProcsQuickAdd");
  const words = typed.trim().toLowerCase();
  const found = words
    ? lists.ProcedureCodes.filter((one) =>
        [one.ProcCode, one.Descript, one.AbbrDesc, one.LaymanTerm].some((text) => text.toLowerCase().includes(words)),
      ).slice(0, 30)
    : [];
  /** Several codes with commas between them go in together, in one save. None, as long as one of them isn't there. */
  const several = severalIn(typed, lists.ProcedureCodes);
  const { missing } = useRights();
  const isLocked = Boolean(blocked.needs || blocked.why);
  const why: Blocked = isLocked
    ? blocked
    : mine.ProvNum === null
      ? { why: "Please select a provider." }
      : mine.AptStatus === "Complete"
        ? // What is added to a completed one is completed with it.
          missing("ProcComplCreate", day ? { day } : {})
        : add.blocked;
  const cannot = blockedText(why);
  const addable = procedures.filter((one) => one.ProcStatus === "TP" && !one.AptNum && !one.PlannedAptNum);
  return (
    <div className={styles.add}>
      {cannot ? (
        <p className={styles.quiet}>{`No procedure can be added here. ${cannot}`}</p>
      ) : (
        <>
          <FindField<number>
            label="Add a procedure"
            labelHidden
            value={null}
            text=""
            none="Add: code or name"
            found={[
              ...(several.length > 1
                ? [
                    {
                      value: all,
                      text: several.map((one) => one.LaymanTerm || one.Descript).join(", "),
                      short: `All ${several.length}`,
                    },
                  ]
                : []),
              ...found.map((one) => ({
                value: one.CodeNum,
                text: one.LaymanTerm || one.Descript,
                short: one.ProcCode,
              })),
            ]}
            search={{
              onType: setTyped,
              isCurrent: true,
              says:
                several.length > 1
                  ? `${several.length} codes`
                  : words
                    ? `${found.length} found`
                    : "Type a code or a name, or several codes with commas.",
            }}
            onChange={(CodeNum) =>
              CodeNum !== null &&
              void add.run(CodeNum === all ? several.map((one) => ({ CodeNum: one.CodeNum })) : [{ CodeNum }])
            }
          />
          {quick.length > 0 && (
            <MenuButton
              busy={add.isSaving}
              entries={quick.map((one) => ({
                text: one.ItemName,
                onSelect: () =>
                  void add.run(
                    codesIn(one.ItemValue, lists.ProcedureCodes).map(({ CodeNum }, at) => ({
                      CodeNum,
                      ToothNum: one.ItemValue.split(",")[at]?.trim().split("#")[1] ?? "",
                    })),
                  ),
              }))}
            >
              Quick Add
            </MenuButton>
          )}
        </>
      )}
      <Button
        onPress={() =>
          edit.setWith({
            procedures: joined([...numbersIn(mine.procedures), ...addable.map((one) => one.ProcNum ?? 0)]),
          })
        }
        {...(isLocked ? blocked : addable.length === 0 && { why: "All that is planned is on an appointment." })}
      >
        Attach All
      </Button>
      <span className={styles.sum}>
        {`${count} attached `}
        <b>{dollars(fee)}</b>
      </span>
    </div>
  );
}

interface Wanted {
  CodeNum: number;
  ToothNum?: string;
}
/** They are planned at once, on no appointment; this one's save attaches them. */
export function useAddProcedures(edit: Edit, procedures: readonly Procedure[], lists: EditLists) {
  const memory = useQueryClient();
  const tell = useTell();
  const { save, isSaving } = useSave("createProcedures", { record: "the treatment" });
  const capabilities = useApi("getCapabilities", {}).data?.data;
  const canAdd = capabilities && hasFeature(capabilities.Parts, "/procedurelogs", "NewProcedureDefaults");
  const { form, day, AptNum, PatNum } = edit;
  const blocked: Blocked = canAdd
    ? {}
    : { why: "The server doesn't make the procedure's fee and insurance estimate yet. Add it in the Windows app." };
  const run = async (wanted: readonly Wanted[], change: Partial<Edit["form"]["mine"]> = {}): Promise<boolean> => {
    const { mine } = form;
    const Entries = wanted.map(({ CodeNum, ToothNum }) => {
      const code = lists.ProcedureCodes.find((one) => one.CodeNum === CodeNum);
      const ProvNum = code?.ProvNumDefault || (code?.IsHygiene && mine.ProvHyg) || mine.ProvNum;
      return {
        CodeNum,
        ProcStatus: "TP" as const,
        ProvNum: ProvNum ?? 0,
        ClinicNum: mine.ClinicNum ?? 0,
        ...(ToothNum && { ToothNum }),
      };
    });
    const saved = await save({ Body: { PatNum, Source: "Appointment", ...(day && { AptDate: day }), Entries } });
    if (!saved.ok) {
      tell({ kind: "danger", text: wordsFor(saved.error) });
      return false;
    }
    const added = saved.data.Items.map((one) => ({
      ETag: "",
      Note: "",
      NoteUserNum: null,
      IsNoteSigned: false,
      ...one,
    }));
    const on = change.procedures ?? mine.procedures;
    // They count for the length already, though the page reads them only now.
    edit.setWith(
      { ...change, procedures: joined([...numbersIn(on), ...added.map((one) => one.ProcNum ?? 0)]) },
      [...procedures, ...added],
      change.AppointmentTypeNum !== undefined,
    );
    void memory.invalidateQueries({ queryKey: [AptNum > 0 ? "getAppointmentEdit" : "getNewAppointmentEdit"] });
    return true;
  };
  return { run, isSaving, blocked };
}
