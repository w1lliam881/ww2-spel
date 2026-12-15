# Owner review: Stage 1 map and roster (1 January 1936)

Items for the owner from Task 6 (the 1936 rules, roster and map build). Rulings R30 to R33 apply. Each item gives what the plan expected, what the source says, the source and what was done. All sources are English Wikipedia, accessed 2026-12-15, so every fact they support is `estimated` with the note `single source; not cross-checked` until Task 8 adds a second source.

## 1. Checkpoint rows withheld (R30)

These plan rows are not in `data/scenarios/1936-01-01/map/checkpoints.json`. They are not altered: the owner decides whether to move the point or drop the row.

| Place | Plan row | What the source says | What was done |
|---|---|---|---|
| Sønderborg | 9.79, 54.91, top DEN | The point is inside the OHM relation of Denmark, but Natural Earth 10m land (`ne_10m_land`, the land mask of the build) has it in the water of the Als Sound, about 1.3 km from the nearest land of R_DEN. The town is Danish ([Sønderborg](https://en.wikipedia.org/wiki/S%C3%B8nderborg)); the problem is the coastline's resolution, not history. | Withheld. A point a little inland (on Als or on the mainland side) would pass. |
| Zara (Zadar) | 15.23, 44.12, top ITA | The point is inside the OHM relation of Italy (the Zara enclave), but Natural Earth 10m land has it in the sea, about 0.4 km from the nearest land of R_ITA. Zara was Italian in 1936 ([Zadar](https://en.wikipedia.org/wiki/Zadar)). | Withheld. A point a little inland would pass. |

All other 58 rows are in `checkpoints.json` unaltered, each with its place article as source; none of those articles contradicts the plan.

## 2. Roster statuses where a source differs from the plan (R30)

The plan's status table is kept unaltered; these are recorded for the owner.

| Polity | Plan | What the source says | Source |
|---|---|---|---|
| Iceland (ISL) | `sovereign_state`, de facto independent | The list of 1930s states puts Iceland under "other entities" as a "semi-independent associated state in personal union with Denmark"; the Kingdom of Iceland article calls it "an associated state of Denmark ... under a personal union". The Act of Union article (the plan's evidence) supports full sovereignty. | [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s), [Kingdom of Iceland](https://en.wikipedia.org/wiki/Kingdom_of_Iceland), [Danish–Icelandic Act of Union](https://en.wikipedia.org/wiki/Danish%E2%80%93Icelandic_Act_of_Union) |
| Muscat and Oman (OMA) | `sovereign_state`, de facto independent | "De jure independent state. De facto a British protectorate"; its own article: "under de facto British protection". | [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s), [Muscat and Oman](https://en.wikipedia.org/wiki/Muscat_and_Oman) |
| Tannu Tuva (TUV) | `client_of` SOV "to confirm" | The list calls it a "satellite state of the Soviet Union", so `client_of SOV` is recorded with that source. Its own article says only "a period of increased Soviet influence". A Chinese claim is not asserted (no source read). | [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s), [Tuvan People's Republic](https://en.wikipedia.org/wiki/Tuvan_People%27s_Republic) |
| Mongolia (MNG) | `partially_recognised_state` (provisional) | The list calls it a "satellite state of the Soviet Union" and names no recognising states. Kept provisional for Task 8, as the plan says. | [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s) |

## 3. Conflict and gap defaults that were not applied as written (R30)

| Item | Plan default | What the source says | What was done |
|---|---|---|---|
| Bir Tawil | `disputed_zone` with sourced claims | Bir Tawil "was placed under Egyptian administration from Cairo" by the 1902 administrative boundary; the Egypt–Sudan dispute began in 1958, and today neither state claims it. No 1936 claims could be sourced. | `assignGap` to EGY (Egyptian administration under the 1902 line). [Bir Tawil](https://en.wikipedia.org/wiki/Bir_Tawil) |
| Halaib | `subtract EGY minus SUD`, research and flag | The 1902 administrative boundary gave the Halaib area to the Sudan administration; the dispute also dates from 1958. | Applied as planned: Halaib is in R_SUD. [Halaib Triangle](https://en.wikipedia.org/wiki/Halaib_Triangle) |
| USSR and Norway | one rule (zone if unclear) | Victoria Island lies east of the Svalbard Treaty area and was annexed by the USSR in 1932; no Norwegian claim is given. | `subtract NOR minus SOV`: the island is Soviet. [Victoria Island (Russia)](https://en.wikipedia.org/wiki/Victoria_Island_(Russia)) |
| USSR and China/Manchukuo | one rule | Bolshoy Ussuriysky Island: occupied by the USSR in 1929, which China did not accept. | `zone R_DISPUTED_MAN_SOV`, controller SOV, claims CHN and SOV. Manchukuo's own position is not sourced. [Bolshoy Ussuriysky Island](https://en.wikipedia.org/wiki/Bolshoy_Ussuriysky_Island) |
| South Africa and Basutoland | `subtract SAF minus BAS` | The OHM snapshot shows no overlap. | The rule is kept as written; it removes nothing. |
| Svalbard | `assignGap` to NOR | Svalbard is inside Norway's OHM relation, so there is no gap. It has been part of the Kingdom of Norway since 1925. | No rule needed. [Svalbard](https://en.wikipedia.org/wiki/Svalbard) |
| Kerguelen | FRA | Kerguelen, Crozet and Amsterdam–Saint-Paul are inside the OHM relation of Madagascar; they were administered from Madagascar from 1924. | Kept in R_MDG (top overlord FRA). [Kerguelen Islands](https://en.wikipedia.org/wiki/Kerguelen_Islands) |
| Chaco | controller from the 1935 ceasefire positions, else null | The Chaco War article gives the 1938 treaty outcome but not the 1935 lines. | `zone R_DISPUTED_CHACO` with controller null and a note. [Chaco War](https://en.wikipedia.org/wiki/Chaco_War) |

## 4. Judgement calls for the owner

### Arabia

- **Interior Oman.** As planned, an undefined zone `R_UNDEF_OMAN_INTERIOR` with claims [OMA]. The Treaty of Seeb (1920) gave the Imamate autonomy in the interior while recognising the Sultan's sovereignty, and the list of 1930s states lists the Imamate of Oman as an "unrecognized state". **The OHM gap is larger than the interior: it also covers Dhofar (Salalah) and the central coast**, which were the Sultan's. The owner should decide at CP-C whether the Imamate becomes a playable `autonomous_regime`, and the zone should then be cut to the interior with a drawn boundary (a `zone` with a file). [Treaty of Seeb](https://en.wikipedia.org/wiki/Treaty_of_Seeb), [Imamate of Oman](https://en.wikipedia.org/wiki/Imamate_of_Oman)
- **Hadhramaut and the Aden–Yemen gap.** The Aden Protectorate article says the protectorate covered "the hinterland of the port of Aden and the Hadhramaut"; OHM's Aden Protectorate relation includes the Hadhramaut coast (Mukalla is in R_ADP). OHM leaves an area of about 42,700 km² between the protectorate and Yemen unassigned (around 46.9° E, 14.05° N). It is `R_DISPUTED_ADEN_YEMEN` with claims [ADP, YEM]: Yemen's imam attacked the British-protected area after 1918. Owner to decide whether it should be Aden Protectorate. [Aden Protectorate](https://en.wikipedia.org/wiki/Aden_Protectorate), [Mutawakkilite Kingdom of Yemen](https://en.wikipedia.org/wiki/Mutawakkilite_Kingdom_of_Yemen)
- **Oman and the Trucial States** overlap in OHM in the mountains around Madha (about 10,800 km²): a disputed zone by the plan's default, as no source read gives a 1936 line. The engine fix in this task makes the Nahwa enclave inside Madha come out of R_TRU correctly. [Madha](https://en.wikipedia.org/wiki/Madha)
- **Abu Musa** was in Iran's OHM relation; it moves to the Trucial States, whose ruler of Sharjah held it with British backing after 1908 (Iran disputed it from 1904, which the map cannot show as a claim on a polity's own territory). **The Greater and Lesser Tunbs** stay with Iran as in OHM: the source does not make their 1936 control clear. [Abu Musa](https://en.wikipedia.org/wiki/Abu_Musa), [Greater and Lesser Tunbs](https://en.wikipedia.org/wiki/Greater_and_Lesser_Tunbs)
- **The Kuwait–Saudi neutral zone** is inside Kuwait's OHM relation; its rights were shared between Najd and Kuwait under the Uqair Convention (1922). The current rule ops cannot cut it out of R_KUW without a drawn boundary. [Saudi Arabian–Kuwaiti neutral zone](https://en.wikipedia.org/wiki/Saudi_Arabian%E2%80%93Kuwaiti_neutral_zone)

### Africa

- **Cabinda** gets its own polity CAB (`protectorate`, overlord POR), not Angola: the 1933 Portuguese constitution distinguished the protectorate of Cabinda from the colony of Angola, and its administration passed to the governor-general of Angola only in 1956. [Cabinda Province](https://en.wikipedia.org/wiki/Cabinda_Province)
- **South West Africa** (a South African mandate) is inside the OHM polygon of the Union of South Africa, and **French Togoland** inside French West Africa's (Lomé is in R_AOF). Neither has its own relation, and the rule ops cannot cut them out without a drawn boundary. The Windhoek checkpoint (top SAF) holds either way. [South West Africa](https://en.wikipedia.org/wiki/South_West_Africa), [French Togoland](https://en.wikipedia.org/wiki/French_Togoland)
- **Cape Juby**, the southern zone of the Spanish protectorate in Morocco, is in one OHM part with Río de Oro and so goes to SAH, not SMO.
- **Ilemi Triangle**: a disputed zone with claims [KEN, SUD] as planned; the dispute arose from the 1914 boundary. [Ilemi Triangle](https://en.wikipedia.org/wiki/Ilemi_Triangle)
- **Kingdom of Sine** is dropped (plan default): a traditional kingdom inside French West Africa. [Kingdom of Sine](https://en.wikipedia.org/wiki/Kingdom_of_Sine)

### Asia and the Pacific

- **British India** is `colony` with a note. The Raj comprised British India under direct rule and the princely states under British paramountcy; the schema has no exact category. Burma and Aden were provinces of British India until 1937, so they are in R_IND. **Sikkim**, listed as an "independent state under the Treaty of Tumlong", is inside the OHM relation of the Raj and is not a polity. [British Raj](https://en.wikipedia.org/wiki/British_Raj), [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s)
- **Bhutan** is `protected_state` by our classification (the sources name no category); the list of 1930s states calls it an "independent state under the Treaty of Punakha". [Treaty of Punakha](https://en.wikipedia.org/wiki/Treaty_of_Punakha)
- **Tibet's borders.** The British India–Tibet overlap (Tawang and the western sector) is `R_DISPUTED_IND_TIB` with controller null: the McMahon Line was revived by British India only in 1935. The Bhutan–Tibet overlap is a disputed zone by the plan default. [McMahon Line](https://en.wikipedia.org/wiki/McMahon_Line)
- **Paracel and Spratly Islands** stay in R_CHN as in OHM, but France asserted claims to both in 1933 and occupied Spratly islands for Indochina, which China protested. A zone would need a drawn boundary. [Spratly Islands](https://en.wikipedia.org/wiki/Spratly_Islands), [Paracel Islands](https://en.wikipedia.org/wiki/Paracel_Islands)
- **Concessions in China.** The British concession in Tianjin (about 4 km²) is dropped, so its area falls to China. Concessions are not modelled as polities in Stage 1. [Concessions in Tianjin](https://en.wikipedia.org/wiki/Concessions_in_Tianjin)
- **Liugong Island** is LIU (`leased_territory`, overlord GBR): Weihaiwei went back to China in 1930, but Britain kept a lease of the island (Japan considered it expired in 1940). [Liugong Island](https://en.wikipedia.org/wiki/Liugong_Island)
- **Papua and the New Guinea mandate** share one OHM polygon in Australia's relation, so both are in R_AUS; the Territory of New Guinea kept a distinct legal status. Norfolk Island, an Australian external territory, is also in R_AUS. [Territory of New Guinea](https://en.wikipedia.org/wiki/Territory_of_New_Guinea)
- **Cook Islands and Niue** are separate polities (COK, NIU) with status `colony` and overlord NZL by our classification: both were brought within New Zealand's boundaries in 1901 and separately administered; the list of 1930s states calls them New Zealand "dependent territories". Niue is cut out of New Zealand's relation to match the Cook Islands. [Cook Islands](https://en.wikipedia.org/wiki/Cook_Islands), [Niue](https://en.wikipedia.org/wiki/Niue)
- **Tokelau** is TKL with overlord GBR: its article says it was British territory administered by New Zealand from 1926 and part of New Zealand only from 1949. The list of 1930s states lists the Union Islands as a New Zealand dependent territory. [Tokelau](https://en.wikipedia.org/wiki/Tokelau)
- **Tonga** is `protected_state` (Treaty of Friendship; Britain conducted its foreign affairs) and playable under the owner's rule that de facto self-governing entities are playable. Owner to confirm. [Tonga](https://en.wikipedia.org/wiki/Tonga)
- **Overlaps under 1 km² left in the report**: Germany–Netherlands 0.91 km² (the Dollart / Ems estuary) and North Borneo–Philippines 0.65 km² (the Turtle Islands area). Both are below the 1 km² limit.

### Europe and the Americas

- **The Moselle, Sauer and Our** border rivers are a German–Luxembourg condominium (since 1816); the schema has no condominium region, so the strip (about 7 km²) is shown with Luxembourg (`subtract GER minus LUX`). [Moselle](https://en.wikipedia.org/wiki/Moselle)
- **Sazan (Saseno)** is Italian (`subtract ALB minus ITA`): Albania ceded it to Italy in 1920. [Sazan](https://en.wikipedia.org/wiki/Sazan)
- **Lastovo (Lagosta)** was Italian from the First World War until 1947 but no OHM relation covers it; an `assignGap` gives it to ITA. [Lastovo](https://en.wikipedia.org/wiki/Lastovo)
- **Crown dependencies.** The Isle of Man, Guernsey and Jersey are in R_GBR as in OHM, although they are not part of the United Kingdom (the UK is responsible for their defence and external affairs). [Isle of Man](https://en.wikipedia.org/wiki/Isle_of_Man)
- **Unincorporated US territories** (Puerto Rico, US Virgin Islands, Guam, American Samoa) are `colony` by our classification; the Panama Canal Zone is `leased_territory` by our classification (a concession "in perpetuity"). The Italian Aegean Islands are `colony` by our classification (a *possedimento*, between a colony and part of the motherland). Karafuto is `colony` (an outer land of Japan until 1943).

### Map data

- **Antarctica** is clipped away (latitude ≥ −60°, ruling R31): the Antarctic claims inside OHM relations (e.g. Adélie Land in Madagascar's) leave no territory.
- **The north Caspian shore.** Natural Earth's modern coastline has land where the 1936 sea was; an area of about 8,700 km² next to the USSR is given to it (`assignGap`), and some smaller pieces remain unresolved gaps.
- **Islands missing from OHM.** 470 small gaps remain unresolved (all under 400 km², about 2,650 km² in total): islands with no OHM relation on the date, such as Heard Island, the Prince Edward Islands, the South Sandwich Islands, the Alacranes reef, Vis and Sušac and parts of the Lau group. They touch no region, so the engine cannot assign them automatically; they are listed in `validation-report.json`.
