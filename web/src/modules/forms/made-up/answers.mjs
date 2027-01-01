// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's forms for the made-up web server (dev/world.mjs).
import { refuse, routes } from "../../../../dev/world.mjs";
import { formsAnswers, lists } from "./forms.mjs";

export { lists };
export const rights = ["SheetEdit", "SheetDelete", "EFormEdit", "EFormDelete"];
export const looks = [912, 1204].map((number) => `/patients/${number}/forms`);

export const begin = ({ change }) => routes(formsAnswers(change, refuse));
