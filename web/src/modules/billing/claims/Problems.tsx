// SPDX-License-Identifier: AGPL-3.0-or-later
// "Problems found before sending", beside the list: what each claim lacks and how to correct it. What is good can go at once.
import { useMemo, useState } from "react";
import { Link } from "../../../app/Link";
import { useSidePanel } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { shortDate } from "../../../ui/dates";
import { Status } from "../../../ui/Mark";
import { Panel } from "../../../ui/Panel";
import styles from "../Billing.module.css";
import { wordsFor } from "../parts";
import { afterRecheck, problemsOf, type Shown, sendButtons, sortChecked, sortedText } from "./send";
import type { Validated } from "./useChecks";
import { type Checks, type Claim, checkOf } from "./waiting";

const problemsIn = (claim: Claim, checks: Checks): Shown[] => {
  const check = checkOf(claim, checks);
  return check ? problemsOf(check).map((one) => ({ ...one, isResolved: false })) : [];
};

export function Problems({
  claims: first,
  checks: known,
  reread,
  validate,
  onSend,
}: {
  claims: readonly Claim[];
  checks: Checks;
  /** The claim as it is now; nothing when it no longer waits. */
  reread: (ClaimNum: number) => Promise<Claim | undefined>;
  validate: (claims: readonly Claim[]) => Promise<Validated>;
  onSend: (claims: readonly Claim[]) => void;
}) {
  const { close } = useSidePanel();
  const [claims, setClaims] = useState(first);
  const [checks, setChecks] = useState(known);
  const [found, setFound] = useState<ReadonlyMap<number, readonly Shown[]>>(
    () => new Map(first.map((claim) => [claim.ClaimNum, problemsIn(claim, known)])),
  );
  const [busy, setBusy] = useState<number | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const sorted = useMemo(() => sortChecked(claims, checks), [claims, checks]);
  const { all, good } = sendButtons(sorted);

  const again = async (claim: Claim) => {
    setBusy(claim.ClaimNum);
    setWrong(null);
    const now = await reread(claim.ClaimNum);
    if (!now) {
      setClaims((before) => before.filter(({ ClaimNum }) => ClaimNum !== claim.ClaimNum));
      setBusy(null);
      return;
    }
    const answer = await validate([now]);
    setBusy(null);
    if (!answer.ok) {
      setWrong(wordsFor(answer.error));
      return;
    }
    setClaims((before) => before.map((one) => (one.ClaimNum === now.ClaimNum ? now : one)));
    setChecks(answer.checks);
    const problems = problemsIn(now, answer.checks);
    setFound((before) => new Map(before).set(now.ClaimNum, afterRecheck(before.get(now.ClaimNum) ?? [], problems)));
  };
  const send = (chosen: readonly Claim[]) => {
    close();
    onSend(chosen);
  };
  const shown = claims.filter(({ ClaimNum }) => (found.get(ClaimNum)?.length ?? 0) > 0);
  return (
    <Panel
      title="Problems found before sending"
      about={sortedText(sorted)}
      onClose={close}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
      buttons={
        <>
          {all && (
            <Button kind="primary" onPress={() => send(all.claims)}>
              {all.label}
            </Button>
          )}
          {good && <Button onPress={() => send(good.claims)}>{good.label}</Button>}
        </>
      }
    >
      <div className={styles.stack}>
        {shown.map((claim) => (
          <Card
            key={claim.ClaimNum}
            level={3}
            title={[claim.PatName, shortDate(claim.DateService)].filter(Boolean).join(", ")}
          >
            <ul className={styles.lines}>
              {found.get(claim.ClaimNum)?.map((one) => (
                <li key={`${one.severity} ${one.text} ${one.place ?? ""}`}>
                  <Finding of={one} />
                </li>
              ))}
            </ul>
            <div className={styles.row}>
              <Link to={`/claims/${claim.ClaimNum}`}>Edit Claim</Link>
              <Button busy={busy === claim.ClaimNum} onPress={() => void again(claim)}>
                Re-validate
              </Button>
            </div>
          </Card>
        ))}
        <p className={styles.quiet}>
          A claim with an error stays in the list. A claim that has only a warning can be sent anyway.
        </p>
      </div>
    </Panel>
  );
}

const Finding = ({ of: { severity, text, place, howToFix, isResolved } }: { of: Shown }) => (
  <div className={styles.lines}>
    <Status kind={isResolved ? "good" : severity === "Error" ? "danger" : "attention"}>
      {isResolved ? "Resolved" : severity}
    </Status>
    <p className={isResolved ? styles.resolved : undefined}>
      <strong>{text}</strong>
    </p>
    {place && <p className={styles.quiet}>{`Where: ${place}`}</p>}
    {howToFix && !isResolved && (
      <p>
        <strong>How to fix:</strong> {howToFix}
      </p>
    )}
  </div>
);
