// SPDX-License-Identifier: AGPL-3.0-or-later
// Family for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { familyAnswers, lists as rows } from "./family.mjs";

/** They change with what is saved. */
export const lists = () => rows;
export const rights = ["FamilyModule", "PatientEdit", "PatientSSNView"];
export const looks = ["/patients/912/family", "/patients/913/family", "/patients/440/family"];

export const begin = ({ patients }) => patterns(familyAnswers(patients, refuse));
