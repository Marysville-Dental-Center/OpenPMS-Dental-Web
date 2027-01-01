// SPDX-License-Identifier: AGPL-3.0-or-later
// Calling a number that stands on a page: a button, or an entry of a menu. What happens then is in CallPanel.tsx, which comes only when somebody presses.

import { Button } from "../ui/Button";
import type { IconName } from "../ui/Icon";
import { MenuButton, type MenuEntry } from "../ui/Menu";
import { phoneText } from "../ui/phone";
import { PanelLater, panelCode } from "./PanelLater";
import { useSidePanel } from "./panel";

export interface ToDial {
  /** As it is stored, without a label before it, a note behind it, and the extension. */
  number: string;
  extension: string;
}

/**
 * What can be dialed of a stored phone number (CallNumber.cs): "Hm:(503)555-0100", "503-555-0100 x45", "(503)555-0100 after 5". Nothing for one with
 * letters in it, for two numbers, and for too few or too many digits: then a person has to look.
 */
export function toDial(text: string | null | undefined): ToDial | null {
  if (!text || text.length > 100) return null;
  const [, before = "", extension = ""] = /^(.*?)(?:\s*(?:extension|ext\.?|x|#)\s*(\d{1,8}))?\s*$/is.exec(text) ?? [];
  const found = /^\s*(?:[^\d+(]*:)?\s*(\+?[\d\s\-.()/]*\d)\s*(.*)$/s.exec(before);
  if (!found) return null;
  const [, number = "", note = ""] = found;
  const digits = number.replace(/\D/g, "").length;
  const isOther = note.replace(/[\s\-.()/]/g, "").match(/\d{7,}/) !== null;
  return digits >= 7 && digits <= 15 && !isOther ? { number: phoneText(number.trim()), extension } : null;
}

export interface CallProps extends ToDial {
  /** Whose number it is. */
  who?: string | undefined;
}
const code = panelCode<CallProps>(() => import("./CallPanel"));
const none = "There is no number to call.";

/** `const call = useCall()`, then `call("(503)555-0100", "Sample Pharmacy")`. The panel that was there comes back afterwards. */
export function useCall(): (text: string | null | undefined, who?: string) => void {
  const { open } = useSidePanel();
  return (text, who) => {
    const dial = toDial(text);
    if (dial)
      void open(<PanelLater title="Call" code={code} inputs={{ ...dial, who }} />, {
        name: `call ${dial.number}`,
        comesBack: true,
        keepsPage: true,
      });
  };
}

/** For a menu: `callEntry(one.Phone, one.StoreName)`. */
export function useCallEntry(): (text: string | null | undefined, who?: string) => MenuEntry {
  const call = useCall();
  return (text, who) => {
    const dial = toDial(text);
    return {
      text: dial ? `Call ${dial.number}` : "Call",
      ...(!dial && { why: none }),
      onSelect: () => call(text, who),
    };
  };
}

/** Several numbers of one person become a menu. Those that can't be dialed aren't among them. */
export function CallButton({
  numbers,
  who,
  icon = "call",
  iconOnly = false,
  kind,
}: {
  numbers: readonly { name: string; number: string | null | undefined }[];
  who?: string;
  icon?: IconName;
  iconOnly?: boolean;
  kind?: "subtle";
}) {
  const call = useCall();
  const all = numbers.filter(({ number }) => toDial(number) !== null);
  const look = { icon, iconOnly, ...(kind && { kind }) };
  const [first, ...others] = all;
  if (others.length > 0)
    return (
      <MenuButton
        {...look}
        entries={all.map(({ name, number }) => ({
          text: `${name}: ${toDial(number)?.number ?? ""}`,
          onSelect: () => call(number, who),
        }))}
      >
        Call
      </MenuButton>
    );
  return (
    <Button {...look} why={first ? undefined : none} onPress={() => call(first?.number, who)}>
      Call
    </Button>
  );
}
