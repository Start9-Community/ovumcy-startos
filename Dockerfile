# Upstream's image is FROM scratch — no shell, no coreutils, so nothing that can run the chown both
# volumes need on every start. Take its binary onto alpine, which carries one. (The SDK used to fail
# such an image outright for having no /proc; that is fixed, and the chown is what still decides this.)
# Bump the tag and digest together — see UPDATING.md.
FROM ghcr.io/ovumcy/ovumcy-web:v2.3.0@sha256:a85765c34838d3ef17d0c6831e6632f406afa5a429ac8e893b2a90a72af4eb29 AS upstream

# Floating tag on purpose, where the binary above is a digest: this is the trust store the app checks
# a webhook receiver against, and only a rebuild moves it when a CA is withdrawn.
# Held at the series upstream's own runtime uses, so the binary meets the libc and trust store it was tested against.
FROM alpine:3.24

RUN apk add --no-cache ca-certificates tzdata \
    && addgroup -S -g 10001 ovumcy \
    && adduser -S -D -H -u 10001 -G ovumcy -h /app ovumcy \
    && mkdir -p /app/data /app/fence \
    && chown -R 10001:10001 /app

COPY --from=upstream --chown=10001:10001 /app/ovumcy /app/ovumcy

WORKDIR /app
EXPOSE 8080
USER 10001:10001
CMD ["/app/ovumcy"]
