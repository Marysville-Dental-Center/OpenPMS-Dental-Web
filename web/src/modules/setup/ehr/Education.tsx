// SPDX-License-Identifier: AGPL-3.0-or-later
// Educational Resources: an address to read, for whoever has a problem, takes a medication, smokes, or has a lab result
// (FormEduResourceSetup.cs, FormEduResourceEdit.cs).
import type { Schemas } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { CodeField } from "../clinical/CodeField";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import { changed } from "../table";
import { Erase } from "./Erase";
import { resources, useOwnTable, useResources } from "./tables";

type Resource = Schemas["EduResource"];
type About = "problem" | "medication" | "tobacco" | "lab";
const abouts: readonly { value: About; text: string }[] = [
  { value: "problem", text: "Problem" },
  { value: "medication", text: "Medication" },
  { value: "tobacco", text: "Tobacco Use Assessment" },
  { value: "lab", text: "Lab Results" },
];
interface Draft {
  about: About;
  DiseaseDefNum: number | null;
  MedicationNum: number | null;
  SmokingSnoMed: string;
  LabResultID: string;
  LabResultName: string;
  LabResultCompare: string;
  ResourceUrl: string;
}

const aboutOf = (row: Resource | undefined): About =>
  !row || row.DiseaseDefNum ? "problem" : row.MedicationNum ? "medication" : row.SmokingSnoMed ? "tobacco" : "lab";

export function faultOfResource(draft: Draft): string | null {
  const { about, LabResultName, LabResultCompare, ResourceUrl } = draft;
  const isChosen = {
    problem: draft.DiseaseDefNum,
    medication: draft.MedicationNum,
    tobacco: draft.SmokingSnoMed,
    lab: true,
  };
  if (!isChosen[about]) return "Please Select a valid problem, medication, or lab result.";
  if (about === "lab" && !LabResultName.trim()) return "Invalid test name for lab result.";
  if (about === "lab" && !/^[<>]\d+$/.test(LabResultCompare.trim()))
    return 'Compare value must be "<" or ">" followed by a number, as >120.';
  if (!ResourceUrl.trim()) return "Please input a valid resource URL.";
  // It opens from the page with a click, so it must be an address of the web and nothing that runs.
  return /^(https?:\/\/)?[^\s:/]+(\.[^\s:/]+)+([/:?#]\S*)?$/i.test(ResourceUrl.trim())
    ? null
    : "Please input an address of the web.";
}
/** It is about one thing; the others are empty. */
export const bodyOfResource = (draft: Draft) => {
  const { about } = draft;
  const isLab = about === "lab";
  return {
    DiseaseDefNum: about === "problem" ? draft.DiseaseDefNum : null,
    MedicationNum: about === "medication" ? draft.MedicationNum : null,
    SmokingSnoMed: about === "tobacco" ? draft.SmokingSnoMed : "",
    LabResultID: isLab ? draft.LabResultID.trim() : "",
    LabResultName: isLab ? draft.LabResultName.trim() : "",
    LabResultCompare: isLab ? draft.LabResultCompare.trim() : "",
    ResourceUrl: draft.ResourceUrl.trim(),
  };
};

export function Education() {
  const answer = useResources();
  const { lists, error, refetch } = useLists("DiseaseDefs", "Medications");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const textOf = (row: Resource) => {
    const about = aboutOf(row);
    const name = abouts.find(({ value }) => value === about)?.text;
    const what = {
      problem: lists?.DiseaseDefs.find((one) => one.DiseaseDefNum === row.DiseaseDefNum)?.DiseaseName,
      medication: lists?.Medications.find((one) => one.MedicationNum === row.MedicationNum)?.MedName,
      tobacco: row.SmokingSnoMed,
      lab: `${row.LabResultName ?? ""} ${row.LabResultCompare ?? ""}`,
    }[about];
    return `${name}: ${what ?? "(deleted)"}`;
  };
  const edit = (row?: Resource) =>
    void open(
      <ResourcePanel
        key={row?.EduResourceNum ?? 0}
        row={row}
        problems={(lists?.DiseaseDefs ?? []).map((one) => ({ value: one.DiseaseDefNum, text: one.DiseaseName }))}
        medications={(lists?.Medications ?? []).map((one) => ({ value: one.MedicationNum, text: one.MedName }))}
        readOnly={!may("Setup")}
        onClose={close}
      />,
    );
  return (
    <ListPage
      title="Educational Resources"
      where="Setup > Chart > EHR"
      isReady={answer.data !== undefined && lists !== undefined}
      error={answer.error ?? error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      <EditList
        label="Educational Resources"
        rows={answer.data?.data.Items ?? []}
        rowKey={(row) => row.EduResourceNum ?? 0}
        nameOf={textOf}
        onOpen={edit}
        columns={[
          { id: "criteria", head: "Criteria", kind: "show", show: textOf },
          { id: "link", head: "Link", kind: "show", show: (row) => row.ResourceUrl },
        ]}
      />
    </ListPage>
  );
}

type Choices = readonly { value: number; text: string }[];
function ResourcePanel({
  row,
  problems,
  medications,
  readOnly,
  onClose,
}: {
  row: Resource | undefined;
  problems: Choices;
  medications: Choices;
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, remove, isSaving } = useOwnTable<"EduResourceNum", Resource>(resources, "listEduResources");
  return (
    <RecordPanel<Draft>
      title={row ? "Edit Educational Resource" : "Add Educational Resource"}
      first={{
        about: aboutOf(row),
        DiseaseDefNum: row?.DiseaseDefNum || null,
        MedicationNum: row?.MedicationNum || null,
        SmokingSnoMed: row?.SmokingSnoMed ?? "",
        LabResultID: row?.LabResultID ?? "",
        LabResultName: row?.LabResultName ?? "",
        LabResultCompare: row?.LabResultCompare ?? "",
        ResourceUrl: row?.ResourceUrl ?? "",
      }}
      readOnly={readOnly}
      faultOf={faultOfResource}
      onSave={(draft) => save(row, row ? changed(bodyOfResource(draft), row) : bodyOfResource(draft))}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        row &&
        !readOnly && (
          <Erase
            title="Delete this educational resource?"
            text={row.ResourceUrl ?? ""}
            remove={() => remove(row)}
            onDone={onClose}
          />
        )
      }
      fields={({ about }) => [
        { kind: "choice", name: "about", label: "For patients with", choices: abouts },
        { kind: "record", name: "DiseaseDefNum", label: "Problem", isOff: about !== "problem", choices: problems },
        {
          kind: "record",
          name: "MedicationNum",
          label: "Medication",
          isOff: about !== "medication",
          choices: medications,
        },
        {
          kind: "own",
          label: "SNOMED CT",
          isOff: about !== "tobacco",
          show: ({ SmokingSnoMed }, set) => (
            <CodeField
              label="Assessment"
              system="snomed"
              value={SmokingSnoMed}
              readOnly={readOnly}
              onChange={(code) => set({ SmokingSnoMed: code })}
            />
          ),
        },
        { kind: "text", name: "LabResultID", label: "Results ID", isOff: about !== "lab" },
        { kind: "text", name: "LabResultName", label: "Test Name", isOff: about !== "lab", required: true },
        {
          kind: "text",
          name: "LabResultCompare",
          label: "Compare Value",
          hint: ">120 or <43",
          letters: 8,
          isOff: about !== "lab",
          required: true,
        },
        { kind: "text", name: "ResourceUrl", label: "Resource URL", required: true },
      ]}
    />
  );
}
