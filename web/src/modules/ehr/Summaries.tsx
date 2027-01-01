// SPDX-License-Identifier: AGPL-3.0-or-later
// What is recorded about the summaries of a patient: given to the patient, sent to another doctor, and received from elsewhere. The documents
// themselves are made and read in the Windows app so far (FormEhrClinicalSummary, FormEhrSummaryOfCare).
import { ask as askApi } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useSave } from "../../app/saving";
import { shortDate } from "../../ui/dates";
import type { EventType, MeasureEvent } from "./ehr";
import { useWhen } from "./fields";
import { Trouble, useDrop, useEvents } from "./Lists";
import { PartCard } from "./PartCard";

type Received = Schemas["EhrSummaryCcd"];
const none: readonly never[] = [];

/** The days on which one went out. */
function Sent({
  PatNum,
  title,
  about,
  empty,
  types,
}: {
  PatNum: number;
  title: string;
  about: string;
  empty: string;
  types: readonly EventType[];
}) {
  const when = useWhen();
  const events = useEvents(PatNum, ...types);
  const hasKinds = types.length > 1;
  return (
    <PartCard<MeasureEvent>
      title={title}
      answer={events.answer}
      about={
        <>
          <Trouble>{events.trouble}</Trouble>
          <p>{about}</p>
        </>
      }
      rows={events.rows}
      keyOf={(one) => one.EhrMeasureEventNum ?? 0}
      nameOf={(one) => `summary of ${when(one.DateTEvent)}`}
      menu={(one) => events.menuOf(one, `The record of ${when(one.DateTEvent)}`)}
      empty={empty}
      columns={[
        { head: "DateTime", show: (one) => when(one.DateTEvent) },
        ...(hasKinds
          ? [
              {
                head: "Sent",
                show: (one: MeasureEvent) =>
                  one.EventType === "SummaryOfCareProvidedToDrElectronic" ? "Electronically" : "",
              },
              { head: "With a referral", show: (one: MeasureEvent) => (one.FKey ? "Yes" : "") },
            ]
          : [{ head: "Details", show: (one: MeasureEvent) => one.MoreInfo }]),
      ]}
    />
  );
}

export const ClinicalSummaries = ({ PatNum }: { PatNum: number }) => (
  <Sent
    PatNum={PatNum}
    title="Clinical Summaries Sent to Patient"
    about="The document of a visit is made in the Windows app, under Chart > EHR. Here is when the patient got one."
    empty="No clinical summary is recorded as given to the patient."
    types={["ClinicalSummaryProvidedToPt"]}
  />
);

export function SummariesOfCare({ PatNum }: { PatNum: number }) {
  const received = useApi(
    "listEhrSummaryCcds",
    { Query: { PatNum, Limit: 50 } },
    { old: { types: ["ehrsummaryccd.*"], PatNum } },
  );
  const remove = useSave("deleteEhrSummaryCcd").save;
  const { drop, trouble } = useDrop(() => received.refetch({ cancelRefetch: false }));
  const dayOf = (one: Received) => shortDate(one.DateSummary) || "No date";
  const rows = (received.data?.data.Items ?? none).toSorted((one: Received, other: Received) =>
    (other.DateSummary ?? "").localeCompare(one.DateSummary ?? ""),
  );
  return (
    <>
      <Sent
        PatNum={PatNum}
        title="Sent to Doctor"
        about="The documents are made, sent, read and compared with the chart in the Windows app, under Chart > EHR."
        empty="No summary of care is recorded as sent."
        types={["SummaryOfCareProvidedToDr", "SummaryOfCareProvidedToDrElectronic"]}
      />
      <PartCard<Received>
        title="Received from Doctor"
        answer={received}
        about={<Trouble>{trouble}</Trouble>}
        rows={rows}
        keyOf={(one) => one.EhrSummaryCcdNum ?? 0}
        nameOf={(one) => `summary of ${dayOf(one)}`}
        menu={(one) => [
          {
            text: "Delete",
            isDanger: true,
            onSelect: () => {
              const Path = { EhrSummaryCcdNum: one.EhrSummaryCcdNum ?? 0 };
              void drop(
                { what: "Summary of care", text: `The summary that was received on ${dayOf(one)}`, shown: one },
                () => askApi("getEhrSummaryCcd", { Path }),
                (etag) => remove({ Path }, { etag }),
              );
            },
          },
        ]}
        empty="No summary of care was received."
        columns={[
          { head: "Date", show: dayOf },
          { head: "From", show: (one) => (one.EmailAttachNum ? "An e-mail" : "A file") },
        ]}
      />
    </>
  );
}
