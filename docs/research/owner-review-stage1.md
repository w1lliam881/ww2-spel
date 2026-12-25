# Owner review: Stage 1 map and roster (1 January 1936)

Items for the owner from Task 6 (the 1936 rules, roster and map build). Rulings R30 to R33 apply, and R34 to R38 from fix round 1. Each item gives what the plan expected, what the source says, the source and what was done. All sources are English Wikipedia, accessed 2026-12-15, so every fact they support is `estimated` with the note `single source; not cross-checked` until Task 8 adds a second source.

## 1. Checkpoint rows withheld (R30 by analogy) and their supplementary rows

These plan rows are not in `data/scenarios/1936-01-01/map/checkpoints.json`. They are not altered: the owner decides whether to move the point or drop the row. R30 is applied here *by analogy* only: R30 covers a source that contradicts the plan, but here the sources agree with the plan (Danish, Italian). The cause is technical: Natural Earth 10m land, the land mask of the build, puts both plan points in the water.

| Place | Plan row | What the source says | What was done |
|---|---|---|---|
| Sønderborg | 9.79, 54.91, top DEN | The point is inside the OHM relation of Denmark, but Natural Earth 10m land has it in the water of the Als Sound, about 1.3 km from the nearest land of R_DEN. The town is Danish ([Sønderborg](https://en.wikipedia.org/wiki/S%C3%B8nderborg)); the problem is the coastline's resolution, not history. | Withheld. Supplementary row **Dybbøl (Sønderborg)**, 9.7361, 54.9111, top DEN. |
| Zara (Zadar) | 15.23, 44.12, top ITA | The point is inside the OHM relation of Italy (the Zara enclave), but Natural Earth 10m land has it in the sea, about 0.4 km from the nearest land of R_ITA. Zara was Italian in 1936 ([Zadar](https://en.wikipedia.org/wiki/Zadar)). | Withheld. Supplementary row **Krešimir Ćosić Hall (Zara)**, 15.2456, 44.1195, top ITA. |

**The supplementary rows** keep the 1920 Schleswig border and the Zara enclave under test. Each has a distinct place name and a coordinate from a cited article, and each was checked to lie inside a region.
- **Sønderborg.** The coordinates in the articles on Sønderborg (9.792, 54.914) and on Sønderborg Castle (9.784, 54.907) are both outside every region at the map's resolution: the castle is not on Natural Earth land, and the town point is 0.23 km inside it, which the 1 km simplification loses.
  - Dybbøl is a separate town "around 6 km west of Sønderborg", in Sønderborg Municipality, so the row tests the border near Sønderborg rather than the town itself. It was German (Düppel) from 1864 to 1920, and the 1920 reunification was celebrated there.
  - Sources: [Dybbøl](https://en.wikipedia.org/wiki/Dybb%C3%B8l), [Sønderborg](https://en.wikipedia.org/wiki/S%C3%B8nderborg).
- **Zara.** The coordinates of Zadar Cathedral, Zadar and the Province of Zara all fall in the sea at this resolution, because Natural Earth smooths away the old-town peninsula. The hamlets of the enclave (Bokanjac, Arbanasi, Crno, Diklo) have no English article with coordinates.
  - The Krešimir Ćosić Hall (formerly Sportski centar Višnjik) is an arena "located in Zadar". Its point is 0.34 km inside R_ITA.
  - **That it lay inside the 1920–1947 enclave is our inference**, not a sourced statement. The [Province of Zara](https://en.wikipedia.org/wiki/Province_of_Zara) says the enclave included "the city of Zara" and the hamlets around it, and on a modern map Višnjik lies between the old town and those hamlets.
  - Sources: [Krešimir Ćosić Hall](https://en.wikipedia.org/wiki/Kre%C5%A1imir_%C4%86osi%C4%87_Hall), [Province of Zara](https://en.wikipedia.org/wiki/Province_of_Zara).
- **Decision needed:** keep the supplementary rows next to the withheld plan rows (A), or let them replace the plan rows (B).

All other 58 plan rows are in `checkpoints.json` unaltered, each with its place article as source; none of those articles contradicts the plan. Fix round 1 also adds checkpoints for the new polities: Lomé (FTG), Rabaul (NGU), Port Moresby (PAP), Kamaran (IND) and Dhofar (OMA).

## 2. Roster statuses where a source differs from the plan (R30)

The plan's status table is kept unaltered; these are recorded for the owner.

| Polity | Plan | What the source says | Source |
|---|---|---|---|
| Iceland (ISL) | `sovereign_state`, de facto independent | The list of 1930s states puts Iceland under "other entities" as a "semi-independent associated state in personal union with Denmark"; the Kingdom of Iceland article calls it "an associated state of Denmark ... under a personal union". The Act of Union article (the plan's evidence) supports full sovereignty. | [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s), [Kingdom of Iceland](https://en.wikipedia.org/wiki/Kingdom_of_Iceland), [Danish–Icelandic Act of Union](https://en.wikipedia.org/wiki/Danish%E2%80%93Icelandic_Act_of_Union) |
| Muscat and Oman (OMA) | `sovereign_state`, de facto independent | "De jure independent state. De facto a British protectorate"; its own article: "under de facto British protection". | [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s), [Muscat and Oman](https://en.wikipedia.org/wiki/Muscat_and_Oman) |
| Tannu Tuva (TUV) | `client_of` SOV "to confirm" | The list calls it a "satellite state of the Soviet Union", so `client_of SOV` is recorded with that source. Its own article says only "a period of increased Soviet influence". A Chinese claim is not asserted (no source read). | [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s), [Tuvan People's Republic](https://en.wikipedia.org/wiki/Tuvan_People%27s_Republic) |
| Mongolia (MNG) | `partially_recognised_state` (provisional) | The list calls it a "satellite state of the Soviet Union" and names no recognising states. Kept provisional for Task 8, as the plan says. | [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s) |

- **Muscat and Oman's de facto status (ruling R36).** `legalStatus` stays `sovereign_state` (the plan; de jure independent). `deFactoStatus` is now `autonomous` by our classification, not `independent`, so that it agrees with the sources: self-governing under informal British protection.
  - The schema has no "protected" de facto value. `dependent` would imply British administration, which the sources do not describe.
  - **Decision needed:** keep `autonomous` (A), or record `dependent` with a relationship to GBR (B).

## 3. Conflict and gap defaults that were not applied as written (R30)

| Item | Plan default | What the source says | What was done |
|---|---|---|---|
| Bir Tawil | `disputed_zone` with sourced claims | Bir Tawil "was placed under Egyptian administration from Cairo" by the 1902 administrative boundary ([Bir Tawil](https://en.wikipedia.org/wiki/Bir_Tawil)), and today neither state claims it. The Egypt–Sudan dispute dates from after Sudanese independence: Egypt sent troops into the Halaib area in February 1958 ([Halaib Triangle](https://en.wikipedia.org/wiki/Halaib_Triangle)). No 1936 claims could be sourced. | `assignGap` to EGY (Egyptian administration under the 1902 line), citing both articles. |
| Halaib | `subtract EGY minus SUD`, research and flag | The 1902 administrative boundary gave the Halaib area to the Sudan administration; the dispute dates from 1958. | Applied as planned: Halaib is in R_SUD. The rule cites the source. [Halaib Triangle](https://en.wikipedia.org/wiki/Halaib_Triangle) |
| USSR and Norway | one rule (zone if unclear) | Victoria Island lies east of the Svalbard Treaty area and was annexed by the USSR in 1932. Norway "officially protested on 19 December" 1926 against the Soviet decree, then backed private attempts to claim it (the Bratvaag expedition landed in August 1930), but "never officially claimed the island later". | `subtract NOR minus SOV`: the island is Soviet, as Norway made no official claim. The rule now cites the source. [Victoria Island (Russia)](https://en.wikipedia.org/wiki/Victoria_Island_(Russia)) |
| USSR and China/Manchukuo | one rule | Bolshoy Ussuriysky Island: occupied by the USSR in 1929, which China did not accept. | `zone R_DISPUTED_MAN_SOV`, controller SOV, claims CHN and SOV. Manchukuo's own position is not sourced. [Bolshoy Ussuriysky Island](https://en.wikipedia.org/wiki/Bolshoy_Ussuriysky_Island) |
| South Africa and Basutoland | `subtract SAF minus BAS` | The OHM snapshot shows no overlap. | The rule is kept as written; it removes nothing. |
| Svalbard | `assignGap` to NOR | Svalbard is inside Norway's OHM relation, so there is no gap. It has been part of the Kingdom of Norway since 1925. | No rule needed. [Svalbard](https://en.wikipedia.org/wiki/Svalbard) |
| Kerguelen | FRA | Kerguelen, Crozet and Amsterdam–Saint-Paul are inside the OHM relation of Madagascar; they were administered from Madagascar from 1924. | Kept in R_MDG (top overlord FRA). [Kerguelen Islands](https://en.wikipedia.org/wiki/Kerguelen_Islands) |
| Chaco | controller from the 1935 ceasefire positions, else null | The Chaco War article gives the 1938 treaty outcome but not the 1935 lines. | `zone R_DISPUTED_CHACO` with controller null and a note. The OHM overlap reaches beyond the front: it also holds Villa Montes, which Bolivia held in 1935 (the Paraguayan attack on the fortified Bolivian lines near it on 7 February 1935 was beaten back). With controller null this is accepted for Stage 1; to revisit at CP-B/C. [Chaco War](https://en.wikipedia.org/wiki/Chaco_War) |

## 4. Judgement calls for the owner

### Arabia

- **Interior Oman (rulings R35, R40).** Before fix round 1, all of the OHM gap around Oman (about 217,000 km²) was `R_UNDEF_OMAN_INTERIOR`, including Dhofar and the central coast, which were the Sultan's. Now the Imamate core is a zone cut out of R_OMA, and the gap is split between Dhofar, the central zone and a small zone west of the modern Oman–Yemen line.
  - **Imamate core.** `R_UNDEF_OMAN_INTERIOR` (undefined zone, claims [OMA], about 37,000 km²) is the part of Muscat and Oman's OHM relation inside the modern governorates of Ad Dakhiliyah (Nizwa, the Imamate's capital) and Ad Dhahirah (Ibri, its northern limit).
    - The Treaty of Seeb (1920) gave the Imamate autonomy in the interior while recognising the Sultan's sovereignty.
    - The list of 1930s states calls the Imamate of Oman an "unrecognized state".
  - **Dhofar** (about 128,000 km²) goes to OMA by `assignGap`. The Dhofar article quotes a 1943 account: the Sultan administered it himself, more as a private estate than as a province.
  - **The central zone.** `R_UNDEF_OMAN_CENTRAL` (about 86,000 km²) is the part of the gap inside modern Al Wusta, Ad Dhahirah, Ad Dakhiliyah and Al Buraymi, mostly desert: about 17,000 km² of Ad Dhahirah, 5,800 of Ad Dakhiliyah and 1,000 of Al Buraymi, the rest Al Wusta. It is an undefined zone with no claims.
    - No OHM relation covers it, and the sources read do not say who held it in 1936.
    - But the Imamate "extended north to Ibri" and was "bounded … in the west by the Rub' al Khali", so the Ad Dhahirah and Ad Dakhiliyah parts may have been within its reach.
    - **Decision needed:** add those parts to the Imamate zone (A), or keep them undefined (B).
  - **West of the modern Oman–Yemen line (ruling R40).** About 3,200 km² of the gap lies inside Natural Earth admin-0 Yemen. No source read places it, so it is `R_UNDEF_OMAN_YEMEN_BORDER`, an undefined zone with no claims, not Dhofar.
  - **Where this deviates from R35's list:**
    - **Rustaq**, an earlier Imamate capital, lies in modern Al Batinah South with the Sultan's coast. No source read places it in the 1936 Imamate, so it stays in R_OMA.
      - The [Jebel Akhdar War](https://en.wikipedia.org/wiki/Jebel_Akhdar_War) article names Talib al-Hinai, the Imam's brother, as "the Wali of Rustaq" for the Imamate, but only in the 1950s war.
      - That would favour Rustaq being the Imamate's in 1936, but it is evidence from twenty years later.
    - The Imamate's reach "south to the Alsharqiyah region and the Sharqiya Sands" is not cut out either: that line is not sourced at governorate level.
  - **Approximation.** The admin lines are modern.
  - **Decision needed** at CP-C: whether the Imamate becomes a playable `autonomous_regime` (A) or stays an undefined zone (B); and whether Rustaq and the Sharqiyah belong in it.
  - Sources: [Treaty of Seeb](https://en.wikipedia.org/wiki/Treaty_of_Seeb), [Imamate of Oman](https://en.wikipedia.org/wiki/Imamate_of_Oman), [Nizwa](https://en.wikipedia.org/wiki/Nizwa), [Ibri](https://en.wikipedia.org/wiki/Ibri), [Dhofar](https://en.wikipedia.org/wiki/Dhofar).
- **Hadhramaut and the Aden–Yemen gap.** The Aden Protectorate article says the protectorate covered "the hinterland of the port of Aden and the Hadhramaut"; OHM's Aden Protectorate relation includes the Hadhramaut coast (Mukalla is in R_ADP). OHM leaves an area of about 42,700 km² between the protectorate and Yemen unassigned (around 46.9° E, 14.05° N). It is `R_DISPUTED_ADEN_YEMEN` with claims [ADP, YEM]: Yemen's imam attacked the British-protected area after 1918. Owner to decide whether it should be Aden Protectorate. [Aden Protectorate](https://en.wikipedia.org/wiki/Aden_Protectorate), [Mutawakkilite Kingdom of Yemen](https://en.wikipedia.org/wiki/Mutawakkilite_Kingdom_of_Yemen)
- **Oman and the Trucial States** overlap in OHM in the mountains around Madha (about 10,800 km²): a disputed zone by the plan's default, as no source read gives a 1936 line. The engine fix in this task makes the Nahwa enclave inside Madha come out of R_TRU correctly. [Madha](https://en.wikipedia.org/wiki/Madha)
- **Abu Musa and the Greater and Lesser Tunbs** (data review M1) are now treated alike: all three were in Iran's OHM relation, and the rules move all three to the Trucial States.
  - **Lesser Tunb is not drawn**, because Natural Earth 10m land has no land there. So only Abu Musa and Greater Tunb appear in R_TRU.
  - **Abu Musa.** Persia withdrew in 1904, and "after 1908, the UK controlled the island along with the other British-held islands in the Persian Gulf". Iran disputed it from 1904.
  - **The Tunbs.** The same 1904 sequence applies: Persia withdrew and Sharjah's flag was hoisted; Ras al-Khaimah was active on the Tunbs from 1921. Iran took them only in 1971.
  - Iran's dispute cannot be shown as a claim on another polity's territory; it is in the rule notes.
  - Sources: [Abu Musa](https://en.wikipedia.org/wiki/Abu_Musa), [Greater and Lesser Tunbs](https://en.wikipedia.org/wiki/Greater_and_Lesser_Tunbs).
- **The Kuwait–Saudi neutral zone (ruling R34)** is now `R_DISPUTED_KUW_SAU_NEUTRAL_ZONE`, a disputed zone with claims [KUW, SAU].
  - The Uqair Convention (2 December 1922) left the area undefined, with equal rights for Najd and Kuwait. It was partitioned in 1965, ratified in 1970.
  - **The zone is approximate and covers only the southern part** (about 2,400 km²): the part of Kuwait's OHM relation inside modern Saudi Arabia, which is what Saudi Arabia received in the partition. The northern part, which went to Kuwait, cannot be told apart from Kuwait in the admin data and stays in R_KUW.
  - Sources: [Saudi Arabian–Kuwaiti neutral zone](https://en.wikipedia.org/wiki/Saudi_Arabian%E2%80%93Kuwaiti_neutral_zone), [Kuwait–Saudi Arabia border](https://en.wikipedia.org/wiki/Kuwait%E2%80%93Saudi_Arabia_border).
- **Kamaran (ruling R38)** moves from Yemen to R_IND. It was administered from Aden, part of British India until 1937; it is cut out of Yemen's OHM polygon with its Natural Earth outline.
  - Britain landed on the island on 9 June 1915 and administered it from Aden, but "never declared formal possession".
  - The Treaty of Lausanne (1923) left its future to "the parties concerned", and Yemen claimed sovereignty. The unresolved sovereignty is in the rule note.
  - **Decision needed:** keep it with British India (A), or make it a disputed zone with claims [IND, YEM] (B).
  - Source: [Kamaran](https://en.wikipedia.org/wiki/Kamaran).

### Africa

- **Cabinda** gets its own polity CAB (`protectorate`, overlord POR), not Angola: the 1933 Portuguese constitution distinguished the protectorate of Cabinda from the colony of Angola, and its administration passed to the governor-general of Angola only in 1956. [Cabinda Province](https://en.wikipedia.org/wiki/Cabinda_Province)
- **South West Africa and French Togoland (ruling R34)** are now their own polities. Both are drawn from modern borders; see section 5 for the known differences.
  - **SWA:** `mandate`, overlord SAF, a League of Nations Class C mandate administered by the Union. It is carved out of R_SAF with modern Namibia.
  - **FTG:** `mandate`, overlord FRA. It is carved out of R_AOF with modern Togo.
  - Both are not playable.
  - Sources: [South West Africa](https://en.wikipedia.org/wiki/South_West_Africa), [French Togoland](https://en.wikipedia.org/wiki/French_Togoland).
- **Ethiopia at war (ruling R37).** On 1 January 1936 the Second Italo-Ethiopian War had been going on since 3 October 1935.
  - Italian forces had taken Adwa (6 October), Aksum (15 October) and Mekelle (8 November) in the north, and Gorahai in the Ogaden (November).
  - The war and the partial occupation are recorded as sourced notes on ETH and ITA and on R_ETH.
  - **Known Stage 1 limitation:** the occupied areas are not drawn. All of R_ETH has owner and controller ETH.
  - **Decision needed** for a later stage: draw the occupied areas with controller ITA (A), or keep the pre-war map (B).
  - Source: [Second Italo-Ethiopian War](https://en.wikipedia.org/wiki/Second_Italo-Ethiopian_War).
- **Cape Juby**, the southern zone of the Spanish protectorate in Morocco, is in one OHM part with Río de Oro and so goes to SAH, not SMO.
- **Ilemi Triangle**: a disputed zone with claims [KEN, SUD] as planned; the dispute arose from the 1914 boundary. [Ilemi Triangle](https://en.wikipedia.org/wiki/Ilemi_Triangle)
- **Kingdom of Sine** is dropped (plan default): a traditional kingdom inside French West Africa. [Kingdom of Sine](https://en.wikipedia.org/wiki/Kingdom_of_Sine)

### Asia and the Pacific

- **British India** is `colony` with a note. The Raj comprised British India under direct rule and the princely states under British paramountcy; the schema has no exact category. Burma and Aden were provinces of British India until 1937, so they are in R_IND. **Sikkim**, listed as an "independent state under the Treaty of Tumlong", is inside the OHM relation of the Raj and is not a polity. [British Raj](https://en.wikipedia.org/wiki/British_Raj), [List of sovereign states in the 1930s](https://en.wikipedia.org/wiki/List_of_sovereign_states_in_the_1930s)
- **Bhutan** is `protected_state` by our classification (the sources name no category); the list of 1930s states calls it an "independent state under the Treaty of Punakha". [Treaty of Punakha](https://en.wikipedia.org/wiki/Treaty_of_Punakha)
- **Tibet's borders.** The British India–Tibet overlap (Tawang and the western sector) is `R_DISPUTED_IND_TIB`. The McMahon Line was revived by British India only in 1935.
  - Tawang "remained in Tibetan hands until 1951"; a British visit came only in 1938.
  - The controller stays null because the zone also holds western-sector land (data review M2).
  - **Decision needed:** split off Tawang with controller TIB once a boundary is drawn (A), or keep one zone (B).
  - The Bhutan–Tibet overlap is a disputed zone by the plan default.
  - Source: [McMahon Line](https://en.wikipedia.org/wiki/McMahon_Line).
- **Tibet redrawn as modern Xizang (CP-B option A, Task 7).** R_TIB is now the part of the OHM Tibet relation and of China inside Natural Earth admin-1 Xizang (CHN-1662), plus Tibet's land outside modern China; its parts in modern Qinghai, Sichuan, Xinjiang, Yunnan and Gansu went to the Qinghai, Xikang/Sichuan, Xinjiang and Yunnan factions and to China. R_TIB is `approximate`. The two disputed zones above came out unchanged (same geometry; 3,243 and 1,276 km² in the build log, guarded by `tests/data/map-output.test.ts`). Known residual error: the Jinsha is not exactly the modern Xizang–Sichuan line, and the Changtang line with Qinghai and Xinjiang is not sourced. [Kham](https://en.wikipedia.org/wiki/Kham), [Qinghai–Tibet War](https://en.wikipedia.org/wiki/Qinghai%E2%80%93Tibet_War)
- **Paracel and Spratly Islands** stay in R_CHN as in OHM, but France asserted claims to both in 1933 and occupied Spratly islands for Indochina, which China protested. A zone would need a drawn boundary. [Spratly Islands](https://en.wikipedia.org/wiki/Spratly_Islands), [Paracel Islands](https://en.wikipedia.org/wiki/Paracel_Islands)
- **Concessions in China.** The British concession in Tianjin (about 4 km²) is dropped, so its area falls to China. Concessions are not modelled as polities in Stage 1. [Concessions in Tianjin](https://en.wikipedia.org/wiki/Concessions_in_Tianjin)
- **Liugong Island** is LIU (`leased_territory`, overlord GBR). Weihaiwei went back to China in 1930, but "the Chinese government leased the island of Liu-kung Tao … to the Royal Navy for ten years"; effective control ended on 1 October 1940. It now cites [British Weihaiwei](https://en.wikipedia.org/wiki/British_Weihaiwei) (data review M7).
- **Papua and the New Guinea mandate (ruling R34)** are now their own polities, carved out of Australia's OHM polygon with modern admin areas; see section 5 for the known differences.
  - **NGU:** `mandate`, overlord AUS.
  - **PAP:** overlord AUS, status `colony` by our classification. The ruling says "territory", but the schema has no external-territory status, so it is recorded as the US territories are: the Crown colony of British New Guinea, ceded to Australia in 1902 and constituted as a territory in 1906.
  - Norfolk Island, an Australian external territory, stays in R_AUS.
  - **Decision needed:** keep `colony` (A), or add an external-territory status to the schema (B).
  - Sources: [Territory of New Guinea](https://en.wikipedia.org/wiki/Territory_of_New_Guinea), [Territory of Papua](https://en.wikipedia.org/wiki/Territory_of_Papua).
- **Cook Islands and Niue** are separate polities (COK, NIU) with status `colony` and overlord NZL by our classification: both were brought within New Zealand's boundaries in 1901 and separately administered; the list of 1930s states calls them New Zealand "dependent territories". Niue is cut out of New Zealand's relation to match the Cook Islands. [Cook Islands](https://en.wikipedia.org/wiki/Cook_Islands), [Niue](https://en.wikipedia.org/wiki/Niue)
- **Tokelau** is TKL with overlord GBR: its article says it was British territory administered by New Zealand from 1926 and part of New Zealand only from 1949. The list of 1930s states lists the Union Islands as a New Zealand dependent territory. [Tokelau](https://en.wikipedia.org/wiki/Tokelau)
- **Tonga** is `protected_state` (Treaty of Friendship; Britain conducted its foreign affairs) and playable under the owner's rule that de facto self-governing entities are playable. Owner to confirm. [Tonga](https://en.wikipedia.org/wiki/Tonga)
- **Overlaps under 1 km² left in the report**: Germany–Netherlands 0.91 km² (the Dollart / Ems estuary) and North Borneo–Philippines 0.65 km² (the Turtle Islands area). Both are below the 1 km² limit.

### Europe and the Americas

- **The Moselle, Sauer and Our** border rivers are a German–Luxembourg condominium (since 1816); the schema has no condominium region, so the strip (about 7 km²) is shown with Luxembourg (`subtract GER minus LUX`). [Moselle](https://en.wikipedia.org/wiki/Moselle)
- **Sazan (Saseno)** is Italian (`subtract ALB minus ITA`): Albania ceded it to Italy on 2 September 1920. The rule cites the source. [Sazan](https://en.wikipedia.org/wiki/Sazan)
- **Liechtenstein** now has `external_relations_conducted_by SUI` with the note "partly": consular representation has been handled by Switzerland since the Customs Treaty of 1923 (data review M9). [Liechtenstein](https://en.wikipedia.org/wiki/Liechtenstein)
- **Tangier** now records `nominal_authority_of MAR`: the zone was under the nominal sovereignty of the Sultan of Morocco, who was himself under French protection (MAR is the French protectorate). [Tangier International Zone](https://en.wikipedia.org/wiki/Tangier_International_Zone)
- **The Sanjak of Alexandretta** is in R_SYR, as an autonomous sanjak within the State of Syria under the organic statute of 1930; the rule note now says so. [Sanjak of Alexandretta](https://en.wikipedia.org/wiki/Sanjak_of_Alexandretta)
- **Iran's name.** `name.en` is "Iran", with the alias "Persia". From March 1935 Reza Shah asked foreign delegates to use "Iran"; the rule note cites this. `officialName` stays unknown for Task 8. [Name of Iran](https://en.wikipedia.org/wiki/Name_of_Iran)
- **Lastovo (Lagosta)** was Italian from the First World War until 1947 but no OHM relation covers it; an `assignGap` gives it to ITA. [Lastovo](https://en.wikipedia.org/wiki/Lastovo)
- **Crown dependencies.** The Isle of Man, Guernsey and Jersey are in R_GBR as in OHM, although they are not part of the United Kingdom (the UK is responsible for their defence and external affairs). [Isle of Man](https://en.wikipedia.org/wiki/Isle_of_Man)
- **Unincorporated US territories** (Puerto Rico, US Virgin Islands, Guam, American Samoa) are `colony` by our classification; the Panama Canal Zone is `leased_territory` by our classification (a concession "in perpetuity"). The Italian Aegean Islands are `colony` by our classification (a *possedimento*, between a colony and part of the motherland). Karafuto is `colony` (an outer land of Japan until 1943).

### Map data

- **Antarctica** is clipped away (latitude ≥ −60°, ruling R31): the Antarctic claims inside OHM relations (e.g. Adélie Land in Madagascar's) leave no territory.
- **The north Caspian shore.** Natural Earth's modern coastline has land where the 1936 sea was; an area of about 8,700 km² next to the USSR is given to it (`assignGap`), and some smaller pieces remain unresolved gaps.
- **Islands missing from OHM.** 472 small gaps remain unresolved (all under 400 km², about 2,660 km² in total): islands with no OHM relation on the date, such as Heard Island, the Prince Edward Islands, the South Sandwich Islands, the Alacranes reef, Vis and Sušac and parts of the Lau group. They touch no region, so the engine cannot assign them automatically; they are listed in `validation-report.json`.
- **De facto status of dependencies (data review M8, for Task 8).** `deFactoStatus` is unknown on about 55 protectorates, mandates, leased territories and condominia, while colonies have `dependent`. This is honest but inconsistent; Task 8 should fill it from sources.

## 5. Known map approximations and errors (Stage 1)

These regions are drawn with modern Natural Earth admin boundaries (pinned commit ca96624a…, `ne_10m_admin_0_countries` and `ne_10m_admin_1_states_provinces`). Their regions, and those they were cut from, have `boundaryBasis: approximate`, and each parent's note names the carve.

**Carve residue (ruling R39).** The admin lines are not the OHM lines, and Natural Earth admin areas lack some islands that Natural Earth land has. After the clip to land, any part of a parent other than its largest one goes to the carved polity if it lies within 60 km of the carve's admin areas and is not nearer to the parent's own admin-0 areas. Where there are several carves, it goes to the nearest one. This moved:
- 68 strips from R_SAF to R_SWA (about 1,350 km²): the strip at 21° E along the Botswana border, strips along the south edge of the Caprivi, and the Kunene mouth;
- 26 strips from R_AOF to R_FTG (about 90 km²), including the 48 km² part west of the modern Togo–Ghana line;
- 59 islands from R_AUS to R_PAP (about 455 km²), such as Daru, the Fly delta, Samarai, Kaileuna and the Louisiades;
- 5 islands from R_AUS to R_NGU (about 85 km²), such as Watom and the islands off Manus and Wewak.

The Torres Strait islands nearer Australia, such as Saibai, Boigu and Erub, stay in R_AUS. No part of R_SAF or R_AOF is left near the carved areas.

| Region | Drawn as | Known difference from 1 January 1936 | Source |
|---|---|---|---|
| R_SWA (South West Africa) | modern Namibia, cut from R_SAF, plus the carve residue | **Walvis Bay** is drawn with SWA. It was part of the Cape Province of the Union; from 1922 it was administered "as if it were part of the mandated territory". Namibia's other borders are taken as the mandate's. **Caprivi Strip:** no 1936 difference is sourced; the Caprivi Strip and East Caprivi articles give no 1936 arrangement. | [Walvis Bay](https://en.wikipedia.org/wiki/Walvis_Bay), [South West Africa](https://en.wikipedia.org/wiki/South_West_Africa), [Caprivi Strip](https://en.wikipedia.org/wiki/Caprivi_Strip) |
| R_FTG (French Togoland) | modern Togo, cut from R_AOF, plus the carve residue | The line between French and British Togoland is taken as the modern Togo–Ghana border. French Togoland became Togo in 1960, and British Togoland joined Ghana in 1957. | [French Togoland](https://en.wikipedia.org/wiki/French_Togoland), [Togoland](https://en.wikipedia.org/wiki/Togoland) |
| R_PAP (Papua) | the six provinces of the modern Southern Region of Papua New Guinea (formerly the Papua Region), cut from R_AUS, plus the islands nearest them (carve residue) | The highland provinces are not placed by the sources read. Southern Highlands is left with New Guinea, although the 1936 line may have run differently. | [Territory of Papua](https://en.wikipedia.org/wiki/Territory_of_Papua), [Southern Region, Papua New Guinea](https://en.wikipedia.org/wiki/Southern_Region,_Papua_New_Guinea) |
| R_NGU (New Guinea) | modern Papua New Guinea outside the Papua provinces, cut from R_AUS, plus the islands nearest it (carve residue) | The line with Papua follows modern provinces (see R_PAP). Islands are split between Papua and New Guinea by nearness to the modern provinces. | [Territory of New Guinea](https://en.wikipedia.org/wiki/Territory_of_New_Guinea) |
| R_DISPUTED_KUW_SAU_NEUTRAL_ZONE | Kuwait's OHM relation inside modern Saudi Arabia | It covers only the southern part of the zone (about 2,400 of 5,770 km²). **The northern part of the zone stays in R_KUW**, including Wafra and the point (47.8, 28.6): R34 is only half met on the map. | [Saudi Arabian–Kuwaiti neutral zone](https://en.wikipedia.org/wiki/Saudi_Arabian%E2%80%93Kuwaiti_neutral_zone) |
| Kamaran (in R_IND) | the Natural Earth outline of the island, buffered by about 400 m (`rules/areas/kamaran.geojson`), cut from R_YEM | The outline is modern; the sovereignty was unresolved (see section 4). | [Kamaran](https://en.wikipedia.org/wiki/Kamaran) |
| R_UNDEF_OMAN_INTERIOR, R_UNDEF_OMAN_CENTRAL, R_UNDEF_OMAN_YEMEN_BORDER, Dhofar (in R_OMA) | modern Omani governorates and the modern Oman–Yemen line | The Imamate's 1936 extent, the central zone and Dhofar's edges follow modern admin lines (see section 4). | [Imamate of Oman](https://en.wikipedia.org/wiki/Imamate_of_Oman), [Dhofar](https://en.wikipedia.org/wiki/Dhofar) |
| R_ETH | the OHM relation | The Italian-occupied areas of northern Ethiopia and the Ogaden are not drawn (ruling R37). | [Second Italo-Ethiopian War](https://en.wikipedia.org/wiki/Second_Italo-Ethiopian_War) |
| Lesser Tunb (in R_TRU by rule) | not drawn | Natural Earth 10m land has no land at Lesser Tunb, so it does not appear on the map. | [Greater and Lesser Tunbs](https://en.wikipedia.org/wiki/Greater_and_Lesser_Tunbs) |

### Chinese regional regimes (Task 7, approved at CP-B)

Twelve factions are carved out of R_CHN (and, for Tibet option A, out of R_TIB) with Natural Earth admin-1 provinces and hand-drawn polygons; see `docs/research/china-1936-factions.md` for the facts and `tools/map-pipeline/rules/1936-01-01.json` for the rules. Every faction region, R_CHN and R_TIB are `approximate`. Every new fact is `estimated`, single source (Wikipedia).

**Hand-drawn (unsourced) polygons, for later review** (`tools/map-pipeline/rules/areas/`; each file's `basis` property explains it):
- `suiyuan.geojson` (to SHX): modern Inner Mongolia between 106.8° E and a line from 113.7° E 40.4° N to 111.9° E 43.5° N. Both lines are invented.
- `chahar.geojson` (to HBC): modern Inner Mongolia east and north of that line, up to Manchukuo. The line is invented; northern Chahar's state on 1 January 1936 is unknown (kept with the council by decision 13).
- `guangxi-coast.geojson` (to GDG): modern Guangxi south of a line from 107.3° E 22.2° N through 108.7° E 22.45° N to 110.3° E 21.95° N. The line is invented; the prefectures are sourced.
- `xikang.geojson` (to XIK): modern Garzê prefecture east of the Jinsha plus Ya'an, inside modern Sichuan, with an eastern line drawn from county seats. Xichang is left with Sichuan.
- `east-hebei.geojson` (to EHB): the area between Beiping, Tianjin and the Great Wall. The 22 counties are not listed in the sources read.
- `ccp-shaanxi.geojson` (to CSR): a polygon of about 25,000 km² around Wayaobu. **Its extent is not sourced at all** (only "a few counties", "22 counties").

Other known approximations:
- **Sichuan** is given whole (without Xikang) to Liu Xiang, although five or six warlords shared it (low confidence).
- **Ningxia** is modern Ningxia; the 1936 province's land now in Inner Mongolia is unknown and stays with China (about 870 km² of modern Inner Mongolia next to Ningxia went to R_NXA as carve residue, because the carves cut it off from the rest of China).
- **Xinjiang** includes "Tunganistan" around Khotan (decision 8).
- **Carve residue (R39)** moved detached strips of R_CHN along modern provincial and national lines to the factions: 232 strips (about 6,250 km²) to R_XIN, 125 (about 1,210 km²) to R_YUN, 19 islands within 24 km (about 280 km²) to R_GDG, and smaller amounts to R_TIB, R_GXI, R_NXA and R_SHX.
- **Rehe and Kwangchowan** are removed from the Hebei–Chahar, East Hebei and Guangdong carves by `subtract` rules; the checkpoints Chengde, Chifeng and Zhanjiang guard this. Points inside the hand-drawn areas are guarded too: Beihai (coast), Garzê and Ya'an (Xikang), Tongzhou (East Hebei), Guisui/Hohhot (Suiyuan), Wayaobu (CCP base) and the Chahar Province article coordinate (115° E 43° N, Chahar); Kalgan (Zhangjiakou) lies in modern Hebei.


## 6. Population growth

Stage 2 (Task 3) adds a `populationGrowth` fact to every polity: the compound annual growth from 1930 to 1936 in parts per million, `annualPpm = round(((pop1936 / pop1930) ** (1/6) − 1) × 1e6)`, derived offline by `npm run research:maddison` from the pinned MPD 2023 file. Every known value is `estimated`, single source (`maddison-2023`), not cross-checked. Border changes between 1930 and 1936 inside an MPD series are not adjusted, and a missing 1930 or 1936 value gives `unknown` (never interpolated). The monthly population system simulates only polities whose population and growth are both known; the others show "not simulated".

- **51 polities** have a known growth rate: exactly the 51 with a known 1936 population. The other 170 are `unknown`.
- **Range:** min 1 198 ppm (FRA), median 11 937 ppm (COL), max 28 054 ppm (PAN). No rate is negative.
- **Rates with |annualPpm| > 30 000, for owner review:** none.
- For reference, the six highest rates are above 20 000 ppm (2 % a year): BRA 20 485, GUA 22 168, PAR 23 567, ECU 24 587, SIA 25 096, PAN 28 054.
