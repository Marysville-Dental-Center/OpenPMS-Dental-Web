// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the section Auto Ortho: the patient's own beginning and length of the treatment, and the setup of one insurance plan that pays in
// installments.
import type { ReactNode } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { DateField } from "../../../ui/DateField";
import { CheckField, Fields, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import { cents } from "../words";
import {
  defaultMonths,
  firstOfMonth,
  noPlacement,
  type PlanFields,
  placementCodes,
  planBody,
  planFields,
  type TreatmentFields,
  treatmentBody,
  treatmentFaults,
  treatmentFields,
} from "./auto-ortho";
import { useAutoOrthoSaves } from "./saves";

const ofTreatment = "Pat Ortho Info";
const ofPlan = "Ortho Patient Setup";

/** Until it is there: what is on its way, or what went wrong. */
function Waiting({
  title,
  error,
  again,
  onClose,
}: {
  title: string;
  error: unknown;
  again: () => void;
  onClose: () => void;
}): ReactNode {
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title={title} isNarrow onClose={onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={again}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

interface Given {
  lists: Lists;
  onClose: () => void;
}

export function TreatmentPanel({ PatNum, ...given }: Given & { PatNum: number }) {
  const { data, error, refetch } = useApi(
    "getPatientNote",
    { Path: { PatNum } },
    { old: { types: ["patientnote.*"], PatNum } },
  );
  const readAgain = async () => {
    const { data: now, isError } = await refetch();
    return now && !isError ? { fields: treatmentFields(now.data), etag: now.etag ?? undefined } : undefined;
  };
  if (!data) return <Waiting title={ofTreatment} error={error} again={() => void refetch()} onClose={given.onClose} />;
  const stored = { fields: treatmentFields(data.data), etag: data.etag ?? undefined };
  return <Treatment {...given} PatNum={PatNum} stored={stored} readAgain={readAgain} />;
}

type FormOf<F extends object> = Pick<Parameters<typeof useForm<F>>[0], "stored" | "readAgain">;

function Treatment({
  PatNum,
  lists,
  stored,
  readAgain,
  onClose,
}: Given & FormOf<TreatmentFields> & { PatNum: number }) {
  const saves = useAutoOrthoSaves();
  const form = useForm<TreatmentFields>({
    stored,
    isNew: false,
    check: treatmentFaults,
    send: (_, changes, etag) => saves.note(PatNum, treatmentBody(changes), etag),
    readAgain,
    words: wordsOf,
  });
  const { mine, faults, take } = form;
  const save = async () => {
    const isSaved = await form.save();
    if (isSaved) onClose();
    return isSaved;
  };
  return (
    <Panel
      title={ofTreatment}
      isNarrow
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={save}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
    >
      <Fields>
        <DateField
          label="Ortho Placement Date"
          value={mine.DateOrthoPlacementOverride}
          fault={faults.DateOrthoPlacementOverride}
          hint="Left empty: the day of the first ortho procedure"
          onChange={take("DateOrthoPlacementOverride")}
        />
        <TextField
          label="Patient Ortho Months Treat"
          inputMode="numeric"
          value={mine.months}
          fault={faults.months}
          hint={mine.months ? undefined : `Now the practice's: ${defaultMonths(lists)}`}
          onChange={take("months")}
        />
      </Fields>
    </Panel>
  );
}

type Insured = Schemas["FamilyModuleInsurance"]["Items"][number];

export function PlanPanel({ PatPlanNum, ...given }: Given & { PatPlanNum: number; of: Insured }) {
  const { data, error, refetch } = useApi("getPatPlan", { Path: { PatPlanNum } }, { old: { types: ["patplan.*"] } });
  const readAgain = async () => {
    const { data: now, isError } = await refetch();
    return now && !isError ? { fields: planFields(now.data), etag: now.etag ?? undefined } : undefined;
  };
  if (!data) return <Waiting title={ofPlan} error={error} again={() => void refetch()} onClose={given.onClose} />;
  const stored = { fields: planFields(data.data), etag: data.etag ?? undefined };
  return <Plan {...given} plan={data.data} stored={stored} readAgain={readAgain} />;
}

function Plan({
  plan,
  of: { InsPlan, InsSub, Carrier },
  lists,
  stored,
  readAgain,
  onClose,
}: Given & FormOf<PlanFields> & { plan: Schemas["PatPlan"]; of: Insured }) {
  const saves = useAutoOrthoSaves();
  /** Whether work that begins an ortho treatment is done. */
  const hasPlacement = async () => {
    const codes = placementCodes(lists);
    const Query = { PatNum: plan.PatNum ?? 0, ProcStatus: "C", Limit: 1000 } as const;
    for (let Offset = 0; ; ) {
      const { data } = await ask("listProcedures", { Query: { ...Query, Offset } });
      if (data.Items.some(({ CodeNum }) => codes.has(CodeNum ?? 0))) return true;
      if (!data.Next || data.Items.length === 0) return false;
      Offset += data.Items.length;
    }
  };
  const form = useForm<PlanFields>({
    stored,
    isNew: false,
    check: () => ({}),
    send: async (mine, changes, etag) => {
      if (mine.OrthoAutoNextClaimDate) {
        try {
          if (!(await hasPlacement())) {
            form.say(noPlacement);
            return null;
          }
        } catch (error) {
          form.say(wordsOf(error));
          return null;
        }
      }
      return saves.plan(plan.PatPlanNum ?? 0, planBody(changes), etag);
    },
    readAgain,
    words: wordsOf,
  });
  const { mine, faults, take } = form;
  const usual = cents(InsPlan.OrthoAutoFeeBilled);
  const save = async () => {
    const isSaved = await form.save();
    if (isSaved) onClose();
    return isSaved;
  };
  return (
    <Panel
      title={ofPlan}
      about={[Carrier.CarrierName, InsSub.SubscriberID].filter(Boolean).join(", ")}
      isNarrow
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={save}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
    >
      <CheckField
        label="Use Default Fee"
        checked={mine.fee === null}
        onChange={(isUsual) => take("fee")(isUsual ? null : usual, null)}
      />
      <Fields>
        <MoneyField
          label="Fee"
          value={mine.fee ?? usual}
          readOnly={mine.fee === null}
          fault={faults.fee}
          onChange={(value, fault) => take("fee")(value ?? 0, fault)}
        />
        <DateField
          label="Next Claim Date"
          value={mine.OrthoAutoNextClaimDate}
          fault={faults.OrthoAutoNextClaimDate}
          hint="The first of a month. Left empty: no more claims"
          onChange={take("OrthoAutoNextClaimDate")}
          onDone={(day) => take("OrthoAutoNextClaimDate")(firstOfMonth(day), null)}
        />
      </Fields>
    </Panel>
  );
}
