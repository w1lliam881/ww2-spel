# ww2-spel

## Fetching map inputs

`npm run map:fetch` is the only step that downloads map data. It runs:

1. `tools/map-pipeline/cli/fetch-ohm.ts --date 1936-01-01`. This fetches the country boundaries from the OpenHistoricalMap Overpass API and writes `data/raw/ohm/1936-01-01/`.
2. `tools/map-pipeline/cli/fetch-naturalearth.ts`. This fetches Natural Earth at a pinned commit and writes `data/raw/naturalearth/`.

Each output directory gets a `provenance.json` that records the sha256 of every file. `npm run validate:data` fails if a pinned file no longer matches it. Builds (`map:build`) never touch the network; they read only these pinned files.

**Behind an HTTPS proxy:** Node's built-in `fetch()` ignores `HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1` is set, and that needs Node ≥ 22.21. Run:

```sh
NODE_USE_ENV_PROXY=1 npm run map:fetch
```

Both scripts check this at start-up:
- If a proxy is set but `NODE_USE_ENV_PROXY` is not, they print a warning.
- If a proxy is set and Node is older than 22.21, they stop with an error.

OHM license tags are decided by `tools/map-pipeline/ohm/license-policy.json`. See `docs/data-licenses.md`.

The snapshot layout, the curation engine and its conventions are described in `tools/map-pipeline/README.md`.
