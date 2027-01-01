// SPDX-License-Identifier: AGPL-3.0-or-later
// The colors that staff know from the Windows app and that no practice chooses, by what they mean. They stand only here, until tokens.css
// has names for them.
export const windowsColors = {
  /** Money that is due, and a plan at the wrong patient. */
  due: "#ff0000",
  closedPlan: "#808080",
  /** The ground of a plan that charged more than it may. */
  overchargedPlan: "#ffff80",
  headOfSuperFamily: "#ff4500",
  fieldWithoutDefinition: "#2f4f4f",
  /** The ground of the heading within Auto Ortho. */
  orthoHeading: "#e0ffff",
  /** The ground of a list, and the darkest that letters get. */
  paper: "#ffffff",
  darkest: "#000000",
} as const;
