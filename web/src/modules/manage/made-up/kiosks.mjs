// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up screens that wait for patients.
export function makeKiosks({ now, refuse, change = () => {} }) {
  const waiting = {
    440: [{ SheetNum: 81, Description: "Medical History", ShowInTerminal: 1 }],
    912: [
      { SheetNum: 91, Description: "Medical History", ShowInTerminal: 1 },
      { SheetNum: 92, Description: "Consent", ShowInTerminal: 2 },
    ],
  };
  const names = {
    440: { PatNum: 440, LName: "Model", FName: "Carla", MiddleI: "", Preferred: "" },
    912: { PatNum: 912, LName: "Demo", FName: "Ines", MiddleI: "", Preferred: "" },
  };
  const kiosk = (KioskNum, ComputerName, KioskName, PatNum = null, IsSessionOpen = true) => ({
    KioskNum,
    ComputerName,
    KioskName,
    ProcessId: 4000 + KioskNum,
    SessionNum: KioskNum,
    IsSessionOpen,
    UserNum: 1,
    DateTimeOpened: now(),
    PatNum,
  });
  const kiosks = [
    kiosk(1, "KIOSK-1", "KIOSK-1", 440),
    kiosk(2, "KIOSK-2", "KIOSK-2"),
    kiosk(3, "SERVER-2", "HYGIENE-ROOM", null, false),
  ];
  const office = { password: "" };
  const shown = ({ PatNum, ...one }) => ({
    ...one,
    Patient: PatNum === null ? null : names[PatNum],
    Forms: PatNum === null ? [] : (waiting[PatNum] ?? []),
  });
  const found = (wanted) => {
    const one = kiosks.find(({ KioskNum }) => KioskNum === wanted);
    if (!one) throw refuse(404, "not_found", "It is gone");
    return one;
  };
  const changed = (Key) => change({ Type: "frontdesk.kiosk.updated", Key });
  return {
    kiosks,
    waiting,
    office,
    routes: {
      "GET /frontdesk/kiosks": () => ({
        Items: kiosks.map(shown),
        HasClosePassword: office.password !== "",
        ServerDateTime: now(),
      }),
      "POST /frontdesk/kiosks/{}/Load": ({ nums: [wanted], body: { PatNum } }) => {
        const one = found(wanted);
        if (one.PatNum !== null && one.PatNum !== PatNum) throw refuse(409, "occupied", "Another patient is on it");
        if (!waiting[PatNum]?.length) throw refuse(422, "no_forms", "No form waits");
        one.PatNum = PatNum;
        changed(wanted);
        return shown(one);
      },
      "POST /frontdesk/kiosks/{}/Clear": ({ nums: [wanted], body: { PatNum } }) => {
        const one = found(wanted);
        if (!PatNum || PatNum === one.PatNum) one.PatNum = null;
        changed(wanted);
        return shown(one);
      },
      "DELETE /frontdesk/kiosks/{}": ({ nums: [wanted] }) => {
        kiosks.splice(kiosks.indexOf(found(wanted)), 1);
        changed(wanted);
        return null;
      },
      "GET /patients/{}/KioskForms": ({ nums: [PatNum] }) => ({
        PatNum,
        Forms: (waiting[PatNum] ?? []).map((one) => ({ ...one, SheetType: "PatientForm", DateTimeSheet: now() })),
        Covers: { PatNums: [PatNum] },
      }),
    },
  };
}
