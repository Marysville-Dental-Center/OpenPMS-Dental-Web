// SPDX-License-Identifier: AGPL-3.0-or-later
// In the place of what couldn't be read, on every page alike: a missing permission is named, and trying again is offered only where it can help.
import { ApiError } from "../api/client";
import { PartMissing } from "../api/tables";
import { Failed, Locked } from "../ui/States";
import { troubleOf } from "./problems";
import { LoadAnew } from "./Wrong";

/** Whether the same question can have another answer in a moment. */
export const mayRetry = (error: unknown): boolean =>
  !(error instanceof ApiError && (error.status === 403 || error.status === 404));

/** `<NotRead error={answer.error} onRetry={() => void answer.refetch()} />` */
export function NotRead({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, text, request } = troubleOf(error);
  if (error instanceof ApiError && error.status === 403) return <Locked why={text || title} />;
  return (
    <Failed title={title} request={request} {...(mayRetry(error) && { onRetry })}>
      <p>{text}</p>
      {error instanceof PartMissing && <LoadAnew />}
    </Failed>
  );
}
