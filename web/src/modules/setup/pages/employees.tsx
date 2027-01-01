// SPDX-License-Identifier: AGPL-3.0-or-later
import { Employees } from "../lists/Employees";
import { SetupFrame } from "../SetupFrame";

export default function EmployeesPage() {
  return (
    <SetupFrame>
      <Employees />
    </SetupFrame>
  );
}
