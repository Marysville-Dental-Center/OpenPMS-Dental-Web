#!/usr/bin/env bash
# Tries the sign-in with a Windows account against a made-up domain: a domain controller (Samba), one person, and curl, Chrome, Edge and Firefox, over HTTP/2 and HTTP/1.1.
# It changes the system it runs on (packages, /etc/hosts, /etc/krb5.conf, policies of browsers), so it runs only on a computer that is thrown away afterwards: GitHub's.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "only on a computer that is thrown away afterwards" >&2; exit 2; }

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REALM=EXAMPLE.TEST
HOST=pms.example.test
DC=dc.example.test
WORK="$(mktemp -d)"
# For a domain that lives for some minutes on a computer that nobody can reach.
PASSWORD="Made-up-$(openssl rand -hex 8)"
chmod 755 "$WORK"
cd "$WORK"

say() { echo "== $*"; }
# expect <what> <text> <file>: the file has the text
expect() { if grep -qF -- "$2" "$3"; then echo "ok    $1"; else echo "FAIL  $1: no \"$2\" in:"; cat "$3"; FAILED=1; fi; }
FAILED=0

say "the domain"
{ sudo apt-get update && sudo DEBIAN_FRONTEND=noninteractive apt-get install --yes -qq samba samba-ad-dc winbind krb5-user faketime libkrb5-dev libclang-dev; } \
  > apt.log 2>&1 || { tail -20 apt.log; exit 1; }
sudo systemctl stop smbd nmbd winbind samba-ad-dc 2> /dev/null || true
printf '127.0.0.1 %s %s\n' "$DC" "$HOST" | sudo tee -a /etc/hosts > /dev/null
sudo rm -f /etc/samba/smb.conf
sudo samba-tool domain provision --realm="$REALM" --domain=EXAMPLE --server-role=dc --host-name=dc --dns-backend=NONE --adminpass="$PASSWORD" \
  --option="kdc default domain supported enctypes = aes256-cts-hmac-sha1-96" > provision.log 2>&1 || { tail -20 provision.log; exit 1; }
sudo sed -i '/^\[global\]/a\	server services = -dns, -dnsupdate' /etc/samba/smb.conf
# Only AES: a ticket with the old RC4 is refused, as it should be at a practice.
sudo tee /etc/krb5.conf > /dev/null <<CONF
[libdefaults]
  default_realm = $REALM
  dns_lookup_realm = false
  dns_lookup_kdc = false
  dns_canonicalize_hostname = false
  rdns = false
  permitted_enctypes = aes256-cts-hmac-sha1-96 aes128-cts-hmac-sha1-96
[realms]
  $REALM = {
    kdc = 127.0.0.1
  }
[domain_realm]
  .example.test = $REALM
CONF
sudo samba --daemon
for _ in $(seq 60); do nc -z 127.0.0.1 88 && break; sleep 0.5; done
sudo samba-tool user create anna "$PASSWORD" > /dev/null
sudo samba-tool user create web-server --random-password > /dev/null
sudo samba-tool spn add "HTTP/$HOST" web-server
sudo samba-tool domain exportkeytab web.keytab --principal="HTTP/$HOST" > /dev/null
sudo chown "$(id -u)" web.keytab

say "the page"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$HOST" -addext "subjectAltName=DNS:$HOST" -keyout key.pem -out cert.pem 2> /dev/null
(cd "$ROOT" && cargo build --locked -p windows-sign-in --features kerberos --example test-page)
export KRB5CCNAME="$WORK/ticket"
start() { # log, command before it...
  local log="$1"; shift
  KRB5_KTNAME="$WORK/web.keytab" "$@" "$ROOT/target/debug/examples/test-page" "$HOST" cert.pem key.pem 8443 8444 > "$log" 2>&1 &
  PAGE=$!
  for _ in $(seq 40); do grep -q ready "$log" && nc -z 127.0.0.1 8444 && return; sleep 0.25; done
  cat "$log"; exit 1
}
start page.log env
ask() { curl --silent --cacert cert.pem "$@"; }

say "without a ticket"
ask -i "https://$HOST:8443/" > none.txt || true
expect "the browser is asked for one" "egotiate" none.txt
expect "and the page says so" "refused=the browser showed no Windows account" none.txt
ask -H "Authorization: Negotiate TlRMTVNTUAABAAAAB4IIogAAAAAAAAAAAAAAAAAAAAAKAGFKAAAADw==" "https://$HOST:8443/" > ntlm.txt || true
expect "NTLM is refused" "offered NTLM" ntlm.txt
ask -H "Authorization: Negotiate YIIB" "https://$HOST:8443/" > broken.txt || true
expect "a broken ticket is refused" "refused=" broken.txt

say "anna signs in to the computer"
kinit "anna@$REALM" <<< "$PASSWORD" > /dev/null
for port in 8443 8444; do
  ask --negotiate -u : "https://$HOST:$port/" > "curl-$port.txt" || true
  expect "curl at $port" "account=anna@$REALM" "curl-$port.txt"
done
klist -e > klist.txt
expect "the ticket has AES" "aes256-cts-hmac-sha1-96" klist.txt

say "the browsers"
for policies in /etc/opt/chrome /etc/opt/edge; do
  sudo mkdir -p "$policies/policies/managed"
  echo "{ \"AuthServerAllowlist\": \"$HOST\" }" | sudo tee "$policies/policies/managed/sign-in.json" > /dev/null
done
sudo mkdir -p /etc/firefox/policies
echo "{ \"policies\": { \"Authentication\": { \"SPNEGO\": [\"$HOST\"] }, \"Certificates\": { \"Install\": [\"$WORK/cert.pem\"] } } }" |
  sudo tee /etc/firefox/policies/policies.json > /dev/null
for browser in google-chrome microsoft-edge firefox; do
  command -v "$browser" > /dev/null || { echo "left out: no $browser here"; continue; }
  for port in 8443 8444; do
    before=$(wc -l < page.log)
    mkdir -p "$WORK/$browser-$port"
    if [ "$browser" = firefox ]; then
      timeout 60 firefox --headless --no-remote --profile "$WORK/$browser-$port" --screenshot "$WORK/$browser.png" "https://$HOST:$port/" > "$browser-$port.log" 2>&1 || true
    else
      timeout 60 "$browser" --headless=new --ignore-certificate-errors --user-data-dir="$WORK/$browser-$port" --dump-dom "https://$HOST:$port/" \
        > "$browser-$port.log" 2>&1 || true
    fi
    tail -n "+$((before + 1))" page.log > asked.txt
    expect "$browser at $port" "account=anna@$REALM" asked.txt
    sed 's/^/      /' asked.txt
  done
done

say "a clock that is ten minutes off"
kill "$PAGE"; wait "$PAGE" 2> /dev/null || true
start late.log faketime -f +10m
ask --negotiate -u : "https://$HOST:8444/" > late.txt || true
expect "the page says that it is the clock" "the clock of the server differ" late.txt
kill "$PAGE"

exit "$FAILED"
