#!/bin/sh
# Local DNS for the home network. Answers only for local names; there are no upstream servers,
# so anything else fails fast instead of waiting for the internet.
set -eu
: "${LAN_IP:?}" "${HOSTNAME_FQDN:?}"
{
  echo "listen-address=${LISTEN_IP:-$LAN_IP}"
  echo "bind-interfaces"
  echo "no-resolv"
  echo "no-hosts"
  echo "domain-needed"
  echo "bogus-priv"
  echo "local=/home.arpa/"
  echo "address=/${HOSTNAME_FQDN}/${LAN_IP}"
  # Optional extra names: "kitchen-tablet.home.arpa=192.168.50.31,homeassistant.home.arpa=192.168.50.20"
  for pair in $(echo "${EXTRA_HOSTS:-}" | tr ',' ' '); do
    name="${pair%%=*}"; ip="${pair#*=}"
    [ -n "$name" ] && [ -n "$ip" ] && echo "address=/${name}/${ip}"
  done
  echo "log-facility=-"
} > /etc/dnsmasq.conf
rm -f /var/run/dnsmasq.pid /run/dnsmasq.pid  # stale after a power cut
exec dnsmasq --keep-in-foreground --conf-file=/etc/dnsmasq.conf
