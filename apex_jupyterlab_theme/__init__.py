"""APEx JupyterLab theme (prebuilt JupyterLab 4 extension)."""

try:
    from ._version import __version__
except ImportError:  # pragma: no cover - only when not built through hatch
    import warnings

    warnings.warn("Importing 'apex_jupyterlab_theme' outside a proper installation.")
    __version__ = "dev"


def _jupyter_labextension_paths():
    return [{"src": "labextension", "dest": "apex-jupyterlab-theme"}]
