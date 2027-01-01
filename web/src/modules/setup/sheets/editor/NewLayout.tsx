// SPDX-License-Identifier: AGPL-3.0-or-later
// A new layout: its kind, which never changes afterwards, its name and its paper. Then it opens, and the rest is set there.
import { useRef } from "react";
import { useSidePanel } from "../../../../app/panel";
import { useSave } from "../../../../app/saving";
import { ChoiceField } from "../../../../ui/Field";
import { faultText, useListsAgain } from "../../asking";
import { RecordPanel } from "../../RecordPanel";
import { kindsToMake } from "../kinds";
import { type Kind, kindName } from "../sheets";
import { faultsOf, startOf, usualFont } from "./rules";

interface Fresh {
  SheetType: Kind | "";
  Description: string;
  Width: string;
  Height: string;
  IsLandscape: boolean;
}

const defOf = ({ SheetType, Description, Width, Height, IsLandscape }: Fresh) => ({
  ...(SheetType && { SheetType, FontSize: startOf(SheetType).FontSize }),
  Description,
  FontName: usualFont,
  Width: Number(Width),
  Height: Number(Height),
  IsLandscape,
  PageCount: 1,
});

export const addressOf = (SheetDefNum: number): string => `/setup/forms/sheets/${SheetDefNum}`;

export function NewLayout({ onMade }: { onMade: (SheetDefNum: number) => void }) {
  const { save, isSaving } = useSave("saveSheetDef");
  const { close } = useSidePanel();
  const again = useListsAgain();
  const made = useRef<number | null>(null);
  return (
    <RecordPanel<Fresh>
      title="New Layout"
      first={{ SheetType: "", Description: "", Width: "850", Height: "1100", IsLandscape: false }}
      fields={(draft) => [
        {
          kind: "own",
          label: "Kind",
          show: (_, set) => (
            <ChoiceField<Kind | "">
              label="Kind"
              hint="It never changes afterwards"
              required
              none="Choose one"
              value={draft.SheetType}
              choices={kindsToMake.map((value) => ({ value, text: kindName(value) }))}
              onChange={(SheetType) => {
                if (!SheetType) return;
                const { Width, Height, IsLandscape } = startOf(SheetType);
                const isOwnName = draft.Description.trim() && draft.Description !== kindName(draft.SheetType as Kind);
                set({
                  SheetType,
                  Width: String(Width),
                  Height: String(Height),
                  IsLandscape,
                  ...(!isOwnName && { Description: kindName(SheetType) }),
                });
              }}
            />
          ),
        },
        { kind: "text", name: "Description", label: "Description", required: true, letters: 40 },
        { kind: "text", name: "Width", label: "Width", hint: "Hundredths of an inch", isNumber: true, letters: 6 },
        { kind: "text", name: "Height", label: "Height", hint: "Hundredths of an inch", isNumber: true, letters: 6 },
        { kind: "switch", name: "IsLandscape", label: "Landscape" },
      ]}
      faultOf={(draft) => {
        if (!draft.SheetType) return "Choose a kind first.";
        const faults = faultsOf({ def: defOf(draft), items: [] }, null);
        return (
          faults.Description ??
          (faults.Width ? `Width: ${faults.Width}` : faults.Height ? `Height: ${faults.Height}` : null)
        );
      }}
      isSaving={isSaving}
      onSave={async (draft) => {
        const saved = await save({ Body: { SheetDef: defOf(draft), Fields: [] } });
        if (!saved.ok) return faultText(saved.error);
        made.current = saved.data.SheetDef.SheetDefNum ?? null;
        again("SheetDefs", "SheetFieldDefs");
        return null;
      }}
      onClose={() => {
        close();
        if (made.current) onMade(made.current);
      }}
    />
  );
}
