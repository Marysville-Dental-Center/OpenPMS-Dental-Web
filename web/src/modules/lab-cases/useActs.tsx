// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with a lab case beside saving it, for the page and the panel: the slip, Delete, and what is still in the Windows app.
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
  const { window } = one;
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
      text: window?.LabSlipSheetNum ? "Edit Slip" : "New Slip",
      icon: "print",
      why: inWindowsApp,
      onSelect: () => {},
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
