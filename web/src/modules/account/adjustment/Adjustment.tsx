// SPDX-License-Identifier: AGPL-3.0-or-later
// One adjustment beside whatever page one is on (docs/pages/adjustment.md): a new one for a patient, or one that is stored.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading, Locked } from "../../../ui/States";
import { useAccountLists } from "../lists";
import { AdjustmentForm } from "./AdjustmentForm";
import { type Given, title } from "./rules";

/** The lists that only the form needs, beside those of the account. */
export const useNeeded = () => {
  const own = useAccountLists();
  const more = useLists(
    "Prefs",
    "Defs",
    "Providers",
    "Clinics",
    "ProcedureCodes",
    "Programs",
    "ProgramProperties",
    "GroupPermissions",
    "ProviderClinicLinks",
    "UserClinics",
    "Userods",
  );
  return {
    lists: own.lists,
    rows: more.lists,
    error: own.error ?? more.error,
    refetch: () => {
      own.refetch();
      more.refetch();
    },
  };
};

export function NewAdjustment({ given, onClose }: { given: Given; onClose: () => void }) {
  const { PatNum, ProcNum } = given;
  const { missingAny, isKnown } = useRights();
  const needed = useNeeded();
  const blocked = missingAny(["AdjustmentCreate", "AdjustmentEditZero"]);
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const answer = useApi(
    "getNewAdjustmentEdit",
    { Query: { PatNum, ...(ProcNum && { ProcNum }) } },
    { isOn: isKnown && !isBlocked },
  );
  if (isBlocked)
    return (
      <Panel title={title} onClose={onClose}>
        <Locked {...blocked} />
      </Panel>
    );
  if (!needed.lists || !needed.rows || !answer.data)
    return (
      <Waiting
        of={answer}
        needed={needed}
        gone="The patient or the procedure does not exist any more."
        onClose={onClose}
      />
    );
  return (
    <AdjustmentForm window={answer.data.data} given={given} lists={needed.lists} rows={needed.rows} onClose={onClose} />
  );
}

export function StoredAdjustment({ AdjNum, onClose }: { AdjNum: number; onClose: () => void }) {
  const { isKnown } = useRights();
  const needed = useNeeded();
  const answer = useApi("getAdjustmentEdit", { Path: { AdjNum } });
  // Anew with what somebody else has saved, when one asks for it or has typed nothing yet.
  const [count, setCount] = useState(0);
  const isGone = answer.error instanceof ApiError && answer.error.status === 404;
  if (isGone || !needed.lists || !needed.rows || !answer.data || !isKnown)
    return <Waiting of={answer} needed={needed} gone="The adjustment does not exist any more." onClose={onClose} />;
  return (
    <AdjustmentForm
      key={count}
      window={answer.data.data}
      lists={needed.lists}
      rows={needed.rows}
      onAnew={async () => {
        await answer.refetch();
        setCount((before) => before + 1);
      }}
      onClose={onClose}
    />
  );
}

function Waiting({
  of,
  needed,
  gone,
  onClose,
}: {
  of: { error: unknown; refetch: () => unknown };
  needed: { error: unknown; refetch: () => void };
  gone: string;
  onClose: () => void;
}) {
  const error = of.error ?? needed.error;
  const isGone = of.error instanceof ApiError && of.error.status === 404 && of.error.code !== "operation_not_allowed";
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title={title} onClose={onClose}>
      {isGone ? (
        <p>{gone}</p>
      ) : trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            needed.refetch();
            if (of.error) void of.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
