// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout of the practice's own, made from another one: from one of its own, or from one that comes with the program.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { type Saved, useSave } from "../../../app/saving";
import { faultText, useListsAgain } from "../asking";
import { type BuiltIn, readBuiltIn } from "./editor/offered";
import { copyOf, copyOfBuiltIn, type Def, nameOf } from "./sheets";

export interface Copying {
  copy: (def: Def) => Promise<boolean>;
  /** One of the practice's own, of one that comes with the program. */
  copyBuiltIn: (one: BuiltIn) => Promise<boolean>;
  isCopying: boolean;
}

type Body = Operations["saveSheetDef"]["Body"];
/** A second layout like this one. It lives with the page: when an answer was lost, the same copy is asked for again and no third one is made. */
export function useCopy(): Copying {
  const { save, isSaving } = useSave("saveSheetDef");
  const [isReading, setReading] = useState(false);
  const again = useListsAgain();
  const tell = useTell();
  const make = async (name: string, bodyOf: () => Promise<Body>, more = ""): Promise<boolean> => {
    setReading(true);
    let saved: Saved<"saveSheetDef">;
    try {
      saved = await save({ Body: await bodyOf() });
    } catch (error) {
      saved = { ok: false, error };
    }
    setReading(false);
    if (!saved.ok) {
      tell({ kind: "danger", text: faultText(saved.error) });
      return false;
    }
    again("SheetDefs", "SheetFieldDefs");
    tell({ kind: "done", text: `${name} is copied as ${saved.data.SheetDef.Description}.${more}` });
    return true;
  };
  return {
    copy: (def) =>
      make(nameOf(def), async () =>
        copyOf((await read("getSheetDefWhole", { Path: { SheetDefNum: def.SheetDefNum } })).data),
      ),
    copyBuiltIn: (one) =>
      make(
        one.Description,
        async () => {
          const whole = await readBuiltIn(one);
          // Without its fields it would be an empty sheet with the name of a full one.
          if (!whole?.SheetDef || !whole.Fields) throw new Error("The built-in layout didn't come with its fields");
          return copyOfBuiltIn(whole);
        },
        one.SheetType === "MedicalHistory"
          ? " It names allergies and problems that may not be in your lists: look them over."
          : "",
      ),
    isCopying: isSaving || isReading,
  };
}
