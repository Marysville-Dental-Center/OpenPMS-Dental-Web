// SPDX-License-Identifier: AGPL-3.0-or-later
// What the menus of a member, of the super family and of the clones do. What only needs a yes is asked here; the rest has a panel.
import { ApiError, ask as read } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { type Saved, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import type { Doing } from "../Actions";
import type { OnScreen } from "../data";
import { faultText } from "../insurance/FamilyPanel";
import type { Lists } from "../lists";
import type { MemberActionName } from "../member-cards";
import { nameFL } from "../words";
import { ClonePanel } from "./ClonePanel";
import { areSame, inDoubt, inUseText, otherNow, syncedOf } from "./changes";
import { MovePanel } from "./MovePanel";
import { SuperFamilyPanel } from "./SuperFamilyPanel";
import { SyncedPanel } from "./SyncedPanel";

interface Given {
  answer: Schemas["FamilyModule"];
  lists: Lists;
  onScreen: OnScreen;
}

export function useFamilyChanges({ answer, lists, onScreen }: Given) {
  const { PatNum, Family, Clones: clones = [] } = answer;
  const { open, close } = useSidePanel();
  const openPanel = useOpenPanel();
  const { select } = usePatient();
  const ask = useAsk();
  const tell = useTell();
  // They take nothing out of a field, so one on the page that can't be read, as a patient field, holds none of them up.
  const setGuarantor = useSave("setPatientGuarantor", { words: inDoubt, isAside: true });
  const remove = useSave("deletePatient");
  const join = useSave("addToSuperFamily", { words: inDoubt, isAside: true });
  const leave = useSave("removeFromSuperFamily");
  const disband = useSave("disbandSuperFamily");
  const sync = useSave("syncPatientClones");
  const unlink = useSave("breakPatientClones");

  const nameOf = (number: number | null | undefined) =>
    nameFL([...Family.Members, ...(answer.SuperFamilyMembers ?? [])].find((one) => one.PatNum === number) ?? {});
  const options = { screens: [onScreen.screen] };
  /** Says what is so now, or why not; then the page is read again, as somebody else may have been faster. */
  const say = <N extends keyof Operations>(saved: Saved<N>, text: string): saved is Extract<Saved<N>, { ok: true }> => {
    tell(saved.ok ? { kind: "done", text } : { kind: "danger", text: faultText(saved.error) });
    if (!saved.ok) onScreen.reread();
    return saved.ok;
  };

  /** After the question: what ends is what one was asked about, or nothing. */
  const isStill = async (part: keyof typeof areSame): Promise<boolean> => {
    try {
      const { data } = await read("getFamilyModule", { Path: { PatNum }, Query: { Parts: [part] } });
      if (areSame[part](answer, data)) return true;
      tell({ kind: "danger", text: otherNow });
    } catch (error) {
      tell({ kind: "danger", text: faultText(error) });
    }
    onScreen.reread();
    return false;
  };

  const makeGuarantor = async (of: number) => {
    const name = nameOf(of);
    const text = `Make ${name} the guarantor of this family? The family's financial notes go along.`;
    if (!(await ask({ title: "Set Guarantor", text, yes: "Set Guarantor" }))) return;
    say(await setGuarantor.save({ Path: { PatNum: of }, Body: {} }, options), `${name} is the guarantor now.`);
  };

  const deleteIt = async (of: number) => {
    const name = nameOf(of);
    const Path = { PatNum: of };
    const text = `${name} gets the status Deleted and leaves the family. The record is kept.`;
    const shown = Family.Members.find((one) => one.PatNum === of);
    try {
      // Of the patient whose page it is the version came with it. Of the others the stored one has to be the one on the screen.
      let etag: string | null | undefined = answer.ETags.find(
        (one) => one.Resource === "patients" && one.Key === of,
      )?.ETag;
      if (etag === undefined) {
        const stored = await read("getPatient", { Path });
        if (shown && stored.data.DateTStamp !== shown.DateTStamp) {
          onScreen.reread();
          const kind = "danger";
          return tell({
            kind,
            text: `Somebody else has just changed ${name}. Please look, and delete again if it is still right.`,
          });
        }
        etag = stored.etag;
      }
      if (!(await ask({ title: "Delete Patient?", text, yes: "Delete", isDanger: true }))) return;
      const deleted = await remove.save({ Path }, { ...options, etag });
      if (!deleted.ok && deleted.error instanceof ApiError && deleted.error.code === "in_use")
        return tell({ kind: "danger", text: inUseText(deleted.error) });
      if (!say(deleted, `${name} is deleted.`) || of !== PatNum) return;
      await select(Family.Guarantor === of ? null : Family.Guarantor);
    } catch (error) {
      tell({ kind: "danger", text: faultText(error) });
    }
  };

  const addToSuper = async () => {
    if (Family.SuperFamily) return open(<SuperFamilyPanel {...{ PatNum }} onClose={close} />, { name: "super family" });
    const text = `${nameOf(Family.Guarantor)} is the head of a new super family now.`;
    say(await join.save({ Path: { PatNum }, Body: { SuperFamily: null } }, options), text);
  };
  const leaveSuper = async () =>
    say(await leave.save({ Path: { PatNum } }, options), "This family is in no super family any more.");
  const disbandSuper = async () => {
    const head = nameOf(Family.SuperFamily);
    const text = head
      ? `Would you like to disband and remove all members in the super family of ${head}?`
      : "The head of this super family no longer exists. Would you like to disband it and remove all its members?";
    if (!(await ask({ title: "Disband the super family?", text, yes: "Disband", isDanger: true }))) return;
    if (!(await isStill("SuperFamily"))) return;
    say(await disband.save({ Path: { PatNum } }, options), "The super family is disbanded.");
  };

  const syncClones = async () => {
    const text =
      "Demographic and Insurance Plan information from the selected patient will get synchronized to all clones of this patient.";
    if (!(await ask({ title: "Synchronize the clones?", text, yes: "Synchronize" }))) return;
    const saved = await sync.save({ Path: { PatNum } }, options);
    const synced = saved.ok ? syncedOf(saved.data, lists) : [];
    if (!say(saved, synced.length > 0 ? "The clones are synchronized." : "No changes were made, data already in sync."))
      return;
    if (synced.length > 0) await open(<SyncedPanel {...{ synced, clones }} onClose={close} />, { name: "clones" });
  };
  const breakClones = async () => {
    const isOriginal = clones[0]?.PatNum === PatNum;
    const text = isOriginal
      ? "The original patient clone is currently selected.  Breaking the original patient clone will cause all clone links in the current clone group to be broken."
      : "Break the currently selected clone from the current clone group?";
    if (!(await ask({ title: "Break the clones?", text, yes: "Break", isDanger: true }))) return;
    if (!(await isStill("Clones"))) return;
    say(
      await unlink.save({ Path: { PatNum } }, options),
      isOriginal ? "This patient has no clones any more." : "This patient is no clone any more.",
    );
  };

  const addClone = () => void open(<ClonePanel {...{ PatNum }} onClose={close} />, { name: "add a clone" });

  return {
    ofMember: (of: number): Partial<Record<MemberActionName, () => void>> => ({
      "Edit patient": () => void openPanel("patient-edit", { PatNum: of }),
      "Family relationships": () => void openPanel("patient-edit", { PatNum: of, section: "Relationships" }),
      "Set Guarantor": () => void makeGuarantor(of),
      "Move to another family": () =>
        void open(<MovePanel {...{ PatNum, of }} onClose={close} />, { name: `move patient ${of}` }),
      Delete: () => void deleteIt(of),
    }),
    ofSuperFamily: {
      Add: () => void addToSuper(),
      Remove: () => void leaveSuper(),
      Disband: () => void disbandSuper(),
    } satisfies Doing,
    ofClones: {
      Add: addClone,
      Sync: () => void syncClones(),
      Break: () => void breakClones(),
    } satisfies Doing,
  };
}
