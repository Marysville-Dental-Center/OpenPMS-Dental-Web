// SPDX-License-Identifier: AGPL-3.0-or-later
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";

/** The mount over whose slot an image lies, as what shows on the image is drawn on it. Whoever shows such an image reads it. */
export function useMountOf({ Document, Place }: Pick<Schemas["DocumentView"], "Document" | "Place">) {
  const isIn = Place ? Place.ItemOrder > 0 : false;
  const read = useApi(
    "getMountView",
    { Path: { MountNum: Place?.MountNum ?? 0 } },
    { shown: { PatNums: [Document.PatNum ?? 0] }, isOn: isIn },
  );
  // After a no, what was read before doesn't count either.
  const isRefused = read.error instanceof ApiError && read.error.status < 500;
  const mount = isIn && !isRefused ? read.data?.data : undefined;
  return {
    mount,
    isMissing: isIn && !mount,
    error: read.isError ? read.error : null,
    again: () => void read.refetch(),
  };
}
export type MountOf = ReturnType<typeof useMountOf>;

/** Below an image without what is drawn on its mount: nobody is to think that there is nothing. */
export function MountWords({ isMissing, error, again }: MountOf) {
  if (!isMissing) return null;
  if (!error)
    return (
      <Bar kind="info" isFlat>
        Reading what is drawn on its mount
      </Bar>
    );
  return (
    <Bar kind="warning" isFlat actions={<Button onPress={again}>Try again</Button>}>
      What is drawn on its mount couldn't be read, so it doesn't show here. {troubleOf(error).title}
    </Bar>
  );
}
