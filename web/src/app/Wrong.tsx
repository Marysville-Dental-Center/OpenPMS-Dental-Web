// SPDX-License-Identifier: AGPL-3.0-or-later
import { Button } from "../ui/Button";
import { Failed } from "../ui/States";
import { PartMissing } from "./built";
import { useSidePanel } from "./panel";
import { troubleOf } from "./problems";

/** In place of a page or panel that couldn't be drawn. The rest still works. */
export function Wrong({ error, reset }: { error: unknown; reset: () => void }) {
  const { mayLeave } = useSidePanel();
  if (error instanceof PartMissing)
    return (
      <Failed title="This part could not be loaded" onRetry={reset}>
        <p>The server may be away, or Open PMS has a new version. If trying again doesn't help, load the page anew.</p>
        <Button onPress={() => void mayLeave().then((may) => may && location.reload())}>Load the page anew</Button>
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
