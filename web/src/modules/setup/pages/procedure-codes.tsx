// SPDX-License-Identifier: AGPL-3.0-or-later
import { ProcedureCodes } from "../procedure-codes/ProcedureCodes";
import { SetupFrame } from "../SetupFrame";

export default function ProcedureCodesPage() {
  return (
    <SetupFrame>
      <ProcedureCodes />
    </SetupFrame>
  );
}
