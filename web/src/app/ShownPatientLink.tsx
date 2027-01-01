// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ComponentProps } from "react";
import { Link } from "./Link";
import { usePatient } from "./patient";

/**
 * To a page of somebody who stands on the page already, as a member of the family: nobody is asked whether they may be opened, as in the
 * Windows app. In a tab of its own it is an address like any other, and is asked about there.
 */
export function ShownPatientLink({ PatNum, ...rest }: ComponentProps<typeof Link> & { PatNum: number }) {
  const { letIn } = usePatient();
  return <Link {...rest} onClick={() => letIn(PatNum)} />;
}
