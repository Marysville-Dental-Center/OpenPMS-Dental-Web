// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the changes of a family: guarantor, move, delete, super family, clones. What one changes is kept until the program ends.
//
//   Carla Model, 440, heads a super family of two families; the family of Dan Pattern, 105, is with a collection agency.
//   Jon Demo, 911, has appointments and images, so the patient can't be deleted.

/** `rowOf` and `put` read and change a patient; `clones` is the group of clones that is there at first, the original first. */
export function changeAnswers({ patients, clones, rowOf, familyOf, put, refuse, may, withScreen }) {
  const all = () => patients.map((one) => rowOf(one.PatNum)).filter((one) => one.PatStatus !== "Deleted");
  const familyWith = (PatNum) => all().filter((one) => one.Guarantor === rowOf(PatNum).Guarantor);
  const superOf = (number) => (number ? all().filter((one) => one.SuperFamily === number) : []);
  const whole = (PatNum) => {
    const { Guarantor, SuperFamily, Members } = familyOf(PatNum);
    return {
      Guarantor,
      SuperFamily,
      Members,
      SuperFamilyGuarantors: superOf(SuperFamily).filter((one) => one.Guarantor === one.PatNum),
    };
  };
  const post = (name, act, permission = "PatientEdit") => [
    new RegExp(`^POST /api/v1/patients/(\\d+)/${name}$`),
    (from, _, number) => {
      may(from, permission);
      return withScreen(from, act(Number(number), from.given ?? {}) ?? whole(Number(number)));
    },
  ];
  const groupOf = (PatNum) => (clones.some((one) => one.PatNum === PatNum) ? clones : []);
  return [
    [/^GET \/api\/v1\/patients\/(\d+)\/Family$/, (_, __, number) => whole(Number(number))],
    [
      /^DELETE \/api\/v1\/patients\/(\d+)$/,
      (from, _, number) => {
        may(from, "PatientEdit");
        const PatNum = Number(number);
        if (PatNum === 911)
          throw refuse(409, "in_use", "The patient is in use", {
            Kinds: [
              { Kind: "Appointments", Count: 2 },
              { Kind: "Images", Count: 3 },
            ],
          });
        put(PatNum, { PatStatus: "Deleted", Guarantor: PatNum, SuperFamily: null });
        return withScreen(from);
      },
    ],
    post("SetGuarantor", (PatNum) => {
      const before = rowOf(PatNum).Guarantor;
      if (before === PatNum) throw refuse(409, "already_guarantor", "The patient is the guarantor already");
      for (const one of superOf(before)) put(one.PatNum, { SuperFamily: PatNum });
      for (const one of familyWith(PatNum)) if (one.PatNum !== PatNum) put(one.PatNum, { Guarantor: PatNum });
      put(PatNum, { Guarantor: PatNum });
    }),
    post("Move", (PatNum, { Guarantor, ConfirmedCollections }) => {
      const own = familyWith(PatNum);
      if (rowOf(PatNum).Guarantor === PatNum && own.length > 1)
        throw refuse(409, "guarantor_has_family", "The guarantor has other family members");
      const to = Guarantor && rowOf(Guarantor);
      if (to?.Guarantor === 105 && !ConfirmedCollections)
        throw refuse(409, "sent_to_collections", "The family is with a collection agency");
      put(PatNum, to ? { Guarantor: to.Guarantor, SuperFamily: to.SuperFamily ?? null } : { Guarantor: PatNum });
      return rowOf(PatNum);
    }),
    post("AddToSuperFamily", (PatNum, { SuperFamily, WhenHeadOfAnother }) => {
      const head = SuperFamily ? rowOf(SuperFamily).SuperFamily : rowOf(PatNum).Guarantor;
      const { Guarantor, SuperFamily: before } = rowOf(PatNum);
      if (before === head) throw refuse(409, "already_in_super_family", "The family is in this super family already");
      const others = superOf(before).filter((one) => one.Guarantor !== Guarantor);
      if (before === Guarantor && others.length > 0) {
        if (!WhenHeadOfAnother) throw refuse(409, "heads_super_family", "The family heads another super family");
        for (const one of others) put(one.PatNum, { SuperFamily: WhenHeadOfAnother === "MoveAll" ? head : null });
      }
      for (const one of familyWith(PatNum)) put(one.PatNum, { SuperFamily: head });
    }),
    post("RemoveFromSuperFamily", (PatNum) => {
      if (rowOf(PatNum).SuperFamily === rowOf(PatNum).Guarantor)
        throw refuse(409, "super_family_head", "The family heads the super family");
      for (const one of familyWith(PatNum)) put(one.PatNum, { SuperFamily: null });
    }),
    post(
      "DisbandSuperFamily",
      (PatNum) => {
        for (const one of superOf(rowOf(PatNum).SuperFamily)) put(one.PatNum, { SuperFamily: null });
      },
      "SuperFamilyDisband",
    ),
    post("Clone", (number, { PriProv, ClinicNum = null, SpecialtyDefNum: Specialty = null }) => {
      const original = rowOf(groupOf(number)[0]?.PatNum ?? number);
      const PatNum = Math.max(1300, ...patients.map((one) => one.PatNum)) + 1;
      const { LName, FName, Email, ...rest } = original;
      patients.push({ ...rest, PatNum, LName: LName.toUpperCase(), FName: FName.toUpperCase(), Email: "", PriProv });
      if (groupOf(number).length === 0) clones.splice(0, clones.length, { PatNum: original.PatNum, Specialty: null });
      clones.push({ PatNum, Specialty, ClinicNum });
      return rowOf(PatNum);
    }),
    post("SyncClones", (PatNum) => ({
      Patients: groupOf(PatNum)
        .filter((one) => one.PatNum !== PatNum)
        .map((one) => {
          // The second time there is nothing left to do.
          const Changes = one.isSynced ? [] : [{ Field: "WkPhone", Was: "", Now: "(503)555-0161" }];
          one.isSynced = true;
          return { PatNum: one.PatNum, Changes };
        }),
    })),
    post("BreakClones", (PatNum) => {
      if (clones[0]?.PatNum === PatNum || clones.length <= 2) clones.splice(0);
      else
        clones.splice(
          clones.findIndex((one) => one.PatNum === PatNum),
          1,
        );
      return {};
    }),
  ];
}
