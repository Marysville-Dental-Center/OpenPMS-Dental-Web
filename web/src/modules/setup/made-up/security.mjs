// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up users, groups and what they may do.

const user = (UserNum, UserName, more = {}) => ({
  UserNum,
  UserName,
  EmployeeNum: null,
  ClinicNum: null,
  ProvNum: null,
  IsHidden: false,
  ClinicIsRestricted: false,
  DomainUser: "",
  DateTLastLogin: null,
  IsFromCentralManager: false,
  ...more,
});
const employee = (EmployeeNum, FName, LName) => ({ EmployeeNum, FName, LName, IsHidden: false });
const given =
  "Setup AppointmentsModule AppointmentCreate AppointmentMove AppointmentEdit FamilyModule AccountModule PaymentCreate ClaimSend";

/** `lists`: those of all settings; the ones of this part are put there. */
export function makeSecurity({ lists, refuse, check, touch }) {
  Object.assign(lists, {
    Userods: [
      user(1, "Fran Dummy", {
        EmployeeNum: 11,
        DomainUser: "made-up-domain\\fdummy",
        DateTLastLogin: "2027-01-11T08:02:00",
      }),
      user(2, "Dr. Example", { DomainUser: "made-up-domain\\dexample", DateTLastLogin: "2027-01-11T07:55:00" }),
      user(3, "pfront", { EmployeeNum: 12, DomainUser: "made-up-domain\\pfront" }),
      user(4, "bhelper", { EmployeeNum: 13 }),
      user(5, "oldhand", { IsHidden: true }),
    ],
    Employees: [employee(11, "Fran", "Dummy"), employee(12, "Pat", "Front"), employee(13, "Bo", "Helper")],
    UserGroups: [
      { UserGroupNum: 21, Description: "Admin", IsFromCentralManager: false },
      { UserGroupNum: 22, Description: "Front Desk", IsFromCentralManager: false },
      { UserGroupNum: 23, Description: "Trainees", IsFromCentralManager: false },
    ],
    UserGroupAttaches: [
      [2, 21],
      [1, 22],
      [3, 22],
      [4, 23],
      [5, 23],
    ].map(([UserNum, UserGroupNum], at) => ({ UserGroupAttachNum: at + 1, UserNum, UserGroupNum })),
    GroupPermissions: [],
    DisplayReports: [
      { DisplayReportNum: 1, Description: "Aging of A/R", Category: "ProdInc", IsHidden: false },
      { DisplayReportNum: 2, Description: "Deposit Slips", Category: "Daily", IsHidden: false },
      { DisplayReportNum: 3, Description: "Birthdays", Category: "Lists", IsHidden: false },
    ],
    AlertCategories: [
      { AlertCategoryNum: 31, Description: "All alerts", InternalName: "OdAllTypes", IsHQCategory: true },
      { AlertCategoryNum: 32, Description: "Front desk", InternalName: "", IsHQCategory: false },
    ],
    AlertCategoryLinks: [
      { AlertCategoryLinkNum: 1, AlertCategoryNum: 31, AlertType: "Generic" },
      { AlertCategoryLinkNum: 2, AlertCategoryNum: 31, AlertType: "WebMailReceived" },
      { AlertCategoryLinkNum: 3, AlertCategoryNum: 32, AlertType: "WebMailReceived" },
    ],
  });
  let next = 700;
  const grant = (UserGroupNum, PermType, { NewerDate = null, NewerDays = 0, FKey = 0 } = {}) => {
    next += 1;
    lists.GroupPermissions.push({
      GroupPermKey: `grouppermission-${next}`,
      UserGroupNum,
      PermType,
      NewerDate,
      NewerDays,
      FKey,
    });
  };
  for (const PermType of given.split(" ")) {
    grant(21, PermType);
    if (PermType !== "Setup") grant(22, PermType, PermType === "PaymentCreate" ? { NewerDays: 1 } : {});
  }
  grant(21, "SecurityAdmin");
  grant(22, "Reports", { FKey: 2 });

  const own = { 1: { LogOffAfterMinutes: 30, AlertCategoryNums: [32], AlertClinicNums: [0] } };
  const find = (number) => {
    const row = lists.Userods.find((one) => one.UserNum === number);
    if (!row) throw refuse(404, "not_found", "There is no such user");
    return row;
  };
  const groupsOf = (number) =>
    lists.UserGroupAttaches.filter((one) => one.UserNum === number).map((one) => one.UserGroupNum);
  const join = (UserNum, groups) => {
    lists.UserGroupAttaches = lists.UserGroupAttaches.filter((one) => one.UserNum !== UserNum);
    for (const UserGroupNum of groups) {
      next += 1;
      lists.UserGroupAttaches.push({ UserGroupAttachNum: next, UserNum, UserGroupNum });
    }
  };
  const ofGroup = (number) => ({ Items: lists.GroupPermissions.filter((one) => one.UserGroupNum === number) });
  const leave = (number, isGone) => {
    lists.GroupPermissions = lists.GroupPermissions.filter((one) => one.UserGroupNum !== number || !isGone(one));
  };
  const category = (number) => lists.AlertCategories.find((one) => one.AlertCategoryNum === number);
  const link = (AlertCategoryNum, types) => {
    lists.AlertCategoryLinks = lists.AlertCategoryLinks.filter((one) => one.AlertCategoryNum !== AlertCategoryNum);
    for (const AlertType of types) {
      next += 1;
      lists.AlertCategoryLinks.push({ AlertCategoryLinkNum: next, AlertCategoryNum, AlertType });
    }
  };
  const add = (UserName, more) => {
    if (lists.Userods.some((one) => !one.IsHidden && one.UserName === UserName))
      throw refuse(409, "user_name_in_use", "UserName already in use.");
    next += 1;
    const row = user(next, UserName, more);
    lists.Userods.push(row);
    return row;
  };
  const fields = ["UserName", "EmployeeNum", "ClinicNum", "ProvNum", "IsHidden", "DomainUser", "ClinicIsRestricted"];

  const routes = {
    "GET /api/v1/userods": () => ({ Items: lists.Userods.map((one) => ({ ...one })), Next: null }),
    "GET /api/v1/userods/{}/Whole": (_user, _given, number) => ({
      Userod: { ...find(number) },
      UserGroupNums: groupsOf(number),
      ClinicIsRestricted: false,
      ClinicNums: [],
      LogOffAfterMinutes: null,
      ErxUserIds: [],
      AlertCategoryNums: [],
      AlertClinicNums: [],
      HasPassword: false,
      HasBadge: number === 1,
      ...own[number],
    }),
    "POST /api/v1/userods/Save": (_user, body, _number, ifMatch) => {
      const { UserNum, UserGroupNums, UserName, ErxUserIds = [], Confirm = [] } = body;
      if (ErxUserIds.some(({ ValueString }) => ValueString === "77") && !Confirm.includes("erx_ids_in_use"))
        throw refuse(409, "confirm_required", "Please confirm", {
          detail: "Another user has one of these eRx user IDs: Dr. Example.",
          Reason: "erx_ids_in_use",
        });
      if (UserNum) check(`userods ${UserNum}`, ifMatch);
      const row = UserNum ? find(UserNum) : add(UserName, {});
      for (const name of fields) if (body[name] !== undefined) row[name] = body[name];
      if (UserGroupNums) join(row.UserNum, UserGroupNums);
      touch(`userods ${row.UserNum}`);
      return { UserNum: row.UserNum, KeptClinicNums: [] };
    },
    "POST /api/v1/userods/{}/Copy": (_user, { UserName }, number) => {
      const row = add(UserName, {});
      join(row.UserNum, groupsOf(number));
      return { UserNum: row.UserNum, KeptClinicNums: [] };
    },
    "POST /api/v1/userods/{}/Unlock": (_user, _given, number) => ({ ...find(number) }),
    "POST /api/v1/userods/{}/SetBadgeId": (_user, _given, number) => ({ ...find(number) }),
    "GET /api/v1/grouppermissions": (_user, { UserGroupNum }) => ({ ...ofGroup(Number(UserGroupNum)), Next: null }),
    "POST /api/v1/usergroups/{}/Permissions": (_user, change, number, ifMatch) => {
      check("grouppermissions", ifMatch);
      const { Grant = [], Revoke = [], SetNone, SetAll, DeniedAdjustmentTypes, AreAllAdjustmentTypesDenied } = change;
      if (Revoke.includes("SecurityAdmin"))
        throw refuse(409, "last_admin", "No other group has Security Admin and a user who isn't hidden.");
      for (const { PermType, NewerDate, NewerDays } of Grant) {
        leave(number, (one) => one.PermType === PermType);
        grant(number, PermType, { NewerDate, NewerDays });
      }
      leave(number, (one) => Revoke.includes(one.PermType));
      if (SetNone) leave(number, (one) => one.PermType !== "SecurityAdmin");
      if (SetAll) for (const PermType of given.split(" ")) if (number) grant(number, PermType);
      if (DeniedAdjustmentTypes || AreAllAdjustmentTypesDenied) {
        leave(number, (one) => one.PermType === "AdjustmentTypeDeny");
        for (const FKey of DeniedAdjustmentTypes ?? [0]) grant(number, "AdjustmentTypeDeny", { FKey });
      }
      touch("grouppermissions");
      return ofGroup(number);
    },
    "POST /api/v1/grouppermissions/SetItems": (_user, { PermType, Groups }) => {
      for (const { UserGroupNum, FKeys, IsAll } of Groups) {
        leave(UserGroupNum, (one) => one.PermType === PermType);
        for (const FKey of IsAll ? [0] : FKeys) grant(UserGroupNum, PermType, { FKey });
      }
      touch("grouppermissions");
    },
    "GET /api/v1/alertcategories/{}": (_user, _given, number) => ({ ...category(number) }),
    "POST /api/v1/alertcategories/{}/Save": (_user, { Description, AlertTypes, ShownAlertTypes }, number, ifMatch) => {
      check(`alertcategories ${number}`, ifMatch);
      const had = lists.AlertCategoryLinks.filter((one) => one.AlertCategoryNum === number).map((one) => one.AlertType);
      if ([...ShownAlertTypes].sort().join() !== had.sort().join())
        throw refuse(409, "changed", "Somebody else changed this category's alert types. Open it again.");
      category(number).Description = Description;
      link(number, AlertTypes);
      touch(`alertcategories ${number}`);
      return { ...category(number) };
    },
    "POST /api/v1/alertcategories/{}/Copy": (_user, _given, number) => {
      next += 1;
      const row = {
        AlertCategoryNum: next,
        Description: `${category(number).Description}(Copy)`,
        InternalName: "",
        IsHQCategory: false,
      };
      const types = lists.AlertCategoryLinks.filter((one) => one.AlertCategoryNum === number).map(
        (one) => one.AlertType,
      );
      lists.AlertCategories.push(row);
      link(row.AlertCategoryNum, types);
      return { ...row };
    },
    "DELETE /api/v1/alertcategories/{}": (_user, _given, number) => {
      link(number, []);
      lists.AlertCategories.splice(lists.AlertCategories.indexOf(category(number)), 1);
    },
  };
  return routes;
}
