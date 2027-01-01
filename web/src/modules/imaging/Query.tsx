// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { Failed, Loading } from "../../ui/States";

/** Whether the server said no: then what was read before must not stay on the screen either. */
const isRefused = (error: unknown) => error instanceof ApiError && error.status < 500;

interface QueryProps<N extends keyof Operations> {
  name: N;
  inputs: Omit<Operations[N], "Answer">;
  /** Whose answer it is, so that other patients' changes don't make it read for nothing. */
  patNum?: number;
  /** With this read somebody opens the patient. */
  isOpening?: boolean;
  children: (answer: Operations[N]["Answer"]) => ReactNode;
}

/** Reads an operation and shows what it answers, or what is going on. */
export function Query<N extends keyof Operations>({ name, inputs, patNum, isOpening, children }: QueryProps<N>) {
  const answer = useApi(
    name,
    inputs,
    patNum === undefined ? {} : { shown: { PatNums: [patNum] }, ...(isOpening && { opens: patNum }) },
  );
  if (answer.data && !isRefused(answer.error)) return children(answer.data.data);
  if (!answer.isError) return <Loading />;
  if (answer.error instanceof ApiError && answer.error.code === "patient_archived")
    return (
      <Failed title="This patient is archived">
        <p>You need the permission "ArchivedPatientSelect" to see archived patients.</p>
      </Failed>
    );
  const trouble = troubleOf(answer.error);
  return (
    <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
      <p>{trouble.text}</p>
    </Failed>
  );
}
