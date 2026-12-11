#!/bin/sh
# Time server for the home network. With no internet there is no upstream; the server's own
# battery-backed clock is the reference ("local stratum 8"). -x: serve time, never change the host clock.
set -eu
: "${ALLOW_SUBNET:?}"
mkdir -p /var/lib/chrony /run/chrony
# After a power cut the old PID file survives in the container and chronyd would refuse to start.
rm -f /run/chrony/chronyd.pid /var/run/chrony/chronyd.pid
cat > /etc/chrony/chrony.conf <<CONF
local stratum 8 orphan
allow ${ALLOW_SUBNET}
allow 127.0.0.1
driftfile /var/lib/chrony/drift
cmdport 0
CONF
exec chronyd -d -x -f /etc/chrony/chrony.conf
