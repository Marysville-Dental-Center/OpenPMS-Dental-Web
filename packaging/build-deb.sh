#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Makes the Debian package of the web app from a finished program.
#
#   packaging/build-deb.sh BINARY VERSION OUT
#
#   BINARY   web-server, built for release with --features kerberos, after `npm run build` in web/, on the oldest system that it is for
#   VERSION  as in the tag, without its v: 1.0.0
#   OUT      a folder; it gets openpms-web_VERSION_amd64.deb
#
# THIRD_PARTY_LICENCES names the file with the licences of what the program is built with; it goes along. A release (GITHUB_REF_TYPE=tag) fails without it.
# Where releases come from, which `openpms-web-setup update` checks, is what GitHub says of its own run (GITHUB_WORKFLOW_REF). Built by hand, the package
# can be installed, and can't update itself.
set -euo pipefail
umask 022

die() {
  echo "build-deb: $*" >&2
  exit 1
}
[ $# = 3 ] || { sed -n '4,9p' "$0" >&2; exit 2; }
binary="$1" version="$2" out="$3"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
[ -f "$binary" ] || die "no program $binary"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "$version is no version"
[ "$("$binary" --version)" = "$version" ] || die "the program says version $("$binary" --version)"
for one in dpkg-deb objdump sha256sum; do command -v "$one" >/dev/null || die "$one is missing"; done
# Nobody gets a program in which anybody can sign in as anybody, nor one without its page.
said="$(OPENPMS_API_ADDRESS='' "$binary" check 2>/dev/null || true)"
! grep -q 'test build' <<<"$said" || die "this is a test build (--features trial)"
grep -q '^ok    The page is in the program' <<<"$said" || die "the program was built without the page: npm run build in web/ goes first"
grep -q gss_accept_sec_context < <(objdump -T "$binary") || die "the program was built without --features kerberos"
# The package says itself which system is too old for it.
needs="$(objdump -T "$binary" | grep -oE 'GLIBC_[0-9.]+' | cut -d_ -f2 | sort -Vu | tail -n 1)"

work="$(mktemp -d)"
trap 'rm -rf -- "${work:?}"' EXIT
tree="$work/tree" # not $work, whose rights mktemp keeps for its owner alone
release="$tree/usr/lib/openpms-web/release"
doc="$tree/usr/share/doc/openpms-web"
mkdir -p "$release" "$tree/usr/sbin" "$tree/usr/lib/sysusers.d" "$doc" "$tree/DEBIAN"
install -m 755 "$binary" "$release/openpms-web"
install -m 644 "$here"/files/* "$release/"
echo "$version" >"$release/VERSION"
pages=https://github.com/Marysville-Dental-Center/OpenPMS-Dental-Web
from="${GITHUB_WORKFLOW_REF:-}"
from="${from%@*}"
if [ -n "$from" ]; then
  [[ "$from" =~ ^([A-Za-z0-9._-]+/[A-Za-z0-9._-]+)/(\.github/workflows/[A-Za-z0-9._-]+)$ ]] || die "$from names no workflow"
  printf 'repository=%s\nworkflow=%s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" >"$release/ORIGIN"
  pages="https://github.com/${BASH_REMATCH[1]}"
else
  : >"$release/ORIGIN"
  echo "build-deb: built by hand: this package can't update itself" >&2
fi
echo "commit=${GITHUB_SHA:-$(git -C "$root" rev-parse HEAD 2>/dev/null || echo unknown)}" >>"$release/ORIGIN"
install -m 755 "$here/openpms-web-setup" "$tree/usr/sbin/"
install -m 644 "$here/debian/sysusers.conf" "$tree/usr/lib/sysusers.d/openpms-web.conf"
# Its links go to files beside it in the repository. On a server they go to the repository's pages.
at=main
[ "${GITHUB_REF_TYPE:-}" != tag ] || at="v$version"
sed "s|](\.\./|]($pages/blob/$at/|g" "$here/INSTALL.md" >"$doc/INSTALL.md"
install -m 644 "$root/LICENSE" "$root/LICENSE-GPL-3.0.txt" "$root/NOTICE" "$doc/"
if [ -n "${THIRD_PARTY_LICENCES:-}" ]; then
  install -m 644 "$THIRD_PARTY_LICENCES" "$doc/THIRD-PARTY-LICENCES.txt"
elif [ "${GITHUB_REF_TYPE:-}" = tag ]; then
  die "a release needs the licences of what it is built with (THIRD_PARTY_LICENCES)"
fi
sed -e "s|@VERSION@|$version|" -e "s|@HOMEPAGE@|$pages|" -e "s|@GLIBC@|$needs|" -e "s|@SIZE@|$(du -sk "$tree/usr" | cut -f1)|" "$here/debian/control" >"$tree/DEBIAN/control"
install -m 755 "$here/debian/postinst" "$here/debian/prerm" "$tree/DEBIAN/"
# The same commit gives the same package.
stamp="${SOURCE_DATE_EPOCH:-$(git -C "$root" log -1 --format=%ct 2>/dev/null || echo 0)}"
find "$tree" -exec touch -hd "@$stamp" {} +
mkdir -p "$out"
SOURCE_DATE_EPOCH="$stamp" dpkg-deb --root-owner-group -Zxz --build "$tree" "$out/openpms-web_${version}_amd64.deb" >/dev/null
echo "$out/openpms-web_${version}_amd64.deb"
