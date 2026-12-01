# APEx JupyterLab theme

A JupyterLab 4 theme for the APEx-instantiated JupyterLab environments, with the
modern look of the [APEx JupyterLite](https://esa-apex.github.io/apex_jupyterlite/lab/index.html):
a branded top bar with the APEx logo, a tinted frame around the work area, card-style
launcher, rounded menus, dialogs and tabs, and branded focus/selection colours.

The colours are **not** baked into the theme. On start, the theme fetches a
configurable *branding stylesheet* such as
[`demo.css`](https://github.com/ESA-APEx/apex_project_branding/blob/main/demo.css)
from [apex_project_branding](https://github.com/ESA-APEx/apex_project_branding),
so each JupyterLab instance can be branded without rebuilding the extension.

## How the branding is configured

The branding stylesheet defines `--apex-*` CSS variables. The theme reads them
(with the APEx defaults as fallback) and derives all JupyterLab colours from them:

| Variable | Used for |
| --- | --- |
| `--apex-primary-background-color` / `-foreground-color` | top bar, primary buttons |
| `--apex-secondary-background-color` | selection, focus rings, active cell, current tab |
| `--apex-tertiary-background-color` | links, input prompts, active side-bar icon |
| `--apex-accent-background-color` | notebook icons, warnings, output prompts |
| `--apex-background-color` / `--apex-foreground-color` | chrome background, UI text |
| `--apex-border-color`, `--apex-card-background-color`, `--apex-disabled-*`, `--apex-*-hover-color` | borders, launcher cards, disabled and hover states |
| `--apex-logo-url`, `--apex-font-family`, `--apex-border-radius` | *optional*: logo (`url(...)`), UI font, corner radius |

The URL of the stylesheet is resolved in this order:

1. the user setting **Settings → APEx Theme → Branding CSS URL** (empty by default);
2. the deployment default: the `apexBrandingCssUrl` key of a
   `labconfig/page_config.json` file in any Jupyter config directory, e.g.

   ```json
   { "apexBrandingCssUrl": "https://github.com/ESA-APEx/apex_project_branding/blob/main/demo.css" }
   ```

3. nothing: the built-in APEx palette (identical to `default.css`).

Details:

- GitHub page links (`github.com/<org>/<repo>/blob/<ref>/<file>`) are rewritten to
  `raw.githubusercontent.com`, so a link copied from the browser works.
- The stylesheet is fetched and injected as a `<style>` element after the theme
  stylesheet, so besides `--apex-*` variables it may hold plain CSS rules (raw GitHub
  serves CSS as `text/plain`, which browsers refuse in a `<link>`). The host must
  allow CORS, as raw.githubusercontent.com does.
- The last successfully loaded stylesheet is cached in the browser, so the
  branding shows instantly and survives a temporary outage of the host.
- On a user's first start the theme switches to **APEx**. A later choice of
  another theme is respected. Set `"apexThemeAutoApply": "false"` in
  `page_config.json` to disable this.
- *Command palette → Reload APEx Branding* refetches the stylesheet.

## Development and testing with Docker

You only need Docker. Node and Python are not required locally.

```bash
make up      # build the wheel (runs the unit tests) and start JupyterLab
             # -> http://127.0.0.1:8888, branded with demo.css

make up BRANDING=https://raw.githubusercontent.com/ESA-APEx/apex_project_branding/refs/heads/main/nebula.css

# examples/branding/nebula.css: a deliberately different, space-themed test branding
# (examples/ is the server's root directory, so Jupyter serves it under /files/)
make up BRANDING=http://127.0.0.1:8888/files/branding/nebula.css

make dev     # live reload: source mounted, `jlpm watch` running
             # -> http://127.0.0.1:8889, refresh the browser after an edit

make up-production-image   # same as `make up`, on top of the hub's Jupyter Lab
                           # profile image (linux/amd64; slow on Apple Silicon)
make wheel   # build dist/apex_jupyterlab_theme-<version>-py3-none-any.whl
make down
```

The test image installs the theme the same way the hub does
([`docker/install-theme.sh`](docker/install-theme.sh)): the prebuilt extension is
copied into a directory on `JUPYTER_PATH`, and the branding URL is written to a
`labconfig/page_config.json` on `JUPYTER_CONFIG_PATH`. The server's Python
environment is never modified.

### Layout

```
src/index.ts           theme registration, settings, first-run auto-apply
src/branding.ts        URL normalisation, fetch + cache + injection of the branding CSS
src/__tests__/         unit tests (jest)
style/variables.css    --apex-* → --jp-* mapping (on top of the JupyterLab Light theme)
style/base.css         component styling (top bar, launcher, tabs, dialogs, ...)
schema/plugin.json     user settings
docker/                install script and container entry points
```

Without Docker: `pip install "jupyterlab==4.4.5" && jlpm install && jlpm build && pip install -e . && jupyter labextension develop --overwrite .`

## Deployment on the APEx hub

The hub module of [Terraform-Projects](https://github.com/ESA-APEx/Terraform-Projects)
deploys the theme in the *Jupyter Lab* profile:

- an init container runs `pip install --prefix` of the release wheel into
  `/workspace/.apex/runtime/jupyter` (the profile's `JUPYTER_PATH`);
- a config map is mounted as `/opt/apex/etc/jupyter/labconfig/page_config.json`
  (`JUPYTER_CONFIG_PATH=/opt/apex/etc/jupyter`) and holds the branding URL.

Administrators set the branding per project in `projects.tf`:

```hcl
my-project = {
  branding = "https://github.com/ESA-APEx/apex_project_branding/blob/main/demo.css" # project wide
  hub = {
    enabled  = true
    branding = "https://example.org/hub-only.css"   # optional: override for the hub only
    # jupyterlab_theme_package = "https://github.com/ESA-APEx/apex_jupyterlab_theme/releases/download/v0.2.0/apex_jupyterlab_theme-0.2.0-py3-none-any.whl"
  }
}
```

A change takes effect the next time a user starts their server.

## Releasing

Versions are derived from [conventional commits](https://www.conventionalcommits.org).
Pull requests are squash-merged, and the *PR title* workflow checks that their
titles are conventional commits (`feat: …`, `fix(branding): …`, `feat!: …`).

To release, run **Actions → Release → Run workflow** on `main`:

1. The next version is computed from the commits since the last release
   (`.github/scripts/next_release.py`): breaking change → major (minor while
   on 0.x), `feat` → minor, `fix`/`perf` → patch. Only `docs`, `chore`, etc.
   means nothing to release, unless you pick an explicit *bump*. The first
   release is `0.1.0`.
2. The *Build* workflow tests and builds the wheel and sdist with that version.
3. A commit `chore(release): vX.Y.Z` that only sets the version in
   `package.json` is tagged `vX.Y.Z` and the tag is pushed; `main` itself is
   never written to, so `package.json` there stays at `0.0.0-dev`.
4. A GitHub release with the wheel, sdist and generated notes is published.

Tick *dry-run* to only see the computed version and notes in the run summary.

Then point `jupyterlab_theme_package` in Terraform-Projects (`hub/variables.tf`,
or per project in `projects.tf`) at the new wheel:
`https://github.com/ESA-APEx/apex_jupyterlab_theme/releases/download/vX.Y.Z/apex_jupyterlab_theme-X.Y.Z-py3-none-any.whl`
