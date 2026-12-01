#!/bin/sh
# Development entry point: link the source tree into JupyterLab, rebuild on
# change (`jlpm watch`) and serve JupyterLab. Reload the browser to see edits.
set -eu
cd /src
jlpm install
jlpm build
pip install --quiet --no-deps --no-build-isolation -e .
jupyter labextension develop --overwrite .

mkdir -p /opt/apex/etc/jupyter/labconfig
python - <<'PY'
import json, os
with open("/opt/apex/etc/jupyter/labconfig/page_config.json", "w") as fh:
    json.dump({"apexBrandingCssUrl": os.environ.get("APEX_BRANDING_CSS_URL", "")}, fh)
PY

jlpm watch &
exec jupyter lab --ip=0.0.0.0 --port=8888 --no-browser --allow-root \
  --ServerApp.root_dir=/src/examples \
  --IdentityProvider.token='' --ServerApp.password=''
