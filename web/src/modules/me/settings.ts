// SPDX-License-Identifier: AGPL-3.0-or-later
// A person's own settings, which the Windows app shares (UserOdPref). Each is saved at once.
import { useQueryClient } from "@tanstack/react-query";
import type { Schemas } from "../../api/types";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { isInDoubt, useSave } from "../../app/saving";
import { useSession } from "../../app/session";

export type Kind = Schemas["UserOdFkeyType"];

export function useOwn() {
  const { UserNum } = useSession().session.User;
  const { lists, error, refetch } = useLists("UserOdPrefs");
  const { save, isSaving } = useSave("setUserOdPrefs");
  const tell = useTell();
  const memory = useQueryClient();
  const stored = (kind: Kind): string | undefined =>
    lists?.UserOdPrefs.find((one) => one.UserNum === UserNum && one.FkeyType === kind)?.ValueString;
  /** `null` takes the setting away. For some kinds an empty one says yes, because it is there. */
  const set = async (FkeyType: Kind, ValueString: string | null) => {
    const saved = await save({ Body: { Items: [{ FkeyType, ValueString }] } });
    void memory.invalidateQueries({ queryKey: ["getReferenceData", "UserOdPrefs"] });
    if (saved.ok) return;
    const { title, text } = troubleOf(saved.error);
    tell({
      kind: "danger",
      text: isInDoubt(saved.error)
        ? "The answer was lost, so it may have been saved. The switch shows what is stored as soon as it is read again."
        : [title, text].filter(Boolean).join(". "),
    });
  };
  return { isKnown: lists !== undefined, error, refetch, stored, set, isSaving };
}
