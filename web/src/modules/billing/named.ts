// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schemas } from "../../api/types";
import { named } from "../../app/recordNames";

/** The detail of a refusal, its records by their names. */
export const namedOfProblem = ({ detail, references }: Schemas["Problem"]): string =>
  named(
    detail ?? "",
    references?.map(({ kind, num, text, name }) => ({
      Kind: kind,
      Num: num,
      Text: text,
      ...(name !== undefined && { Name: name }),
    })),
  );
