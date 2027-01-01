// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with a lab case beside saving it, for the page and the panel: a new slip on paper, Delete, and what is still in the Windows app.
import { useRouter } from "@tanstack/react-router";
import { useOpenPaper } from "../../app/paper";
import { useAsk } from "../../ui/Dialog";
import { useToday } from "../../ui/dates";
import type { MenuEntry } from "../../ui/Menu";
import type { Case } from "./useCase";

const inWindowsApp = "In the Windows app.";

/** Why it can't be deleted; the API would say the same. */
export function keptBecause({ window }: Pick<Case, "window">): string | undefined {
  if (window?.LabSlipSheetNum) return "Cannot delete LabCase because lab slip is still attached.";
  return window?.Glidewell?.Sent ? "Cannot delete LabCase because it was sent to Glidewell." : undefined;
}

export function useActs(one: Case, onGone: () => void): { slip: MenuEntry; more: MenuEntry[] } {
  const ask = useAsk();
  const openPaper = useOpenPaper();
  const today = useToday();
  const router = useRouter();
  const { window } = one;
  /** A new slip, filled from the case as it is stored: so what was typed is saved first. */
  const newSlip = async () => {
    if (!window || !(await one.form.save())) return;
    const { LabCaseNum } = window.LabCase;
    const layout = one.laboratories.find((each) => each.LaboratoryNum === one.form.mine.LaboratoryNum)?.Slip;
    openPaper({
      paper: { Sheet: { ...(layout ? { SheetDefNum: layout } : { BuiltIn: "LabSlip" }), LabCaseNum } },
      title: "Lab slip",
      note: "This slip is printed only. To fill it in by hand or to keep it with the case, use the Windows app.",
      log: [
        {
          Kind: "Sheet",
          Date: today,
          ...(layout ? { SheetDefNum: layout } : { Name: "Lab Slip" }),
          ...(one.PatNum && { PatNum: one.PatNum }),
        },
      ],
    });
  };
  /** One that is there already is shown as it was stored. */
  const stored = window?.LabSlipSheetNum;
  const slipWhy = window ? !stored && one.why : "Please save the lab case first.";
  const erase = async () => {
    const isYes = await ask({
      title: "Delete Lab Case?",
      text: "It goes with its products. Nothing brings it back.",
      yes: "Delete",
      isDanger: true,
    });
    if (isYes && (await one.remove())) onGone();
  };
  const why = keptBecause(one);
  return {
    slip: {
      text: stored ? "Edit Slip" : "New Slip",
      icon: "print",
      ...(slipWhy && { why: slipWhy }),
      onSelect: () =>
        stored ? router.history.push(`/forms/${stored}${one.PatNum ? `?PatNum=${one.PatNum}` : ""}`) : void newSlip(),
    },
    more: [
      ...(window?.Glidewell
        ? [
            {
              text: window.Glidewell.Sent ? "Check Status" : "Send to Glidewell",
              why: inWindowsApp,
              onSelect: () => {},
            },
          ]
        : []),
      { text: "Delete", icon: "delete", isDanger: true, ...(why && { why }), onSelect: () => void erase() },
    ],
  };
}
