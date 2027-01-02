#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# The package on a clean virtual computer, with the real system around it: systemd, the OpenPMS API with a new practice, and a made-up domain (Samba).
#
#   packaging/test/on-vm.sh VM IMAGE API_PACKAGE WEB_PACKAGE FOLDER
#
#   VM            packaging/test/vm.sh of the API's repository, which makes the computer and says what it needs
#   IMAGE         the cloud image of a system that the API's package is for
#   API_PACKAGE   openpms-api_<version>_amd64.deb, 1.1.0 or later
#   WEB_PACKAGE   openpms-web_<version>_amd64.deb
#   FOLDER        a new folder for the computer. KEEP=1 leaves it running when a test fails
#
# NGINX=1 puts nginx in front, with the example site.
#
# Every name, number and password is made up. The computer reaches nothing but the package sources.
# shellcheck disable=SC2015 # `one && two || bad`: bad when either isn't so, which is what is meant
set -euo pipefail

ok() { echo "ok    $*"; }
bad() {
  echo "FAIL  $*" >&2
  exit 1
}
part() { echo "== $*"; }

outside() {
  local image="$2" api="$3" web="$4" one
  vm="$1" folder="$5" # not local: they are needed at the end too
  trap 'rc=$?; if [ "$rc" != 0 ] && [ "${KEEP:-}" = 1 ]; then echo "on-vm: the computer in $folder runs on"; elif [ -d "$folder" ]; then bash "$vm" down "$folder"; fi; exit "$rc"' EXIT
  part "a clean computer"
  bash "$vm" up "$folder" "$image" "${MEGABYTES:-3072}"
  cp "$api" "$folder/api.deb"
  cp "$web" "$folder/web.deb"
  bash "$vm" copy "$folder" "$folder/api.deb" "$folder/web.deb" "${BASH_SOURCE[0]}"
  [ -z "${NGINX:-}" ] || bash "$vm" run "$folder" touch /root/nginx
  for one in practice domain setup sign_in save who_may_open reading_only update windows; do bash "$vm" run "$folder" bash /root/on-vm.sh --inside "$one"; done
  part "after a restart of the computer"
  bash "$vm" restart "$folder"
  bash "$vm" run "$folder" bash /root/on-vm.sh --inside again
  echo "on-vm: all of it passed"
}

# ------------------------------------------------------------------------------------------------------------------ inside
API=openpms.example.com
WEB=openpms-web.corp.example.com
DC=dc.corp.example.com
HERE=192.0.2.15
REALM=CORP.EXAMPLE.COM
WORK=/root/work
if [ -f /root/nginx ]; then PAGE=https://$WEB HERE_IT_IS=http://127.0.0.1:8447; else PAGE=https://$WEB:8443 HERE_IT_IS=https://127.0.0.1:8443; fi
# For a domain that lives for some minutes on a computer that nobody can reach.
PASSWORD=Made-up-4711-Word

expect() { # 0|1, text, command: whether it ends well, and what it must say
  local want="$1" text="$2" said rc=0
  shift 2
  said="$("$@" 2>&1)" || rc=1
  [ "$rc" = "$want" ] || { echo "$said"; bad "$* ended with $rc"; }
  [ -z "$text" ] || grep -qF -- "$text" <<<"$said" || { echo "$said"; bad "$* didn't say: $text"; }
  ok "$* $([ "$want" = 0 ] || echo "(refused) ")${text:+… $text}"
}
q() { mariadb -N -B "$@"; }
database() { sed -nE "s/^$1=.*localhost\/([^?]*).*/\1/p" /etc/openpms-api/api.env; }
value() { python3 -I -c 'import json,sys; v=json.load(open(sys.argv[1])); [v := v[k] for k in sys.argv[2].split(".")]; print(v)' "$1" "$2"; }

# A request as the page sends it. The answer goes to $WORK/answer, its status to the output.
ask() { # method path [body] [curl's arguments...]
  local method="$1" path="$2" body="${3:-}" with=()
  shift 2
  [ $# = 0 ] || shift
  [ ! -f "$WORK/session" ] || with+=(-H "Openpms-Session: $(value "$WORK/session" SessionId)" -H "Openpms-Csrf: $(value "$WORK/session" CsrfToken)")
  [ -z "$body" ] || with+=(-H 'Content-Type: application/json' --data-binary "$body")
  curl -sS --max-time 20 --cacert "$WORK/ca.pem" -b "$WORK/cookies" -c "$WORK/cookies" -X "$method" -H 'Sec-Fetch-Site: same-origin' \
    -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" "${with[@]}" "$@" -o "$WORK/answer" -w '%{http_code}' "$PAGE$path"
}
sign_in() { # password
  rm -f "$WORK/session" "$WORK/cookies"
  local status
  status="$(ask POST /app/signin "{\"UserName\":\"zoe\",\"Password\":\"$1\"}" -H 'Openpms-Csrf: signin')"
  [ "$status" != 200 ] || cp "$WORK/answer" "$WORK/session"
  echo "$status"
}

inside_practice() {
  part "the API, with a new practice"
  mkdir -p "$WORK"
  printf '%s %s %s\n' "$HERE" "$API" "$DC $WEB" >>/etc/hosts
  apt-get -q update >"$WORK/apt.log" 2>&1
  DEBIAN_FRONTEND=noninteractive apt-get install -q -y /root/api.deb >>"$WORK/apt.log" 2>&1 || { tail "$WORK/apt.log"; bad "the API's package"; }
  printf '%s\n' "practice=Example Dental" "server_name=$API" "address=$HERE" allowed_from=192.0.2.0/24 domain=corp.example.com time_zone=America/New_York >"$WORK/answers"
  expect 0 "The service runs, with an empty practice" openpms-api-setup new --answers "$WORK/answers"
  cat >"$WORK/facts" <<EOF
{"Format": "openpms-windows-account/1", "ReadAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)", "Path": "LDAP://DC=corp,DC=example,DC=com",
 "PathName": "DC=corp,DC=example,DC=com", "PathGuid": "5f0c2a7e-1111-4c3b-9d2e-000000000001", "AskedFor": "zoe",
 "Account": {"Name": "zoe", "DisplayName": "Zoe Synthetic", "IsEnabled": true}}
EOF
  (sleep 2; echo yes; sleep 1) | script -qec "openpms-api-setup administrator zoe --facts $WORK/facts" /dev/null >"$WORK/administrator.log" || { cat "$WORK/administrator.log"; bad "the administrator"; }
  ok "zoe is the practice's administrator"
  # The practice's authority, which signs for the domain controller and the web app here.
  systemd-creds decrypt --name=ca-key /etc/credstore.encrypted/openpms-setup.ca-key.cred "$WORK/ca.key"
  cp /etc/openpms-api/tls/office-ca.pem "$WORK/ca.pem"
}
signed() { # request, use, out, [name]
  { echo "basicConstraints=critical,CA:FALSE"; echo "extendedKeyUsage=$2"; [ -z "${4:-}" ] || echo "subjectAltName=DNS:$4"; } >"$WORK/ext"
  openssl x509 -req -in "$1" -CA "$WORK/ca.pem" -CAkey "$WORK/ca.key" -set_serial "0x4$(openssl rand -hex 15)" -days "${DAYS:-365}" -extfile "$WORK/ext" -out "$3" 2>/dev/null
}
inside_domain() {
  part "a domain"
  DEBIAN_FRONTEND=noninteractive apt-get install -q -y samba samba-ad-dc winbind krb5-user >>"$WORK/apt.log" 2>&1 || { tail "$WORK/apt.log"; bad "Samba"; }
  systemctl disable --now smbd nmbd winbind samba-ad-dc >/dev/null 2>&1 || true
  rm -f /etc/samba/smb.conf
  samba-tool domain provision --realm="$REALM" --domain=EXAMPLE --server-role=dc --host-name=dc --dns-backend=NONE --adminpass="$PASSWORD" \
    --option="kdc default domain supported enctypes = aes256-cts-hmac-sha1-96" >"$WORK/provision.log" 2>&1 || { tail "$WORK/provision.log"; bad "the domain"; }
  install -d /etc/samba/tls
  openssl req -new -newkey rsa:2048 -nodes -subj "/CN=$DC" -keyout /etc/samba/tls/key.pem -out "$WORK/dc.csr" 2>/dev/null
  signed "$WORK/dc.csr" serverAuth /etc/samba/tls/cert.pem "$DC"
  cp "$WORK/ca.pem" /etc/samba/tls/ca.pem
  chmod 600 /etc/samba/tls/key.pem
  sed -i "/^\[global\]/a\	server services = -dns, -dnsupdate\n	tls enabled = yes\n	tls certfile = /etc/samba/tls/cert.pem\n	tls keyfile = /etc/samba/tls/key.pem\n	tls cafile = /etc/samba/tls/ca.pem" /etc/samba/smb.conf
  cat >/etc/krb5.conf <<EOF
[libdefaults]
  default_realm = $REALM
  dns_lookup_realm = false
  dns_lookup_kdc = false
  dns_canonicalize_hostname = false
  rdns = false
  permitted_enctypes = aes256-cts-hmac-sha1-96 aes128-cts-hmac-sha1-96
[realms]
  $REALM = {
    kdc = $HERE
  }
[domain_realm]
  .corp.example.com = $REALM
EOF
  systemctl unmask samba-ad-dc >/dev/null 2>&1 || true
  systemctl enable --quiet --now samba-ad-dc
  local _
  for _ in $(seq 60); do if openssl s_client -connect "$DC:636" -CAfile "$WORK/ca.pem" -verify_return_error </dev/null >/dev/null 2>&1; then break; fi; sleep 1; done
  samba-tool user create zoe "$PASSWORD" >/dev/null
  ok "the directory answers over LDAPS, and zoe has an account"
}
# The example site, with this computer's names and certificate.
inside_nginx() {
  part "nginx in front"
  DEBIAN_FRONTEND=noninteractive apt-get install -q -y --no-install-recommends nginx >>"$WORK/apt.log" 2>&1 || { tail "$WORK/apt.log"; bad "nginx"; }
  nginx -v 2>&1 | sed 's/^/      /'
  install -d -m 755 /etc/ssl/openpms-web
  openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj "/CN=$WEB" -keyout /etc/ssl/openpms-web/key.pem -out "$WORK/nginx.csr" 2>/dev/null
  signed "$WORK/nginx.csr" serverAuth /etc/ssl/openpms-web/cert.pem "$WEB"
  rm -f /etc/nginx/sites-enabled/default
  install -m 644 /usr/lib/openpms-web/release/nginx-site.example /etc/nginx/sites-available/openpms-web.conf
  ln -s ../sites-available/openpms-web.conf /etc/nginx/sites-enabled/openpms-web.conf
  nginx -t 2>"$WORK/nginx.log" || { cat "$WORK/nginx.log"; bad "the example site"; }
  systemctl reload nginx
  ok "the example site is good, and in use"
}
inside_setup() {
  part "the web app's package, and its setup"
  DEBIAN_FRONTEND=noninteractive apt-get install -q -y --no-install-recommends /root/web.deb >>"$WORK/apt.log" 2>&1 || { tail "$WORK/apt.log"; bad "the package"; }
  [ ! -e /opt/openpms-web ] && [ ! -e /etc/openpms-web ] && [ ! -e /etc/systemd/system/openpms-web.service ] || bad "the package put something to work"
  ok "installed, and nothing runs"
  expect 1 "is missing" openpms-web-setup check
  printf '%s\n' "web_name=$WEB" "api=$API:8090" "directory=$DC" short=EXAMPLE allowed=192.0.2.77 >"$WORK/web-answers"
  if [ -f /root/nginx ]; then
    echo proxy=yes >>"$WORK/web-answers"
    expect 0 "The certificate for the browsers is nginx's" openpms-web-setup new --answers "$WORK/web-answers"
    [ ! -e /etc/openpms-web/requests/browsers.csr ] && [ ! -e /etc/credstore.encrypted/openpms-web.web-key.cred ] || bad "a key or a request for browsers was made"
    # Before the first start already.
    expect 0 "It counts from the first start on" openpms-web-setup reading-only on
  else
    expect 0 "Two requests are in" openpms-web-setup new --answers "$WORK/web-answers"
  fi
  ! grep -rlIE '^-----BEGIN .*PRIVATE KEY' /etc/openpms-web /etc/credstore.encrypted /opt /run 2>/dev/null | grep -v /run/credentials/ || bad "a key lies open"
  ok "no key lies open"
  mkdir -p "$WORK/certificates"
  cp "$WORK/ca.pem" "$WORK/certificates/office-ca.pem"
  if [ ! -f /root/nginx ]; then
    signed /etc/openpms-web/requests/browsers.csr serverAuth "$WORK/certificates/browsers.pem" other.example.com
    expect 1 "isn't for the name $WEB" openpms-web-setup take "$WORK/certificates"
    signed /etc/openpms-web/requests/browsers.csr serverAuth "$WORK/certificates/browsers.pem" "$WEB"
  fi
  signed /etc/openpms-web/requests/api-client.csr serverAuth "$WORK/certificates/api-client.pem"
  expect 1 "isn't meant for this use" openpms-web-setup take "$WORK/certificates"
  signed /etc/openpms-web/requests/api-client.csr clientAuth "$WORK/certificates/api-client.pem"
  expect 0 "api-client.pem is taken" openpms-web-setup take "$WORK/certificates"
  expect 1 "register it as a client" openpms-web-setup update
  [ ! -e /opt/openpms-web/openpms-web ] || bad "it was put to work all the same"
  install -m 644 /etc/openpms-web/api-client.pem /tmp/api-client.pem
  # shellcheck disable=SC2329 # expect calls it
  register() { openpms-api-setup clients --as Admin register --name "Open PMS web app" --kind Workstation --authenticates-users "$@" /tmp/api-client.pem; }
  expect 0 "" register
  expect 1 "serves browsers" openpms-web-setup check
  expect 0 "" register --serves-browsers
  # The API looks at its clients anew within a minute.
  local began=$SECONDS
  for _ in $(seq 30); do ! openpms-web-setup check >/dev/null 2>&1 || break; sleep 2; done
  echo "      the API knew it after $((SECONDS - began)) seconds"
  expect 0 "runs: $PAGE/" openpms-web-setup update
  expect 0 "reaches the API" openpms-web-setup status
  systemctl start openpms-web-healthcheck || bad "the health check"
  ok "the health check"
  systemd-analyze security --no-pager openpms-web | tail -n 1
  [ -f /root/nginx ] || return 0
  inside_nginx
  ss -ltnH "( sport = :8447 )" | grep -q '127.0.0.1:8447' && [ "$(ss -ltnH '( sport = :8447 )' | wc -l)" = 1 ] || bad "it listens elsewhere too"
  ok "only this computer itself reaches the web app without nginx"
  [ "$(sign_in "$PASSWORD")" = 200 ] && [ "$(value "$WORK/session" ReadingOnly)" = True ] && [ "$(patient Early)" = 403 ] || bad "it saves from the first start"
  ok "looking only from the first start"
  expect 0 "has started again" openpms-web-setup reading-only off
}
inside_sign_in() {
  part "signing in with name and password"
  [ "$(sign_in Wrong-word-1)" = 401 ] || { cat "$WORK/answer"; bad "a wrong password"; }
  ok "a wrong password is refused"
  [ "$(sign_in "$PASSWORD")" = 200 ] || { cat "$WORK/answer"; bad "the right password"; }
  ok "the right one lets $(value "$WORK/session" User.UserName) in"
  [ "$(ask GET /)" = 200 ] && grep -q '<div id=' "$WORK/answer" || bad "the page"
  ok "the page comes"
}
patient() { ask POST /api/v1/patients "{\"LName\":\"$1\",\"FName\":\"Ann\",\"Birthdate\":\"1980-02-03\"}"; }
count() { q "$(database API_DATABASE_URL)" -e "SELECT COUNT(*) FROM patient WHERE LName = '$1'"; }
inside_save() {
  part "a save, and what is written down of it"
  [ "$(patient Synthetic)" = 201 ] || { cat "$WORK/answer"; bad "a new patient"; }
  [ "$(count Synthetic)" = 1 ] || bad "the patient isn't there"
  ok "a patient is saved through the web app"
  [ "$(q "$(database API_DATABASE_URL)" -e "SELECT COUNT(*) FROM securitylog WHERE CompName = 'Web app $HERE'")" -ge 2 ] || bad "the Audit Trail doesn't name the web app"
  ok "Open PMS's Audit Trail has the sign-in and the patient, from \"Web app $HERE\""
  journalctl -u openpms-web -o cat | grep -q '"createPatient"' || bad "the web app's log hasn't the save"
  ! journalctl -u openpms-web -o cat | grep -qiE "synthetic|zoe|$PASSWORD" || bad "a name stands in the log"
  ok "the web app's log has the operation, and no name"
}
# Two computers, and one that pretends. And what nginx writes down.
whose_browser() {
  local direct answer big
  sign_in_from() { # address of this computer, curl's arguments...
    local from="$1"
    shift
    curl -sS --max-time 20 --interface "$from" --cacert "$WORK/ca.pem" -H 'Sec-Fetch-Site: same-origin' -H 'Openpms-Csrf: signin' -H 'Content-Type: application/json' "$@" \
      --data-binary "{\"UserName\":\"zoe\",\"Password\":\"$PASSWORD\"}" -o /dev/null -w '%{http_code}' "$PAGE/app/signin"
  }
  ip addr add 192.0.2.16/24 dev "$(ip -o route get 192.0.2.1 | sed -nE 's/.* dev ([^ ]+) .*/\1/p')"
  [ "$(sign_in_from 192.0.2.16)" = 200 ] && [ "$(sign_in_from 192.0.2.16 -H 'X-Real-IP: 203.0.113.9')" = 200 ] || bad "signing in from another address"
  seen() { q "$(database API_DATABASE_URL)" -e "SELECT COUNT(*) FROM securitylog WHERE CompName = 'Web app $1'"; }
  [ "$(seen 192.0.2.16)" = 2 ] && [ "$(seen 203.0.113.9)" = 0 ] && [ "$(seen 127.0.0.1)" = 0 ] || bad "the Audit Trail has other addresses"
  ok "each computer stands in the Audit Trail with its own address, also one that writes another into the header"
  direct="$(curl -s -o /dev/null -w '%{http_code}' -H "Host: $WEB" http://127.0.0.1:8447/app/signin)"
  [ "$direct" = 400 ] || bad "a request without the header: $direct"
  ok "a request that says not whose it is gets nothing"
  sign_in "$PASSWORD" >/dev/null
  answer="$(timeout 5 curl -sN --cacert "$WORK/ca.pem" -b "$WORK/cookies" -H 'Sec-Fetch-Site: same-origin' "$PAGE/app/events?Session=$(value "$WORK/session" SessionId)" || true)"
  grep -q '^event:' <<<"$answer" || { echo "$answer"; bad "the changes of others don't come through nginx at once"; }
  ok "the changes of others come through at once"
  # A file larger than what nginx keeps in memory, and a search with a name, while the web app is there and while it isn't.
  big="$WORK/big"
  head -c 30000000 /dev/zero >"$big"
  ask POST "/api/v1/documents/Files?X=Secretname" "" -H 'Content-Type: application/octet-stream' --data-binary "@$big" >/dev/null
  ask GET "/api/v1/claims/Outstanding?PatName=Secretname" >/dev/null
  systemctl stop openpms-web
  [ "$(ask GET "/api/v1/claims/Outstanding?PatName=Secretname")" = 502 ] || bad "nginx without the web app"
  ask POST "/api/v1/documents/Files?X=Secretname" "" -H 'Content-Type: application/octet-stream' --data-binary "@$big" >/dev/null || true
  systemctl start openpms-web
  ! grep -rqs Secretname /var/log /var/lib/nginx || { grep -rs Secretname /var/log /var/lib/nginx | cut -c1-300; bad "a name stands in a log"; }
  ! journalctl --no-pager -u nginx -u openpms-web | grep -q Secretname || bad "a name stands in the journal"
  [ -z "$(find /var/lib/nginx -type f)" ] || bad "nginx keeps something on the disk"
  ok "no name in a log, and nothing on the disk, also while the web app is away"
  healthy_again
}
healthy_again() {
  local _
  for _ in $(seq 30); do [ "$(ask GET /healthz)" != 200 ] || return 0; sleep 1; done
  bad "it doesn't come back"
}
inside_who_may_open() {
  part "who may open the page"
  if [ -f /root/nginx ]; then
    whose_browser
    return 0
  fi
  # Another computer of the network: a part of this one with an address of its own.
  ip netns add other && ip link add here type veth peer name there && ip link set there netns other
  ip addr add 198.51.100.1/24 dev here && ip link set here up
  ip -n other addr add 198.51.100.2/24 dev there && ip -n other link set there up
  local _
  for _ in $(seq 30); do ! ip netns exec other ping -c1 -W1 198.51.100.1 >/dev/null || break; done
  # That the way is there at all, and only the web app is closed.
  systemd-run --quiet --unit=beside -p DynamicUser=true python3 -m http.server 9999
  sleep 1
  [ "$(ip netns exec other curl -s --max-time 5 -o /dev/null -w '%{http_code}' http://198.51.100.1:9999/)" = 200 ] || bad "the other computer reaches nothing at all"
  systemctl stop beside
  there() { ip netns exec other curl -sk --max-time 5 -o /dev/null -w '%{http_code}' https://198.51.100.1:8443/healthz || true; }
  [ "$(there)" = 000 ] || bad "a computer that isn't named reaches it"
  ok "a computer that isn't named reaches nothing"
  expect 0 "has started again" openpms-web-setup allow 192.0.2.77 198.51.100.2
  [ "$(there)" = 200 ] || bad "a computer that is named doesn't reach it"
  ok "one that is named does"
  expect 0 "has started again" openpms-web-setup allow 192.0.2.77
  [ "$(there)" = 000 ] || bad "it is let in still"
  ok "and no more once it is taken out"
}
inside_reading_only() {
  part "looking only"
  expect 0 "has started again" openpms-web-setup reading-only on
  [ "$(ask GET /app/session)" = 401 ] || bad "a session outlived the restart"
  [ "$(sign_in "$PASSWORD")" = 200 ] && [ "$(value "$WORK/session" ReadingOnly)" = True ] || bad "the sign-in"
  [ "$(patient Refused)" = 403 ] && [ "$(value "$WORK/answer" code)" = reading_only ] && [ "$(count Refused)" = 0 ] || bad "a save went through"
  [ "$(ask POST /api/v1/patients/Search '{"LName":"Synth"}')" = 200 ] && grep -q Synthetic "$WORK/answer" || { cat "$WORK/answer"; bad "looking"; }
  ok "the patient is found, and nobody is added"
  expect 0 "has started again" openpms-web-setup reading-only off
  [ "$(sign_in "$PASSWORD")" = 200 ] && [ "$(patient Afterwards)" = 201 ] || bad "saving again"
  ok "and off again"
}
# The same package under another version; `broken`: one that passes every look and doesn't start.
other_version() { # version [broken]
  rm -rf "$WORK/tree"
  dpkg-deb -R /root/web.deb "$WORK/tree"
  local release="$WORK/tree/usr/lib/openpms-web/release"
  sed -i "s/^Version: .*/Version: $1/" "$WORK/tree/DEBIAN/control"
  echo "$1" >"$release/VERSION"
  if [ "${2:-}" = broken ]; then
    cat >"$release/openpms-web" <<'EOF'
#!/bin/sh
[ "$1" != serve ] || { echo "a version that doesn't start"; exit 1; }
EOF
  else
    printf 'x' >>"$release/openpms-web"
  fi
  dpkg-deb --build "$WORK/tree" "$WORK/web-$1.deb" >/dev/null
  DEBIAN_FRONTEND=noninteractive apt-get install -q -y --no-install-recommends "$WORK/web-$1.deb" >>"$WORK/apt.log" 2>&1 || { tail "$WORK/apt.log"; bad "version $1"; }
}
inside_update() {
  part "a new version, one that doesn't start, and the way back"
  local first began
  first="$(cat /opt/openpms-web/VERSION)"
  other_version 9.0.0
  [ "$(cat /opt/openpms-web/VERSION)" = "$first" ] && systemctl is-active --quiet openpms-web || bad "the package alone changed what runs"
  ok "the package alone changes nothing that runs"
  began=$SECONDS
  expect 0 "Version 9.0.0 runs" openpms-web-setup update
  echo "      it took $((SECONDS - began)) seconds"
  other_version 9.1.0 broken
  expect 1 "Version 9.0.0 runs again" openpms-web-setup update
  [ "$(curl -sk -H 'X-Real-IP: 127.0.0.1' -o /dev/null -w '%{http_code}' $HERE_IT_IS/healthz/api)" = 200 ] || bad "nothing runs"
  other_version 9.2.0
  expect 0 "Version 9.2.0 runs" openpms-web-setup update
  began=$SECONDS
  expect 0 "Version 9.0.0 runs again" openpms-web-setup back
  echo "      it took $((SECONDS - began)) seconds"
  # Without the project's signature beside it a package isn't taken. One that was built by hand doesn't even know whose it would be.
  expect 1 "$(if grep -q ^repository= /usr/lib/openpms-web/release/ORIGIN; then echo ".sigstore.json file is missing"; else echo "built by hand"; fi)" \
    openpms-web-setup update "$WORK/web-9.2.0.deb"
  [ "$(sign_in "$PASSWORD")" = 200 ] || bad "signing in afterwards"
  ok "and people sign in"
}
inside_windows() {
  part "signing in with the Windows account"
  samba-tool user create svc-web --random-password >/dev/null
  samba-tool user setexpiry svc-web --noexpiry >/dev/null
  net ads enctypes set svc-web 24 -U "Administrator%$PASSWORD" >/dev/null 2>&1 || echo "look  net ads enctypes didn't work here"
  samba-tool spn add "HTTP/$WEB" svc-web >/dev/null
  samba-tool user setpassword svc-web --random-password >/dev/null
  samba-tool domain exportkeytab "$WORK/web.keytab" --principal="HTTP/$WEB" >/dev/null
  klist -ekt "$WORK/web.keytab" | sed 's/^/      /'
  expect 0 "has started again" openpms-web-setup windows-sign-in "$WORK/web.keytab" "$REALM"
  kinit "zoe@$REALM" <<<"$PASSWORD" >/dev/null
  rm -f "$WORK/session" "$WORK/cookies"
  [ "$(ask GET /app/signin/windows "" --negotiate -u : -H 'Openpms-Csrf: signin')" = 200 ] || { cat "$WORK/answer"; bad "the ticket"; }
  ok "a ticket lets $(value "$WORK/answer" User.UserName) in, without a password"
  [ "$(sign_in "$PASSWORD")" = 200 ] || bad "the form beside it"
  ok "and the form works beside it"
}
inside_again() {
  local _
  for _ in $(seq 90); do [ "$(curl -sk -H 'X-Real-IP: 127.0.0.1' -o /dev/null -w '%{http_code}' $HERE_IT_IS/healthz/api)" != 200 ] || break; sleep 1; done
  expect 0 "reaches the API" openpms-web-setup status
  for _ in $(seq 60); do [ "$(sign_in "$PASSWORD")" != 200 ] || break; sleep 2; done
  [ -f "$WORK/session" ] || { cat "$WORK/answer"; bad "signing in"; }
  ok "everything is back by itself, and people sign in"
}

if [ "${1:-}" = --inside ]; then
  "inside_$2"
else
  [ $# = 5 ] || { sed -n '5,12p' "$0" >&2; exit 2; }
  outside "$@"
fi
