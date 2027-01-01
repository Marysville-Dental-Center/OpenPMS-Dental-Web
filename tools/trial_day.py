#!/usr/bin/env python3
"""Fills some days of the API's trial server with made-up patients and appointments, so that there is something to see. It asks the API and never a database.

It refuses a server that doesn't say of itself that it is a trial. Run: python3 tools/trial_day.py <folder of the trial> [days]
"""
import datetime
import http.client
import json
import ssl
import sys
from pathlib import Path

FIRST = "Anna Ben Cora Dan Ella Finn Gia Hugo Iris Jack Kira Leo Mia Noah Olga Paul".split()
LAST = "Sample Example Specimen Mockup Testa Placeholder".split()
NOTES = ["", "", "Prefers mornings", "Crown, upper right", "Bring the night guard", ""]


class Api:
    def __init__(self, folder):
        info = dict(line.split("=", 1) for line in (folder / "trial-info.txt").read_text().splitlines() if "=" in line)
        tls = ssl.create_default_context(cafile=folder / "ca/ca.pem")
        tls.load_cert_chain(folder / "ca/program.pem", folder / "ca/program-key.pem")
        self.http = http.client.HTTPSConnection(info["ApiAddress"], context=tls, timeout=60)
        self.mark = info["ApiMarkHeader"]
        self.headers = {"Content-Type": "application/json"}

    def ask(self, method, path, body=None):
        self.http.request(method, f"/api/v1{path}", json.dumps(body) if body is not None else None, self.headers)
        answer = self.http.getresponse()
        data = json.loads(answer.read() or "null")
        if not answer.getheader(self.mark):
            sys.exit("This server doesn't say that it is a trial. Nothing more is asked of it.")
        if answer.status >= 400:
            sys.exit(f"{method} {path}: {answer.status} {data.get('code')} {data.get('detail', '')} {data.get('errors', '')}")
        return data


def patient(n, first):
    return {
        "FName": first,
        "LName": LAST[n % len(LAST)],
        "HmPhone": f"555-01{n:02}",
        "Birthdate": f"{1950 + 4 * n}-0{1 + n % 9}-1{n % 10}",
        "DuplicateOk": True,
    }


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    api = Api(Path(sys.argv[1]))
    days = int(sys.argv[2]) if len(sys.argv) > 2 else 5
    user = next(u for u in api.ask("GET", "/auth/signinscreen")["Users"] if u["UserName"] == "trial.admin")
    session = {"Method": "Client", "AuthMethod": "Other", "UserNum": user["UserNum"], "SessionName": "trial_day.py"}
    api.headers["Authorization"] = f"Bearer {api.ask('POST', '/auth/sessions', session)['AccessToken']}"

    lists = {one["Name"]: one["Rows"] for one in api.ask("GET", "/referencedata?Lists=Operatories,Providers,Defs")["Items"]}
    chairs = [o["OperatoryNum"] for o in lists["Operatories"] if not o["IsHidden"]]
    providers = [p["ProvNum"] for p in lists["Providers"] if not p["IsHidden"]]
    status = {d["ItemValue"]: d["DefNum"] for d in lists["Defs"] if d["Category"] == "ApptConfirmed"}
    people = [api.ask("POST", "/patients", patient(n, first))["PatNum"] for n, first in enumerate(FIRST)]
    made = 0
    today = datetime.date.today()
    for date in (today + datetime.timedelta(days=day) for day in range(days)):
        for c, chair in enumerate(chairs):
            minute = 8 * 60 + 30 * (c % 3)
            while minute < 16 * 60:
                length = [30, 60, 90][(made + c) % 3]
                appointment = {
                    "PatNum": people[made % len(people)],
                    "AptStatus": "Scheduled",
                    "AptDateTime": datetime.datetime.combine(date, datetime.time(minute // 60, minute % 60)).astimezone().isoformat(),
                    "Op": chair,
                    "Pattern": "/" + "X" * (length // 5 - 2) + "/",
                    "ProvNum": providers[made % len(providers)],
                    "Note": NOTES[made % len(NOTES)],
                    "Confirmed": status[["NotCalled", "Unconfirmed", "Confirmed", "LeftMsg"][made % 4]],
                }
                api.ask("POST", "/appointments", appointment)
                made += 1
                minute += length + [0, 30, 60][made % 3]
    print(f"{len(people)} patients, {made} appointments, {days} days from {today} on")


if __name__ == "__main__":
    main()
