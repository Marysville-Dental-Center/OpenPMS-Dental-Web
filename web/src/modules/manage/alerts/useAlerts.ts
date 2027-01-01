// SPDX-License-Identifier: AGPL-3.0-or-later
// The alerts as they are now, and what one does with them. What goes wrong is said, and nothing goes out again by itself.
import { useLocation, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useClinics } from "../../../app/clinics";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, timeText, useToday } from "../../../ui/dates";
import {
  canDelete,
  isProgram,
  type Line,
  linesOf,
  type Program,
  type ProgramLine,
  unresolved,
  type Workflow,
  type WorkflowLine,
} from "./alerts";
import { keyText, labelled, type Names, referencesOf, unnamed } from "./names";

const noItems: readonly Program[] = [];
const noAlerts: readonly Workflow[] = [];
// The server decides who sees which one.
const forMe = { Query: { ForCaller: true, Limit: 1000 } };
/** So many the server names at a time. */
const most = 500;

/**
 * Whose alerts they are beside those for every clinic and for this person: of the clinic chosen on the page of the alerts, also for the panel
 * beside it. Anywhere else, as at the bell, of none; of somebody who is limited to clinics their first one.
 */
export function useAlertClinic(): number | null {
  const clinics = useClinics(useLists("Clinics", "Prefs").lists);
  const usual = clinics?.isOn && clinics.isRestricted ? (clinics.shown[0]?.ClinicNum ?? null) : null;
  const chosen = useLocation({
    select: ({ pathname, searchStr }) =>
      pathname === "/alerts" ? Number(new URLSearchParams(searchStr).get("clinic")) || null : null,
  });
  return chosen ?? usual;
}

/** Both reads, the same for the bell and the page. The one doesn't wait for the other. */
export function useAlertReads({ isOn = true } = {}) {
  const clinic = useAlertClinic();
  const inputs = useMemo(() => (clinic ? { Query: { ClinicNum: clinic } } : {}), [clinic]);
  const program = useApi("getMyAlertItems", inputs, { isOn });
  const workflow = useApi("listWorkflowAlerts", forMe, { isOn, old: { types: ["workflow.alert.*"] } });
  return { program, workflow };
}

export function useAlerts() {
  const { program, workflow } = useAlertReads();
  const items = program.data?.data.Items ?? noItems;
  const alerts = workflow.data?.data.Items ?? noAlerts;
  const asked = useMemo(() => {
    const references = [
      ...items.flatMap(({ Description }) => labelled(Description ?? "")),
      ...unresolved(alerts).flatMap(referencesOf),
    ];
    return [...new Map(unnamed(references).map((one) => [keyText(one), one])).values()].slice(0, most);
  }, [items, alerts]);
  const named = useApi(
    "getRecordNames",
    { Body: { Records: asked } },
    { isOn: asked.length > 0, keepsLast: true, old: { types: [] } },
  );
  const found = named.data?.data.References;
  const names = useMemo<Names>(() => new Map((found ?? []).map((one) => [keyText(one), one])), [found]);
  const lines = useMemo(() => linesOf(items, alerts, names), [items, alerts, names]);
  const { refetch: readProgram } = program;
  const { refetch: readWorkflow } = workflow;
  return {
    lines,
    isThere: program.data !== undefined || workflow.data !== undefined,
    /** Both couldn't be read. */
    error: program.data || workflow.data ? null : (program.error ?? workflow.error),
    /** One half is there and the other isn't: that has to be said, or somebody believes that there is nothing. */
    lacks: [
      ...(!program.data && program.error ? ["The program's alerts couldn't be read."] : []),
      ...(!workflow.data && workflow.error ? ["The workflow's alerts couldn't be read."] : []),
      ...(workflow.data?.data.Next ? ["There are more workflow alerts than are shown here."] : []),
    ],
    refetch: async () => {
      await Promise.all([readProgram(), readWorkflow()]);
    },
  };
}
export type Alerts = ReturnType<typeof useAlerts>;

/** When it was: the time alone for today. */
export function useWhen(): (at: string | null | undefined) => string {
  const today = useToday();
  const inPractice = useInPractice();
  return useCallback(
    (at) => {
      if (!at) return "";
      const { day, minutes } = inPractice(at);
      return day === today ? timeText(minutes) : `${shortDate(day)} ${timeText(minutes)}`;
    },
    [today, inPractice],
  );
}

/** Whom it waits for, by name; empty where anybody may act on it. */
export function useForWhom(): (one: Line) => string {
  const { lists } = useLists("Userods", "Providers", "UserGroups");
  return useCallback(
    (one) => {
      const user = (num: number | null | undefined) =>
        num ? lists?.Userods.find(({ UserNum }) => UserNum === num)?.UserName : undefined;
      if (isProgram(one)) return user(one.of.UserNum) ?? "";
      const { For, RecipientUserNum, RecipientUserGroupNum } = one.of;
      const provider = lists?.Providers.find(({ ProvNum }) => For?.ProvNum && ProvNum === For.ProvNum)?.Abbr;
      const waits = [provider, user(For?.UserNum)].filter(Boolean).join(", ");
      const group = lists?.UserGroups.find(({ UserGroupNum }) => UserGroupNum === RecipientUserGroupNum)?.Description;
      return waits || user(RecipientUserNum) || group || "";
    },
    [lists],
  );
}

export function useAlertActions(refetch: () => Promise<void>) {
  const router = useRouter();
  const tell = useTell();
  const ask = useAsk();
  const { missing } = useRights();
  const { save: markRead, isSaving: isMarking } = useSave("markAlertItemsRead");
  const { save: remove, isSaving: isDeleting } = useSave("deleteAlertItems");
  const settle = async (saved: { ok: true } | { ok: false; error: unknown }): Promise<boolean> => {
    await refetch();
    if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
    return saved.ok;
  };
  const read = async (lines: readonly ProgramLine[]): Promise<boolean> => {
    const AlertItemNums = lines.flatMap(({ unread }) => unread);
    return AlertItemNums.length === 0 || settle(await markRead({ Body: { AlertItemNums } }));
  };
  return {
    isBusy: isMarking || isDeleting,
    read,
    /** Opens what it speaks of. The program's own is read with that; the workflow's stays open until somebody acknowledges it. */
    open: (one: Line) => {
      if (!one.target) return;
      // Online payments stay unread for whoever may take them in.
      const isForOthers =
        isProgram(one) && one.of.FormToOpen === "FormOnlinePayments" && missing("PaymentCreate").needs;
      if (isProgram(one) && !isForOthers) void read([one]);
      router.history.push(one.target.address);
    },
    /** For everybody, and after a question. */
    remove: async (lines: readonly ProgramLine[]): Promise<boolean> => {
      const AlertItemNums = lines.flatMap(({ nums }) => nums);
      const isSure = await ask({
        title: lines.length === 1 ? "Delete this alert?" : `Delete ${lines.length} alerts?`,
        text:
          lines.length === 1
            ? "This will delete the alert for all users. Are you sure you want to delete it?"
            : `This will delete ${lines.length} alerts for all users. Are you sure you want to delete them?`,
        yes: "Delete for all users",
        isDanger: true,
      });
      return isSure && settle(await remove({ Body: { AlertItemNums } }));
    },
    /** The program's own, for this person. The workflow's are the same for everybody, so nobody takes them away with one click. */
    readAll: async (lines: readonly Line[]) => {
      if (!(await read(lines.filter(isProgram)))) return;
      const open = lines.filter((one) => one.isNew && !isProgram(one)).length;
      const rest =
        open === 1
          ? "One alert of the workflow stays until somebody acknowledges it"
          : `${open} alerts of the workflow stay until somebody acknowledges them`;
      if (open > 0) tell({ kind: "info", text: `${rest}: that counts for everybody.` });
    },
  };
}
export type Actions = ReturnType<typeof useAlertActions>;

/**
 * Acknowledge of several, as in the Windows app: the program's are deleted where they can be, after a question, and else read; those of the
 * workflow are acknowledged. This is the part of the program's; the answer says whether to go on.
 */
export async function acknowledgeProgram(lines: readonly Line[], { read, remove }: Actions): Promise<boolean> {
  const own = lines.filter(isProgram);
  const toDelete = own.filter(canDelete);
  if (toDelete.length > 0 && !(await remove(toDelete))) return false;
  return read(own.filter((one) => !canDelete(one)));
}

/** Acknowledges or resolves one after the other, with the same note. It stops at the first that is refused. */
export function useSettling(how: "acknowledge" | "resolve") {
  const acknowledge = useSave("acknowledgeWorkflowAlert");
  const resolve = useSave("resolveWorkflowAlert");
  const { save, isSaving } = how === "resolve" ? resolve : acknowledge;
  return {
    isSaving,
    /** Why it stopped, or null when all are done. */
    settle: async (lines: readonly WorkflowLine[], note: string): Promise<unknown> => {
      for (const { of } of lines) {
        const Body = note.trim() ? { Note: note.trim() } : {};
        const saved = await save({ Path: { AlertNum: of.AlertNum }, Body });
        if (!saved.ok) return saved.error;
      }
      return null;
    },
  };
}
