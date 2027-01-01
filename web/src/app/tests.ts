// SPDX-License-Identifier: AGPL-3.0-or-later
// Before every test file. A test waits for what it looks for; a computer that is busy with something else makes no test fail.
import { configure } from "@testing-library/react";

configure({ asyncUtilTimeout: 8_000 });
