// SPDX-License-Identifier: AGPL-3.0-or-later

/** (503)555-0101, from ten digits alone. What is written otherwise stays as it is. */
export const phoneText = (text: string): string => text.replace(/^1?(\d{3})(\d{3})(\d{4})$/, "($1)$2-$3");
