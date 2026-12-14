# Data license verification record

Each entry was checked by fetching the license statement from the dataset's own site or repository. The quotes below are copied from the fetched pages. Re-verify before any commercial release, because licenses can change. *This record is not legal advice.*

Verification date for all entries: **2026-12-14**.

## Adopted

### OpenHistoricalMap
- Checked: https://www.openhistoricalmap.org/copyright
- Quote: "Except where otherwise noted, OpenHistoricalMap data is dedicated to the public domain under a Creative Commons CC0 dedication. … The OpenHistoricalMap database incorporates some individual map features under copyright. These features are available under an open license, such as Creative Commons Attribution (CC BY) or Creative Commons Attribution-ShareAlike (CC BY-SA), as noted in license=* tags on individual elements."
- The Overpass API response header says: "The data is made available under CC0."
- Commercial use: **allowed** for CC0 features. Features with a `license=*` tag other than CC0/PD are excluded automatically by the map pipeline.
- Spike result: of 197 country-level relations valid on 1936-01-01, 196 have no license tag and 1 is tagged `CC0-1.0`. Member ways are checked by the pipeline in Stage 1.
- Credit (appreciated, not required): "Map data courtesy of the OpenHistoricalMap project, in the public domain unless otherwise noted."

### Natural Earth
- Checked: https://github.com/nvkelso/natural-earth-vector/blob/master/LICENSE.md
- Quote: "All versions of Natural Earth raster + vector map data found on this website are in the public domain. You may use the maps in any manner … for personal, educational, and commercial purposes." and "No permission is needed to use Natural Earth. Crediting the authors is unnecessary."
- Commercial use: **allowed**.

### Wikidata (structured data)
- Checked: https://www.wikidata.org/wiki/Wikidata:Licensing
- Quote: "All structured data (i.e. the main, Property, Lexeme, and EntitySchema namespaces) is released into the public domain under Creative Commons Zero."
- Commercial use: **allowed**. It is used only as draft input; values are cross-checked before being marked verified.

### Maddison Project Database 2023
- Checked: https://www.rug.nl/ggdc/historicaldevelopment/maddison/releases/maddison-project-database-2023
- Quote: "Maddison Project Database, version 2023 by Jutta Bolt and Jan Luiten van Zanden is licensed under a Creative Commons Attribution 4.0 International License."
- Required citation (from the same page): Bolt, Jutta and Jan Luiten van Zanden (2024), "Maddison style estimates of the evolution of the world economy: A new 2023 update", *Journal of Economic Surveys*, 1–41. DOI: 10.1111/joes.12618
- Commercial use: **allowed with attribution**, which is shown on the in-game credits screen.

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
