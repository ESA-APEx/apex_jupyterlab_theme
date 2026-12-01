#!/bin/sh
# Entry point of the test image: mimic the hub's init container, then start
# JupyterLab (token-less; the compose file only binds to 127.0.0.1).
set -eu
APEX_THEME_PACKAGE="${APEX_THEME_PACKAGE:-$(ls /opt/apex/dist/*.whl | head -n1)}" \
APEX_THEME_PREFIX="${APEX_THEME_PREFIX:-/opt/apex}" \
APEX_LABCONFIG_DIR="${APEX_LABCONFIG_DIR:-/opt/apex/etc/jupyter/labconfig}" \
  sh /usr/local/bin/apex-install-theme.sh

exec jupyter lab --ip=0.0.0.0 --port=8888 --no-browser \
  --ServerApp.root_dir="${NOTEBOOK_DIR:-/home/jovyan/work}" \
  --IdentityProvider.token='' --ServerApp.password='' "$@"
