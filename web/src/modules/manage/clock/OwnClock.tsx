// SPDX-License-Identifier: AGPL-3.0-or-later
// One's own clock, by the employee that belongs to the user.
import { Link } from "../../../app/Link";
import { troubleOf } from "../../../app/problems";
import { Empty, Failed, Loading } from "../../../ui/States";
import { Clock } from "./Clock";
import { employeeName, placesOf, scheduleOf, useClockPractice } from "./who";

export function OwnClock() {
  const { practice, error, retry } = useClockPractice();
  if (!practice) {
    if (!error) return <Loading />;
    const { title, text, request } = troubleOf(error);
    return (
      <Failed title={title} request={request} onRetry={retry}>
        <p>{text}</p>
      </Failed>
    );
  }
  const { lists, me } = practice;
  const employee = lists.Employees.find((one) => one.EmployeeNum === me.User?.EmployeeNum);
  if (!employee)
    return (
      <Empty title="No employee belongs to your user">
        <p>
          Whoever looks after the users can link one. In <Link to="/manage">Manage</Link> you find the time clock of all
          employees.
        </p>
      </Empty>
    );
  return (
    <Clock
      EmployeeNum={employee.EmployeeNum}
      name={employeeName(employee)}
      Prefs={lists.Prefs}
      isOwn
      clinics={placesOf(me.Clinics, lists.Clinics)}
      clinic={me.Clinics.DefaultClinicNum ?? undefined}
      schedule={scheduleOf([employee.EmployeeNum], lists.Userods)}
    />
  );
}
