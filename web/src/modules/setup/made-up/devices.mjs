// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up tablets, PINs and sessions, and the computers of the Windows app.

const day = (time) => `2027-01-12T${time}:00-08:00`;

export function makeDevices({ lists, check, touch }) {
  const device = (DeviceNum, Name, Roles, State, more = {}) => ({
    DeviceNum,
    Name,
    ClinicNum: null,
    Roles,
    State,
    LockedUntil: null,
    DateTimeEnrolled: "2026-03-02T10:00:00-08:00",
    DateTimeLastSeen: day("09:11"),
    ...more,
  });
  const devices = [
    device(11, "Waiting room", ["CheckIn"], "Active"),
    device(12, "Room 2", ["StaffSessions"], "Locked", { LockedUntil: day("12:20") }),
    device(13, "Old tablet", ["CheckIn"], "Revoked"),
  ];
  const at = (number) => devices.find(({ DeviceNum }) => DeviceNum === number);
  const change = (number, more) => {
    Object.assign(at(number), more);
    touch(`frontdesk ${number}`);
    return { ...at(number) };
  };
  let pins = [{ PinNum: 21, Kind: "Staff", UserNum: 1, Name: "Fran Dummy", IsActive: true, DateTimeSet: day("08:00") }];
  let sessions = [
    { SessionNum: 31, Kind: "Staff", UserNum: 1, SessionName: "FRONT-1", DateTimeStart: day("08:00"), IsCurrent: true },
    { SessionNum: 32, Kind: "Staff", UserNum: 1, SessionName: "OP-1", DateTimeStart: day("08:10"), IsCurrent: false },
  ].map((one) => ({ ClientNum: 1, ExpiresAt: day("20:00"), State: "Active", ...one }));
  return {
    "GET /api/v1/frontdesk/devices": () => ({ Items: devices.map((one) => ({ ...one })), Next: null }),
    "GET /api/v1/frontdesk/devices/{}": (_user, _given, number) => ({ ...at(number) }),
    "PUT /api/v1/frontdesk/devices/{}": (_user, given, number, ifMatch) => {
      check(`frontdesk ${number}`, ifMatch);
      return change(number, given);
    },
    "POST /api/v1/frontdesk/devices/{}/Unlock": (_user, _given, number) =>
      change(number, { State: "Active", LockedUntil: null }),
    "POST /api/v1/frontdesk/devices/{}/Revoke": (_user, _given, number) => change(number, { State: "Revoked" }),
    "POST /api/v1/frontdesk/devices/EnrollCodes": () => ({ Code: "ABCD-EFGH-JKLM", ExpiresAt: day("12:10") }),
    "GET /api/v1/frontdesk/pins": () => ({ Items: [...pins], Next: null }),
    "POST /api/v1/frontdesk/pins": (_user, { UserNum }) => {
      const made = {
        PinNum: 22,
        Kind: "Staff",
        UserNum,
        Name: "Fran Dummy",
        IsActive: true,
        DateTimeSet: day("12:00"),
      };
      pins = [...pins.map((one) => (one.UserNum === UserNum ? { ...one, IsActive: false } : one)), made];
      return { ...made, Pin: "482915" };
    },
    "POST /api/v1/frontdesk/pins/{}/Disable": (_user, _given, number) => {
      pins = pins.map((one) => (one.PinNum === number ? { ...one, IsActive: false } : one));
      return pins.find(({ PinNum }) => PinNum === number);
    },
    "GET /api/v1/frontdesk/sessions": () => ({
      Items: [
        {
          SessionNum: 33,
          DeviceNum: 11,
          Kind: "DevicePatient",
          Mode: "SelfCheckIn",
          FirstName: "Ines",
          IdleTimeout: "00:05:00",
          DateTimeStart: day("11:50"),
          DateTimeLastActive: day("11:55"),
          ExpiresAt: day("12:50"),
        },
      ],
      Next: null,
    }),
    "GET /api/v1/auth/sessions": () => ({ Items: [...sessions], Next: null }),
    "POST /api/v1/computers/CloseSessions": (_user, { SessionNums }) => {
      sessions = sessions.filter(({ SessionNum }) => !SessionNums.includes(SessionNum));
    },
    "GET /api/v1/computers/Server": () => ({
      HostName: "example-db",
      Version: "11.8.0",
      VersionComment: "made up",
      DatabaseName: "example",
      DatabaseBytes: 0,
    }),
    "GET /api/v1/computers/{}": (_user, _given, number) => ({
      ...lists.Computers.find(({ ComputerNum }) => ComputerNum === number),
    }),
    "DELETE /api/v1/computers/{}": (_user, _given, number) => {
      lists.Computers = lists.Computers.filter(({ ComputerNum }) => ComputerNum !== number);
    },
    "GET /api/v1/computerprefs": (_user, _given, _number, _ifMatch, { ComputerName }) => ({
      Items: ComputerName === "OP-1" ? [{ ComputerPrefNum: 41, ComputerName }] : [],
      Next: null,
    }),
    "POST /api/v1/computerprefs/{}/ResetZoom": (_user, _given, ComputerPrefNum) => ({ ComputerPrefNum, Zoom: 0 }),
  };
}
