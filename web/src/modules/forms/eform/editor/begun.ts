// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of the forms that are made from a layout when it changes. One that is filled, or stored unfinished, has a copy of every field. Of one
// that a patient has begun in their own app the server keeps only the answers, by the numbers of the fields, and lays it out by the layout as it is now.

export const goesWithAnswer =
  "In forms that patients have begun in their own app, a question that you delete goes with its answer. The server doesn't say how many there are.";
export const ofOthers =
  "Forms that are filled stay as they are. Forms that patients have begun in their own app change with the layout: a question that you delete goes with its answer.";
