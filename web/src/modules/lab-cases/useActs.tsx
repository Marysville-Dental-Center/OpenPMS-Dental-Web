// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with a lab case beside saving it, for the page and the panel: its slip, Delete, and what is still in the Windows app.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAsk } from "../../ui/Dialog";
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
  const router = useRouter();
  const { window } = one;
  const { isUnsaved } = one.form;
  const [next, setNext] = useState<string | null>(null);
  // Not before the page knows that all is saved: until then it would ask whether to leave.
  useEffect(() => {
    if (next === null || isUnsaved) return;
    setNext(null);
    router.history.push(next);
  }, [next, isUnsaved, router]);
  /** A new slip, filled from the case as it is stored: so what was typed is saved first. The page that fills it keeps it with the case. */
  const newSlip = async () => {
    if (!window || !(await one.form.save())) return;
    const { LabCaseNum } = window.LabCase;
    const layout = one.laboratories.find((each) => each.LaboratoryNum === one.form.mine.LaboratoryNum)?.Slip;
    const search = new URLSearchParams({
      ...(one.PatNum && { PatNum: String(one.PatNum) }),
      ...(layout ? { SheetDefNum: String(layout) } : { BuiltIn: "LabSlip" }),
      LabCaseNum: String(LabCaseNum),
    });
    setNext(`/forms/0?${search}`);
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
      icon: "open",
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
