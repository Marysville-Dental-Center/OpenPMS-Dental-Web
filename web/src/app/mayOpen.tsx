// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether a patient may be opened who comes by an address: a link, a bookmark, a reload, a task. The API decides it (`MayOpen` of searchPatients),
// by the clinics of the patient and of their appointments (FrmPatientSelect.PatSelected, FormOpenDental.IsPatInRestrictedClinic). For whom somebody
// has before them already, as a visit in the book or a member of the family, the Windows app doesn't ask, and neither does this one.
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ask as read } from "../api/client";
import { Button } from "../ui/Button";
import { Empty, Loading } from "../ui/States";
import styles from "./mayOpen.module.css";
import { NotRead } from "./NotRead";
import { useTell } from "./notice";
import { notOpen, usePatient, usePatients } from "./patient";
import { wordsFor } from "./problems";
import { useShownWhose } from "./whose";

interface Gate {
  is: "open" | "asking" | "refused" | "unread";
  error?: unknown;
  retry?: () => void;
  /** The page that the window began with names its patient itself, so it has to be there to be asked about. */
  isRecord: boolean;
}

/** `path`: of the page that shows now. */
export function useGate(path: string): Gate {
  const { isLetIn, letIn, select } = usePatient();
  const whose = useShownWhose();
  const [first] = useState(path);
  const number = /^\/patients\/(\d+)(?:\/|$)/.exec(path)?.[1];
  // 0 is nobody, whom an address that somebody types can name: then there is nobody to ask about, and the page says so.
  const ofPage = Number(number) || null;
  // A claim or an image names its patient only when it is there. It was opened by its address where the window began with it.
  const ofRecord = ofPage === null && path === first ? (whose?.PatNum ?? null) : null;
  const wanted = ofPage !== null && !isLetIn(ofPage) ? ofPage : ofRecord;
  const { rows, error, isSuccess, refetch } = usePatients(wanted === null ? [] : [wanted]);
  const row = rows?.find(({ PatNum }) => PatNum === wanted);
  // Who is no patient any more has a page that says so.
  const isKnown = wanted !== null && isSuccess;
  const isRefused = isKnown && row?.MayOpen === false;
  useEffect(() => {
    if (wanted === null || !isKnown) return;
    if (!isRefused) letIn(wanted);
    // The page of the record may have selected them.
    else if (ofPage === null) void select(null);
  }, [wanted, isKnown, isRefused, letIn, ofPage, select]);
  const isRecord = ofPage === null && path === first;
  if (isRefused) return { is: "refused", isRecord };
  if (wanted === null || isKnown) return { is: "open", isRecord };
  return error ? { is: "unread", error, retry: () => void refetch(), isRecord } : { is: "asking", isRecord };
}

/** Around the page. What is refused isn't there; a record's page stays, unseen, and is never begun anew. */
export function Gated({
  gate: { is, error, retry, isRecord },
  onSelectPatient,
  children,
}: {
  gate: Gate;
  onSelectPatient: () => void;
  children: ReactNode;
}) {
  const isOpen = is === "open";
  return (
    <>
      {is === "asking" && <Loading />}
      {is === "unread" && <NotRead error={error} onRetry={() => retry?.()} />}
      {is === "refused" && (
        <Empty title="This patient can't be opened">
          <p>{notOpen}</p>
          <Button kind="primary" onPress={onSelectPatient}>
            Select Patient
          </Button>
        </Empty>
      )}
      {/* Always the same place: else a page that stays from one address to the next would begin anew. */}
      <div hidden={!isOpen} className={isOpen ? styles.through : undefined}>
        {(isOpen || isRecord) && children}
      </div>
    </>
  );
}

/** `if (await mayOpen(PatNum)) …`: for what leads to a patient whom nobody has before them, as a task does. It says itself why not. */
export function useMayOpen(): (PatNum: number) => Promise<boolean> {
  const tell = useTell();
  return useCallback(
    async (PatNum) => {
      try {
        const Body = { PatNums: [PatNum], IncludeInactive: true, IncludeArchived: true, AllClinics: true };
        const { data } = await read("searchPatients", { Body });
        if (data.Items.find((one) => one.PatNum === PatNum)?.MayOpen !== false) return true;
      } catch (error) {
        tell({ kind: "danger", text: wordsFor(error) });
        return false;
      }
      tell({ kind: "warning", text: notOpen });
      return false;
    },
    [tell],
  );
}
