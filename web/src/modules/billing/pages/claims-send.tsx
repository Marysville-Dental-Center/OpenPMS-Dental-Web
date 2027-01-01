// SPDX-License-Identifier: AGPL-3.0-or-later
// Send Claims: what waits, what each claim lacks, and what was sent (docs/pages/claims-send.md).
import type { ReactNode } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { PageHead } from "../../../ui/Card";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { Sent } from "../claims/Sent";
import { ToSend } from "../claims/ToSend";
import { useWords, type Words } from "../lists";
import { Needs, Trouble } from "../parts";

export default function ClaimsSend() {
  const { missing } = useRights();
  const { needs } = missing("ClaimSend");
  const { words, error, refetch } = useWords();
  if (needs) return <Needs title="Send Claims" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words) return <Loading />;
  return <Views words={words} />;
}

function Views({ words }: { words: Words }) {
  const [{ view }, setAddress] = useAddress();
  const answer = useApi("getClaimsToSend", {});
  const claims = answer.data?.data.Items;
  const isHistory = view === "history";
  const isCanada = words.pref("LanguageAndRegion").endsWith("-CA");
  const head = (actions: ReactNode) => (
    <PageHead title="Send Claims" actions={actions}>
      <Segments
        label="View"
        value={isHistory ? "history" : "waiting"}
        segments={[
          { value: "waiting", text: claims ? `Waiting to Send ${claims.length}` : "Waiting to Send" },
          { value: "history", text: "History" },
        ]}
        onChange={(next) => setAddress({ view: next === "history" ? next : undefined })}
      />
    </PageHead>
  );
  const toSend = claims && (
    <ToSend
      claims={claims}
      words={words}
      isCanada={isCanada}
      head={head}
      reread={async () => (await answer.refetch()).data?.data.Items}
    />
  );
  return (
    <div className={styles.page}>
      {isHistory ? (
        <Sent words={words} isCanada={isCanada} head={head} />
      ) : (
        toSend || (
          <>
            {head(null)}
            {answer.error ? (
              <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
            ) : (
              <Loading>Loading the claims</Loading>
            )}
          </>
        )
      )}
    </div>
  );
}
