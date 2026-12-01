#!/bin/sh
# -----------------------------------------------------------------------------
# Install the APEx JupyterLab theme as a *prebuilt* extension into a Jupyter
# data directory, without touching the Python environment of the server.
#
# This is the same logic the APEx hub runs in the Jupyter Lab profile's init
# container (Terraform-Projects/hub). The Docker test image runs it on start.
#
#   APEX_THEME_PACKAGE   pip requirement: wheel URL, wheel path or name==version.
#                        Empty -> the theme is removed again.
#   APEX_THEME_PREFIX    prefix; the extension lands in
#                        $APEX_THEME_PREFIX/share/jupyter/labextensions, so
#                        $APEX_THEME_PREFIX/share/jupyter must be on JUPYTER_PATH.
#   APEX_BRANDING_CSS_URL  branding stylesheet URL (optional).
#   APEX_LABCONFIG_DIR   when set, page_config.json with the branding URL is
#                        written to this directory (must be a "labconfig" dir in
#                        a Jupyter config path entry).
#
# Never fails: a network hiccup must not prevent the user's server from starting.
# -----------------------------------------------------------------------------
set -u

PACKAGE="${APEX_THEME_PACKAGE:-}"
PREFIX="${APEX_THEME_PREFIX:?APEX_THEME_PREFIX is required}"
EXT_NAME="apex-jupyterlab-theme"
EXT_DIR="${PREFIX}/share/jupyter/labextensions/${EXT_NAME}"
PYTHON="${PYTHON:-python}"

if [ -z "${PACKAGE}" ]; then
  rm -rf "${EXT_DIR}"
  echo "[apex-theme] No theme package configured; theme removed (if present)."
else
  TMP_PREFIX="$(mktemp -d)"
  if "${PYTHON}" -m pip install --quiet --no-deps --no-cache-dir \
      --disable-pip-version-check --prefix "${TMP_PREFIX}" "${PACKAGE}" \
    && [ -f "${TMP_PREFIX}/share/jupyter/labextensions/${EXT_NAME}/package.json" ]; then
    # Copy next to the old install and swap only when complete, so a
    # failure (e.g. a read-only or full volume) keeps the previous version.
    STAGE="${EXT_DIR}.new"
    rm -rf "${STAGE}"
    if mkdir -p "$(dirname "${EXT_DIR}")" \
      && cp -R "${TMP_PREFIX}/share/jupyter/labextensions/${EXT_NAME}" "${STAGE}" \
      && chmod -R a+rX "${STAGE}" \
      && rm -rf "${EXT_DIR}" && mv "${STAGE}" "${EXT_DIR}"; then
      echo "[apex-theme] Installed ${PACKAGE} into ${EXT_DIR}"
    else
      rm -rf "${STAGE}"
      echo "[apex-theme] WARNING: could not write ${EXT_DIR}; keeping the previous version (if any)." >&2
    fi
  else
    echo "[apex-theme] WARNING: could not install ${PACKAGE};" \
      "keeping the previously installed version (if any)." >&2
  fi
  rm -rf "${TMP_PREFIX}"
fi

if [ -n "${APEX_LABCONFIG_DIR:-}" ]; then
  mkdir -p "${APEX_LABCONFIG_DIR}"
  APEX_BRANDING_CSS_URL="${APEX_BRANDING_CSS_URL:-}" "${PYTHON}" - "${APEX_LABCONFIG_DIR}/page_config.json" <<'PY'
import json, os, sys
path = sys.argv[1]
try:
    with open(path) as fh:
        config = json.load(fh)
except (OSError, ValueError):
    config = {}
config["apexBrandingCssUrl"] = os.environ["APEX_BRANDING_CSS_URL"]
with open(path, "w") as fh:
    json.dump(config, fh, indent=2)
print(f"[apex-theme] Wrote branding URL to {path}")
PY
fi

exit 0
