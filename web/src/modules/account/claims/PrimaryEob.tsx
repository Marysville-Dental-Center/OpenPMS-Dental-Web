// SPDX-License-Identifier: AGPL-3.0-or-later
// Primary EOB, in Claim Attachments: what the first insurance sent with its check goes along to the second one.
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useFile } from "../../../app/files";
import { Button } from "../../../ui/Button";
import { Section } from "../../../ui/Panel";
import { Failed, Loading, Nothing } from "../../../ui/States";
import styles from "./Claim.module.css";
import type { Data } from "./claim-rows";
import { wordsOf } from "./FinalizePayment";
import { claimsBeside, type PrimaryPayment, primaryPayments } from "./primary-eob";
import { ShownFile } from "./ShownFile";

async function read(data: Data): Promise<readonly PrimaryPayment[]> {
  const beside = claimsBeside(data);
  if (beside.length === 0) return [];
  const claims = await askApi("listClaims", { Query: { ClaimNums: beside, ClaimType: "P", Limit: 1000 } });
  const ClaimNums = claims.data.Items.flatMap(({ ClaimNum }) => ClaimNum ?? []);
  if (ClaimNums.length === 0) return [];
  // Also what was paid as a total, whose rows have no procedure.
  const rows = await askApi("listClaimProcs", { Query: { ClaimNums, Limit: 1000 } });
  const numbers = [...new Set(rows.data.Items.flatMap((one) => one.ClaimPaymentNum || []))];
  if (numbers.length === 0) return [];
  const payments = await askApi("listClaimPayments", { Query: { ClaimPaymentNums: numbers, Limit: 1000 } });
  const each = await Promise.all(
    numbers.map(async (ClaimPaymentNum) => {
      const scans = (await askApi("listEobAttaches", { Query: { ClaimPaymentNum, Limit: 1000 } })).data.Items;
      if (scans.length === 0) return { scans, paid: [] };
      const all = (await askApi("listClaimProcs", { Query: { ClaimPaymentNum, Limit: 1000 } })).data.Items;
      return { scans, paid: all.flatMap(({ PatNum }) => PatNum ?? []) };
    }),
  );
  return primaryPayments(
    payments.data.Items,
    each.flatMap(({ scans }) => scans),
    new Map(numbers.map((number, at) => [number, each[at]?.paid ?? []])),
    data.PatNum,
  );
}

export function PrimaryEob({
  data,
  onFile,
  onCancel,
}: {
  data: Data;
  onFile: (file: File) => void;
  onCancel: () => void;
}) {
  const {
    data: payments,
    error,
    refetch,
  } = useQuery({
    queryKey: ["primary-eob", data.ClaimNum],
    queryFn: () => read(data),
    gcTime: 0,
  });
  const [shown, setShown] = useState<number | null>(null);
  return (
    <Section title="Primary EOB" actions={<Button onPress={onCancel}>Back to the attachments</Button>}>
      {error ? (
        <Failed title="The primary's EOB can't be looked for now." onRetry={() => void refetch()}>
          <p>{wordsOf(error)}</p>
        </Failed>
      ) : !payments ? (
        <Loading />
      ) : payments.length === 0 ? (
        <Nothing>
          The primary claim has no insurance payment with an EOB scanned. Scan it at the payment, in Batch Insurance.
        </Nothing>
      ) : (
        payments.map((one) => (
          <Section key={one.ClaimPaymentNum} title={one.title} level={4}>
            {one.others > 0 && (
              <p className={styles.quiet}>
                {`It also pays ${one.others} other ${one.others === 1 ? "patient" : "patients"}: attach only pages of this patient.`}
              </p>
            )}
            <ul className={styles.files}>
              {one.scans.map((scan, at) => (
                <li key={scan.EobAttachNum}>
                  <Button
                    aria={{ "aria-expanded": shown === scan.EobAttachNum }}
                    onPress={() => setShown(shown === scan.EobAttachNum ? null : scan.EobAttachNum)}
                  >
                    {`Scan ${at + 1} of ${one.scans.length}`}
                  </Button>
                  {shown === scan.EobAttachNum && (
                    <Scan
                      {...scan}
                      mayShowOthers={one.others > 0}
                      onAttach={(file) => onFile(new File([file], scan.name, { type: file.type }))}
                    />
                  )}
                </li>
              ))}
            </ul>
          </Section>
        ))
      )}
    </Section>
  );
}

/** One looks at it before it is attached. */
function Scan({
  EobAttachNum,
  name,
  isPdf,
  mayShowOthers,
  onAttach,
}: PrimaryPayment["scans"][number] & { mayShowOthers: boolean; onAttach: (file: Blob) => void }) {
  const { file, error, retry } = useFile("getEobFile", { Path: { EobAttachNum } });
  if (error)
    return (
      <Failed title="The scan can't be shown now." onRetry={retry}>
        <p>{wordsOf(error)}</p>
      </Failed>
    );
  if (!file) return <Loading />;
  const off =
    isPdf && mayShowOthers
      ? {
          why: "This PDF can have pages of other patients. Scan this patient's page by itself, or cut it out and paste it.",
        }
      : {};
  return (
    <div className={styles.panel}>
      <div className={styles.buttons}>
        <Button kind="primary" onPress={() => onAttach(file)} {...off}>
          Attach this scan
        </Button>
      </div>
      <ShownFile file={file} name={name} />
    </div>
  );
}
