# syntax=docker/dockerfile:1
#
# Targets
#   builder  Node + Python toolchain; builds and tests the extension (also the
#            base of the live-reload `dev` compose service).
#   runtime  JupyterLab with the theme installed the way the APEx hub does it.
#
# BASE_IMAGE selects the JupyterLab image for `runtime`. The default is a slim
# image with the JupyterLab version used on the APEx hub; set it to the hub's
# Jupyter Lab profile image to test against production
# (see `make up-production-image`).

ARG JUPYTERLAB_VERSION=4.4.5
ARG BASE_IMAGE=python:3.12-slim

# ---------------------------------------------------------------- builder ----
FROM node:20-bookworm-slim AS builder
ARG JUPYTERLAB_VERSION
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv git \
 && rm -rf /var/lib/apt/lists/*
ENV VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:$PATH
RUN python3 -m venv /opt/venv \
 && pip install --no-cache-dir "jupyterlab==${JUPYTERLAB_VERSION}" build \
      hatchling hatch-nodejs-version "hatch-jupyter-builder>=0.5" editables

WORKDIR /src
COPY package.json .yarnrc.yml yarn.lock* ./
RUN jlpm install
COPY . .
RUN jlpm test \
 && jlpm build:prod \
 && python -m build --wheel --no-isolation --outdir /dist

# ---------------------------------------------------------------- runtime ----
FROM ${BASE_IMAGE} AS runtime
ARG JUPYTERLAB_VERSION
USER root
RUN if ! command -v jupyter-lab >/dev/null 2>&1; then \
      pip install --no-cache-dir "jupyterlab==${JUPYTERLAB_VERSION}"; \
    fi \
 && if ! id -u 1000 >/dev/null 2>&1; then useradd -m -u 1000 -g 100 -s /bin/bash jovyan; fi \
 && mkdir -p /opt/apex/dist /home/jovyan/work \
 && chown -R 1000:100 /opt/apex /home/jovyan

# Same layout as the hub: the theme lives on JUPYTER_PATH, the branding URL in
# a labconfig/page_config.json on JUPYTER_CONFIG_PATH.
ENV JUPYTER_PATH=/opt/apex/share/jupyter \
    JUPYTER_CONFIG_PATH=/opt/apex/etc/jupyter \
    APEX_BRANDING_CSS_URL=""
COPY --from=builder /dist/*.whl /opt/apex/dist/
COPY docker/install-theme.sh /usr/local/bin/apex-install-theme.sh
COPY docker/start-lab.sh /usr/local/bin/apex-start-lab.sh
COPY examples/ /home/jovyan/work/
RUN chown -R 1000:100 /home/jovyan/work

USER 1000
WORKDIR /home/jovyan/work
EXPOSE 8888
ENTRYPOINT ["sh", "/usr/local/bin/apex-start-lab.sh"]
