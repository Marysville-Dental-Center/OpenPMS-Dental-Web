// SPDX-License-Identifier: AGPL-3.0-or-later
// The payor types of a patient as a panel, for a page that shows the newest one. It is opened beside that page:
//
//     open((done) => <Inside id="payor-types" PatNum={912} onClose={done} />, { name: "payor types of 912", comesBack: true })
import { FamilyPanel, type OfPatient } from "../insurance/FamilyPanel";
import { PayorTypesPanel } from "../PayorTypes";

declare module "../../../app/Inside" {
  interface InsideInputs {
    "payor-types": OfPatient;
  }
}

export default function PayorTypes({ PatNum, onClose }: OfPatient) {
  return (
    <FamilyPanel PatNum={PatNum} title="Payor types" onClose={onClose}>
      {({ lists, onScreen }) => <PayorTypesPanel {...{ PatNum, lists, onScreen, onClose }} />}
    </FamilyPanel>
  );
}
