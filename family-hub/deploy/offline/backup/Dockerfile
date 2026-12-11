FROM alpine:3.21
# Optional build-time CA (e.g. a corporate proxy) is used only for this step and removed.
RUN --mount=type=secret,id=extra_ca,required=false sh -c 'set -e; c=/etc/ssl/certs/ca-certificates.crt; cp $c /tmp/ca.orig; if [ -s /run/secrets/extra_ca ]; then cat /run/secrets/extra_ca >> $c; fi; apk add --no-cache bash postgresql17-client age tar coreutils tzdata; cp /tmp/ca.orig $c; rm /tmp/ca.orig' 
COPY backup.sh restore-inside.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore-inside.sh
ENTRYPOINT ["backup.sh"]
CMD ["daemon"]
