// SPDX-License-Identifier: AGPL-3.0-or-later
// Code systems (FormCodeSystemsImport.cs, FormSnomeds.cs, FormIcd10s.cs and the others): how many codes of each are there, a search in
// them, and the office's own file of CPT codes.
import { type ChangeEvent, useRef, useState } from "react";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSettled } from "../../../app/usePatientSearch";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { ChoiceField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Panel } from "../../../ui/Panel";
import { Loading, Nothing } from "../../../ui/States";
import { faultText } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import styles from "../lists/Lists.module.css";
import { type CptRow, cptFile, yearOf } from "./files";

/** In the order of the practice's use. `name`: as the API calls it. */
const systems = [
  { name: "ICD10CM", text: "ICD-10-CM" },
  { name: "SNOMEDCT", text: "SNOMED CT" },
  { name: "RXNORM", text: "RxNorm" },
  { name: "LOINC", text: "LOINC" },
  { name: "ICD9CM", text: "ICD-9-CM" },
  { name: "CVX", text: "CVX" },
  { name: "CPT", text: "CPT" },
  { name: "HCPCS", text: "HCPCS" },
  { name: "UCUM", text: "UCUM" },
  { name: "SOP", text: "SOP" },
  { name: "CDCREC", text: "CDCREC" },
] as const;
type SystemName = (typeof systems)[number]["name"];

/** They change only when the practice imports them. */
const old = { types: ["codesystem.updated"] };
const most = 200;

interface Code {
  at: number;
  code: string;
  text: string;
}

/** The codes of one system with these words. All stand here, so that the hooks stay the same. */
function useCodes(system: SystemName, Search: string) {
  const isOn = (one: SystemName) => one === system;
  const how = (one: SystemName) => ({ isOn: isOn(one), old, keepsLast: true });
  const Query = { Limit: most, ...(Search && { Search }) };
  // These two are short, and the server has no search for them.
  const Whole = { Limit: 1000 };
  const all = {
    ICD10CM: useApi("listIcd10s", { Query }, how("ICD10CM")),
    SNOMEDCT: useApi("listSnomeds", { Query }, how("SNOMEDCT")),
    RXNORM: useApi(
      "listRxNorms",
      { Query: { ...Query, ...(Search && { SearchBy: "Words" as const }) } },
      how("RXNORM"),
    ),
    LOINC: useApi("listLoincs", { Query }, how("LOINC")),
    ICD9CM: useApi("listICD9s", { Query }, how("ICD9CM")),
    CVX: useApi("listCvxs", { Query }, how("CVX")),
    CPT: useApi("listCpts", { Query }, how("CPT")),
    HCPCS: useApi("listHcpcses", { Query }, how("HCPCS")),
    UCUM: useApi("listUcums", { Query }, how("UCUM")),
    SOP: useApi("listSops", { Query: Whole }, how("SOP")),
    CDCREC: useApi("listCdcrecs", { Query: Whole }, how("CDCREC")),
  };
  const pair = (code = "", text = "") => ({ code, text });
  const found = {
    ICD10CM: all.ICD10CM.data?.data.Items.map((one) => pair(one.Icd10Code, one.Description)),
    SNOMEDCT: all.SNOMEDCT.data?.data.Items.map((one) => pair(one.SnomedCode, one.Description)),
    RXNORM: all.RXNORM.data?.data.Items.map((one) => pair(one.RxCui, one.Description)),
    LOINC: all.LOINC.data?.data.Items.map((one) => pair(one.LoincCode, one.NameLongCommon || one.NameShort)),
    ICD9CM: all.ICD9CM.data?.data.Items.map((one) => pair(one.ICD9Code, one.Description)),
    CVX: all.CVX.data?.data.Items.map((one) => pair(one.CvxCode, one.Description)),
    CPT: all.CPT.data?.data.Items.map((one) => pair(one.CptCode, one.Description)),
    HCPCS: all.HCPCS.data?.data.Items.map((one) => pair(one.HcpcsCode, one.DescriptionShort)),
    UCUM: all.UCUM.data?.data.Items.map((one) => pair(one.UcumCode, one.Description)),
    SOP: all.SOP.data?.data.Items.map((one) => pair(one.SopCode, one.Description)),
    CDCREC: all.CDCREC.data?.data.Items.map((one) => pair(one.CdcrecCode, one.Description)),
  }[system];
  const isShort = system === "SOP" || system === "CDCREC";
  const words = Search.toLowerCase().split(/\s+/);
  const rows = found
    ?.filter(({ code, text }) => !isShort || words.every((word) => `${code} ${text}`.toLowerCase().includes(word)))
    .map((one, at): Code => ({ ...one, at }));
  const { error, isFetching, refetch } = all[system];
  return { rows, error, isFetching, refetch, hasMore: !isShort && rows?.length === most };
}

export function CodeSystems() {
  const counts = useApi("countCodeSystemCodes", {}, { old });
  const versions = useApi("listCodeSystems", { Query: { Limit: 100 } }, { old });
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const [system, setSystem] = useState<SystemName>("ICD10CM");
  const [typed, setTyped] = useState("");
  const settled = useSettled(typed).trim();
  const codes = useCodes(system, settled);
  const countOf = (name: string) => counts.data?.data.Items.find((one) => one.CodeSystemName === name)?.Count;
  const versionOf = (name: string) =>
    versions.data?.data.Items.find((one) => one.CodeSystemName === name)?.VersionCur ?? "";
  const hasCpt = versions.data?.data.Items.some((one) => one.CodeSystemName === "CPT");
  const now = systems.find(({ name }) => name === system);
  return (
    <>
      <ListPage
        title="Code Systems"
        where="Lists"
        about="The codes that problems, medications, lab results and vaccines are named with. A system without codes isn't loaded yet. The value sets of the quality measures are imported in the Windows app: Setup > Chart > EHR > Code System Importer."
        isReady={counts.data !== undefined && versions.data !== undefined}
        error={counts.error ?? versions.error}
        onRetry={() => {
          void counts.refetch();
          void versions.refetch();
        }}
        actions={
          <Button
            {...missing("Setup")}
            {...(hasCpt === false && { why: "This practice has no code system CPT." })}
            onPress={() =>
              void open(
                <ImportPanel
                  onDone={() => {
                    void counts.refetch();
                    void versions.refetch();
                    if (system === "CPT") void codes.refetch();
                  }}
                  onClose={close}
                />,
                { name: "import cpt" },
              )
            }
          >
            Import CPT codes...
          </Button>
        }
      >
        <EditList
          label="Code Systems"
          rows={systems.map((one, at) => ({ ...one, at }))}
          rowKey={({ at }) => at}
          nameOf={({ text }) => text}
          now={systems.findIndex(({ name }) => name === system)}
          onOpen={({ name }) => {
            setSystem(name);
            setTyped("");
          }}
          columns={[
            { id: "name", head: "Code System", width: "30%", kind: "show", show: ({ text }) => text },
            {
              id: "count",
              head: "Codes",
              kind: "show",
              show: ({ name }) => {
                const count = countOf(name);
                return count ? count.toLocaleString("en-US") : <Mark kind="attention">Not loaded</Mark>;
              },
            },
            { id: "version", head: "Current Version", kind: "show", show: ({ name }) => versionOf(name) },
          ]}
        />
      </ListPage>
      <ListPage title={now?.text ?? ""} where="Lists > Code Systems" isReady error={null} onRetry={() => {}}>
        <div className={styles.sieve}>
          <ChoiceField
            label="Code System"
            value={system}
            choices={systems.map(({ name, text }) => ({ value: name, text }))}
            onChange={(name) => {
              setSystem(name);
              setTyped("");
            }}
          />
          <TextField
            label="Search"
            type="search"
            letters={28}
            placeholder="Code or description"
            value={typed}
            onChange={setTyped}
          />
          <span role="status" className={styles.count}>
            {codes.hasMore ? `The first ${most}. Type more to find less.` : codes.rows && `${codes.rows.length} codes`}
          </span>
        </div>
        {codes.error ? (
          <p role="alert">{faultText(codes.error)}</p>
        ) : !codes.rows ? (
          <Loading />
        ) : codes.rows.length === 0 ? (
          <Nothing>{countOf(system) ? "Nothing was found." : "This code system isn't loaded yet."}</Nothing>
        ) : (
          <EditList
            label={`Codes of ${now?.text ?? ""}`}
            rows={codes.rows}
            rowKey={({ at }) => at}
            nameOf={({ code }) => code}
            columns={[
              { id: "code", head: "Code", width: "9rem", kind: "show", show: ({ code }) => code },
              { id: "text", head: "Description", kind: "show", show: ({ text }) => text },
            ]}
          />
        )}
      </ListPage>
    </>
  );
}

/** A year's codes from the office's own file. */
function ImportPanel({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { save, isSaving } = useSave("importCpts");
  const tell = useTell();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [rows, setRows] = useState<readonly CptRow[]>([]);
  const [year, setYear] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  useUnsaved(rows.length > 0 && !isSaving);
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const [chosen] = event.target.files ?? [];
    event.target.value = "";
    if (!chosen) return;
    const found = await cptFile(new Uint8Array(await chosen.arrayBuffer()));
    const isWrong = typeof found === "string";
    setName(chosen.name);
    setRows(isWrong ? [] : found);
    setFault(isWrong ? found : null);
    setYear(yearOf(chosen.name));
  };
  const load = async () => {
    if (!/^(19|20)\d\d$/.test(year.trim())) return setFault("CPT code year must be specified, with four digits.");
    const saved = await save({ Body: { Version: year.trim(), Rows: [...rows] } });
    if (!saved.ok) return setFault(faultText(saved.error));
    const { Added, Updated, Skipped } = saved.data;
    const number = (count: number) => count.toLocaleString("en-US");
    tell({
      kind: "done",
      text: `Import complete: ${number(Added)} codes are new, ${number(Updated)} have other words${Skipped ? `, ${number(Skipped)} lines were no code` : ""}.`,
    });
    onDone();
    onClose();
  };
  return (
    <Panel
      title="Import CPT codes"
      onClose={onClose}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            why={rows.length === 0 ? "Choose the file first." : undefined}
            onPress={() => void load()}
          >
            Import
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <p>
        CPT codes are licensed separately from the American Medical Association, in its data file format. Most offices
        do not need these codes.
      </p>
      <p>Choose the .zip file as it came, or the file MEDU.txt in it. What is there already stays.</p>
      <div>
        <Button onPress={() => file.current?.click()}>Choose File...</Button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".zip,.txt"
        hidden
        aria-label="The file of CPT codes"
        onChange={(event) => void choose(event)}
      />
      {rows.length > 0 && (
        <>
          <p role="status">{`${name}: ${rows.length.toLocaleString("en-US")} codes`}</p>
          <TextField
            label="What year are these CPT codes for?"
            required
            letters={5}
            inputMode="numeric"
            maxLength={4}
            value={year}
            onChange={setYear}
          />
        </>
      )}
    </Panel>
  );
}
