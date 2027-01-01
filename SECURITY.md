# Security policy

This web app will show and change a dental practice's records, so a security problem in it matters. Thank you for reporting one privately.

## Reporting a vulnerability

- Report it privately through GitHub: the repository's **Security** tab, **Report a vulnerability**. Only the maintainers see the report.
- If that button is not shown, open an issue that asks for a private contact and says nothing about the problem itself.
- Never put patient data in a report: no names, birth dates, phone numbers, notes or images. Use made-up data (555-01xx phone numbers,
  example.com addresses) to show the problem.
- Say which release or commit you found it in, what an attacker can do, and the steps to reproduce it.

We acknowledge a report within seven days, keep you told of progress, and credit you in the release notes unless you ask us not to. Please
give us a reasonable time to release a fix before you publish the details.

## Supported versions

There is no release yet. Until there is one, fixes go into `main`.

## Scope

This repository: the web server, the page in the browser, and the helper program for Windows. The
[Windows app](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) and the OpenPMS API have their own policies. What the web app defends
against and how: [the design, section 15](docs/design.md#15-security).
