// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs what is to happen by itself after procedures or an appointment were completed: one after the other, each with the operation for it. What
// fails or can't be done here is said; what was completed stays so.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ask as read } from "../../api/client";
import { Button } from "../../ui/Button";
import { Dialog, useAsk } from "../../ui/Dialog";
import { nowIn, timeAt } from "../clock";
import { useApi } from "../data";
import { useLists } from "../lists";
import { useOpenPanel } from "../panels";
import { troubleOf } from "../problems";
import { useRights } from "../rights";
import { type Screen, useSave } from "../saving";
import { ownProvNum, waitingFor } from "./attachments";
import { awaitingOf, countsStock } from "./materials";
import { type Automation, doingOf, mayRun, Quiet, type Quieted, type Step } from "./steps";

/** As long as one is signed in, like in the Windows app. */
const quiets = new WeakMap<QueryClient, Quiet>();
export function quietOf(memory: QueryClient): Quiet {
  const quiet = quiets.get(memory) ?? new Quiet();
  quiets.set(memory, quiet);
  return quiet;
}

const isSame = (one: readonly Quieted[], other: readonly Quieted[]) =>
  one.length === other.length && one.every((row, index) => row === other[index]);

/** What automations have said in the last ten minutes, for a list of it. It goes along: what is said comes in, and what has run out goes. */
export function useQuieted(): readonly Quieted[] {
  const quiet = quietOf(useQueryClient());
  const [rows, setRows] = useState(() => quiet.all(Date.now()));
  useEffect(() => {
    const look = () =>
      setRows((before) => {
        const now = quiet.all(Date.now());
        return isSame(before, now) ? before : now;
      });
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  }, [quiet]);
  return rows;
}

export interface AfterSaves {
  /** What is on the screen and shall be right after a commlog or a restriction was saved. */
  screens: () => readonly Screen[];
  readAgain: () => void;
}

const none: readonly never[] = [];

/** What is said, and the form that goes with it. */
interface Said {
  text: string;
  form?: { name: string; onOpen: () => void };
}

/**
 * `run(PatNum, [{ Trigger: "ApptBreak" }])` after the save, and `dialog` somewhere in the page. A panel in which something was completed gives
 * `closing`: it stays while something is said over it, and closes before another panel opens.
 */
export function useAutomations({ screens, readAgain }: AfterSaves): {
  run: (PatNum: number, steps: readonly Step[], closing?: () => void) => Promise<void>;
  dialog: ReactNode;
} {
  const quiet = quietOf(useQueryClient());
  const { lists } = useLists("Automations", "SheetDefs", "Defs", "ForkSettings", "Userods");
  const automations = lists?.Automations;
  const { Defs = none, SheetDefs = none } = lists ?? {};
  const server = useApi("getCapabilities", {}).data?.data;
  const zone = server?.TimeZone;
  const { missing } = useRights();
  const ask = useAsk();
  const openPanel = useOpenPanel();
  const commlogs = useSave("createCommlog");
  const restricting = useSave("createPatRestriction");
  const allowing = useSave("deletePatRestriction");
  const statuses = useSave("setPatientStatus");
  const telling = useSave("logAuditLines");
  const [said, setSaid] = useState<{ texts: readonly Said[]; done: () => void } | null>(null);

  /** Waits until somebody has read it, as some of it is a warning. */
  const say = (texts: readonly Said[]) =>
    new Promise<void>((resolve) => {
      if (texts.length === 0) resolve();
      else
        setSaid({
          texts,
          done: () => {
            setSaid(null);
            resolve();
          },
        });
    });

  /** Nothing when it is done, or the words for what wasn't. */
  const restrict = async (PatNum: number, is: boolean): Promise<string | null> => {
    const { needs, why } = missing("PatientApptRestrict");
    if (needs || why) {
      // It is skipped without a word, as before, but for the audit trail.
      const line = { Kind: "PatientSchedulingBlocked", PatNum, Change: is ? "Restrict" : "Allow" } as const;
      await telling.save({ Body: { Lines: [line] } });
      return null;
    }
    if (is) {
      const Body = { PatNum, PatRestrictType: "ApptSchedule" } as const;
      const saved = await restricting.save({ Body }, { screens: screens() });
      return saved.ok ? null : wordsOf("Restricting the patient's scheduling", saved.error);
    }
    const { data } = await read("listPatRestrictions", { Query: { PatNum, PatRestrictType: "ApptSchedule" } });
    for (const { PatRestrictionNum = 0 } of data.Items) {
      const Path = { PatRestrictionNum };
      const { etag } = await read("getPatRestriction", { Path });
      const saved = await allowing.save({ Path }, { etag, screens: screens() });
      if (!saved.ok) return wordsOf("Allowing the patient's scheduling again", saved.error);
    }
    return null;
  };

  const runOne = async (
    PatNum: number,
    automation: Automation,
    ReferralNum: number | null,
    said: Said[],
  ): Promise<void> => {
    const texts = { push: (text: string) => said.push({ text }) };
    const doing = doingOf(automation, {
      form: (number) => SheetDefs.find((one) => one.SheetDefNum === number),
    });
    switch (doing.kind) {
      case "say":
        texts.push(doing.text);
        break;
      case "form": {
        const { text, SheetDefNum, isToReferral } = doing;
        const whom = isToReferral && ReferralNum ? `&ReferralNum=${ReferralNum}` : "";
        const isUnknown = isToReferral && !whom;
        // In a tab of its own, as there can be several, and what one is at goes on. A letter to nobody known is begun where one chooses whom.
        const onOpen = () =>
          isUnknown
            ? void openPanel("letters", { PatNum, tab: "letter" })
            : void window.open(`/forms/0?SheetDefNum=${SheetDefNum}&PatNum=${PatNum}${whom}`, "_blank", "noopener");
        said.push({ text, form: { name: isUnknown ? "Open Letters" : "Open the form", onOpen } });
        break;
      }
      case "sayOnce":
        if (quiet.take(automation.AutomationNum, PatNum, Date.now())) texts.push(doing.text);
        break;
      case "commlog": {
        // What came before it is read first, as before.
        await say(said.splice(0));
        const isYes = await ask({
          title: `New commlog${doing.CommType ? `: ${Defs.find((one) => one.DefNum === doing.CommType)?.ItemName ?? ""}` : ""}`,
          text: doing.Note,
          yes: "Save the commlog",
          no: "Leave it out",
        });
        if (!isYes) break;
        const { CommType, Note } = doing;
        const { day, minutes } = nowIn(zone);
        const Body = {
          PatNum,
          CommType,
          Note,
          CommDateTime: timeAt(day, minutes, zone),
          Mode_: "None",
          SentOrReceived: "Neither",
        } as const;
        const saved = await commlogs.save({ Body }, { screens: screens() });
        if (!saved.ok) texts.push(wordsOf("The commlog", saved.error));
        break;
      }
      case "restrict": {
        const fault = await restrict(PatNum, doing.is);
        if (fault) texts.push(fault);
        break;
      }
      case "status": {
        const { PatStatus } = doing;
        const saved = await statuses.save({ Path: { PatNum }, Body: { PatStatus, Reason: "Automation" } });
        if (saved.ok) readAgain();
        else if (codeOf(saved.error) === "future_appointments")
          texts.push(
            "The patient has scheduled appointments in the future, so the status stays. Change it in the Windows app.",
          );
        else texts.push(wordsOf("The patient's status", saved.error));
        break;
      }
      case "nothing":
        break;
    }
  };

  const run = async (PatNum: number, steps: readonly Step[], closing?: () => void): Promise<void> => {
    const texts: Said[] = [];
    try {
      for (const step of steps) {
        if (!automations || !mayRun(automations, step)) continue;
        const { Trigger, ProcCodes, RxNums = [] } = step;
        const codes = [...new Set(ProcCodes)];
        const { data } = await read("listAutomationsToRun", {
          Query: {
            PatNum,
            Trigger,
            ...(codes.length > 0 && { ProcCodes: codes }),
            ...(RxNums.length > 0 && { RxNums: [...RxNums] }),
          },
        });
        for (const { AutomationNum, ReferralNum } of data.Items) {
          const automation = automations.find((one) => one.AutomationNum === AutomationNum);
          if (automation) await runOne(PatNum, automation, ReferralNum, texts);
        }
      }
    } catch (error) {
      // No answer: what the person was at goes on without the rest.
      texts.push({ text: wordsOf("What the practice has set up to happen by itself", error) });
    }
    await say(texts);
    const completed = [...new Set(steps.flatMap(({ ProcNums = [] }) => ProcNums))];
    const isCounted = completed.length > 0 && countsStock(lists?.ForkSettings ?? none);
    const taken = isCounted ? await awaitingOf(completed).catch(() => null) : none;
    if (!taken)
      await say([{ text: "The materials couldn't be read. The procedures are on the list Awaiting Materials." }]);
    const me = ownProvNum(lists?.Userods ?? none);
    const wanted = me && server && completed.length > 0 ? await waitingFor(me, completed, server.Parts) : none;
    closing?.();
    if (taken && taken.length > 0) await openPanel("supplies", { ProcNums: taken }, { comesBack: true });
    // Above the materials, which come back when it closes.
    if (wanted.length > 0) await openPanel("procedure-attachments", { ProcNums: wanted }, { comesBack: true });
  };
  const now = useRef(run);
  now.current = run;
  return {
    run: useCallback((PatNum, steps, closing) => now.current(PatNum, steps, closing), []),
    dialog: said && (
      <Dialog
        title="Automation"
        onClose={said.done}
        buttons={
          <Button kind="primary" onPress={said.done} isFirst>
            OK
          </Button>
        }
      >
        {said.texts.map(({ text, form }) => (
          <div key={text}>
            <p>{text}</p>
            {form && <Button onPress={form.onOpen}>{form.name}</Button>}
          </div>
        ))}
      </Dialog>
    ),
  };
}

function wordsOf(what: string, error: unknown): string {
  const { title, text } = troubleOf(error);
  return `${what}: ${title}. ${text}`.replaceAll("..", ".").trim();
}
const codeOf = (error: unknown) => (error as { code?: string } | null)?.code;
