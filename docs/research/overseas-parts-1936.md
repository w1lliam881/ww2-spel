# Overseas parts of the 1936 OHM relations

The Stage 1 plan (Task 6) asks for every relation with parts more than 1,000 km from its capital, and for each such part a decision: split it into its own polity (`splitParts`), or keep it because it is legally metropolitan territory. The distance is from an approximate capital point to each part's centroid in the OHM snapshot of 1 January 1936. Parts of a dependency that are far from the dependency's own capital (e.g. the outer islands of a colony) stay with that dependency: they are not metropolitan territory of the overlord.

Every source below is English Wikipedia, accessed 2026-12-15: one source family, so every decision is `single source; not cross-checked`. The source ids are in `data/sources.json`.

## Split into their own polity

| Relation | Part(s) | New polity | Source |
|---|---|---|---|
| France (2696299) | Algeria | ALG (`integral_part`, overlord FRA): a separate polity by the plan's status table | [French Algeria](https://en.wikipedia.org/wiki/French_Algeria) |
| Spain (2860484) | Northern zone of Morocco | SMO | [Spanish protectorate in Morocco](https://en.wikipedia.org/wiki/Spanish_protectorate_in_Morocco) |
| Spain | Río de Oro and Saguia el-Hamra (one OHM part with the Cape Juby strip) | SAH | [Spanish Sahara](https://en.wikipedia.org/wiki/Spanish_Sahara) |
| Spain | Ifni | IFN | [Ifni](https://en.wikipedia.org/wiki/Ifni) |
| Spain | Río Muni, Fernando Po, Annobón, Corisco and Elobey | GNE | [Spanish Guinea](https://en.wikipedia.org/wiki/Spanish_Guinea) |
| Netherlands (2883430) | Surinam | SUR | [Surinam (Dutch colony)](https://en.wikipedia.org/wiki/Surinam_(Dutch_colony)) |
| Netherlands | Curaçao, Aruba, Bonaire, Sint Maarten, Saba, Sint Eustatius | CUR | [Territory of Curaçao](https://en.wikipedia.org/wiki/Territory_of_Cura%C3%A7ao) |
| Denmark (2869937) | Greenland | GRL | [Greenland](https://en.wikipedia.org/wiki/Greenland) |
| United States (2874803) | Puerto Rico; US Virgin Islands; Guam; American Samoa; Panama Canal Zone | PRI, VIR, GUM, ASM, PCZ | the territory articles (unincorporated territories; the Canal Zone a concession) |
| United States | the Philippines | PHI (by `subtract USA minus PHI`, the plan's default; PHI has its own relation) | [Commonwealth of the Philippines](https://en.wikipedia.org/wiki/Commonwealth_of_the_Philippines) |
| Japan (2889894) | Korea; Taiwan; Karafuto; Kwantung; the South Seas Mandate | KOR, TWN, KAR, KWT, SSM | [Korea under Japanese rule](https://en.wikipedia.org/wiki/Korea_under_Japanese_rule), [Taiwan under Japanese rule](https://en.wikipedia.org/wiki/Taiwan_under_Japanese_rule), [Karafuto Prefecture](https://en.wikipedia.org/wiki/Karafuto_Prefecture) (an outer land until 1943), [Kwantung Leased Territory](https://en.wikipedia.org/wiki/Kwantung_Leased_Territory), [South Seas Mandate](https://en.wikipedia.org/wiki/South_Seas_Mandate) |
| Argentina (2860947) | Falkland Islands | FLK (a British Crown colony from 1840; claimed by Argentina) | [Falkland Islands](https://en.wikipedia.org/wiki/Falkland_Islands) |
| New Zealand (2846160) | Western Samoa; Cook Islands | WSM, COK (own relations; `subtract NZL minus WSM, COK`) | [Territory of Western Samoa](https://en.wikipedia.org/wiki/Territory_of_Western_Samoa), [Cook Islands](https://en.wikipedia.org/wiki/Cook_Islands) |
| New Zealand | Niue | NIU: brought within New Zealand's boundaries in 1901 by the same Order as the Cook Islands, so treated like them (owner review) | [Niue](https://en.wikipedia.org/wiki/Niue) |
| New Zealand | Tokelau (Union Islands) | TKL: British sovereignty, administered by New Zealand from 1926, part of New Zealand only from 1949 | [Tokelau](https://en.wikipedia.org/wiki/Tokelau) |
| Iran (2694890) | Abu Musa | moved to TRU, not a new polity: Persia withdrew in 1904, and after 1908 the UK controlled the island with the other British-held islands of the Gulf; Iran disputed it from 1904 (owner review) | [Abu Musa](https://en.wikipedia.org/wiki/Abu_Musa) |
| Iran (2694890) | Greater and Lesser Tunbs | moved to TRU (fix round 1, data review M1): the same 1904 sequence as Abu Musa (Persia withdrew, Sharjah's flag was hoisted), with Ras al-Khaimah active on the Tunbs from 1921; Iran took them in 1971 (owner review) | [Greater and Lesser Tunbs](https://en.wikipedia.org/wiki/Greater_and_Lesser_Tunbs) |
| Yemen (2960814) | Kamaran | moved to British India (ruling R38): occupied by Britain in 1915 and administered from Aden without a formal declaration of possession; Yemen claimed it. It is not a separate OHM part, so it is carved out with its Natural Earth outline (owner review) | [Kamaran](https://en.wikipedia.org/wiki/Kamaran) |

## Kept: metropolitan territory or the same dependency

Where a row names no source, the decision is our reading that the part is national territory (or part of the same dependency); no source was read for it, and Task 8 should cite one.

| Relation | Far parts | Decision and source |
|---|---|---|
| Mexico | Baja California, the Gulf of California islands, Revillagigedo, Cozumel and the Yucatán coast | Kept: national territory. |
| United Kingdom | Rockall area islet | Kept (Scotland). |
| China | Hainan; Paracel and Spratly Islands | Hainan kept. The Paracels and Spratlys stay with China as in OHM, but France asserted claims to both in 1933 and occupied Spratly islands for Indochina ([Spratly Islands](https://en.wikipedia.org/wiki/Spratly_Islands), [Paracel Islands](https://en.wikipedia.org/wiki/Paracel_Islands)): owner review. |
| Iran | Persian Gulf islands (Qeshm, Kish and others) | Kept, except Abu Musa and the Tunbs (above). |
| Portugal | Azores, Madeira | Kept: archipelagos of Portugal, autonomous regions only from 1976 ([Azores](https://en.wikipedia.org/wiki/Azores), [Madeira](https://en.wikipedia.org/wiki/Madeira)). |
| Spain | Canary Islands | Kept: national territory. |
| Chile | Easter Island, Juan Fernández, San Félix, Tierra del Fuego, Chiloé | Kept: Easter Island was annexed in 1888 and belongs to the Valparaíso region ([Easter Island](https://en.wikipedia.org/wiki/Easter_Island)). |
| Ecuador | Galápagos | Kept: national territory. |
| Colombia | San Andrés and Providencia | Kept: national territory. |
| Brazil | Fernando de Noronha, Trindade, Martin Vaz, Rocas | Kept: national territory. |
| Argentina | Tierra del Fuego, Staten Island | Kept: national territory (the Falklands are split, above). |
| Norway | Svalbard; Jan Mayen | Kept: the Svalbard Act of 1925 made Svalbard a full part of the Kingdom of Norway ([Svalbard](https://en.wikipedia.org/wiki/Svalbard)). |
| Denmark | Faroe Islands | Kept: governed as an ordinary Danish amt (county) until home rule in 1948 ([Faroe Islands](https://en.wikipedia.org/wiki/Faroe_Islands)). |
| United States | Alaska, Hawaii, the Aleutians and Pacific islets | Kept: Alaska and Hawaii were organized incorporated territories ([Territory of Alaska](https://en.wikipedia.org/wiki/Territory_of_Alaska), [Territory of Hawaii](https://en.wikipedia.org/wiki/Territory_of_Hawaii)). |
| Japan | Kuril Islands, Ryukyu Islands | Kept: national territory. |
| Soviet Union | Arctic islands, Chukotka, Sakhalin north | Kept: national territory. |
| Canada; Newfoundland (Commission) | Arctic archipelago; Labrador | Kept: national territory of the dominion. |
| Australia | Tasmania, coastal islands; Papua and the New Guinea mandate; Norfolk Island | Kept. Papua and the New Guinea mandate share one OHM polygon with no internal line the current rule ops can cut, so they stay in AUS ([Territory of New Guinea](https://en.wikipedia.org/wiki/Territory_of_New_Guinea), [Territory of Papua](https://en.wikipedia.org/wiki/Territory_of_Papua)); Norfolk Island is an external territory. Owner review. |
| New Zealand | Chatham, Kermadec and subantarctic islands | Kept: national territory. |
| British Raj | Andaman and Nicobar Islands; Burma's Mergui archipelago; Aden, Perim and the Kuria Muria Islands | Kept: Aden and Burma were part of British India until 1937 ([British Raj](https://en.wikipedia.org/wiki/British_Raj), [Perim](https://en.wikipedia.org/wiki/Perim)). |
| Madagascar | Kerguelen, Crozet, Amsterdam and Saint-Paul (and Adélie Land, south of 60°S, so clipped) | Kept in MDG: administered from Madagascar from 1924 ([Kerguelen Islands](https://en.wikipedia.org/wiki/Kerguelen_Islands)). |
| Straits Settlements | Labuan, Christmas Island, Cocos (Keeling) Islands | Kept: parts of the colony in 1936. |
| Mauritius; Seychelles; Saint Helena | Chagos, Agaléga, St Brandon; Aldabra and Farquhar groups; Ascension | Kept: dependencies of those colonies. |
| Gilbert and Ellice Islands; Cook Islands; French Oceania; New Caledonia; Dutch East Indies; Indochina; Philippines; Mozambique; Saudi Arabia; French West Africa; French Equatorial Africa; French India; Solomon Islands | Outer islands or the colony's own mainland | Kept: the same polity. New Caledonia's Wallis and Futuna parts are taken out by `subtract NCL minus WLF` (own relation). |
