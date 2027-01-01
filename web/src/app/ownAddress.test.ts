// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { isOnlyOwn } from "./ownAddress";

type Given = NonNullable<Parameters<typeof isOnlyOwn>[2]>;
const lists = (usual: string, notify: string, clinic: number | null) =>
  ({
    Prefs: [
      { PrefName: "EmailDefaultAddressNum", ValueString: usual },
      { PrefName: "EmailNotifyAddressNum", ValueString: notify },
    ],
    Clinics: [
      { ClinicNum: 1, EmailAddressNum: null },
      { ClinicNum: 2, EmailAddressNum: clinic },
    ],
  }) as unknown as Given;
const own = { EmailAddressNum: 7, UserNum: 3 };

test("one's own address, as long as neither the practice nor a clinic sends from it", () => {
  expect(isOnlyOwn(own, 3, lists("1", "0", null))).toBe(true);
  expect(isOnlyOwn({ UserNum: 3 }, 3, undefined)).toBe(true);
  expect(isOnlyOwn(own, 4, lists("1", "0", null))).toBe(false);
  expect(isOnlyOwn({ EmailAddressNum: 7, UserNum: null }, 3, lists("1", "0", null))).toBe(false);
  expect(isOnlyOwn(own, 3, lists("7", "0", null))).toBe(false);
  expect(isOnlyOwn(own, 3, lists("1", "7", null))).toBe(false);
  expect(isOnlyOwn(own, 3, lists("1", "0", 7))).toBe(false);
});

test("what can't be read counts as a no", () => {
  expect(isOnlyOwn(own, 3, undefined)).toBe(false);
  const { Prefs, Clinics } = lists("1", "0", null);
  expect(isOnlyOwn(own, 3, { Prefs: Prefs.slice(1), Clinics })).toBe(false);
});
