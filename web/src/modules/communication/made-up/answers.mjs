// SPDX-License-Identifier: AGPL-3.0-or-later
// Communication and the commlog panel for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { communicationAnswers, lists } from "./communication.mjs";

export { lists };
export const rights = ["CommlogCreate", "CommlogEdit"];

export const begin = ({ change }) => patterns(communicationAnswers(refuse, change));
