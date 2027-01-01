// SPDX-License-Identifier: AGPL-3.0-or-later
// What is there in the Windows app and not here yet. It stands in its place and says so, in the words of the frame.
import { later } from "../../app/later";
import { Button, type ButtonProps } from "../../ui/Button";
import type { MenuEntry } from "../../ui/Menu";

export { later };

export const Later = (props: Pick<ButtonProps, "children" | "icon" | "iconOnly" | "kind">) => (
  <Button kind="subtle" {...props} why={later} />
);

export const laterEntry = (text: string, why = later): MenuEntry => ({ text, why, onSelect: () => {} });

/** A whole part that comes later. */
export const LaterPart = ({ children }: { children: string }) => (
  <p>
    {children} <strong>{later}</strong>
  </p>
);
