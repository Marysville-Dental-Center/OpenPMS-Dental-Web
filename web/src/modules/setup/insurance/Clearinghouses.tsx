// SPDX-License-Identifier: AGPL-3.0-or-later
// Clearinghouses (FormClearinghouses.cs): which there are, which one is the usual one, who sends the claims, and when reports are fetched.
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { type ListRows, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, SwitchField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { faultText, useListsAgain, useSaid, versionShown } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { groupsShown } from "../preferences/edit";
import { Changed, Groups } from "../preferences/Settings";
import { usePreferences } from "../preferences/usePreferences";
import setup from "../Setup.module.css";
import { ClearinghousePanel } from "./ClearinghousePanel";
import { reportsPage } from "./pages";

type Clearinghouse = ListRows["Clearinghouses"];
const medical = "x837_5010_med_inst";
const kinds = [
  ["ClearinghouseDefaultDent", "Dental"],
  ["ClearinghouseDefaultMed", "Medical"],
  ["ClearinghouseDefaultEligibility", "Eligibility"],
] as const;

export function Clearinghouses() {
  const { lists, error, refetch } = useLists("Clearinghouses", "Prefs", "Clinics", "Programs");
  const owner = useApi("getClaimsOwner", {}, { old: { types: ["claim.owner.updated"] } });
  const settings = usePreferences("Setup");
  const chosen = useClinics(lists);
  const clinics = chosen?.isOn ? chosen.shown : [];
  // Who is limited to some clinics sees what holds for one of them, and changes nothing of the practice's.
  const isLimited = Boolean(chosen?.isOn && chosen.isRestricted);
  const [picked, setClinic] = useState(0);
  const clinic = picked || (isLimited ? (clinics[0]?.ClinicNum ?? 0) : 0);
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const erase = useSave("deleteClearinghouse");
  const preference = useSave("savePreferences");
  const again = useListsAgain();
  const ask = useAsk();
  const said = useSaid();
  const tell = useTell();
  const allowed = missing("Setup");
  const prefs = lists?.Prefs ?? [];
  // While the API has the claims, the other connections don't count, and neither does when the program fetches reports.
  const isOfApi = owner.data?.data.LegacyProgram === false;
  const practice = (lists?.Clearinghouses ?? []).filter(({ ClinicNum }) => !ClinicNum);
  const rows = practice.filter(({ CommBridge }) => !isOfApi || CommBridge === "OpenPmsApi");
  const usual = (name: string) =>
    practice.find(({ ClearinghouseNum }) => ClearinghouseNum === Number(prefOf(prefs, name) || 0));
  const dental = usual("ClearinghouseDefaultDent");
  const forMedical = usual("ClearinghouseDefaultMed");

  /** As it is for the clinic that is chosen: a folder of its own is the only thing in the list that a clinic can have. */
  const pathOf = (row: Clearinghouse) =>
    (clinic &&
      lists?.Clearinghouses.find(
        (one) => one.ClinicNum === clinic && one.HqClearinghouseNum === row.ClearinghouseNum && one.ExportPath,
      )?.ExportPath) ||
    row.ExportPath;

  const edit = (row?: Clearinghouse) =>
    void open(
      <ClearinghousePanel
        key={`${row?.ClearinghouseNum ?? 0} ${clinic}`}
        number={row?.ClearinghouseNum ?? null}
        clinics={clinics}
        clinic={row ? clinic : 0}
        isLimited={Boolean(row) && isLimited}
        prefs={prefs}
        programs={lists?.Programs ?? []}
        readOnly={!may("Setup")}
        remove={row && (() => remove(row))}
        onClose={close}
      />,
    );
  const remove = async (row: Clearinghouse): Promise<string | null | undefined> => {
    const text = `${row.Description} will be deleted for all clinics. Continue?`;
    if (!(await ask({ title: "Delete this clearinghouse?", text, yes: "Delete", isDanger: true }))) return undefined;
    const Path = { ClearinghouseNum: row.ClearinghouseNum };
    const { etag, fault } = await versionShown<object>(() => askApi("getClearinghouse", { Path }), row);
    if (fault) return fault;
    const saved = await erase.save({ Path }, { etag });
    again("Clearinghouses", "Prefs");
    return saved.ok ? null : faultText(saved.error);
  };
  const setUsual = async (row: Clearinghouse, name: (typeof kinds)[number][0]) => {
    const isMedical = row.Eformat === medical;
    if (name === "ClearinghouseDefaultDent" && isMedical)
      return tell({
        kind: "danger",
        text: "The selected clearinghouse must first be set to a dental e-claim format.",
      });
    if (name === "ClearinghouseDefaultMed" && !isMedical)
      return tell({
        kind: "danger",
        text: "The selected clearinghouse must first be set to the med/inst e-claim format.",
      });
    // The first one of all serves for eligibility too.
    const isFirst = Number(prefOf(prefs, "ClearinghouseDefaultEligibility") || 0) === 0;
    const some = [...new Set([name, ...(isFirst ? (["ClearinghouseDefaultEligibility"] as const) : [])])];
    const Items = some.map((PrefName) => ({
      PrefName,
      ValueString: String(row.ClearinghouseNum),
      ValueOld: prefOf(prefs, PrefName) || null,
    }));
    said(await preference.save({ Body: { Items } }), `${row.Description} is the default one now.`);
    again("Prefs");
  };
  const { see } = settings;
  return (
    <>
      <ListPage
        title="Clearinghouses"
        where="Setup > Family / Insurance"
        isReady={chosen !== undefined && !owner.isLoading}
        error={error}
        onRetry={refetch}
        allowed={allowed}
        {...(!isOfApi && { onAdd: () => edit() })}
        actions={<Link to="/setup/insurance/clearinghouse-payers">Clearinghouse Payers</Link>}
      >
        {!dental && <Bar kind="warning">A default clearinghouse should be set.</Bar>}
        {dental?.Eformat === medical && (
          <Bar kind="warning">The default dental clearinghouse should be set to a dental e-claim format.</Bar>
        )}
        {forMedical && forMedical.Eformat !== medical && (
          <Bar kind="warning">The default medical clearinghouse should be set to a med/inst e-claim format.</Bar>
        )}
        <p className={setup.quiet}>
          Every e-claim will be sent to one of the following clearinghouses or carriers. You can set a default
          clearinghouse where most of your e-claims should be sent. For the other clearinghouses, you must add any payor
          ID's that you want to go there. Clearinghouses get saved as they are changed.
        </p>
        {clinics.length > 0 && (
          <ChoiceField
            label="Clinic"
            value={clinic}
            choices={[
              ...(isLimited ? [] : [{ value: 0, text: "Unassigned/Default" }]),
              ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
            ]}
            onChange={setClinic}
          />
        )}
        <EditList
          label="Clearinghouses"
          rows={rows}
          rowKey={(row) => row.ClearinghouseNum}
          nameOf={(row) => row.Description}
          onOpen={edit}
          columns={[
            { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
            {
              id: "usual",
              head: "Is Default",
              kind: "show",
              show: (row) =>
                kinds
                  .filter(([name]) => usual(name) === row)
                  .map(([name, text]) => (
                    <Mark key={name} kind="accent">
                      {text}
                    </Mark>
                  )),
            },
            { id: "path", head: "Export Path", kind: "show", isExtra: "wide", show: pathOf },
            { id: "format", head: "Format", kind: "show", isExtra: true, show: (row) => row.Eformat },
            { id: "payors", head: "Payors", kind: "show", isExtra: "wide", show: (row) => row.Payors },
          ]}
          menu={(row) => [
            ...kinds.map(([name, text]) => ({
              text: `Set Default: ${text}`,
              ...allowed,
              onSelect: () => void setUsual(row, name),
            })),
            "line",
            {
              text: "Delete",
              isDanger: true,
              ...(isLimited ? { why: "It would be deleted for all clinics." } : allowed),
              onSelect: () => void remove(row).then((fault) => fault && tell({ kind: "danger", text: fault })),
            },
          ]}
        />
      </ListPage>
      {owner.data && (
        <Owner isLegacy={!isOfApi} isSendingOnly={owner.data.data.SendingOnly ?? false} etag={owner.data.etag} />
      )}
      {!isOfApi && practice.some(({ CommBridge }) => CommBridge === "OpenPmsApi") && (
        <p className={setup.quiet}>
          The OpenPMS API imports its own reports; these settings are for the other clearinghouses.
        </p>
      )}
      {settings.lists && (
        <Groups
          groups={groupsShown(reportsPage, see).filter(({ title }) => !isOfApi || title === "Claims")}
          settings={settings}
        />
      )}
      <Changed settings={settings} />
    </>
  );
}

/** Who sends the claims: the program, or the API. */
function Owner({
  isLegacy,
  isSendingOnly,
  etag,
}: {
  isLegacy: boolean;
  isSendingOnly: boolean;
  /** Of what the switch shows, and the question asks about. */
  etag: string | null;
}) {
  const { save, isSaving } = useSave("setClaimsOwner");
  const { may } = useRights();
  const ask = useAsk();
  const tell = useTell();
  const change = async (LegacyProgram: boolean) => {
    const text = LegacyProgram
      ? "Open PMS sends the claims itself then, through the clearinghouses above."
      : "If Open PMS sent claims through the clearinghouses above in the last 14 days, the reports about them no longer arrive by themselves. Click Get Reports in Insurance Claims first. Change the setting now anyway?";
    if (!(await ask({ title: "Who sends the claims?", text, yes: "Change it", isCareful: true }))) return;
    const saved = await save({ Body: { LegacyProgram } }, { etag, screens: [{ name: "getClaimsOwner", inputs: {} }] });
    tell(
      saved.ok
        ? { kind: "done", text: "The claims setting was changed. Restart Open PMS on every computer." }
        : { kind: "danger", text: `The claims setting was not changed. ${faultText(saved.error)}` },
    );
  };
  return (
    <Card title="Who sends the claims" level={3}>
      <SwitchField
        label="Legacy Open Dental claims"
        hint={
          isSendingOnly
            ? "On: Open PMS sends claims and gets reports through the clearinghouses above. Off: the OpenPMS API does. Claims are made and kept by the OpenPMS API either way"
            : "On: Open PMS makes and sends claims itself, through the clearinghouses above. Off: the OpenPMS API does"
        }
        why={may("Setup") ? undefined : "You may look at it only."}
        checked={isLegacy}
        onChange={(isOn) => !isSaving && void change(isOn)}
      />
      {!isLegacy && <p className={setup.quiet}>Only the connection to the OpenPMS API is in the list above.</p>}
    </Card>
  );
}
