// SPDX-License-Identifier: AGPL-3.0-or-later
// One definition with all its fields, or a new one (FormDefEdit, FormDefEditBlockout, FormDefEditImages).
import { useState } from "react";
import { ask } from "../../api/client";
import { useLists } from "../../app/lists";
import { useUnsaved } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { CheckField, ChoiceField, Fields, SwitchField, TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { faultText, useConfirming, useListsAgain, useSaid, versionFor } from "./asking";
import type { Category } from "./categories";
import { fromField, toField } from "./colors";
import {
  alsoUsedBy,
  changesOf,
  choicesOf,
  chosenIn,
  type Def,
  type Draft,
  draftOf,
  faultOf,
  hasFlag,
  hideFault,
  newBody,
  offeredIn,
  parentsFor,
  questions,
  withFlag,
} from "./definitions";
import { ColorCell } from "./EditList";
import styles from "./Setup.module.css";

export function DefinitionPanel({
  category,
  row,
  rows,
  onClose,
}: {
  category: Category;
  /** Nothing for a new one. */
  row: Def | undefined;
  rows: readonly Def[];
  onClose: () => void;
}) {
  const [first] = useState(() => draftOf(row, category.category));
  const [draft, setDraft] = useState(first);
  const [fault, setFault] = useState<string | null>(null);
  const create = useSave("createDefinition");
  const update = useSave("updateDefinition");
  const showForClaims = useSave("setImageCategoryShownForClaimAttach");
  const [isForClaims, setForClaims] = useState(false);
  const confirming = useConfirming();
  const again = useListsAgain();
  const said = useSaid();
  const isChanged = JSON.stringify(draft) !== JSON.stringify(first) || isForClaims;
  useUnsaved(isChanged);
  const set = (change: Partial<Draft>) => {
    setDraft({ ...draft, ...change });
    setFault(null);
  };

  const keepForClaims = async (DefNum: number, IsShown: boolean): Promise<boolean> => {
    const saved = await showForClaims.save({ Path: { DefNum }, Body: { IsShown } });
    if (saved.ok) {
      again("ForkSettings");
      return true;
    }
    const text = faultText(saved.error);
    return said(
      row ? text : `The folder was saved, but whether it shows when attaching images to a claim was not: ${text}`,
    );
  };
  const save = async (): Promise<boolean> => {
    const wrong =
      faultOf(draft, category) ?? (row && !row.IsHidden && draft.isHidden ? hideFault(row, rows, category) : null);
    setFault(wrong);
    if (wrong) return false;
    try {
      let isWhole = true;
      if (!row) {
        const saved = await create.save({ Body: newBody(draft, category) });
        if (!saved.ok) throw saved.error;
        isWhole = !isForClaims || !saved.data.DefNum || (await keepForClaims(saved.data.DefNum, true));
      } else {
        const Body = changesOf(draft, row, category);
        if (Object.keys(Body).length > 0) {
          const Path = { DefNum: row.DefNum };
          const version = await versionFor(() => ask("getDefinition", { Path }), row, Body);
          if (version.fault) {
            again("Defs");
            setFault(version.fault);
            return false;
          }
          const saved = await confirming(
            (Confirm) =>
              update.save(
                { Path, Body, ...(Confirm.length > 0 && { Query: { Confirm: Confirm as "definition_in_use"[] } }) },
                { etag: version.etag },
              ),
            questions,
          );
          if (!saved) return false;
          if (!saved.ok) throw saved.error;
        }
      }
      again("Defs", "Prefs");
      if (isWhole) said({ ok: true }, `${draft.name} is saved.`);
      onClose();
      return true;
    } catch (error) {
      setFault(faultText(error));
      return false;
    }
  };
  const { kind } = category;
  const isType = category.category === "AdjTypes";
  return (
    <Panel
      title={row ? "Edit Definition" : "New Definition"}
      about={category.name}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onSave={save}
      isSaving={create.isSaving || update.isSaving}
      isUnsaved={isChanged}
      onClose={onClose}
    >
      <Fields>
        <TextField
          label="Name"
          required
          maxLength={255}
          value={draft.name}
          readOnly={category.isFixed ?? false}
          onChange={(name) => set({ name })}
        />
        {kind === "choice" && (
          <ChoiceField
            label={isType ? "Type" : (category.value ?? "Usage")}
            value={chosenIn(category.category, draft.value)}
            none="Choose one"
            choices={choicesOf(category.category, draft.value).filter(({ value }) => !isType || value)}
            readOnly={isType && row !== undefined}
            hint={isType && row ? "Not allowed to change type after an adjustment is created." : undefined}
            onChange={(value) => set({ value })}
          />
        )}
        {kind === "parent" && (
          <ChoiceField
            label="Parent Category"
            value={Number(draft.value) || 0}
            choices={[
              { value: 0, text: "None" },
              ...parentsFor(rows, row?.DefNum ?? -1).map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
            ]}
            onChange={(parent) => set({ value: parent ? String(parent) : "" })}
          />
        )}
        {kind && !["choice", "parent", "flags", "order"].includes(kind) && (
          <TextField
            label={category.value ?? "Value"}
            maxLength={255}
            value={draft.value}
            onChange={(value) => set({ value })}
          />
        )}
        {isType && (
          <TextField
            label="Default %"
            letters={8}
            inputMode="decimal"
            value={draft.percent}
            hint="Blank for none. Used by Percent of Fee in an adjustment."
            onChange={(percent) => set({ percent })}
          />
        )}
      </Fields>
      {category.hasColor && (
        <div className={styles.line}>
          <span>Color</span>
          <ColorCell name="Color" color={toField(draft.color)} onChange={(color) => set({ color: fromField(color) })} />
          {category.mayHaveNoColor && (
            <CheckField label="No color" checked={draft.color === 0} onChange={(is) => set({ color: is ? 0 : -1 })} />
          )}
        </div>
      )}
      {kind === "flags" && (
        <fieldset className={styles.ticks}>
          <legend>Usage</legend>
          {offeredIn(category.category).map((flag) => {
            const other = alsoUsedBy(rows, row?.DefNum ?? 0, flag);
            return (
              <div key={flag.value}>
                <CheckField
                  label={flag.text}
                  checked={hasFlag(draft.value, flag)}
                  onChange={(isOn) => set({ value: withFlag(category.category, draft.value, flag, isOn) })}
                />
                {other && (
                  <p className={styles.quiet}>{`Now: ${other.ItemName}. Only one category can be used for this.`}</p>
                )}
              </div>
            );
          })}
        </fieldset>
      )}
      {category.category === "ImageCats" && (
        <ForClaims
          row={row}
          isChosen={isForClaims}
          onChange={(isShown) => (row ? void keepForClaims(row.DefNum, isShown) : setForClaims(isShown))}
        />
      )}
      {!category.isNeverHidden && !category.isFixed && (
        <CheckField label="Hidden" checked={draft.isHidden} onChange={(isHidden) => set({ isHidden })} />
      )}
    </Panel>
  );
}

/** A setting of its own, which counts at once (of a new one: once it is saved): whether the folder is offered when pictures are attached to a claim. */
function ForClaims({
  row,
  isChosen,
  onChange,
}: {
  row: Def | undefined;
  /** Of a new one. */
  isChosen: boolean;
  onChange: (isShown: boolean) => void;
}) {
  const { may } = useRights();
  const chosen = useLists("ForkSettings").lists?.ForkSettings.find(
    ({ SettingKey }) => SettingKey === "ClaimAttachImageCats",
  );
  const numbers = (chosen?.SettingValue ?? "").split(",").map(Number).filter(Boolean);
  return (
    <SwitchField
      label="Show when attaching images to a claim"
      hint={numbers.length === 0 ? "None is chosen now, so every category shows." : undefined}
      checked={row ? numbers.includes(row.DefNum) : isChosen}
      why={may("Setup") ? undefined : "You need the permission for Setup too."}
      onChange={onChange}
    />
  );
}
