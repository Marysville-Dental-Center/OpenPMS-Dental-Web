// SPDX-License-Identifier: AGPL-3.0-or-later
// A person's own settings, which the Windows app shares (UserOdPref, and DictationComputerSettings). Each is saved at once.
import { useQueryClient } from "@tanstack/react-query";
import type { Operations, Schemas } from "../../api/types";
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
  const all = (kind: Kind) =>
    (lists?.UserOdPrefs ?? []).filter((one) => one.UserNum === UserNum && one.FkeyType === kind);
  const stored = (kind: Kind): string | undefined => all(kind)[0]?.ValueString;
  /** `null` takes the setting away. For some kinds an empty one says yes, because it is there. */
  const set = async (FkeyType: Kind, ValueString: string | null) => {
    const saved = await save({ Body: { Items: [{ FkeyType, ValueString }] } });
    void memory.invalidateQueries({ queryKey: ["getReferenceData", "UserOdPrefs"] });
    // Tasks reads its own by itself.
    void memory.invalidateQueries({ queryKey: ["listUserOdPrefs"] });
    if (!saved.ok) tell({ kind: "danger", text: troubleText(saved.error) });
  };
  return { isKnown: lists !== undefined, error, refetch, all, stored, set, isSaving };
}

function troubleText(error: unknown): string {
  if (isInDoubt(error))
    return "The answer was lost, so it may have been saved. What is stored shows here as soon as it is read again.";
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
}

type Dictating = Operations["updateUserProgramSetting"]["Body"]["Setting"];
/** How one dictates is kept among the program's settings, with the user's number behind the name. */
export function useDictationOwn() {
  const { UserNum } = useSession().session.User;
  const { lists, error, refetch } = useLists("ForkSettings");
  const { save } = useSave("updateUserProgramSetting");
  const tell = useTell();
  const memory = useQueryClient();
  const value = (name: Dictating): string | null =>
    lists?.ForkSettings.find(({ SettingKey }) => SettingKey === `${name}${UserNum}`)?.SettingValue ?? null;
  const set = async (Setting: Dictating, SettingValue: string) => {
    const saved = await save({ Body: { Setting, SettingValue, ValueOld: value(Setting) } });
    void memory.invalidateQueries({ queryKey: ["getReferenceData", "ForkSettings"] });
    if (!saved.ok) tell({ kind: "danger", text: troubleText(saved.error) });
  };
  return { isKnown: lists !== undefined, error, refetch, value, set };
}
