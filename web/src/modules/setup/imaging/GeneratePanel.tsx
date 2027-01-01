// SPDX-License-Identifier: AGPL-3.0-or-later
// Generate Mount (FormMountDefGenerate.cs): a whole layout from a kind and the size of one place. It takes the place of what is there.
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { type Generated, generated, generateFault, usual } from "./layouts";

export type Asked = Parameters<typeof generateFault>[0];
export const holds = [
  { value: 0, text: "X-rays" },
  { value: 1, text: "Photos" },
] as const;

export function GeneratePanel({
  isPhoto,
  onGenerate,
  onClose,
}: {
  /** Of a new mount nobody has said it yet: then the kind suggests it. */
  isPhoto: boolean | null;
  onGenerate: (asked: Asked) => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const [type, setType] = useState<Generated>(generated[0]);
  const [now, setNow] = useState(isPhoto);
  const [typed, setTyped] = useState({
    width: String(usual.width),
    height: String(usual.height),
    columns: "",
    rows: "",
  });
  const [fault, setFault] = useState<string | null>(null);
  const isGrid = type === "Photo Grid";
  const field = (name: keyof typeof typed, label: string) => (
    <TextField
      label={label}
      inputMode="numeric"
      letters={8}
      value={typed[name]}
      onChange={(value) => setTyped({ ...typed, [name]: value })}
    />
  );
  const make = async () => {
    const number = (text: string) => (text.trim() ? Number(text) : 0);
    const asked: Asked = {
      type,
      width: number(typed.width),
      height: number(typed.height),
      columns: number(typed.columns),
      rows: number(typed.rows),
      isPhoto: now ?? isGrid,
    };
    const wrong = generateFault(asked);
    setFault(wrong);
    if (wrong) return;
    const text = "Width should normally be greater than height. Continue anyway?";
    if (
      asked.height > asked.width &&
      !(await ask({ title: "Higher than wide", text, yes: "Continue", isCareful: true }))
    )
      return;
    onGenerate(asked);
  };
  return (
    <Panel
      title="Generate Mount"
      about="It starts an entirely new layout."
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={() => void make()}>
            Generate
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <p>
        It is time consuming to lay out all places of a new mount by hand. Afterwards you can still change each one.
      </p>
      <Fields>
        <ChoiceField
          label="Type"
          value={type}
          choices={generated.map((value) => ({ value, text: value }))}
          onChange={setType}
        />
        <ChoiceField
          label="Mount holds"
          value={(now ?? isGrid) ? 1 : 0}
          choices={holds}
          onChange={(value) => setNow(value === 1)}
        />
        {field("width", "Item Width")}
        {field("height", "Item Height")}
        {isGrid && field("columns", "Columns")}
        {isGrid && field("rows", "Rows")}
      </Fields>
      {fault && <p role="alert">{fault}</p>}
    </Panel>
  );
}
