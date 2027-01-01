// SPDX-License-Identifier: AGPL-3.0-or-later
// Before every test file. A test waits for what it looks for; a computer that is busy with something else makes no test fail.
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

configure({ asyncUtilTimeout: 8_000 });
// No page stays behind with its timers when the file is done, also where a test has no cleanup of its own.
afterEach(cleanup);
