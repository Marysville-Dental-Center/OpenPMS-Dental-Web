// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up certifications, and who has completed them.
import { addDays } from "./card.mjs";

const category = (DefNum, ItemName, ItemOrder) => ({
  DefNum,
  Category: "CertificationCategories",
  ItemName,
  ItemValue: "",
  ItemOrder,
  IsHidden: false,
});

export function makeCertifications({ now, refuse, change = () => {} }) {
  const today = now().slice(0, 10);
  const cert = (CertNum, CertCategoryNum, ItemOrder, Description, more) => ({
    CertNum,
    CertCategoryNum,
    ItemOrder,
    Description,
    WikiPageLink: Description,
    IsHidden: false,
    ...more,
  });
  const certs = [
    cert(1, 881, 0, "Emergency drill"),
    cert(2, 881, 1, "Hand hygiene"),
    cert(3, 881, 2, "Old alarm", { IsHidden: true }),
    cert(4, 882, 0, "Instrument care"),
  ];
  const completed = [
    {
      CertEmployeeNum: 11,
      CertNum: 1,
      EmployeeNum: 1,
      DateCompleted: addDays(today, -300),
      Note: "With the whole team",
      UserNum: 1,
    },
    { CertEmployeeNum: 12, CertNum: 4, EmployeeNum: 1, DateCompleted: addDays(today, -20), Note: "", UserNum: 1 },
    { CertEmployeeNum: 13, CertNum: 1, EmployeeNum: 2, DateCompleted: addDays(today, -10), Note: "", UserNum: 1 },
  ];
  let next = 20;
  const number = () => {
    next += 1;
    return next;
  };
  const tagOf = (one) =>
    `"${[...JSON.stringify(one)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7)}"`;
  const found = (list, key, wanted, ifMatch) => {
    const one = list.find((row) => row[key] === wanted);
    if (!one) throw refuse(404, "not_found", "It is gone");
    if (ifMatch !== undefined && ifMatch !== tagOf(one)) throw refuse(412, "etag_mismatch", "It was changed meanwhile");
    return one;
  };
  const list = (Items) => ({ Items, Next: null, ServerDateTime: now() });
  const is = (wanted, value) => wanted === undefined || Number(wanted) === value;
  return {
    certs,
    completed,
    lists: { Defs: [category(881, "Safety", 0), category(882, "Clinical", 1)] },
    routes: {
      "GET /certs": () => list(certs.map((one) => ({ ...one }))),
      "GET /certs/{}": ({ nums: [wanted] }) => found(certs, "CertNum", wanted),
      "POST /certs": ({ body }) => {
        certs.push(cert(number(), body.CertCategoryNum, 99, "", body));
        change({ Type: "cert.created" });
        return certs.at(-1);
      },
      "PUT /certs/{}": ({ nums: [wanted], body, ifMatch }) => {
        change({ Type: "cert.updated", Key: wanted });
        return Object.assign(found(certs, "CertNum", wanted, ifMatch), body);
      },
      "DELETE /certs/{}": ({ nums: [wanted], ifMatch }) => {
        certs.splice(certs.indexOf(found(certs, "CertNum", wanted, ifMatch)), 1);
        change({ Type: "cert.deleted", Key: wanted });
        return null;
      },
      "POST /certs/Reorder": ({ body: { Items } }) => {
        for (const { CertNum, ItemOrder } of Items) found(certs, "CertNum", CertNum).ItemOrder = ItemOrder;
        change({ Type: "cert.updated" });
        return null;
      },
      "GET /certemployees": ({ given: { CertNum, EmployeeNum } }) =>
        list(completed.filter((one) => is(CertNum, one.CertNum) && is(EmployeeNum, one.EmployeeNum))),
      "GET /certemployees/{}": ({ nums: [wanted] }) => found(completed, "CertEmployeeNum", wanted),
      "POST /certemployees": ({ body }) => {
        completed.push({ CertEmployeeNum: number(), UserNum: 1, ...body });
        change({ Type: "certemployee.created" });
        return completed.at(-1);
      },
      "PUT /certemployees/{}": ({ nums: [wanted], body, ifMatch }) => {
        change({ Type: "certemployee.updated", Key: wanted });
        return Object.assign(found(completed, "CertEmployeeNum", wanted, ifMatch), body);
      },
      "DELETE /certemployees/{}": ({ nums: [wanted], ifMatch }) => {
        completed.splice(completed.indexOf(found(completed, "CertEmployeeNum", wanted, ifMatch)), 1);
        change({ Type: "certemployee.deleted", Key: wanted });
        return null;
      },
    },
    etagFor: (name, body) => (/^GET \/cert(s|employees)\/\d+$/.test(name) ? tagOf(body) : undefined),
  };
}
