// SPDX-License-Identifier: AGPL-3.0-or-later
// One report: its period and choices on top, its tables below, print and export. Every report looks like this. docs/pages/report.md.
import type { ReactNode } from "react";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { troubleOf } from "../../../app/problems";
import { PageHead } from "../../../ui/Card";
import { Empty, Failed, Loading } from "../../../ui/States";
import type { Definition } from "../choices";
import { useNames } from "../names";
import { openings } from "../opens";
import { ReportView } from "../ReportView";
import styles from "./report.module.css";

export default function Report({ page = "" }: PageProps) {
  const opening = openings[page];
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
