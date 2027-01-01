// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet, or with `Is=eForm` in the address an eForm.
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { OpenEForm } from "../eform/OpenEForm";
import { patientIn, wantedIn } from "../fill/address";
import { FillForm } from "../fill/FillForm";

export default function FormFill(props: PageProps) {
  const [address] = useAddress();
  const wanted = wantedIn(props.number, address);
  const PatNum = patientIn(address);
  if (wanted?.is === "eForm") {
    const { EFormNum } = wanted;
    return <OpenEForm key={`${EFormNum} ${PatNum}`} wanted={{ EFormNum, PatNum }} />;
  }
  if (wanted?.is === "new eForm" && PatNum) {
    const { EFormDefNum } = wanted;
    return <OpenEForm key={`new ${EFormDefNum} ${PatNum}`} wanted={{ EFormDefNum, PatNum }} />;
  }
  return <FillForm {...props} />;
}
