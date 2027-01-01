// SPDX-License-Identifier: AGPL-3.0-or-later
// One call: the practice's phone system rings one's own phone, where the practice has the link for it; otherwise the number stands here, large, to dial on
// the desk phone. The voice is never the page's.
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { Bar } from "../ui/Bar";
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";
import { Loading } from "../ui/States";
import styles from "./CallPanel.module.css";
import type { CallProps } from "./call";
import { useLists } from "./lists";
import { useSidePanel } from "./panel";
import { troubleOf } from "./problems";
import { mayBeDone, useSave } from "./saving";

const program = "DentalTekSmartOfficePhone";
/** Refusals that say: this link can't be used from here. Then one dials by hand. */
const byHand = new Set([
  "dialed_by_windows_user",
  "dialed_with_local_token",
  "link_off",
  "not_configured",
  "no_phone_calls",
]);

type State =
  | { is: "asking" }
  | { is: "Placed" | "Refused" | "Unknown" }
  | { is: "byHand"; why?: string }
  | { is: "failed"; why: string };

export default function CallPanel({ number, extension, who }: CallProps) {
  const { close } = useSidePanel();
  const { lists, error } = useLists("Programs");
  const { save, isSaving } = useSave("callPhoneNumber", { hasOwnRule: true });
  const link = lists?.Programs.find((one) => one.ProgName === program && one.Enabled)?.ProgramNum;
  const [state, setState] = useState<State>({ is: "asking" });
  const ring = async (ProgramNum: number) => {
    setState({ is: "asking" });
    // Only the number: its extension would be dialed along with it.
    const saved = await save({ Path: { ProgramNum }, Body: { PhoneNumber: number } });
    if (saved.ok) return setState({ is: saved.data.Result });
    if (saved.error instanceof ApiError && byHand.has(saved.error.code)) return setState({ is: "byHand" });
    // A phone may be ringing already.
    setState(mayBeDone(saved.error) ? { is: "Unknown" } : { is: "failed", why: troubleOf(saved.error).title });
  };
  const hasBegun = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as soon as it is known whether there is a link
  useEffect(() => {
    if (hasBegun.current || (!lists && !error)) return;
    hasBegun.current = true;
    if (link === undefined) setState({ is: "byHand" });
    else void ring(link);
  }, [lists, error]);
  const isByHand = state.is === "byHand" || state.is === "Refused" || state.is === "failed";
  return (
    <Panel
      title="Call"
      about={who}
      buttons={
        link !== undefined &&
        state.is !== "asking" &&
        state.is !== "byHand" && (
          <Button icon="call" busy={isSaving} onPress={() => void ring(link)}>
            Call again
          </Button>
        )
      }
      onClose={close}
    >
      <div role="status">
        {state.is === "asking" && <Loading>Asking the phone system</Loading>}
        {state.is === "Placed" && <Bar kind="done">Your phone rings now. Lift it, and it connects you.</Bar>}
        {state.is === "Refused" && <Bar kind="warning">The phone system didn't take the call. Nobody was called.</Bar>}
        {state.is === "Unknown" && (
          <Bar kind="warning">Nobody knows whether a phone rings. Look at yours before you call again.</Bar>
        )}
        {state.is === "failed" && <Bar kind="danger">{state.why}</Bar>}
      </div>
      {isByHand && <p>Dial on your phone:</p>}
      <p className={styles.number}>{number}</p>
      {extension && <p>{`Extension ${extension}`}</p>}
    </Panel>
  );
}
