// SPDX-License-Identifier: AGPL-3.0-or-later
// One report: its period and choices on top, its tables below, print and export. Every report looks like this. docs/pages/report.md.
import type { ComponentType, ReactNode } from "react";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { troubleOf } from "../../../app/problems";
import { PageHead } from "../../../ui/Card";
import { Empty, Failed, Loading } from "../../../ui/States";
import { EligibilityFile, EncounterFile } from "../ArizonaFiles";
import type { Definition } from "../choices";
import { ErasReport } from "../ErasReport";
import { type Names, useNames } from "../names";
import { openings } from "../opens";
import { ReferredReport } from "../ReferredReport";
import { ReportView } from "../ReportView";
import { SupplyReport } from "../SupplyReport";
import styles from "./report.module.css";

/** These aren't run, but read by an operation of their own. */
const lists: Readonly<Record<string, { title: string; List: ComponentType<{ names: Names }> }>> = {
  "eras-automatically-processed": { title: "ERAs Automatically Processed", List: ErasReport },
  "supply-usage": { title: "Supply Usage", List: SupplyReport },
  "eligibility-file": { title: "Eligibility File", List: EligibilityFile },
  "encounter-file": { title: "Encounter File", List: EncounterFile },
  "referred-procedure-tracking": { title: "Referred Procedure Tracking", List: ReferredReport },
};

export default function Report({ page = "" }: PageProps) {
  const opening = openings[page];
  const list = lists[page];
  if (list) return <Listed key={page} {...list} />;
  if (!opening)
    return (
      <div className={styles.page}>
        <PageHead title="Reports" />
        <Empty title="This report isn't here yet">
          <p>In the Windows app it is in Reports &gt; Standard.</p>
          <p>
            <Link to="/reports">All reports</Link>
          </p>
        </Empty>
      </div>
    );
  return <Known key={page} slug={page} />;
}

function Listed({ title, List }: { title: string; List: ComponentType<{ names: Names }> }) {
  const { names, error, refetch } = useNames();
  if (names) return <List names={names} />;
  const trouble = error ? troubleOf(error) : undefined;
  return (
    <div className={styles.page}>
      <PageHead title={title} />
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Loading the report</Loading>
      )}
    </div>
  );
}

function Known({ slug }: { slug: string }) {
  const opening = openings[slug];
  const definitions = useApi("listReportDefinitions", {});
  const { names, error, refetch } = useNames();
  const definition: Definition | undefined = definitions.data?.data.Items.find(
    ({ Report }) => Report === opening?.report,
  );
  const wrong = error ?? definitions.error;
  if (!opening) return null;
  const framed = (content: ReactNode) => (
    <div className={styles.page}>
      <PageHead title={opening.title} />
      {content}
    </div>
  );
  if (wrong && !(names && definitions.data)) {
    const { title, text, request } = troubleOf(wrong);
    return framed(
      <Failed
        title={title}
        request={request}
        onRetry={() => {
          refetch();
          if (definitions.error) void definitions.refetch();
        }}
      >
        <p>{text}</p>
      </Failed>,
    );
  }
  if (!names || !definitions.data) return framed(<Loading>Loading the report</Loading>);
  if (!definition)
    return framed(
      <Empty title="The server doesn't have this report yet">
        <p>Use Reports &gt; Standard in the Windows app.</p>
      </Empty>,
    );
  return <ReportView opening={opening} definition={definition} names={names} />;
}
