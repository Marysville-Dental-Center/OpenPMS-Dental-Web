#!/usr/bin/env python3
"""Checks that no page cuts the day, or the time of the day, out of a moment that is written in UTC.

The server writes most times with the practice's offset ("2026-12-31T16:30:00-08:00"): there the day stands in the text, and may be cut out of it. What
it notes of its own work (a card transaction, a run, a share, the end of a certificate) comes in UTC ("2027-01-01T00:30:00.000Z"), and in the evening the
day of that text is tomorrow's. The practice's day of such a moment is `inPractice(moment).day` (`useInPractice` in app/clock.tsx).

Both are `date-time` in the specification, so the fields that come in UTC are named here (`UTC`). A new one is added to them. Some names stand for both
kinds: where the practice's own time is cut, the place stands in `MAY` with the reason.

It follows a value as far as one step: a name that was given the field, and a small function that cuts what it is given.

And no day comes out of `toISOString()`, which is the day in UTC too, but where a day alone is reckoned with.

Run: python3 tools/check_days.py [folder]
"""
import re
import sys
from pathlib import Path

UTC = frozenset(
    """
    AsOf CertificateNotAfter CheckedAt CreatedAt DateLastRun DateTDecided DateTStamp DateTime DateTimeAcknowledged DateTimeAnswered DateTimeAsOf
    DateTimeAsked DateTimeBegun DateTimeChanged DateTimeCharge DateTimeChecked DateTimeClosed DateTimeCompleted DateTimeConfirmed DateTimeCreated
    DateTimeDelivered DateTimeDue DateTimeEnd DateTimeEnded DateTimeEnds DateTimeEnrolled DateTimeExhausted DateTimeExpected DateTimeExpires
    DateTimeFirstLook DateTimeLastActive DateTimeLastActivity DateTimeLastError DateTimeLastEvent DateTimeLastHeard DateTimeLastInbound DateTimeLastLook
    DateTimeLastOccurred DateTimeLastRun DateTimeLastSeen DateTimeLastSuccess DateTimeLastUsed DateTimeLastWarning DateTimeLeft DateTimeMade DateTimeModified
    DateTimeNotified DateTimeOccurred DateTimeOpened DateTimePrinted DateTimeProbed DateTimeQueued DateTimeRaised DateTimeRead DateTimeRecorded
    DateTimeReleased DateTimeReopened DateTimeReplaced DateTimeResolved DateTimeResult DateTimeRevoked DateTimeSent DateTimeSet DateTimeSettled
    DateTimeShared DateTimeStart DateTimeStarted DateTimeTested DateTimeWaitEnds DateTimeWaitingSince EndedAt ExpiresAt FollowUpAt LastElsewhereAt
    LastGoodAt LastReceivedAt LastRunAt LastSentAt LastTrialAt LeaseExpires LockedUntil LookedForUntil ModifiedAt NextRunAt NotAfter NotBefore OldestWaiting
    ProspectSince ScheduledFor ServerDateTime SignInValidUntil StartAt StartedAt TranscriberLastSeen Until
    """.split()
)

# The fields of this name that may be cut in this file: there it is a row of the practice's records, whose times carry the practice's offset.
MAY = {
    "modules/account/comm-log.ts": {"DateTime"},  # AccountCommRow
    "modules/account/data.ts": {"DateTime"},  # AccountCommRow
    "modules/appointments/book/facts.ts": {"DateTimeDue"},  # the lab case of an appointment
    "modules/appointments/edit/cards.tsx": {"DateTime", "DateTimeDue"},  # its communications, its lab case
    "modules/appointments/pages/recall.tsx": {"DateTimeSent"},  # RecallReminder
    "modules/appointments/panels/appointment.tsx": {"DateTimeChecked", "DateTimeDue"},  # LabCase
    "modules/billing/cards/CareCredit.tsx": {"DateTimeCompleted", "DateTimeLastError"},  # SystemCareCreditResponse
    "modules/chart/rows.ts": {"DateTimeChecked", "DateTimeDue", "DateTimeSent"},  # LabCase
    "modules/family/insurance/PlansForFamily.tsx": {"DateTStamp"},  # PatPlanChange
    "modules/family/plan/AuditTrail.tsx": {"DateTStamp"},  # InsPlanChange
    "modules/forms/Forms.tsx": {"DateTime"},  # PatientFormRow
    "modules/insurance-verification/rows.ts": {"DateTimeRead"},  # VerificationPage.tsx has brought it into the practice's zone before
    "modules/medical/Panels.tsx": {"DateTStamp"},  # MedicationPat
    "modules/overview/visit.ts": {"DateTimeDue"},  # LabCase
}

# Where `toISOString` stands for a day alone, or for a clock that was moved into the practice's zone before.
MAY_ISO = {
    "ui/dates.ts",
    "modules/appointments/copy/words.ts",
    "modules/setup/security/tree.ts",
    "modules/tools/audit/trail.ts",
}

NAME = r"[A-Za-z_$][\w$]*"
CUT = re.compile(
    r"""\s*\??\.(?:(?:slice|substring)\(\s*(?:0\s*,\s*(?:10|13|16|19)|11(?:\s*,\s*\d+)?)\s*\)|split\("T"\)|startsWith\(\s*today\s*\))"""
)
# A pattern that takes the day out: /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(time ?? "")
TAKEN = re.compile(r"""/\^\(\\d\{4\}-[^/\n]*T[^/\n]*/\.exec\(""")
LEFT_OUT = re.compile(r"\.test\.|(^|/)(made-up|testing|invented)|(^|/)tests-|^api/")


def opening(text, end):
    """The place of the bracket that the one before `end` closes."""
    depth = 0
    for at in range(end - 1, -1, -1):
        if text[at] in ")]}":
            depth += 1
        elif text[at] in "([{":
            depth -= 1
            if depth == 0:
                return at
    return 0


def closing(text, start):
    """The place after the bracket that the one at `start` opens."""
    depth = 0
    for at in range(start, len(text)):
        if text[at] in "([{":
            depth += 1
        elif text[at] in ")]}":
            depth -= 1
            if depth == 0:
                return at + 1
    return len(text)


def receiver(text, end):
    """What stands before the dot at `end`: `row.of.DateTime`, `(one ?? other)`, `startedAt(row)`."""
    at = end
    while at > 0:
        if text[at - 1] in ")]":
            at = opening(text, at)
        elif re.match(r"[\w$]", text[at - 1]):
            while at > 0 and re.match(r"[\w$]", text[at - 1]):
                at -= 1
        else:
            return text[at:end]
        before = re.search(r"(\?\.|\.)$", text[:at])
        if before:
            at = before.start()
        elif at > 0 and not re.match(r"[\w$]", text[at - 1]) or re.search(r"\b(return|typeof|await)\s*$", text[:at]):
            return text[at:end]
    return text[at:end]


def given(text, name, before):
    """What the nearest `const name = …` before this place gives it."""
    found = None
    for found in re.finditer(rf"\b(?:const|let)\s+{re.escape(name)}\b(?:\s*:[^=\n]+)?\s*=\s*(?!\()", text[:before]):
        pass
    if not found:
        return ""
    end = at = found.end()
    while end < len(text) and text[end] != ";":
        end = closing(text, end) if text[end] in "([{" else end + 1
    return "" if "=>" in text[at:end].split("\n")[0] and "(" not in text[at:end].split("=>")[0] else text[at:end]


FUNCTION = re.compile(
    rf"(?:\bfunction\s+(?P<f>{NAME})\s*(?=\()|\bconst\s+(?P<c>{NAME})\s*=\s*(?:useCallback\(\s*)?(?=\([^()]*(?:\([^()]*\)[^()]*)*\)[^=;\n]*=>))"
)


def functions(text):
    """(name, its parameters, where its body begins, where it ends) of each function in the text."""
    for one in FUNCTION.finditer(text):
        start = one.end()
        head = closing(text, start)
        body = text.find("=>", head) + 2 if one["c"] else text.find("{", head)
        if one["f"]:
            # A type of an answer may have brackets of its own: `): { day: Day } {`
            after = re.compile(r"\{\n").search(text, head)
            body = after.start() if after else body
        at = body + len(text[body:]) - len(text[body:].lstrip())
        if at < len(text) and text[at] == "{":
            end = closing(text, at)
        else:
            end = at
            while end < len(text) and text[end] not in ";":
                end = closing(text, end) if text[end] in "([{" else end + 1
        yield one["f"] or one["c"], text[start:head], body, end


def turned(words):
    """Whether it is the practice's already."""
    return "inPractice(" in words or "zoned(" in words


def fields(words):
    return {one for one in re.findall(rf"(?<![\w$]){NAME}", words) if one in UTC}


def cuts(text):
    """(place, what is cut) of each day or time that is cut out of a text."""
    for one in CUT.finditer(text):
        yield one.start(), receiver(text, one.start())
    for one in TAKEN.finditer(text):
        yield one.start(), text[one.end() : closing(text, one.end() - 1) - 1]


def sources(text, at, words, own):
    """The UTC fields in what is cut; where it is a name alone, in what that name was given, and where it is a call, in what the function gives back."""
    found = set() if turned(words) else fields(words)
    if found:
        return found
    for name in re.findall(rf"(?<![\w$.])({NAME})\b(?!\s*[(.])", words):
        value = given(text, name, at)
        found |= set() if turned(value) else fields(value)
    for name in re.findall(rf"(?<![\w$])({NAME})\(", words):
        for body in own.get(name, ()):
            found |= set() if turned(body) else fields(body)
    return found


def imported(text, name, folder, files):
    """{the name here: the file and the name there} of what this file takes from others."""
    found = {}
    for what, where in re.findall(r"""import\s+(?:type\s+)?(\{[^}]*\}|\*\s+as\s+\w+)\s+from\s+["'](\.[^"']+)["']""", text):
        parts = [*folder.split("/")] if folder else []
        for part in where.split("/"):
            if part == "..":
                parts = parts[:-1]
            elif part != ".":
                parts.append(part)
        path = next((one for one in ("/".join(parts) + end for end in (".ts", ".tsx")) if one in files), None)
        if not path:
            continue
        if what.startswith("*"):
            found[what.split()[-1] + ".*"] = (path, None)
            continue
        for one in what.strip("{}").split(","):
            names = re.findall(NAME, one.replace("type ", ""))
            if names:
                found[names[-1]] = (path, names[0])
    return found


def day_faults(files):
    """What of these files ({name: text}) cuts a day out of UTC."""
    files = {name: text for name, text in files.items() if not LEFT_OUT.search(name)}
    bodies, cutters = {}, {}
    for name, text in files.items():
        for function, parameters, start, end in functions(text):
            body = text[start:end]
            if body.count("\n") < 12:
                bodies.setdefault(name, {}).setdefault(function, []).append(body)
            own = {one for one in re.findall(rf"(?<![\w$.]){NAME}", re.sub(r":[^,()]*", "", parameters))}
            for _, words in cuts(body):
                cut = set(re.findall(rf"(?<![\w$.]){NAME}\b(?!\s*\()", words)) & own
                # It asks first whether it ends in Z, and then brings it into the practice's zone.
                if cut and 'endsWith("Z")' not in body and not fields(words):
                    cutters.setdefault(name, set()).add(function)
    found = []

    def say(name, text, at, field):
        if field not in MAY.get(name, ()):
            line = text.count("\n", 0, at) + 1
            found.append(f"{name}:{line}: {field} can be in UTC, and then the day in it is not the practice's: inPractice(…).day (app/clock.tsx)")

    for name, text in files.items():
        # A comment does nothing.
        text = re.sub(r"(?m)^[ \t]*(//|/?\*).*$", "", text)
        known = imported(text, name, name.rpartition("/")[0], files)
        own = dict(bodies.get(name, {}))
        mine = {one: one for one in cutters.get(name, ())}
        for here, (path, there) in known.items():
            if there is None:
                own.update({one: all_ for one, all_ in bodies.get(path, {}).items()})
                mine.update({f"{here[:-2]}.{one}": one for one in cutters.get(path, ())})
            else:
                if there in bodies.get(path, {}):
                    own[here] = bodies[path][there]
                if there in cutters.get(path, ()):
                    mine[here] = there
        for at, words in cuts(text):
            for field in sorted(sources(text, at, words, own)):
                say(name, text, at, field)
        for cutter in mine:
            for call in re.finditer(rf"(?<![\w$.]){re.escape(cutter)}\((?!\s*\{{)", text):
                words = text[call.end() : closing(text, call.end() - 1) - 1]
                if re.search(r"\bfunction\s+$", text[: call.start()]):
                    continue
                for field in sorted(set() if turned(words) else fields(words)):
                    say(name, text, call.start(), field)
        for iso in re.finditer(r"\.toISOString\(\)\s*\.(?:slice|substring)\(\s*0\s*,\s*10\s*\)", text):
            if name not in MAY_ISO:
                line = text.count("\n", 0, iso.start()) + 1
                found.append(f"{name}:{line}: toISOString gives the day in UTC: the practice's is inPractice(…).day (app/clock.tsx)")
    return sorted(set(found))


def unused(files):
    """A place that may, and is there no more."""
    return [f"{name}: {field} stands in MAY, and nothing there names it" for name, all_ in sorted(MAY.items()) for field in sorted(all_) if field not in files.get(name, "")] + [
        f"{name} stands in MAY_ISO without need" for name in sorted(MAY_ISO) if "toISOString()" not in files.get(name, "")
    ]


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "web" / "src").resolve()
    files = {
        path.relative_to(src).as_posix(): path.read_text(encoding="utf-8") for path in sorted(src.rglob("*")) if path.suffix in (".ts", ".tsx")
    }
    found = day_faults(files) + unused(files)
    for one in found:
        print(one)
    if found:
        sys.exit(1)
    print(f"{len(files)} files, no day cut out of UTC")


if __name__ == "__main__":
    main()
