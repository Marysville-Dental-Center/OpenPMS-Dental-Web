// SPDX-License-Identifier: AGPL-3.0-or-later
import { PartMissing } from "../api/tables";
import { Button } from "../ui/Button";
import { Failed } from "../ui/States";
import { useMayLeave } from "./panel";
import { partMissing, troubleOf } from "./problems";

export function LoadAnew() {
  const mayLeave = useMayLeave();
  return <Button onPress={() => void mayLeave().then((may) => may && location.reload())}>Load the page anew</Button>;
}

/** In place of a page or panel that couldn't be drawn. The rest still works. */
export function Wrong({ error, reset }: { error: unknown; reset: () => void }) {
  if (error instanceof PartMissing)
    return (
      <Failed title="This part could not be loaded" onRetry={reset}>
        <p>{partMissing}</p>
        <LoadAnew />
      </Failed>
    );
  const trouble = troubleOf(error);
  return (
    <Failed
      title={error instanceof TypeError || !(error instanceof Error) ? "This page has a fault" : trouble.title}
      request={trouble.request}
      onRetry={reset}
    >
      <p>
        The rest still works. If it happens again, use the Windows app for this and tell whoever looks after Open PMS.
      </p>
    </Failed>
  );
}
