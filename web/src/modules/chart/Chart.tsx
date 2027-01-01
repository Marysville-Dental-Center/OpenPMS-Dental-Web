// SPDX-License-Identifier: AGPL-3.0-or-later
// The module Chart (docs/pages/chart.md): what is read for it, and what stands there when it can't be read. The page itself is in Page.tsx.
import { useMemo } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import { Empty, Failed, Loading } from "../../ui/States";
import { useKept } from "./kept";
import { useChartLists } from "./lists";
import { Everything, type Shared } from "./Page";
import { asksSuperFamily } from "./paper/body";
import { type Refusal, refusalOf, useChart } from "./reading";
import { partsAsked, showingOf } from "./showing";

/** For those who hear the page, while there is no more of it. */
const Name = () => <h1 className="only-read">Chart</h1>;

export function Chart({ number, isLarge }: { number: number | undefined; isLarge: boolean }) {
  const [kept, keep] = useKept();
  const { lists, error, refetch } = useChartLists();
  if (number === undefined)
    return (
      <>
        <Name />
        <Empty title="No patient is selected">
          <p>Choose one with Select Patient, above.</p>
        </Empty>
      </>
    );
  if (!lists) return error ? <Refused refusal={refusalOf(error)} onRetry={refetch} /> : <Reading />;
  return <OfPatient PatNum={number} isLarge={isLarge} lists={lists} kept={kept} keep={keep} />;
}

const Reading = () => (
  <>
    <Name />
    <Loading>Reading the Chart</Loading>
  </>
);

const Refused = ({ refusal, onRetry }: { refusal: Refusal; onRetry: () => void }) => (
  <>
    <Name />
    <Failed title={refusal.title} request={refusal.request} {...(!refusal.isFinal && { onRetry })}>
      <p>{refusal.text}</p>
    </Failed>
  </>
);

function OfPatient({ PatNum, ...shared }: { PatNum: number } & Shared) {
  const { lists, kept } = shared;
  const today = useToday();
  const { boxes, hasPlans } = useMemo(() => showingOf(lists, kept, today), [lists, kept, today]);
  const showsPlans = kept.showsPlans && hasPlans;
  const showsPictures = kept.pictures !== null;
  const parts = useMemo(() => partsAsked(lists, { showsPlans, showsPictures }), [lists, showsPlans, showsPictures]);
  const reading = useChart(PatNum, parts, { isAudit: boxes.audit, hasSuperFamily: asksSuperFamily(boxes, lists) });
  const refusal = reading.error ? refusalOf(reading.error) : null;
  if (refusal && (refusal.isFinal || !reading.chart)) return <Refused refusal={refusal} onRetry={reading.retry} />;
  if (!reading.chart) return <Reading />;
  return (
    <Everything
      {...shared}
      chart={reading.chart}
      reading={reading}
      showsPlans={showsPlans}
      trouble={
        refusal && (
          <Bar kind="danger" actions={<Button onPress={reading.retry}>Try again</Button>}>
            {refusal.title}. What you see may have changed since.
          </Bar>
        )
      }
    />
  );
}
