// SPDX-License-Identifier: AGPL-3.0-or-later
// Radiology orders that wait for approval, for the made-up web server (dev/world.mjs). Whom to look at: the user "No Rights" is no provider.
import { people } from "../../../../../dev/people.mjs";
import { refuse, routes } from "../../../../../dev/world.mjs";

export const rights = ["ChartModule", "FamilyModule"];
export const lists = {
  ProcedureCodes: [
    { CodeNum: 9801, ProcCode: "EX901", AbbrDesc: "SmImg", Descript: "Sample image, small" },
    { CodeNum: 9802, ProcCode: "EX902", AbbrDesc: "LgImg", Descript: "Sample image, large" },
  ],
};
export const looks = ["/chart/radiology-orders"];

export const begin = ({ today, change }) => {
  const day = (count) => new Date(Date.parse(`${today}T17:00:00Z`) + count * 86_400_000).toISOString();
  let orders = [912, 105, 105, 440, 821, 1204].map((PatNum, at) => {
    const { LName, FName } = people.find((one) => one.PatNum === PatNum);
    return {
      ProcNum: 980_001 + at,
      ETag: `"made-up-${at}"`,
      PatNum,
      LName,
      FName,
      MiddleI: "",
      Preferred: "",
      CodeNum: at % 2 ? 9802 : 9801,
      AptNum: 98_001 + at,
      AptDateTime: day(at),
    };
  });
  const isProvider = (session) => session.user.UserName !== "No Rights";
  return routes({
    "GET /procedurelogs/RadiologyOrders": ({ session }) => {
      const Items = isProvider(session) ? orders : [];
      const PatNums = [...new Set(Items.map(({ PatNum }) => PatNum))];
      return {
        ProvNum: isProvider(session) ? 1 : null,
        Items,
        Covers: { PatNums },
        ServerDateTime: new Date().toISOString(),
      };
    },
    "POST /procedurelogs/Cpoe": ({ body, session }) => {
      if (!isProvider(session)) throw refuse(403, "not_cpoe", "Only a provider who enters orders may approve them");
      const ProcNums = orders.filter((one) => body.ProcNums.includes(one.ProcNum)).map(({ ProcNum }) => ProcNum);
      orders = orders.filter((one) => !ProcNums.includes(one.ProcNum));
      change({ Type: "procedure.updated", Resource: "procedurelogs" });
      return { ProcNums };
    },
  });
};
