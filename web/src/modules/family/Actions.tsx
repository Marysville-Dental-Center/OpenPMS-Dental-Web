// SPDX-License-Identifier: AGPL-3.0-or-later
// The buttons of a card and its "...": what can be done, what can't be done now and why, and what this app can't do yet.
import type { ReactNode } from "react";
import { Button } from "../../ui/Button";
import type { IconName } from "../../ui/Icon";
import { MenuButton, type MenuEntries, type MenuEntry } from "../../ui/Menu";
import type { CardAction, CardActions } from "./card-actions";
import { later } from "./later";

/** What the app can do already, by the name of the action. */
export type Doing = Readonly<Partial<Record<string, () => void>>>;

const icons: Partial<Record<string, IconName>> = {
  Add: "add",
  "Add insurance": "add",
  Communication: "chat",
  Edit: "edit",
  "Edit patient": "edit",
  "Workflow history": "history",
};
const dangers = new Set(["Break", "Delete", "Disband", "Drop Discount Plan", "Remove"]);

const isFree = ({ needs, why }: CardAction): boolean => !needs && !why;

export function entryOf(action: CardAction, doing: Doing = {}): MenuEntry {
  const { name, needs, why } = action;
  const does = doing[name];
  const icon = icons[name];
  return {
    text: name,
    onSelect: does ?? (() => {}),
    ...(icon && { icon }),
    ...(dangers.has(name) && { isDanger: true }),
    ...(isFree(action) && !does ? later : { needs, why }),
  };
}

export function Actions({
  of: { buttons, menu },
  more,
  doing = {},
  entries = [],
  children,
}: {
  of: CardActions;
  /** The name of the "...": "More for insurance". */
  more: string;
  doing?: Doing;
  /** What the "..." has besides. */
  entries?: MenuEntries;
  children?: ReactNode;
}) {
  const all: MenuEntries = [
    ...menu.map((one) => entryOf(one, doing)),
    ...(menu.length > 0 && entries.length > 0 ? (["line"] as const) : []),
    ...entries,
  ];
  return (
    <>
      {children}
      {buttons.map((one) => {
        const { text, onSelect, icon, needs, why } = entryOf(one, doing);
        return (
          <Button
            key={text}
            kind={text === "Edit patient" ? "primary" : "plain"}
            onPress={onSelect}
            needs={needs}
            why={why}
            {...(icon && { icon })}
          >
            {text}
          </Button>
        );
      })}
      {all.length > 0 && (
        <MenuButton icon="more" iconOnly entries={all}>
          {more}
        </MenuButton>
      )}
    </>
  );
}
