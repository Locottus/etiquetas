FROM debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && \
    apt-get install -y --no-install-recommends postfix opendkim opendkim-tools \
      libsasl2-modules ca-certificates procps && \
    rm -rf /var/lib/apt/lists/*
COPY entrypoint.sh /usr/local/bin/mail-entrypoint
RUN chmod 755 /usr/local/bin/mail-entrypoint
EXPOSE 25
ENTRYPOINT ["/usr/local/bin/mail-entrypoint"]
