# Data license verification record

Each entry was checked by fetching the license statement from the dataset's own site or repository. The quotes below are copied from the fetched pages. Re-verify before any commercial release, because licenses can change. *This record is not legal advice.*

Verification date for all entries: **2026-12-14**.

## Adopted

### OpenHistoricalMap
- Checked: https://www.openhistoricalmap.org/copyright
- Quote: "Except where otherwise noted, OpenHistoricalMap data is dedicated to the public domain under a Creative Commons CC0 dedication. … The OpenHistoricalMap database incorporates some individual map features under copyright. These features are available under an open license, such as Creative Commons Attribution (CC BY) or Creative Commons Attribution-ShareAlike (CC BY-SA), as noted in license=* tags on individual elements."
- The Overpass API response header says: "The data is made available under CC0."
- Commercial use: **allowed** for CC0 features.
- **Accepted OHM features:** features that are CC0, or that carry an attribution license listed in `tools/map-pipeline/ohm/license-policy.json` with recorded evidence. This was decided by the owner on 2026-12-14.
  - The policy is applied to every `license=*` tag on a country relation and on each of its member ways.
  - A relation is included only when it and all of its member ways are accepted.
  - A tag value that no rule matches excludes the relation (fail closed).
  - Rules marked *unverified* are accepted, but they are listed in the snapshot's `provenance.json` under `unverifiedLicenses`. `validate:data` prints a warning for each one, and they block a release until verified.
  - **Release gate:** `npm run validate:release` (`validate:data --release`) turns each unverified licence into an error. It fails today by design (4 groups), so it is not in the regular CI `verify` job. Any deploy or release workflow must run `npm run validate:release` before publishing.
  - Required attributions are listed in `provenance.json` under `attributions`. Those with `displayOnMap: true` must be shown with the map; the others go on the credits page.
- Before the policy: of the 197 country-level relations valid on 1936-01-01, 27 had member ways tagged with a license other than CC0/PD. All 27 are now accepted under the policy below.

#### Accepted OHM license sources (from `license-policy.json`)

| Rule | Tag value(s) and source | License | Attribution | On map | Verified | Evidence (checked 2026-12-14) |
|---|---|---|---|---|---|---|
| `cc0-pd` | `CC0`, `CC0-1.0`, `PD`, `public domain` | CC0-1.0 | none required | – | **yes** | https://www.openhistoricalmap.org/copyright: "Except where otherwise noted, OpenHistoricalMap data is dedicated to the public domain under a Creative Commons CC0 dedication." |
| `cc-by-4.0-ign-es` | CC BY 4.0 variants, source `cnig.es` (LILIM) | CC BY 4.0 | "Obra derivada de Líneas límite municipales (LILIM) CC-BY 4.0 ign.es" | yes | **yes** | https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf: "…conlleva la aceptación por el usuario de una licencia CC-BY 4.0 … «Obra derivada de <identificador del producto> <fecha> CC- BY 4.0 <atribución de productores>»" (Orden FOM/2807/2015) |
| `cc-by-4.0-kartverket` | CC BY 4.0 variants, source contains `Kartverket` | CC BY 4.0 | "© Kartverket (Norwegian Mapping Authority), CC BY 4.0" | yes | **yes** | https://www.kartverket.no/en/api-and-data/terms-of-use (updated 2025-11-04): "The Norwegian Mapping Authority's free products are licensed under Creative Commons Attribution 4.0 International (CC BY 4.0). This means the name of the Norwegian Mapping Authority will appear in all contexts … in the following way: ©Kartverket." |
| `cco-4.0-hdx-cod-ab-zaf` | `CCO 4.0` (a mistag), source `cod-ab-zaf` | CC BY-IGO 3.0 | "South African Municipal Demarcation Board / OCHA (HDX cod-ab-zaf), CC BY-IGO 3.0, modified" | no | **yes** | HDX API https://data.humdata.org/api/3/action/package_show?id=cod-ab-zaf: license "Creative Commons Attribution for Intergovernmental Organisations (CC BY-IGO)", source "South African Municipal Demarcation Board". Terms at https://creativecommons.org/licenses/by/3.0/igo/: "for any purpose, even commercially … You must give appropriate credit, provide a link to the license, and indicate if changes were made." |
| `cc-by-4.0-gurs-attribution`, `cc-by-4.0-gurs-source` | CC BY 4.0 variants, Slovenia's GURS (attribution, or source `eprostor`) | CC BY 4.0 (as tagged) | "Surveying and Mapping Authority of the Republic of Slovenia (GURS), CC BY 4.0" | no | no | Not verified: ipi.eprostor.gov.si answered 407 through the proxy, and the e-prostor terms page shows no license. |
| `cc-by-4.0-no-source` | CC BY 4.0 variants, no source or attribution tag | CC BY 4.0 (as tagged) | "OpenHistoricalMap contributors (tagged CC BY 4.0; licensor not identified)" | no | no | Not verified: no licensor can be identified. |
| `cco-4.0-no-source` | `CCO 4.0`, no source | unknown | "OpenHistoricalMap contributors (tagged \"CCO 4.0\"; license not identified)" | no | no | Not verified: "CCO 4.0" names no real license. |
| `cc0-public-domain-newberry` | `CC0 / public domain`, source Newberry | CC0 (as claimed) | "Atlas of Historical County Boundaries, The Newberry Library" | no | no | Not verified: digital.newberry.org answered 403 (bot wall), and publications.newberry.org was not reachable through the proxy. |

- **IGN `<fecha>` not determinable (Task 4 review N1, checked 2026-12-17).** IGN's format is "Obra derivada de <identificador del producto> <fecha> CC-BY 4.0 <atribución de productores>"; our text has no `<fecha>`. The fetched snapshot keeps no way tags, so the date was looked up on the current OHM ways (Overpass, `source~cnig`): all 31,317 carry only `license=CC-BY-4.0`, `source=https://centrodedescargas.cnig.es/CentroDescargas/catalogo.do?Serie=LILIM`, `source:name=IGN CNIG: Límites municipales, provinciales y autonómicos`, `ign:inspireid`, `import_edge_id` and `note`, with no edition or date tag; they were imported in May 2024. The LILIM edition (and so its date) used by that import is therefore unknown and is not filled in. The text stays as above until the edition is confirmed (e.g. from the OHM importer or CNIG). Changing it requires editing `license-policy.json`, which in turn needs a fresh `map:fetch`, because `map:build` checks the policy's SHA-256 against the snapshot provenance.
- The map shows a compact attribution line at its foot (Task 11): the map data sources OpenHistoricalMap and Natural Earth, then every attribution with "On map" = yes, from the snapshot provenance's `attributions` (copied into the bundle by `build:data`), with a link to the credits screen.
- Credit (appreciated, not required): "Map data courtesy of the OpenHistoricalMap project, in the public domain unless otherwise noted."

### Natural Earth
- Checked: https://github.com/nvkelso/natural-earth-vector/blob/master/LICENSE.md
- Quote: "All versions of Natural Earth raster + vector map data found on this website are in the public domain. You may use the maps in any manner … for personal, educational, and commercial purposes." and "No permission is needed to use Natural Earth. Crediting the authors is unnecessary."
- Commercial use: **allowed**.
- Pipeline filters (recorded in `data/raw/naturalearth/provenance.json`):
  - Lakes must be at least 5,000 km², measured as spherical area.
  - Every `featurecla=Reservoir` is dropped, because most large reservoirs were created after 1936.

### Natural Earth admin-0 and admin-1 subsets
- The country (admin-0) and province (admin-1) boundary subsets come from the same Natural Earth dataset and fall under the same public-domain statement as above (owner ruling R34). Commercial use: **allowed**; no attribution required.

### Wikidata (structured data)
- Checked: https://www.wikidata.org/wiki/Wikidata:Licensing
- Quote: "All structured data (i.e. the main, Property, Lexeme, and EntitySchema namespaces) is released into the public domain under Creative Commons Zero."
- Commercial use: **allowed**. It is used only as draft input; values are cross-checked before being marked verified.

### Maddison Project Database 2023
- Checked: https://www.rug.nl/ggdc/historicaldevelopment/maddison/releases/maddison-project-database-2023
- Quote: "Maddison Project Database, version 2023 by Jutta Bolt and Jan Luiten van Zanden is licensed under a Creative Commons Attribution 4.0 International License."
- Required citation (from the same page): Bolt, Jutta and Jan Luiten van Zanden (2024), "Maddison style estimates of the evolution of the world economy: A new 2023 update", *Journal of Economic Surveys*, 1–41. DOI: 10.1111/joes.12618
- Commercial use: **allowed with attribution**, which is shown on the in-game credits screen.
- Re-checked 2026-12-16 when the file was pinned: the dataverse.nl metadata for the dataset (https://doi.org/10.34894/INZBF2, version 1) gives `license: CC-BY-4.0` (http://creativecommons.org/licenses/by/4.0). The xlsx "Notes" sheet adds a citation policy: the original papers must be cited when data are shown in graphical form or when fewer than 12 countries are used; otherwise citing the MPD as a whole is enough. The game shows figures for single countries, so the credits screen must also cite the original country sources listed in the file's "Sources" sheet (to be done with the credits screen).
- Pinned copy: `data/raw/maddison/mpd2023.xlsx` (sha256 and download URL in its provenance.json).

## Deferred

### V-Dem
- Checked: https://v-dem.net/data/the-v-dem-dataset/
- Quote: "The V-Dem Dataset is publicly available and published under a Creative Commons Attribution-ShareAlike (CC BY-SA) 4.0 license. This means that anyone is free to use, adapt, and share the data, including for commercial purposes, provided that appropriate attribution is given …"
- Commercial use: **allowed**, but share-alike applies to redistributed adaptations of the data. To be decided in Stage 3.

## Not used

### Correlates of War – National Material Capabilities v7.0
- Checked: https://correlatesofwar.org/data-sets/national-material-capabilities/
- Finding: the page asks for citation but states **no license**. The Wikipedia article on the project says the data are "available free for public and academic use with proper citation", which is a secondary source and does not mention commercial use.
- Commercial use: **unclear**. The data is not used until the project grants permission or publishes a license.

### CShapes 2.0
- Checked: https://icr.ethz.ch/data/cshapes/
- Quote: "CShapes by Schvitz, Rüegger, Girardin, Cederman, Weidmann, Gleditsch is licensed under a Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License."
- The CRAN R package wrapping it declares GPL (≥ 2), but the dataset page's NC license governs the data.
- Commercial use: **not allowed**. Rejected.

### historical-basemaps (A. Ourednik)
- Checked: https://github.com/aourednik/historical-basemaps (LICENSE file)
- License: **GPL-3.0**. Commercial use is allowed but copyleft. Rejected for this reason and for factual errors in its 1930/1938 layers (e.g. no "China" polity in 1938, "Israel" shown in 1938).
