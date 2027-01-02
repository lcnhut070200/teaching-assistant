# Build with "deploy" as the context. Keep the backup runtime separate from Django.
FROM node:24-bookworm-slim AS cli
WORKDIR /tools
COPY lenlop/package.json lenlop/package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund

FROM gcr.io/google.com/cloudsdktool/google-cloud-cli:slim AS sdk
RUN test -x /usr/lib/google-cloud-sdk/bin/gcloud

FROM postgres:18-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates tzdata \
    && rm -rf /var/lib/apt/lists/*
COPY --from=sdk /usr/lib/google-cloud-sdk /usr/lib/google-cloud-sdk
COPY --from=cli /usr/local/bin/node /usr/local/bin/node
COPY --from=cli /tools /tools
ENV PATH="/tools/node_modules/.bin:/usr/lib/google-cloud-sdk/bin:${PATH}" \
    HOME=/job CLOUDSDK_CONFIG=/job/.gcloud CLOUDSDK_CORE_DISABLE_USAGE_REPORTING=1 \
    CLOUDSDK_COMPONENT_MANAGER_DISABLE_UPDATE_CHECK=1 NODE_DISABLE_COMPILE_CACHE=1
WORKDIR /job
COPY ops/daily.py ops/archive.mjs ./
RUN chown postgres:postgres /job
USER postgres
RUN cloudflare --version && gcloud --version && pg_dump --version && python3 daily.py --help
ENTRYPOINT ["python3", "daily.py"]
CMD ["--help"]
