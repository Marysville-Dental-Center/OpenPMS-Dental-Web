// SPDX-License-Identifier: AGPL-3.0-or-later
// What is there in the Windows app and not here yet. It stands in its place and says so.
import { Button, type ButtonProps } from "../../ui/Button";
import type { MenuEntry } from "../../ui/Menu";

export const later = "In the Windows app.";

export const Later = (props: Pick<ButtonProps, "children" | "icon" | "kind">) => <Button {...props} why={later} />;

export const laterEntry = (text: string, keys?: string): MenuEntry => ({
  text,
  why: later,
  onSelect: () => {},
  ...(keys && { keys }),
});
