#!/usr/bin/env bash
# Tries the sign-in with a Windows account against a made-up domain: a domain controller (Samba), one person, and curl, Chrome, Edge and Firefox, over HTTP/2 and HTTP/1.1; then name
# and password over LDAPS.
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
printf '127.0.0.1 %s\n127.0.0.2 %s\n' "$DC" "$HOST" | sudo tee -a /etc/hosts > /dev/null
sudo rm -f /etc/samba/smb.conf
sudo samba-tool domain provision --realm="$REALM" --domain=EXAMPLE --server-role=dc --host-name=dc --dns-backend=NONE --adminpass="$PASSWORD" \
  --option="kdc default domain supported enctypes = aes256-cts-hmac-sha1-96" > provision.log 2>&1 || { tail -20 provision.log; exit 1; }
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=Made-up authority" -addext "keyUsage=critical,keyCertSign" -keyout ca-key.pem -out ca.pem 2> /dev/null
certificate() { # host: <host>.pem and <host>-key.pem
  openssl req -new -newkey rsa:2048 -nodes -subj "/CN=$1" -keyout "$1-key.pem" -out "$1.csr" 2> /dev/null
  printf 'subjectAltName=DNS:%s\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n' "$1" > "$1.ext"
  openssl x509 -req -in "$1.csr" -CA ca.pem -CAkey ca-key.pem -CAcreateserial -days 2 -extfile "$1.ext" -out "$1.pem" 2> /dev/null
}
certificate "$HOST"
certificate "$DC"
sudo install -d /etc/samba/tls
sudo install -m 600 "$DC.pem" "$DC-key.pem" ca.pem /etc/samba/tls/
sudo sed -i "/^\[global\]/a\	server services = -dns, -dnsupdate\n	tls enabled = yes\n	tls certfile = /etc/samba/tls/$DC.pem\n	tls keyfile = /etc/samba/tls/$DC-key.pem\n	tls cafile = /etc/samba/tls/ca.pem" /etc/samba/smb.conf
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
for _ in $(seq 60); do nc -z 127.0.0.1 88 && nc -z 127.0.0.1 636 && break; sleep 0.5; done
sudo samba-tool user create anna "$PASSWORD" > /dev/null
sudo samba-tool user create web-server --random-password > /dev/null
sudo samba-tool spn add "HTTP/$HOST" web-server
sudo samba-tool domain exportkeytab web.keytab --principal="HTTP/$HOST" > /dev/null
sudo chown "$(id -u)" web.keytab

say "the page"
(cd "$ROOT" && cargo build --locked -p windows-sign-in --features kerberos --example test-page --example check-password)
export KRB5CCNAME="$WORK/ticket"
start() { # log, command before it...
  local log="$1"; shift
  KRB5_KTNAME="$WORK/web.keytab" "$@" "$ROOT/target/debug/examples/test-page" "$HOST" "$HOST.pem" "$HOST-key.pem" 8443 8444 > "$log" 2>&1 &
  PAGE=$!
  for _ in $(seq 40); do grep -q ready "$log" && nc -z 127.0.0.2 8444 && return; sleep 0.25; done
  cat "$log"; exit 1
}
start page.log env
ask() { curl --silent --cacert ca.pem "$@"; }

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
# Ubuntu lets only programs that it knows build the walls that browsers live in.
sudo sysctl -q kernel.apparmor_restrict_unprivileged_userns=0
for policies in /etc/opt/chrome /etc/opt/edge; do
  sudo mkdir -p "$policies/policies/managed"
  echo "{ \"AuthServerAllowlist\": \"$HOST\" }" | sudo tee "$policies/policies/managed/sign-in.json" > /dev/null
done
sudo mkdir -p /etc/firefox/policies
echo "{ \"policies\": { \"Authentication\": { \"SPNEGO\": [\"$HOST\"] }, \"Certificates\": { \"Install\": [\"$WORK/ca.pem\"] } } }" |
  sudo tee /etc/firefox/policies/policies.json > /dev/null
for browser in google-chrome microsoft-edge firefox; do
  command -v "$browser" > /dev/null || { echo "left out: no $browser here"; continue; }
  for port in 8443 8444; do
    before=$(wc -l < page.log)
    mkdir -p "$WORK/$browser-$port"
    if [ "$browser" = firefox ]; then
      timeout 60 firefox --headless --no-remote --profile "$WORK/$browser-$port" --screenshot "$WORK/$browser.png" "https://$HOST:$port/" > "$browser-$port.log" 2>&1 || true
    else
      # On Linux, Chrome's network part is walled off from the Kerberos library until the profile has once been asked for a ticket; the next start has it. Windows has no such wall.
      for start in first second; do
        timeout 60 "$browser" --headless=new --ignore-certificate-errors --log-net-log="$WORK/$browser-$port.net" --user-data-dir="$WORK/$browser-$port" \
          --dump-dom "https://$HOST:$port/" > "$browser-$port.log" 2>&1 || true
        echo "      $start start: $(tail -n "+$((before + 1))" page.log | tail -1)"
      done
    fi
    tail -n "+$((before + 1))" page.log > asked.txt
    grep -q account= asked.txt || { tail -5 "$browser-$port.log"; grep -oE '"net_error":-[0-9]+' "$WORK/$browser-$port.net" 2> /dev/null | sort | uniq -c; } || true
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

say "name and password"
# Without a lock the domain counts nothing.
sudo samba-tool domain passwordsettings set --account-lockout-threshold=3 > /dev/null
check() { echo "$2" | "$ROOT/target/debug/examples/check-password" "${3:-ldaps://$DC}" EXAMPLE "${4:-ca.pem}" "$1" > answer.txt 2>&1 || true; }
check anna "$PASSWORD"; expect "the right password" "Right" answer.txt
check anna "not-$PASSWORD"; expect "a wrong one" "Wrong" answer.txt
sudo samba-tool user show anna --attributes=badPwdCount > count.txt; expect "it counted once" "badPwdCount: 1" count.txt
check nobody "$PASSWORD"; expect "an account that isn't there" "Wrong" answer.txt
sudo samba-tool user enable Guest
check nobody "$PASSWORD"; expect "a name that isn't there, with the guest account switched on" "Wrong" answer.txt
check Guest "$PASSWORD"; expect "the guest with a password that it doesn't have" "Wrong" answer.txt
sudo samba-tool user disable Guest
check ANNA "$PASSWORD"; expect "the name in other letters" "Right" answer.txt
check anna ""; expect "no password" "Wrong" answer.txt
check anna "$PASSWORD" "ldaps://$DC" "$HOST.pem"; expect "a server with a certificate that nobody trusts is told nothing" "NoAnswer" answer.txt
check anna "$PASSWORD" "ldaps://$DC:1"; expect "a directory that is away" "NoAnswer" answer.txt
sudo samba-tool user setpassword anna --newpassword="$PASSWORD-2" --must-change-at-next-login > /dev/null
check anna "$PASSWORD-2"; expect "a password that must be changed" "PasswordExpired" answer.txt
sudo samba-tool user setpassword anna --newpassword="$PASSWORD-3" > /dev/null
sudo samba-tool user disable anna
check anna "$PASSWORD-3"; expect "an account that is switched off" "AccountOff" answer.txt
sudo samba-tool user enable anna
for _ in 1 2 3; do check anna "not-$PASSWORD"; done
check anna "$PASSWORD-3"; expect "a locked account" "LockedOut" answer.txt

exit "$FAILED"
