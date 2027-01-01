// SPDX-License-Identifier: AGPL-3.0-or-later
// Claim forms (FormClaimForms.cs): the practice's own ones, which one is the default, and the plans given to another one.

import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { keep } from "../../../app/exports";
import { Link } from "../../../app/Link";
import { type ListRows, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Panel } from "../../../ui/Panel";
import { faultText, useListsAgain, useSaid, versionFor } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { copyOf, fromXml, toXml } from "./rules";

type ClaimForm = ListRows["ClaimForms"];

export function ClaimForms() {
  const { lists, error, refetch } = useLists("ClaimForms", "Prefs");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const create = useSave("saveClaimForm");
  const erase = useSave("deleteClaimForm");
  const preference = useSave("savePreferences");
  const again = useListsAgain();
  const ask = useAsk();
  const said = useSaid();
  const tell = useTell();
  const [withHidden, setWithHidden] = useState(true);
  const { history } = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const allowed = missing("Setup");
  const stored = prefOf(lists?.Prefs ?? [], "DefaultClaimForm");
  const rows = (lists?.ClaimForms ?? [])
    .filter(({ IsHidden }) => withHidden || !IsHidden)
    .toSorted((one, other) => one.Description.localeCompare(other.Description));

  const whole = async (row: ClaimForm) => {
    try {
      return (await askApi("getClaimFormWhole", { Path: { ClaimFormNum: row.ClaimFormNum } })).data;
    } catch (wrong) {
      said({ ok: false, error: wrong });
      return null;
    }
  };
  const duplicate = async (row: ClaimForm) => {
    const form = await whole(row);
    if (form) said(await create.save({ Body: copyOf(form) }), `${row.Description} is there twice now.`);
    again("ClaimForms");
  };
  const write = async (row: ClaimForm) => {
    const form = await whole(row);
    if (form) keep(`ClaimForm${row.Description}.xml`, toXml(form), "application/xml");
  };
  const read = async (given: File) => {
    const form = fromXml(await given.text());
    if (!form) return tell({ kind: "danger", text: "Invalid file format. Nothing was imported." });
    said(await create.save({ Body: form }), "Imported.");
    again("ClaimForms");
  };
  const setDefault = async (row: ClaimForm) => {
    const Items = [{ PrefName: "DefaultClaimForm", ValueString: String(row.ClaimFormNum), ValueOld: stored || null }];
    said(await preference.save({ Body: { Items } }), `${row.Description} is the default claim form.`);
    again("Prefs");
  };
  const remove = async (row: ClaimForm) => {
    const text = `${row.Description}. Not while an insurance plan uses it or it is a provider's default.`;
    if (!(await ask({ title: "Delete custom claim form?", text, yes: "Delete", isDanger: true }))) return;
    const Path = { ClaimFormNum: row.ClaimFormNum };
    const { etag, fault } = await versionFor<object>(() => askApi("getClaimForm", { Path }), row, {});
    if (fault) return tell({ kind: "danger", text: fault });
    said(await erase.save({ Path }, { etag }), `${row.Description} is deleted.`);
    again("ClaimForms");
  };
  const reassign = (row: ClaimForm) =>
    void open(
      <Reassign key={row.ClaimFormNum} row={row} forms={lists?.ClaimForms ?? []} stored={stored} onClose={close} />,
    );
  return (
    <ListPage
      title="Claim Forms"
      where="Setup > Family / Insurance"
      about="Your own forms. Those that come with the program are copied here in the Windows app."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      onAdd={() => history.push("/setup/insurance/claim-forms/0")}
      actions={
        <>
          <Button {...allowed} onPress={() => file.current?.click()}>
            Import
          </Button>
          <input
            ref={file}
            type="file"
            accept=".xml"
            aria-label="Claim form to import"
            hidden
            onChange={(event) => {
              const [given] = event.target.files ?? [];
              event.target.value = "";
              if (given) void read(given);
            }}
          />
        </>
      }
    >
      <CheckField label="Show Hidden" checked={withHidden} onChange={setWithHidden} />
      <EditList
        label="Custom claim forms"
        rows={rows}
        rowKey={(row) => row.ClaimFormNum}
        nameOf={(row) => row.Description}
        isQuiet={(row) => row.IsHidden}
        columns={[
          {
            id: "name",
            head: "ClaimForm",
            kind: "show",
            show: (row) => (
              <Link to={`/setup/insurance/claim-forms/${row.ClaimFormNum}`}>{row.Description || "No name"}</Link>
            ),
          },
          {
            id: "default",
            head: "Default",
            kind: "show",
            show: (row) => String(row.ClaimFormNum) === stored && <Mark kind="accent">Default</Mark>,
          },
          { id: "hidden", head: "Hidden", kind: "show", show: (row) => row.IsHidden && <Mark>Hidden</Mark> },
        ]}
        menu={(row) => [
          { text: "Duplicate", ...allowed, onSelect: () => void duplicate(row) },
          { text: "Export", onSelect: () => void write(row) },
          { text: "Set Default", ...allowed, onSelect: () => void setDefault(row) },
          { text: "Reassign its plans", ...allowed, onSelect: () => reassign(row) },
          "line",
          { text: "Delete", isDanger: true, ...allowed, onSelect: () => void remove(row) },
        ]}
      />
    </ListPage>
  );
}

function Reassign({
  row,
  forms,
  stored,
  onClose,
}: {
  row: ClaimForm;
  forms: readonly ClaimForm[];
  stored: string;
  onClose: () => void;
}) {
  const [to, setTo] = useState<number | null>(null);
  const { save, isSaving } = useSave("reassignClaimForm");
  const tell = useTell();
  const store = async () => {
    if (to === null) return false;
    const saved = await save({ Path: { ClaimFormNum: row.ClaimFormNum }, Body: { ToClaimFormNum: to } });
    tell(
      saved.ok
        ? { kind: "done", text: `${saved.data.PlanCount} plans changed.` }
        : { kind: "danger", text: faultText(saved.error) },
    );
    if (saved.ok) onClose();
    return saved.ok;
  };
  const words = ({ ClaimFormNum, Description, IsHidden }: ClaimForm) =>
    `${Description}${String(ClaimFormNum) === stored ? " (default)" : ""}${IsHidden ? " (hidden)" : ""}`;
  return (
    <Panel title="Reassign" about={row.Description} onClose={onClose}>
      <p>All insurance plans that use this claim form get another one. Claims already made keep theirs.</p>
      <ChoiceField
        label="Claim form for them"
        value={to}
        none="Choose one"
        choices={forms.filter((one) => one !== row).map((one) => ({ value: one.ClaimFormNum, text: words(one) }))}
        onChange={setTo}
      />
      <p>
        <Button
          kind="primary"
          busy={isSaving}
          {...(to === null && { why: "Choose the other claim form first." })}
          onPress={() => void store()}
        >
          Reassign
        </Button>
      </p>
    </Panel>
  );
}
