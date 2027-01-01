// SPDX-License-Identifier: AGPL-3.0-or-later
// Delete of a message that was opened from the inbox: one that is filed under a patient is hidden there and not deleted
// (FormEmailMessageEdit.butDelete_Click with isDeleteAllowed off, as FormEmailInbox opens it).
import { useQueryClient } from "@tanstack/react-query";
import { createContext, use } from "react";
import { screensNow, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import type { Message } from "./message";
import { hideInOfDeleted, isOnlyHidden } from "./places";

/** The message stands beside the list of the inbox. */
export const InInbox = createContext(false);

export function useHiding(message: Message | undefined): {
  /** Delete only hides this one. */
  isOnlyHidden: boolean;
  isHiding: boolean;
  /** Null: one doesn't want to. Otherwise whether it is hidden now, or why not. */
  hide: (etag: string | null, isUnsaved?: boolean) => Promise<{ ok: true } | { ok: false; error: unknown } | null>;
} {
  const isInInbox = use(InInbox);
  const ask = useAsk();
  const memory = useQueryClient();
  const { save, isSaving } = useSave("updateEmailMessage");
  return {
    isOnlyHidden: isInInbox && message !== undefined && isOnlyHidden(message),
    isHiding: isSaving,
    hide: async (etag, isUnsaved = false) => {
      if (!message?.EmailMessageNum) return null;
      const isSure = await ask({
        title: "Hide this email from the inbox?",
        text: `It is filed under a patient, so it isn't deleted. The patient's Communication still shows it.${isUnsaved ? " What you have changed here isn't saved." : ""}`,
        yes: "Hide",
      });
      if (!isSure) return null;
      const HideIn = hideInOfDeleted(message);
      if (HideIn === null) return { ok: true };
      return save(
        { Path: { EmailMessageNum: message.EmailMessageNum }, Body: { HideIn } },
        { etag, screens: screensNow(memory, ["searchEmailMessages"]) },
      );
    },
  };
}
