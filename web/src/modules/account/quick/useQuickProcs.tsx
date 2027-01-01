// SPDX-License-Identifier: AGPL-3.0-or-later
// Quick Procs and the two ways to add sales tax. Each is one save; what the API asks is asked, and nothing is entered before it is answered.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { ApiError } from "../../../api/client";
import { useAutomations } from "../../../app/automations/useAutomations";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import type { Asking, Entered } from "../../../app/picking/asking";
import { type Practice, Questions } from "../../../app/picking/Questions";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, questionOf, useSave } from "../../../app/saving";
import { toothShown } from "../../../app/teeth";
import { blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { wordsOf } from "../claims/FinalizePayment";
import { screensOf } from "../claims/saves";
import type { Entry } from "../entry-words";
import type { Lists } from "../lists";
import { bodyOf, checked, procNumsOf, startOf, withCard } from "./quick";

const practiceOf = (lists: Lists): Practice => ({
  codes: lists.all("ProcedureCodes"),
  numbering: lists.numbering,
  isCanada: lists.isCanada,
  requiresAutoCode: lists.isOn("ProcEditRequireAutoCodes"),
});
const counted = (count: number) => `${count} procedure${count === 1 ? "" : "s"}`;

/** More than the API asks. It ends also when a server asks the same thing again and again. */
const most = 20;

export function useQuickProcs(PatNum: number, lists: Lists) {
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const today = useToday();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save } = useSave("createProcedures", { record: "the procedures" });
  const { save: saveTax } = useSave("createSalesTaxAdjustments", { record: "the sales tax" });
  const saveAsking = useSaveAsking();
  const automations = useAutomations({
    screens: () => screensOf(memory, "getAccountModule"),
    readAgain: () => void memory.invalidateQueries({ queryKey: ["getAccountModule"] }),
  });

  const entered = useCallback(
    (Items: readonly { ProcNum?: number; CodeNum?: number | null }[], Warnings: readonly string[], text: string) => {
      tell({ kind: Warnings.length > 0 ? "warning" : "done", text: [text, ...Warnings].join("\n") });
      const ProcCodes = Items.flatMap(({ CodeNum }) => lists.code(CodeNum)?.ProcCode ?? []);
      void automations.run(PatNum, [
        { Trigger: "ProcedureComplete", ProcCodes, ProcNums: Items.flatMap(({ ProcNum }) => ProcNum ?? []) },
      ]);
    },
    [tell, lists, automations.run, PatNum],
  );

  const send = useCallback(
    async (asking: Asking, says = ""): Promise<Entered> => {
      const answers = new Map<number, Record<string, "Yes" | "No">>();
      for (let count = 0; count < most; count++) {
        const Body = bodyOf(PatNum, asking, answers);
        const saved = await save({ Body }, { screens: screensOf(memory, "getAccountModule") });
        if (saved.ok) {
          const { Items, Warnings } = saved.data;
          entered(Items, [...Warnings, ...(says ? [says] : [])], `${counted(Items.length)} added, completed today`);
          return { kind: "entered", codes: [] };
        }
        const { error } = saved;
        if (isCancelled(error)) return { kind: "not" };
        const problem = error instanceof ApiError ? error.problem : undefined;
        const named = (problem as { Entry?: number } | undefined)?.Entry;
        const at = named ?? 0;
        const question = questionOf(error);
        if (question?.code === "auto_code") {
          const CodeNum = (problem as { CodeNum?: number }).CodeNum ?? null;
          return {
            kind: "asked",
            asking: withCard(asking, at, { code: { CodeNum, text: question.text, answer: null } }),
          };
        }
        if (question && !(question.code in (answers.get(at) ?? {}))) {
          const isYes = await ask({ title: "One question", text: question.text, yes: "Yes", no: "No" });
          answers.set(at, { ...answers.get(at), [question.code]: isYes ? "Yes" : "No" });
          continue;
        }
        if (named !== undefined && asking.entries.length > 1 && !isInDoubt(error))
          return { kind: "asked", asking: withCard(asking, at, { refusal: wordsOf(error) }) };
        const text = isInDoubt(error)
          ? "No answer came, so the procedures may be there already. Look at the account before you add them again."
          : `Nothing was added. ${wordsOf(error)}`;
        tell({ kind: isInDoubt(error) ? "warning" : "danger", text });
        return { kind: "not" };
      }
      return { kind: "not" };
    },
    [PatNum, save, memory, entered, ask, tell],
  );

  /** Codes as somebody typed them, or as one of the practice's entries has them. True when nothing is left to do. */
  const add = useCallback(
    async (texts: readonly string[], { isTyped }: { isTyped: boolean }): Promise<boolean> => {
      const { codes, says } = checked(texts, lists, { isTyped });
      if (codes.length === 0) {
        tell({ kind: "info", text: says || "There is no procedure code in this entry. Setup > Definitions has them." });
        return false;
      }
      const start = startOf(codes);
      const isWhole = start.cards.every((card) => card.lacks.length === 0);
      const first: Entered = isWhole ? await send(start, says) : { kind: "asked", asking: start };
      if (first.kind !== "asked") return first.kind === "entered";
      if (says) tell({ kind: "info", text: says });
      void open(
        <Questions
          practice={practiceOf(lists)}
          what={`${codes.map((one) => one.ProcCode).join(", ")}, completed today`}
          start={first.asking}
          send={send}
          onEntered={() => {}}
          onClose={close}
        />,
        { name: `quick procs questions ${PatNum}` },
      );
      return true;
    },
    [lists, tell, send, open, close, PatNum],
  );

  const addTaxProcedure = useCallback(
    async (selected: readonly Entry[]) => {
      const say = (text: string) => tell({ kind: "info", text });
      const text = lists.text("SalesTaxProcCode");
      const { codes, says } = checked([text], lists, { isTyped: true });
      if (says.startsWith("Invalid"))
        return say("The Sales Tax procedure code in Preferences is not a valid procedure code.");
      if (codes.length === 0) return say(says);
      const why = blockedText(missing("ProcComplCreate", { day: today }));
      if (why) return say(`Sales Tax: ${why}`);
      const SalesTaxProcNums = [...procNumsOf(selected)];
      if (SalesTaxProcNums.length === 0) return say("Please highlight the completed procedures to add sales tax for.");
      const { saved } = await saveAsking<"createProcedures">((Answers) =>
        save(
          {
            Body: {
              PatNum,
              Source: "SalesTax",
              SalesTaxProcNums,
              Entries: [{ ProcStatus: "C" }],
              Edited: { IsQuickAdd: true, Answers },
            },
          },
          { screens: screensOf(memory, "getAccountModule") },
        ),
      );
      if (saved.ok) entered(saved.data.Items, saved.data.Warnings, "Sales tax added as a procedure");
      else if (!isCancelled(saved.error))
        tell({ kind: isInDoubt(saved.error) ? "warning" : "danger", text: wordsOf(saved.error) });
    },
    [lists, tell, missing, today, saveAsking, save, memory, PatNum, entered],
  );

  const applyTax = useCallback(
    async (selected: readonly Entry[]) => {
      const ProcNums = [...procNumsOf(selected)];
      if (ProcNums.length === 0) return tell({ kind: "info", text: "Please select at least one procedure." });
      const saved = await saveTax({ Body: { ProcNums } }, { screens: screensOf(memory, "getAccountModule") });
      if (!saved.ok) return tell({ kind: isInDoubt(saved.error) ? "warning" : "danger", text: wordsOf(saved.error) });
      const { Items, Skipped } = saved.data;
      const wordsFor = (ProcNum: number) => {
        const entry = selected.find((one) => one.Procedure?.ProcNum === ProcNum);
        const code = lists.code(entry?.Procedure?.CodeNum);
        const tooth = entry?.Procedure?.ToothNum;
        const parts = [
          entry?.Date && shortDate(entry.Date),
          code?.ProcCode,
          tooth && `#${toothShown(tooth, lists.numbering)}`,
          code?.Descript,
        ];
        return parts.filter(Boolean).join("  ");
      };
      const taxed = Skipped.filter((one) => one.Reason === "AlreadyTaxed").map((one) => wordsFor(one.ProcNum));
      const own = Skipped.filter((one) => one.Reason === "IsSalesTax").map((one) => wordsFor(one.ProcNum));
      const texts = [
        ...(Items.length > 0 ? [`Sales tax added to ${counted(Items.length)}.`] : []),
        ...(taxed.length > 0
          ? ["These procedures have a sales tax adjustment already, so none was added:", ...taxed]
          : []),
        ...(own.length > 0 ? ["These are the sales tax itself, so none was added:", ...own] : []),
      ];
      tell({ kind: Skipped.length > 0 ? "info" : "done", text: texts.join("\n") });
    },
    [tell, saveTax, memory, lists],
  );

  return useMemo(
    () => ({ add, addTaxProcedure, applyTax, dialog: automations.dialog }),
    [add, addTaxProcedure, applyTax, automations.dialog],
  );
}
