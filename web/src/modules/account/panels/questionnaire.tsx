// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's old questionnaire, as the account and the Chart list it.
import type { PanelProps } from "../../../app/panels";
import { Questionnaire } from "../questionnaire/Questionnaire";

declare module "../../../app/panels" {
  interface PanelInputs {
    questionnaire: { FormPatNum: number };
  }
}

export default function QuestionnairePanel({ inputs, onClose }: PanelProps<"questionnaire">) {
  return <Questionnaire FormPatNum={inputs.FormPatNum} onClose={onClose} />;
}
