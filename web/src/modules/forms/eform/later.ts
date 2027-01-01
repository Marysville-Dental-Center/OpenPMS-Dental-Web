// SPDX-License-Identifier: AGPL-3.0-or-later
// What of an eForm waits for the web server or the API. Each place says so at once.
import { notYet } from "../later";

/**
 * Hand to patient. With `undefined` it opens, where the server keeps unfinished forms: the page's part is built. It waits for the web server, which
 * has to hold the browser to this one form (docs/pages/eform-fill.md).
 */
export const whyNotHanded: string | undefined = notYet;
/** A PDF of a stored form, for Print and Save to Images. */
export const whyNoPaper: string | undefined = notYet;
/**
 * What goes into the chart without an import window. The API does it, with its own rules: the page only asks for it, and says what went in and what
 * waits (docs/pages/eform-fill.md). It waits for that part of `importPatientForm`.
 */
export const canImportByItself = false;
