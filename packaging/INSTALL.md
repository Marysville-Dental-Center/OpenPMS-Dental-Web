# Setting up the web app of Open PMS - Dental

From a server that has the OpenPMS API to the first browser. The commands are typed on the server, one line after the other. `openpms-web.corp.example.com`,
`dc.corp.example.com`, `192.0.2.0/24` and `pat` are examples: put in your own.

**In beta. You can try it now, at your own risk.** Begin with [looking only](#looking-only) or with made-up patients, and keep a backup of the practice's database.
What isn't built yet stands at the top of the [README](../README.md).

## What you need

- **The OpenPMS API, version 1.1.0 or later,** running: [its own guide](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API-Service/blob/main/packaging/INSTALL.md).
- **A computer** with Ubuntu 24.04, Ubuntu 26.04 or Debian 13, 64-bit Intel or AMD: the API's own, or one beside it.
- **A Windows domain.** Everybody signs in with their Windows account. Without a domain nobody can.
- **A name** for the web app in the practice's DNS, a name of its own, such as `openpms-web.corp.example.com`.
- **An authority whose certificates the practice's computers trust,** and somebody who can sign with it. Two certificates are needed: one that browsers see, and one by
  which the API knows the web app.

It keeps no data of patients, and has no database. So there is nothing to back up but its settings, which the setup can ask for again.

## 1. Install

**The package:** take the newest beta from the [releases](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-Web/releases). Is there none yet, or would you rather build it yourself?
[Building the package](#building-the-package).

**Check a package from the releases first:** that GitHub built it from this project. Put the package and its `.sigstore.json` file into one folder on the server, and there,
with the version's number in all three places:

```
sudo apt install cosign
cosign verify-blob-attestation --new-bundle-format --bundle openpms-web_<version>_amd64.deb.sigstore.json --type slsaprovenance1 \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity https://github.com/Marysville-Dental-Center/OpenPMS-Dental-Web/.github/workflows/release.yml@refs/tags/v<version> \
  openpms-web_<version>_amd64.deb
```

It has to end with `Verified OK`. Otherwise don't install it. Ubuntu 24.04 has no package of cosign: take it from [its own project](https://github.com/sigstore/cosign/releases).

Then, in the same folder:

```
sudo apt install ./openpms-web_<version>_amd64.deb
sudo openpms-web-setup new
```

It asks for the name, the port (8443), the API, the domain controller, the domain's short name, and **who may open the page**. Name one computer's address first, and
the practice's network when you are content. Everybody else is refused by the service itself, whatever a firewall lets through. The internet never belongs there.

**Has this computer nginx already,** for other sites? Then answer `yes` to its question, and the web app gets a name without a port: [Behind nginx](#behind-nginx).

It makes two keys, which are sealed to this computer at once and never shown, and writes two requests into `/etc/openpms-web/requests`.

## 2. The two certificates

Have the practice's authority sign both requests: `browsers.csr` for a server with the web app's name, `api-client.csr` for a client. Put into one folder:

| File | What |
|---|---|
| `browsers.pem` | The certificate for browsers, with those between it and the authority |
| `api-client.pem` | The one for the API, in the same way |
| `office-ca.pem` | The authority's own certificate. The API's and the domain controller's have to come from it too |

```
sudo openpms-web-setup take <the folder>
```

A certificate for another key, another name or from another authority isn't taken, and it says why.

## 3. Let the API know it

On the API's server, with `api-client.pem` copied to `/tmp` there. `pat` has the permission Security Admin in Open PMS:

```
sudo openpms-api-setup clients --as pat register --name "Open PMS web app" --kind Workstation --authenticates-users --serves-browsers /tmp/api-client.pem
```

It must answer that it signs users in and that it serves browsers. Write its number down: with it this client alone can be shut out (`revoke`). It counts within
a minute, so wait that long before the next step. The web app has no
permissions of its own. What somebody may do is what Open PMS gives them, and the API checks it each time.

## 4. Look, then start

```
sudo openpms-web-setup check
sudo openpms-web-setup update
```

`check` changes nothing. `NO` has to be put right; `look` is for you to judge. `update` looks once more, starts the service and waits until it answers. Then open
`https://openpms-web.corp.example.com:8443` on the computer that you named.

## Behind nginx

For a server on which nginx answers at port 443 for other sites too. nginx has the certificate for the browsers, and the web app listens at a port that only this
computer itself reaches. The steps are the same, but for these:

- `new` asks no longer who may open the page, makes no key and no request for the browsers, and `take` wants only `api-client.pem` and `office-ca.pem`.
- **The certificate for the browsers** is made for nginx as those of its other sites, and renewed in the same way.
- **The site,** after `update`. Fill in your name, the two files of the certificate and the port:

```
sudo cp /usr/lib/openpms-web/release/nginx-site.example /etc/nginx/sites-available/openpms-web.conf
sudo nano /etc/nginx/sites-available/openpms-web.conf
sudo ln -s ../sites-available/openpms-web.conf /etc/nginx/sites-enabled/openpms-web.conf
sudo nginx -t
```

**Only if that says `test is successful`:** `sudo systemctl reload nginx`. Otherwise take the link out at once, `sudo rm /etc/nginx/sites-enabled/openpms-web.conf`, and run
`sudo nginx -t` again. nginx goes on with what it has, but with a broken file there it wouldn't start any more after the next restart of the computer, and all its sites
would be gone.

What is different then:

- **Everybody who reaches this computer can open the sign-in page,** and nobody gets further without a Windows account that belongs to a user of Open PMS. To let only some
  computers or networks in, take the signs before `allow` and `deny` out in the site.
- **Leave the two lines about the logs as they are.** Addresses have patients' numbers, and some searches a name. They would stand in nginx's files.
- nginx says whose browser asks (`X-Real-IP`). Don't change that line: it has to set the header, as in the example.
- **A name that no site has** goes to the site that says `default_server`, and if none does, to the first file in `sites-enabled`, which may be this one. The web app answers
  only to its own name, so whoever asks by another one reads that the server isn't known by that name. If that should be another site, say `default_server` there.

To begin with looking only, before anybody can open the page: `sudo openpms-web-setup reading-only on` after `new`.

## Looking only

```
sudo openpms-web-setup reading-only on
```

Everything can be looked at, and the server passes no save on. Everybody has to sign in again. It is good for the first days, and as a brake when something seems
wrong: nobody loses the web app meanwhile. `off` turns it off.

## Every day

| | |
|---|---|
| How is it? | `sudo openpms-web-setup status`. A check runs every 5 minutes too, and shows in `systemctl --failed` |
| Who may open it | `sudo openpms-web-setup allow 192.0.2.0/24`: all addresses, with blanks between them. They replace those of before. Scanners and printers that the web app uses have to be in it too. Behind nginx its site says who may open the page, and this command only which scanners and printers the web app reaches |
| What was saved through it | Open PMS's Audit Trail names the computer of each line: `Web app` and the browser's address. And each request is a line in the system's log, with the time, the operation and the user's number, never a name: `journalctl -u openpms-web -o short-iso` |
| Certificates | `status` says from 30 days before the end that one runs out. `sudo openpms-web-setup request` writes new requests for the same keys; then step 2, and for the API's also step 3. Then `sudo systemctl restart openpms-web`, and only after it shut out the older of the two clients: the one whose SHA-256 isn't that of `/etc/openpms-web/api-client.pem` |

## A new version

Put the package and its `.sigstore.json` file into one folder. Everybody in the web app is signed out, so do it when nobody works:

```
sudo openpms-web-setup update openpms-web_<version>_amd64.deb
```

It checks that the project built it, looks at everything that the new version needs, and changes over. If the new version doesn't come up, the one before runs again by
itself. By hand, at any time: `sudo openpms-web-setup back`. Nothing that was saved is lost either way, as all of it is at the API.

## Sign-in with the Windows account

Without it people type their name and the password of their Windows account. With it a computer of the domain signs them in by itself.

1. On the domain controller: a service account for this alone, without an end and with AES keys only, and its key table. With Samba, as its administrator:

```
samba-tool user create svc-openpms-web --random-password
samba-tool user setexpiry svc-openpms-web --noexpiry
net ads enctypes set svc-openpms-web 24
samba-tool spn add HTTP/openpms-web.corp.example.com svc-openpms-web
samba-tool user setpassword svc-openpms-web --random-password
samba-tool domain exportkeytab openpms-web.keytab --principal=HTTP/openpms-web.corp.example.com
```

2. On the web app's server, with that file: `sudo openpms-web-setup windows-sign-in openpms-web.keytab CORP.EXAMPLE.COM`. Then delete the file as it says.
3. In the domain's policies for Chrome and Edge, **AuthServerAllowlist**: the web app's name, without the port. Without it the browser shows nothing, and the form comes.

**Not tried yet:** a Windows computer in a real domain, and a domain controller of Microsoft's.

## Building the package

On the same system as the server's, or an older one, as a user without rights on the server. It needs Rust 1.93 or later, Node.js 22.12 or later, and the packages
`libkrb5-dev` and `libclang-dev`:

```
git clone https://github.com/Marysville-Dental-Center/OpenPMS-Dental-Web && cd OpenPMS-Dental-Web
(cd web && npm ci --ignore-scripts && npm run build)
cargo build --release --locked -p web-server --features kerberos
packaging/build-deb.sh target/release/web-server "$(target/release/web-server --version)" out
```

The package is in `out`. A package built by hand can't update itself: for a new version, build and install again.

## Away with it

```
sudo systemctl disable --now openpms-web openpms-web-healthcheck.timer
```

Behind nginx first take its link out of `/etc/nginx/sites-enabled`, then `sudo nginx -t` and `sudo systemctl reload nginx`.

What the package does by itself: installing it makes the user `openpms-web`, who can't sign in, and puts files into `/usr/lib/openpms-web`, `/usr/sbin` and
`/usr/share/doc/openpms-web`. Nothing runs, and no unit is there before `update`. `sudo apt remove openpms-web` takes these files away and **leaves what runs**: the program in
`/opt/openpms-web`, the units in `/etc/systemd/system`, the settings in `/etc/openpms-web`, the keys in `/etc/credstore.encrypted`, and the user. So stop the service first, as above.

On the API's server revoke its client by its number. Nothing else depends on it.
