// SPDX-License-Identifier: AGPL-3.0-or-later
// What the panels of this page share: how they show that something is read, refused or gone, and why a save didn't work.
import type { ReactNode } from "react";
import { ApiError } from "../../api/client";
import { Bar } from "../../ui/Bar";
import { Failed, Loading } from "../../ui/States";
import { refusalOf } from "./reading";
import type { NotDone } from "./sending";

/** What a panel has read: that, or why there is nothing, or that it is gone meanwhile while one still sees what it was. */
export function Read<T>({
  data,
  error,
  retry,
  gone,
  children,
}: {
  data: T | undefined;
  error: unknown;
  retry: () => void;
  /** Said when the record isn't there any more. */
  gone: string;
  children: (data: T) => ReactNode;
}) {
  const isGone = error instanceof ApiError && error.status === 404;
  const refusal = error && !isGone ? refusalOf(error) : null;
  if (isGone && data === undefined) return <Bar kind="warning">{gone}</Bar>;
  if (refusal && (refusal.isFinal || data === undefined))
    return (
      <Failed title={refusal.title} request={refusal.request} onRetry={retry}>
        <p>{refusal.text}</p>
      </Failed>
    );
  if (data === undefined) return <Loading />;
  return (
    <>
      {isGone && <Bar kind="warning">{gone}</Bar>}
      {children(data)}
    </>
  );
}

/** Why it wasn't saved, or that nobody knows. */
export const Trouble = ({ of }: { of: NotDone | null }) =>
  of && of.is !== "cancelled" ? <Bar kind="danger">{[of.title, of.text].filter(Boolean).join(". ")}</Bar> : null;

export const gone = "This treatment plan was deleted by someone else.";
