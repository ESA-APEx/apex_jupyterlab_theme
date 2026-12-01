# Convenience targets; everything runs in Docker, no local Node/Python needed.
# Branding stylesheet, e.g. `make up BRANDING=https://…/nebula.css`
BRANDING ?= $(or $(APEX_BRANDING_CSS_URL),https://raw.githubusercontent.com/ESA-APEx/apex_project_branding/refs/heads/main/demo.css)
export APEX_BRANDING_CSS_URL := $(BRANDING)

PROD_IMAGE ?= ghcr.io/eoepca/iat-jupyterlab@sha256:9de3a68430ec330dbcc2cbce15e4cbded9dbb700b4eacaed6204d76ac7878bf3

.PHONY: build wheel up dev down up-production-image lockfile

build:            ## Build the test image (runs the unit tests)
	docker compose build lab

wheel:            ## Build the wheel into ./dist
	docker build --target builder -t apex-jupyterlab-theme:builder .
	mkdir -p dist
	docker run --rm -v "$(CURDIR)/dist:/out" apex-jupyterlab-theme:builder sh -c 'cp /dist/*.whl /out/'

up:               ## Run JupyterLab with the theme on http://127.0.0.1:8888
	docker compose up --build lab

dev:              ## Live-reload development server on http://127.0.0.1:8889
	docker compose --profile dev up --build dev

up-production-image: ## Same as `up`, on top of the hub's Jupyter Lab profile image
	BASE_IMAGE=$(PROD_IMAGE) PLATFORM=linux/amd64 IMAGE_TAG=production docker compose up --build lab

lockfile:         ## Refresh yarn.lock from the builder image
	docker build --target builder -t apex-jupyterlab-theme:builder .
	docker run --rm apex-jupyterlab-theme:builder cat /src/yarn.lock > yarn.lock

down:
	docker compose --profile dev down
