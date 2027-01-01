// SPDX-License-Identifier: AGPL-3.0-or-later
export interface Asked {
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
}
export const updates: readonly object[];
export function makeMine(world: { UserNum: number; today: string }): {
  prefs: () => readonly { FkeyType: string; ValueString: string }[];
  settings: () => readonly { SettingKey: string; SettingValue: string }[];
  routes: Readonly<Record<string, (asked: Asked) => object | undefined>>;
};
