// SPDX-License-Identifier: AGPL-3.0-or-later
// The results of the chosen order, below the list; and those of 2011, which are only to read.
import { useApi } from "../../app/data";
import { useSidePanel } from "../../app/panel";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Loading, Nothing, Unread } from "../../ui/States";
import { ImagesPanel } from "./ImagesPanel";
import styles from "./Labs.module.css";
import { ResultTable } from "./ResultTable";
import { commentsIn, orderResults, type Panel, type PanelResult, panelResults, timeShown } from "./results";

/** `null`: the order waits for them. */
/** The images of an order, and whether one waits for some: that is a row of its own, with -1. */
export const imagesIn = (
  rows: readonly { DocNum?: number | null }[],
): [DocNums: readonly number[], isWaiting: boolean] => {
  const numbers = rows.map((one) => one.DocNum ?? 0);
  return [numbers.filter((number) => number > 0), numbers.includes(-1)];
};

export function useImages(EhrLabNum: number) {
  const answer = useApi(
    "listEhrLabImages",
    { Query: { EhrLabNum, Limit: 1000 } },
    { old: { types: ["ehrlab.*", "ehrlabimage.*"] } },
  );
  const [DocNums, isWaiting = false] = answer.data ? imagesIn(answer.data.data.Items) : [];
  return { answer, DocNums, isWaiting };
}

export function OrderCard({
  PatNum,
  EhrLabNum,
  title,
  onEdit,
}: {
  PatNum: number;
  EhrLabNum: number;
  title: string;
  onEdit: () => void;
}) {
  const { open, close } = useSidePanel();
  const answer = useApi("getEhrLabWhole", { Path: { EhrLabNum } }, { old: { types: ["ehrlab.*"], PatNum } });
  const images = useImages(EhrLabNum);
  const order = answer.data?.data;
  const first = order?.Results?.find((one) => one.PerformingOrganizationName);
  const place = [
    first?.PerformingOrganizationName,
    first?.PerformingOrganizationAddressCity,
    [first?.PerformingOrganizationAddressStateOrProvince, first?.PerformingOrganizationAddressZipOrPostalCode]
      .filter(Boolean)
      .join(" "),
  ].filter(Boolean);
  const about = [
    order?.ObservationDateTimeStart && `Collected ${timeShown(order.ObservationDateTimeStart)}`,
    order?.ResultDateTime && `reported ${timeShown(order.ResultDateTime)}`,
    place.join(", "),
  ].filter(Boolean);
  const notes = commentsIn(order?.Notes);
  const count = images.DocNums?.length ?? 0;
  const openImages = () =>
    void open(<ImagesPanel PatNum={PatNum} EhrLabNum={EhrLabNum} onClose={close} />, {
      name: `images of lab order ${EhrLabNum}`,
    });
  return (
    <Card
      title={title}
      icon="treatmentPlan"
      isFlush
      actions={
        order && (
          <>
            <Button onPress={openImages}>
              {images.isWaiting ? "Waiting for Images" : `Images ${count || ""}`.trim()}
            </Button>
            <Button onPress={onEdit}>Edit</Button>
          </>
        )
      }
    >
      {order ? (
        <>
          {about.length > 0 && <p className={styles.about}>{about.join(" · ")}</p>}
          {order.Results?.length ? (
            <ResultTable label={`Results of ${title}`} rows={orderResults(order.Results)} />
          ) : (
            <Nothing>No results have come in yet.</Nothing>
          )}
          {notes.length > 0 && (
            <div className={styles.notes}>
              <h3>Notes</h3>
              {notes.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </div>
          )}
        </>
      ) : answer.error ? (
        <Unread onRetry={() => void answer.refetch()}>The results couldn't be read.</Unread>
      ) : (
        <Loading>Reading the results</Loading>
      )}
    </Card>
  );
}

export function PanelCard({ panel, time, results }: { panel: Panel; time: string; results: readonly PanelResult[] }) {
  const title = panel.ServiceName || "Lab panel";
  const about = [time, panel.LabNameAddress, panel.SpecimenCondition && `Specimen: ${panel.SpecimenCondition}`];
  return (
    <Card title={title} icon="treatmentPlan" isFlush>
      <p className={styles.about}>{[...about.filter(Boolean), "Results of 2011, only to read"].join(" · ")}</p>
      {results.length > 0 ? (
        <ResultTable label={`Results of ${title}`} rows={panelResults(results)} />
      ) : (
        <Nothing>This panel has no results.</Nothing>
      )}
    </Card>
  );
}
