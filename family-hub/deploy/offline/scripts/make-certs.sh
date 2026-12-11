#!/bin/bash
# Household certificate authority + the server's HTTPS certificate.
#   scripts/make-certs.sh <hostname> <lan-ip>
# The CA (10 years) is created once in ./ca/. Keep ca/ca.key on a USB stick in a drawer, not on the
# server: it is only needed to issue a new server certificate (every 2 years; re-run this script).
set -euo pipefail
cd "$(dirname "$0")/.."
host="${1:?hostname, e.g. familyhub.home.arpa}"; ip="${2:?LAN IP, e.g. 192.168.50.10}"
umask 077
mkdir -p ca certs
if [[ ! -f ca/ca.key ]]; then
  openssl genrsa -out ca/ca.key 4096 2>/dev/null
  openssl req -x509 -new -key ca/ca.key -sha256 -days 3650 -subj "/CN=Family Hub Home CA/O=Family Hub (this household)" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" -out ca/ca.crt
  echo "Created the household CA (ca/ca.crt). Move ca/ca.key to offline storage after setup."
fi
[[ -f ca/ca.key ]] || { echo "ca/ca.key is needed to issue a certificate (insert the USB stick with it)"; exit 1; }
openssl genrsa -out certs/server.key 2048 2>/dev/null
openssl req -new -key certs/server.key -subj "/CN=${host}" -out certs/server.csr
cat > certs/server.ext <<EXT
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:${host},IP:${ip}
EXT
openssl x509 -req -in certs/server.csr -CA ca/ca.crt -CAkey ca/ca.key -CAcreateserial -days 825 -sha256 -extfile certs/server.ext -out certs/server.crt 2>/dev/null
cp ca/ca.crt certs/ca.crt
rm -f certs/server.csr certs/server.ext
chmod 644 certs/server.crt certs/ca.crt; chmod 640 certs/server.key
openssl verify -CAfile certs/ca.crt certs/server.crt
echo "Server certificate for ${host} / ${ip}, valid until $(openssl x509 -enddate -noout -in certs/server.crt | cut -d= -f2)"
