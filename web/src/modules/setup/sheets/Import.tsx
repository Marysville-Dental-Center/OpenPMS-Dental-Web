// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout from a file, and into one.
import { useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import { keep } from "../../../app/exports";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { faultText, useListsAgain } from "../asking";
import { addressOf } from "./editor/NewLayout";
import { asFile, fromFile, picturesOf } from "./file";
import { type Def, kindName, languagesOf, nameOf } from "./sheets";

const few = 8;
const named = (names: readonly string[]): string =>
  names.length > few ? `${names.slice(0, few).join(", ")} and ${names.length - few} more` : names.join(", ");
/** Larger than any layout is. */
const mostBytes = 20_000_000;

/** `onMade`: the address of the new layout. */
export function Import({ onMade }: { onMade: (address: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const { save, isSaving } = useSave("saveSheetDef");
  const [isReading, setReading] = useState(false);
  const { missing } = useRights();
  const { lists } = useLists("Defs");
  const ask = useAsk();
  const tell = useTell();
  const again = useListsAgain();

  const take = async (file: File) => {
    const refuse = (why: string) => tell({ kind: "danger", text: `${file.name} isn't imported. ${why}` });
    if (file.size > mostBytes) return refuse("It is too large for a layout.");
    const found = fromFile(
      await file.text(),
      (number) => lists?.Defs.some(({ DefNum, Category }) => DefNum === number && Category === "ImageCats") ?? false,
    );
    if ("wrong" in found) return refuse(found.wrong);
    const { body, leftOut } = found;
    const fields = body.Fields;
    const pictures = picturesOf(fields);
    const text = [
      `${kindName(body.SheetDef.SheetType ?? "None")} with ${fields.length} ${fields.length === 1 ? "field" : "fields"}${languagesOf(fields).length > 0 ? `, in ${languagesOf(fields).length + 1} languages` : ""}. It becomes a new layout, and changes none that you have.`,
      pictures.length > 0 && `It needs these pictures, which don't come with the file: ${named(pictures)}.`,
      leftOut.length > 0 && `The file also has what can't be taken over: ${named(leftOut)}.`,
    ];
    const title = `Import “${body.SheetDef.Description || "a layout without a name"}”?`;
    if (!(await ask({ title, text: text.filter(Boolean).join(" "), yes: "Import" }))) return;
    const saved = await save({ Body: body });
    if (!saved.ok) return refuse(faultText(saved.error));
    again("SheetDefs", "SheetFieldDefs");
    tell({ kind: "done", text: `${saved.data.SheetDef.Description} is imported.` });
    if (saved.data.SheetDef.SheetDefNum) onMade(addressOf(saved.data.SheetDef.SheetDefNum));
  };
  return (
    <>
      <Button
        busy={isReading || isSaving}
        {...missing("Setup")}
        {...(!lists && { why: "The lists are still read." })}
        onPress={() => input.current?.click()}
      >
        Import
      </Button>
      <input
        ref={input}
        type="file"
        accept=".xml"
        hidden
        aria-label="File of a layout"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setReading(true);
          void take(file)
            .catch(() => tell({ kind: "danger", text: `${file.name} can't be read.` }))
            .finally(() => setReading(false));
        }}
      />
    </>
  );
}

/** Gives the browser the layout as a file, and says which pictures don't go with it. */
export function useExport(): (def: Def) => Promise<void> {
  const tell = useTell();
  return async (def) => {
    try {
      const { data } = await read("getSheetDefWhole", { Path: { SheetDefNum: def.SheetDefNum } });
      keep(`${nameOf(def)}.xml`, asFile(data), "application/xml", { isBare: true });
      const pictures = picturesOf(data.Fields);
      const more = pictures.length > 0 ? ` These pictures don't go with it: ${named(pictures)}.` : "";
      tell({
        kind: "done",
        text: `${nameOf(def)} is exported. Import, here or in the Windows app, reads the file.${more}`,
      });
    } catch (error) {
      tell({ kind: "danger", text: faultText(error) });
    }
  };
}
