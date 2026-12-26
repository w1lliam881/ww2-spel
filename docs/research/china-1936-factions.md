# Chinese regional regimes on 1 January 1936 (research memo, CP-B)

Task 7, Step 1 of the Stage 1 plan. This memo recommends; the owner decides at CP-B. Nothing in the rules, polities, map or tests has been changed.

*Later note: the owner approved all 17 recommendations at CP-B; they were implemented in Task 7 Steps 3–6 (commit d4c001b and its review fixes). This memo is kept as the dated record of the research.*

## Sammanfattning på svenska

Kina var 1936 formellt ett land, men regeringen i Nanjing styrde i praktiken bara en del av det. Flera provinser leddes av lokala generaler (krigsherrar) med egna arméer, som lydde Nanjing mer på pappret än i verkligheten. Den här rapporten går igenom de tio kandidaterna i uppdraget (och några fler som dök upp) och föreslår att de flesta blir egna spelbara länder i spelet: Shanxi, Guangxi, Guangdong, Yunnan, Sichuan, Xinjiang, Qinghai, Ningxia, Xikang, kommunisternas bas i norra Shaanxi, Hebei–Chahar-rådet och det japanstödda Östra Hebei. Alla fakta kommer från Wikipedia, som räknas som en enda källa, så säkerheten är bara "uppskattad" tills en andra källa har kontrollerats. Gränserna blir ungefärliga, eftersom vi ritar dem med dagens provinsgränser och några handritade linjer. En viktig upptäckt är att Tibet på spelets nuvarande karta är för stort: det omfattar nästan hela Qinghai och delar av västra Sichuan, som enligt källorna styrdes av kinesiska generaler 1936. Vi föreslår att Tibet i stället ritas ungefär som dagens tibetanska autonoma region. Längst ner finns ja/nej-frågor som ägaren kan svara på.

## Sources and confidence

- Every source is Wikipedia: English Wikipedia (en.wikipedia.org) for all facts, with one Swedish Wikipedia quote as a supplement. Both were accessed on 2026-12-16 through the configured proxy; other reference hosts (Britannica, WorldStatesmen, Rulers.org, archive.org) are not reachable from this session.
- All Wikimedia pages together count as **one** source. So every fact below is **single source (Wikipedia); not cross-checked**, and its confidence is at most `estimated`. Where Wikipedia articles disagree with each other, or a passage is marked "citation needed", the memo says so and gives a lower confidence.
- Quotes are exact, with wiki markup removed. Links point to the article; the quote can be found by searching the page.
- "Province" means the 1936 province. Natural Earth admin-1 codes (e.g. `CHN-1805`) refer to modern provinces in the pinned `ne_10m_admin_1_states_provinces` file (see `tools/map-pipeline/naturalearth.ts`, `cli/fetch-naturalearth.ts`).

## How the current map shows China

- **R_CHN** is the OHM relation "China" (`boundaryBasis: historical`) minus Manchukuo, Kwangchowan and Liugong Island. The build log records that `subtract CHN minus MAN` removed about 1,291,000 km², so the OHM China relation overlaps Manchukuo (this matters for carves, see "Approximation method").
- **MAN** (Manchukuo, `partially_recognised_state`, `client_of JPN`, `sovereignty_claimed_by CHN`) is the OHM relation "Manchukuo", including Rehe.
- **TIB** (Tibet, `unrecognised_state`, `sovereignty_claimed_by CHN`) is the OHM relation "Tibet" (relation 2828810). Its region R_TIB has `boundaryBasis: historical`: **its eastern boundary is not approximated today**, it is OHM's line. That line disagrees with the sources; see "Tibet's eastern boundary".
- **MNG** and **TUV** are their OHM relations. They are not discussed here.
- No Chinese faction exists yet. Every seat checked below (Taiyuan, Guangzhou, Nanning, Guilin, Kunming, Chongqing, Chengdu, Ürümqi, Hotan, Xining, Yinchuan, Wayaobu, Tongzhou, Beijing, Zhangjiakou) lies in R_CHN on the current map (point-in-region check against `regions.topo.json`, with coordinates from each place's Wikipedia article).

## Summary table

"Relation to Nanjing" names the relationship we would record. "Confidence" is the confidence of the core facts (leader, territory, date); all are single source.

| # | Regime | Leader on 1 Jan 1936 | 1936 provinces | Relation to Nanjing | Established | Confidence | Recommendation |
|---|---|---|---|---|---|---|---|
| 1 | Shanxi clique | Yan Xishan | Shanxi; Suiyuan through his officer Fu Zuoyi | `nominal_authority_of CHN` (autonomous, "Nationalist-backed") | Yan in power since 1911; back in Shanxi autumn 1931 | estimated | Separate playable polity (Shanxi + Suiyuan) |
| 2 | New Guangxi clique | Li Zongren and Bai Chongxi | Guangxi | `nominal_authority_of CHN`; allied with Guangdong in the Southwest Political Council | Guangxi unified 1925 | estimated | Separate playable polity |
| 3 | Guangdong (Chen Jitang) | Chen Jitang | Guangdong (with Hainan and the coast now in Guangxi) | `nominal_authority_of CHN`; autonomy formalised through the Southwest Political Council | Chairman of Guangdong 1931; council date unknown | estimated | Separate playable polity |
| 4 | Yunnan clique | Long Yun | Yunnan | `nominal_authority_of CHN` (loyal on condition of non-interference) | Coup February 1927; chairman 1928 | estimated | Separate playable polity |
| 5 | Sichuan (Liu Xiang) | Liu Xiang, the strongest of five or six Sichuan warlords | Sichuan (with Chongqing), without Xikang | `nominal_authority_of CHN`; autonomous until 1938 | Chairman December 1934 or 1935 (sources disagree) | estimated (territory and sole leadership: low) | Separate playable polity, weaker case (decision 6) |
| 6 | Xinjiang (Sheng Shicai) | Sheng Shicai | Xinjiang, except the south held by Ma Hushan | `nominal_authority_of CHN` and `client_of SOV` | Duban 14 April 1933 | estimated | Separate playable polity |
| 7a | Ma clique, Qinghai | Ma Lin (governor); Ma Bufang (military power) | Qinghai | `nominal_authority_of CHN` | Ma Lin governor May 1931; province 1928 | estimated | Separate playable polity |
| 7b | Ma clique, Ningxia | Ma Hongkui | Ningxia | `nominal_authority_of CHN` | Governor 13 June 1931 or 1932 (sources disagree) | estimated | Separate playable polity (or merged with 7a, decision 9) |
| 8 | CCP base in northern Shaanxi (Chinese Soviet Republic) | Mao Zedong | Northern Shaanxi and the Shaanxi–Gansu border; extent at county level unknown | none: insurgent; `sovereignty_claimed_by CHN` | Base area 1934; Red Army arrived October 1935; Wayaobu government November 1935 | estimated (territory: low) | Separate playable polity, `unrecognised_state` |
| 9 | Hebei–Chahar Political Council | Song Zheyuan | Hebei (without East Hebei), Chahar, Beiping, Tianjin | `nominal_authority_of CHN` (reported to the Executive Yuan) | 18 December 1935 | estimated | Separate playable polity |
| 10 | East Hebei Autonomous Council / Government | Yin Ju-keng | 22 counties of eastern Hebei | none: declared independence or "full autonomy" (sources differ), rejected by Nanjing; `client_of JPN`, `sovereignty_claimed_by CHN` | 25 November 1935 (council); 25 December 1935 (government) | estimated | Separate polity, `unrecognised_state`, de facto `dependent`; playable (decision 12) |
| – | Xikang (Liu Wenhui), found in research | Liu Wenhui | Eastern Kham (the "Xikang" special region) | `nominal_authority_of CHN` | Nanjing appointed him chairman of the Xikang establishment committee in December 1934 | estimated | Separate playable polity (decision 14) |
| – | "Tunganistan" (Ma Hushan), found in research | Ma Hushan | Southern Xinjiang around Khotan | none formal; nominally an NRA division | 1934 | estimated | Not a polity: keep with Xinjiang, with a note (decision 8) |
| – | Mongol Military Government | Prince Demchugdongrub | – | – | 12 May 1936 | estimated | **Exclude**: founded after 1 January 1936 |
| – | Fujian People's Government | – | – | – | 1933–1934 | estimated | **Exclude**: gone before 1936 |

## Candidates

### 1. Shanxi (Yan Xishan)

- **Leader and control.** Yan Xishan "effectively controlled the province of Shanxi from the 1911 Xinhai Revolution to the 1949 Communist victory in the Chinese Civil War" ([Yan Xishan](https://en.wikipedia.org/wiki/Yan_Xishan)). For 1936 itself: the CCP was "raiding nearby Shanxi (then ruled by Nationalist-backed warlord Yan Xishan)" ([Yan'an Soviet](https://en.wikipedia.org/wiki/Yan%27an_Soviet)).
- **Break in 1930–1931.** Yan lost the Central Plains War in 1930 ("Chiang's defeat of Yan and Feng in 1930 is considered the end of China's Warlord Era", [Yan Xishan](https://en.wikipedia.org/wiki/Yan_Xishan)). The English article's section "Return to Shanxi" is empty. The Swedish article says: "Hösten 1931 lyckades Yan återvända till Shanxi" ([sv: Yan Xishan](https://sv.wikipedia.org/wiki/Yan_Xishan)). The return date is therefore single source and from a short article: **estimated, low**.
- **Suiyuan.** "In the early 1930s, Suiyuan was occupied by the Shanxi warlord Yan Xishan" ([Suiyuan](https://en.wikipedia.org/wiki/Suiyuan)). Fu Zuoyi, "An officer in the Shanxi army of Yan Xishan, he governed Suiyuan from 1931" ([Fu Zuoyi](https://en.wikipedia.org/wiki/Fu_Zuoyi)).
- **Relation to Nanjing.** The Nationalist government "relied heavily on the support of warlords such as Ma Hushan, Yan Xishan, and Zhang Xueliang to exert control on the provinces" ([Nationalist government](https://en.wikipedia.org/wiki/Nationalist_government)). His formal 1936 office is not stated in the articles read: **unknown**.
- **Within 1936.** The Red Army's Eastern Expedition against Yan came in 1936 (Liu Zhidan was "killed in battle in April 1936", [Liu Zhidan](https://en.wikipedia.org/wiki/Liu_Zhidan)); it is after the start date and does not change the 1 January picture.
- **Recommendation.** Separate playable polity, `autonomous_regime`, `nominal_authority_of CHN`, covering Shanxi and Suiyuan. Seat: Taiyuan (37.8704 N, 112.5497 E, from [Taiyuan](https://en.wikipedia.org/wiki/Taiyuan)); the [Shanxi](https://en.wikipedia.org/wiki/Shanxi) article places "the military governor's mansion, in Taiyuan", which acquired its name "after 1916 when Yan Xishan assumed the title of provincial military governor". Confidence: estimated.

### 2. Guangxi (Li Zongren, Bai Chongxi)

- **Leaders and control.** "With Bai Chongxi and Huang Shaohong, Li led the New Guangxi Clique, which unified Guangxi in 1925" ([Li Zongren](https://en.wikipedia.org/wiki/Li_Zongren)). "From the mid-1920s to 1949, Bai and his close ally Li Zongren ruled Guangxi province as regional warlords with their own troops and considerable political autonomy" ([Bai Chongxi](https://en.wikipedia.org/wiki/Bai_Chongxi)). "from 1930 to 1936, the Clique organized the reconstruction of Guangxi" ([New Guangxi clique](https://en.wikipedia.org/wiki/New_Guangxi_clique)).
- **Relation to Nanjing.** "Guangxi allied with Chen Jitang after he became chairman of the government of Guangdong in 1931, and turned against Chiang Kai-shek" ([New Guangxi clique](https://en.wikipedia.org/wiki/New_Guangxi_clique)). Both provinces were in the "Southwest Political Affairs Council" "set up by Guangdong and Guangxi warlord cliques" ([Hu Hanmin](https://en.wikipedia.org/wiki/Hu_Hanmin)). Li still held a central rank: "On 27 March 1935, the Central Political Council made Li a general of the first rank" ([Li Zongren](https://en.wikipedia.org/wiki/Li_Zongren)). So the regime was autonomous under nominal central authority.
- **After the start date.** The Liangguang plot of 1936 ended with "Guangxi abandoned the plot in September" ([Chen Jitang](https://en.wikipedia.org/wiki/Chen_Jitang)).
- **Territory.** Guangxi without its modern coast: "In 1952, a small section of Guangdong's coastline (Qinzhou, Lianzhou (now Hepu County), Fangchenggang and Beihai) was given to Guangxi … This was reversed in 1955, and then restored in 1965" ([Guangdong](https://en.wikipedia.org/wiki/Guangdong); the same sentence in [Guangxi](https://en.wikipedia.org/wiki/Guangxi) is marked "citation needed").
- **Seat.** "Guilin was the provincial capital of Guangxi before 1912 and from 1936 to 1949" ([Guilin](https://en.wikipedia.org/wiki/Guilin)). The month of the 1936 move is not stated, so the seat on 1 January 1936 was probably still Nanning (22.8167 N, 108.3275 E, [Nanning](https://en.wikipedia.org/wiki/Nanning)): **estimated, low**. A checkpoint can use either city; both are inside Guangxi.
- **Recommendation.** Separate playable polity, `autonomous_regime`, `nominal_authority_of CHN`. Confidence: estimated.

### 3. Guangdong (Chen Jitang)

- **Leader and control.** "Chen's autonomous control of Guangdong was formalised through the establishment of the Southwest Political Council and the Southwest Headquarters of the Kuomintang Central Executive Committee" and "Becoming chairman of the government of Guangdong in 1931, he turned against Chiang Kai-shek in the south, establishing a rival Nationalist government" ([Chen Jitang](https://en.wikipedia.org/wiki/Chen_Jitang)). Hu Hanmin "moved to Guangzhou and led an autonomous government in Liangguang" ([Nanjing decade](https://en.wikipedia.org/wiki/Nanjing_decade)), but "Hu nominally led" the council and resided in Hong Kong ([Hu Hanmin](https://en.wikipedia.org/wiki/Hu_Hanmin)); he "returned to China in January 1936". So on 1 January 1936 the leader is Chen Jitang.
- **Relation to Nanjing.** Chen "did collaborate with Nanjing when politically expedient, he nonetheless remained devoted to his province" ([Nanjing decade](https://en.wikipedia.org/wiki/Nanjing_decade)). The date of the Southwest Political Council is not given in the articles read: **unknown**.
- **Still in power on 1 January 1936.** The Liangguang incident "was resolved peacefully with Chen resigning in July and fleeing to Hong Kong" ([Chen Jitang](https://en.wikipedia.org/wiki/Chen_Jitang)); the trigger came after "In May 1936 Chen's biggest political supporter, Hu Hanmin, died".
- **Territory.** Guangdong including Hainan ("Hainan Island was originally part of Guangdong, but it was separated into its own province in 1988", [Guangdong](https://en.wikipedia.org/wiki/Guangdong)) and the coast now in Guangxi (see 2). Kwangchowan (KWA, French) and Hong Kong and Macau are not part of it.
- **Recommendation.** Separate playable polity, `autonomous_regime`, `nominal_authority_of CHN`. Seat: Guangzhou (23.13 N, 113.26 E, [Guangzhou](https://en.wikipedia.org/wiki/Guangzhou)). Confidence: estimated. Option: one "Southwest" polity for Guangdong and Guangxi (decision 4).

### 4. Yunnan (Long Yun)

- **Leader and control.** Long Yun "ruled the province of Yunnan from 1927 to 1945, serving as chairman of its provincial government from 1928"; "In February 1927, he and Hu Ruoyu led a coup that removed Tang from power" ([Long Yun](https://en.wikipedia.org/wiki/Long_Yun)).
- **Relation to Nanjing.** "Long ruled Yunnan as a largely autonomous province, and he pledged loyalty to Chiang Kai-shek on condition that the central government did not interfere in its affairs" ([Long Yun](https://en.wikipedia.org/wiki/Long_Yun)); "Long stringently guarded Yunnan's autonomy" ([Yunnan clique](https://en.wikipedia.org/wiki/Yunnan_clique)).
- **Recommendation.** Separate playable polity, `autonomous_regime`, `nominal_authority_of CHN`. Seat: Kunming (25.0464 N, 102.7094 E, [Kunming](https://en.wikipedia.org/wiki/Kunming)). Confidence: estimated.

### 5. Sichuan (Liu Xiang)

- **Leader.** "In 1935 Liu Xiang ousted his uncle and rival warlord, Liu Wenhui, becoming Chairman of the Government of Sichuan Province with the support of Chiang Kai-shek" ([Sichuan clique](https://en.wikipedia.org/wiki/Sichuan_clique)). The infobox of [Liu Xiang (warlord)](https://en.wikipedia.org/wiki/Liu_Xiang_(warlord)) gives "December 1934" as the start; [Liu Wenhui](https://en.wikipedia.org/wiki/Liu_Wenhui) says Nanjing acted "in December 1934 … simultaneously, Liu Xiang was also named as the governor of Sichuan", and that Liu Wenhui was "ousted by a coalition of warlords in 1933". The date is therefore December 1934 or 1935; both are before 1936.
- **Relation to Nanjing: autonomous until 1938.** "Aligning himself with Chiang Kai-Shek he became General Commanding 21st Army from 1926 to 1935", but "Liu's death and the arrival of the central government in Chongqing in 1938 brought reforms that eventually put an end to the major warlord garrisons", and he was suspected of "conspiring with Shandong chairman Han Fuju to turn against Chiang" ([Liu Xiang (warlord)](https://en.wikipedia.org/wiki/Liu_Xiang_(warlord))). So autonomy under nominal central authority is supported: **estimated**.
- **Leader and territory: the weak point.** Sichuan was fragmented, and the two articles disagree on how many warlords held it: "During the period from 1927 to 1938, Sichuan was in the hands of six warlords" ([Sichuan clique](https://en.wikipedia.org/wiki/Sichuan_clique)), but "Sichuan was in the hands of five warlords: Liu Xiang, Yang Sen, Liu Wenhui, Deng Xihou, and Tian Songyao" ([Liu Xiang (warlord)](https://en.wikipedia.org/wiki/Liu_Xiang_(warlord))). Liu Xiang "was the most influential" and "controlled Chongqing and its surrounding areas". The sources read do not say which parts of Sichuan the other warlords held on 1 January 1936. Giving all of Sichuan to Liu Xiang, as provincial chairman, is therefore **estimated, low**.
- **Territory as drawn.** Sichuan including Chongqing ("Chongqing was part of Sichuan Province until 1939 and 1954 to 1997", [Sichuan](https://en.wikipedia.org/wiki/Sichuan)), without Xikang (see "Other regimes found" and the Tibet section). On Xikang's edge: after a 1936 reorganisation gave Liu Xiang Ya'an and Xichang, he "likewise refused to return the regions he had just acquired" to Liu Wenhui ([Liu Wenhui](https://en.wikipedia.org/wiki/Liu_Wenhui)); the month is not stated.
- **Recommendation.** Separate playable polity, `autonomous_regime`, `nominal_authority_of CHN`, ruled by Liu Xiang as chairman, with a note that other Sichuan warlords held parts of the province. This is the weakest of the provincial cases, on territory and leader rather than on the relationship; the alternative is to leave Sichuan in CHN (decision 6). Seat: Chongqing (29.5637 N, 106.5504 E, [Chongqing](https://en.wikipedia.org/wiki/Chongqing)); the provincial capital in 1936 is not stated in the sources read.

### 6. Xinjiang (Sheng Shicai)

- **Leader and date.** Jin Shuren "was overthrown in a coup d'état on 12 April 1933 and Sheng was appointed duban or Military Governor of Xinjiang"; the infobox gives "14 April 1933" ([Sheng Shicai](https://en.wikipedia.org/wiki/Sheng_Shicai)).
- **Relation to Nanjing.** After a 1933 dispute, "the Chinese government apologised and promised Sheng the recognition of his position" ([Sheng Shicai](https://en.wikipedia.org/wiki/Sheng_Shicai)). The Xinjiang clique "was nominally allegiant to the Republic of China but regularly defied orders from Nanjing" ([Tunganistan](https://en.wikipedia.org/wiki/Tunganistan)), and "Between 1934 and 1942, there were no significant relations between the Sheng's government and the Nationalist government" ([Sheng Shicai](https://en.wikipedia.org/wiki/Sheng_Shicai)). The tie to Nanjing was thus nominal only, which is what `nominal_authority_of` records.
- **Relation to the USSR.** Ma and Zhang were defeated "with help from the Soviet Union, whom Sheng invited to intervene, subordinating himself to the Soviets in return"; "The Soviets provided substantive military assistance to Sheng, who in return gave the Soviets wide political, economic and military control over Xinjiang"; and "The dependency of the Sheng regime on the Soviet Union was further highlighted with the publication of the "Six Great Policies" in December 1934" ([Sheng Shicai](https://en.wikipedia.org/wiki/Sheng_Shicai)). This supports `client_of SOV` in addition to `nominal_authority_of CHN`.
- **Territory.** Xinjiang, except the southern oases: Ma Hushan's New 36th Division administered "the territory in southern Xinjiang … from 1934 to 1937", centred on Khotan, and "Ma Hushan's domain was surrounded on three sides by troops loyal to Chinese warlord Sheng Shicai" ([Tunganistan](https://en.wikipedia.org/wiki/Tunganistan)). See "Other regimes found" below.
- **Recommendation.** Separate playable polity, `autonomous_regime`, `nominal_authority_of CHN` and `client_of SOV`. Seat: Ürümqi, then Dihua (43.8225 N, 87.6125 E, [Ürümqi](https://en.wikipedia.org/wiki/%C3%9Cr%C3%BCmqi)). Confidence: estimated.

### 7. The Ma family in Qinghai and Ningxia

- **Qinghai.** "In the same year [1928], the province of Qinghai was established by the Nationalist Government, with Xining as its capital" ([Qinghai](https://en.wikipedia.org/wiki/Qinghai)). Ma Lin "was the governor of Qinghai 1931–38" (infobox: "May 1931"), but "real military power remained in the hands of his nephew, Gen. Ma Bufang" ([Ma Lin (warlord)](https://en.wikipedia.org/wiki/Ma_Lin_(warlord))); "Even though his uncle Ma Lin was officially governor of Qinghai, Ma Bufang held de facto military power in the province" ([Ma Bufang](https://en.wikipedia.org/wiki/Ma_Bufang)). Ma Bufang moved against his uncle only "In autumn of 1936".
- **Ningxia.** Ma Hongkui was "a prominent Chinese Muslim warlord during the Republic of China era, ruling the province of Ningxia". The text says "In 1932 he was appointed Governor of Ningxia Province"; the infobox says "13 June 1931" ([Ma Hongkui](https://en.wikipedia.org/wiki/Ma_Hongkui)). Either way before 1936.
- **Relation to Nanjing.** Ma Hongkui "betrayed Feng and allied with Chiang Kai-shek"; in 1933 Chiang tried "to weaken the Ma clique" by sending Sun Dianying's army to Qinghai, and "the Ma warlords realized this and forced Chiang to revoke his order" ([Ma Hongkui](https://en.wikipedia.org/wiki/Ma_Hongkui)). This is autonomy under nominal central authority.
- **Territory.** Qinghai; Ningxia in its 1936 extent ("Ningxia Province/AR was part of Gansu 1914–1929 and 1954–1958. In 1947 parts of Ningxia Province/AR were incorporated into Inner Mongolia AR", [Ningxia](https://en.wikipedia.org/wiki/Ningxia)); which parts is not stated, so the 1936 extent beyond modern Ningxia is **unknown**. The Ma clique also held the Hexi Corridor of Gansu 1931–1942 (map legend in [Ma clique](https://en.wikipedia.org/wiki/Ma_clique)); that is a caption only and is not proposed for the map.
- **Recommendation.** Two separate playable polities, Qinghai and Ningxia, each `autonomous_regime` with `nominal_authority_of CHN`; or one "Ma clique" polity (decision 9). Seats: Xining (36.6224 N, 101.7804 E, [Xining](https://en.wikipedia.org/wiki/Xining)); Yinchuan (38.485 N, 106.225 E, [Yinchuan](https://en.wikipedia.org/wiki/Yinchuan)), whose role as Ningxia's 1936 capital is not stated in the sources read. Confidence: estimated.

### 8. The CCP base in northern Shaanxi

- **The state.** The Chinese Soviet Republic was "a proto-state within the Republic of China, proclaimed on 7 November 1931"; its infobox gives "Independence proclaimed from the Republic of China", "Arrival at Shaanxi 22 October 1935", and Mao Zedong as Chairman of the Central Executive Committee 1931–1937 ([Chinese Soviet Republic](https://en.wikipedia.org/wiki/Chinese_Soviet_Republic)).
- **Base area and dates.** "The Shaan–Gan–Ning base area, of which Yan'an was a part, was founded in 1934" ([Yan'an Soviet](https://en.wikipedia.org/wiki/Yan%27an_Soviet)). The Long March ended for the First Army on "19 October: The First Army arrives in Wuqizhen" ([Long March](https://en.wikipedia.org/wiki/Long_March)). "The following month, communist forces established a regional government in Wayaobu" ([Yan'an](https://en.wikipedia.org/wiki/Yan%27an)), and "On December 17, 1935, Wayaobu held the Wayaobu Conference" ([Wayaobu Subdistrict](https://en.wikipedia.org/wiki/Wayaobu_Subdistrict)). In November 1935 "Mao became the chairman of the Military Commission" ([Long March](https://en.wikipedia.org/wiki/Long_March)).
- **Yan'an was not yet theirs.** "in January 1937, the Red Army entered Yan'an" ([Yan'an](https://en.wikipedia.org/wiki/Yan%27an)); Bao'an was the capital only "(1936–1937)" ([Chinese Soviet Republic](https://en.wikipedia.org/wiki/Chinese_Soviet_Republic)). On 1 January 1936 the seat was Wayaobu.
- **Territory.** "the CCP only held a few counties in the countryside", while "the KMT had control of practically all of the major cities" ([Yan'an Soviet](https://en.wikipedia.org/wiki/Yan%27an_Soviet), the passage is marked "citation needed"). Liu Zhidan's forces merged two base areas, "controlling 22 counties" ([Liu Zhidan](https://en.wikipedia.org/wiki/Liu_Zhidan)). Which counties is **unknown**. Territory confidence: **low**.
- **Relation to Nanjing.** None: an insurgent state. Its infobox gives "Independence proclaimed from the Republic of China" ([Chinese Soviet Republic](https://en.wikipedia.org/wiki/Chinese_Soviet_Republic)), and "The Chinese Civil War which began with the purge of communists in 1927 would continue until the forming of the Second United Front in December 1936" ([Nanjing decade](https://en.wikipedia.org/wiki/Nanjing_decade)). China claims the area.
- **Recommendation.** Separate playable polity, `unrecognised_state` (not `autonomous_regime`, since it did not accept Nanjing's authority), `sovereignty_claimed_by CHN`. Its region must be hand-drawn (`boundaryBasis: approximate`, with a note that the extent is unsourced at county level). Seat: Wayaobu (37.1378 N, 109.6656 E, [Wayaobu Subdistrict](https://en.wikipedia.org/wiki/Wayaobu_Subdistrict)). Decision 10.

### 9. The Hebei–Chahar Political Council

- **Date and leader.** "a political body established under General Song Zheyuan on 18 December 1935 to rule over the two northern Chinese provinces of Hebei and Chahar" ([Hebei–Chahar Political Council](https://en.wikipedia.org/wiki/Hebei%E2%80%93Chahar_Political_Council)). The same date, and that it covered "Beiping (now Beijing), Tianjin, and the provinces of Hebei and Chahar", is in [North China Buffer State Strategy](https://en.wikipedia.org/wiki/North_China_Buffer_State_Strategy). Checked against the trap: it existed on 1 January 1936 (two weeks old).
- **Relation to Nanjing.** "Nanjing resolved to dissolve the BMC, establishing the Hebei–Chahar Political Council in its place, which reported directly to Wang Jingwei's Executive Yuan" ([Hebei–Chahar Political Council](https://en.wikipedia.org/wiki/Hebei%E2%80%93Chahar_Political_Council)); the East Hebei regime realised "that the Hebei–Chahar Political Council was effectively under the control of the Nationalist government" ([North China Buffer State Strategy](https://en.wikipedia.org/wiki/North_China_Buffer_State_Strategy)). But it was formed under Japanese pressure, and by the end of 1935 "the Chinese central government had virtually vacated from North China".
- **Control on 1 January 1936 was incomplete.**
  - In Hebei: "in January of the next year, Chiang Kai-shek ordered the withdrawal of Shang Zhen out of Hebei, allowing Song complete control of the province". The same article also says Song "took control of Hebei in Yu Xuezhong's place" in mid-1935: an internal inconsistency.
  - In Chahar: "On December 24, 1935, General Minami sent two battalions of irregular Manchurian cavalry under Li Shouxin … to assist Prince Demchugdongrub in occupying the northern part of Chahar province. The six xian of northern Chahar … the Inner Mongolian forces soon overran the area" ([Actions in Inner Mongolia (1933–1936)](https://en.wikipedia.org/wiki/Actions_in_Inner_Mongolia_(1933%E2%80%931936))). How much was overrun by 1 January 1936 is **unknown**.
- **Recommendation.** Separate playable polity, `autonomous_regime`, `nominal_authority_of CHN`, covering Hebei without East Hebei, Beiping, Tianjin and Chahar (north Chahar: decision 13). Seat: Beiping (39.9067 N, 116.3975 E, [Beijing](https://en.wikipedia.org/wiki/Beijing)); the council's seat is not stated in the sources read. Confidence: estimated.

### 10. The East Hebei Autonomous Council / Government

- **Dates (trap checked).** "On 15 November 1935, the local Chinese administrator of the 22 counties in Hebei province, Yin Ju-keng, proclaimed the territories under his control to be autonomous. Ten days later, on 25 November, he proclaimed them to be independent of the Republic of China and to have their capital at Tongzhou" ([East Hebei Autonomous Government](https://en.wikipedia.org/wiki/East_Hebei_Autonomous_Government)). "on 25 November 1935 they established as a provisional measure the East Hebei Autonomous Council" and "on 25 December they asserted their full autonomy and organized the East Hebei Autonomous Anti-Communist Government" ([North China Buffer State Strategy](https://en.wikipedia.org/wiki/North_China_Buffer_State_Strategy)). So on 1 January 1936 it was the "Government", one week old.
- **Leader.** Yin Ju-keng, chairman from "25 November 1935" ([Yin Ju-keng](https://en.wikipedia.org/wiki/Yin_Ju-keng)).
- **Relation.** Status: "Puppet state of the Empire of Japan" (infobox); "It has been described by historians as either a Japanese puppet state or a buffer state"; "The new government immediately signed economic and military treaties with Japan" ([East Hebei Autonomous Government](https://en.wikipedia.org/wiki/East_Hebei_Autonomous_Government)). "Chiang Kai-shek did not recognize Yin's declaration of autonomy" ([North China Buffer State Strategy](https://en.wikipedia.org/wiki/North_China_Buffer_State_Strategy)).
- **Territory.** "the 22 counties in Hebei province", the demilitarised zone of the Tanggu Truce "extending from Tianjin to Beiping" and south of the Great Wall. The county list is not in the articles read: the area must be hand-drawn.
- **Independence or autonomy: the articles conflict.** One says Yin "proclaimed them to be independent of the Republic of China" ([East Hebei Autonomous Government](https://en.wikipedia.org/wiki/East_Hebei_Autonomous_Government)); the other says that on 25 December "they asserted their full autonomy" ([North China Buffer State Strategy](https://en.wikipedia.org/wiki/North_China_Buffer_State_Strategy)). The status chosen below fits both readings: no recognising state is sourced, which rules out `partially_recognised_state`; and Nanjing rejected it, which rules out `autonomous_regime` with `nominal_authority_of CHN`.
- **Recommendation.** Separate polity, `unrecognised_state`, `client_of JPN`, `sovereignty_claimed_by CHN`, with `deFactoStatus: dependent` (a Japanese puppet, not de facto independent); playable, like Manchukuo, under the owner's rule that disputed entities can be playable (decision 12). Seat: Tongzhou (39.91 N, 116.6564 E, [Tongzhou, Beijing](https://en.wikipedia.org/wiki/Tongzhou,_Beijing)). Confidence: estimated.

### Other regimes found in research

These are not in the brief's list. They are reported because they bear on the map; inclusion is the owner's choice.

- **Xikang (Liu Wenhui).** After 1933 Liu "controlled the western part of Sichuan province, then known as Xikang, ruling the area as a personal fiefdom. He maintained his autonomy from the Nationalist government" ([Liu Wenhui](https://en.wikipedia.org/wiki/Liu_Wenhui)). Nanjing created "a provincial establishment committee" in December 1934 and appointed Liu its chairman; "It was officially formed in Ya'an in July 1935, and moved to Kangding in September 1936". A 1936 reorganisation took Ya'an and Xichang from him (the month is not stated). Xikang became a province only on 1 January 1939 ([Xikang](https://en.wikipedia.org/wiki/Xikang)). Recommendation: a separate playable polity, `autonomous_regime`, `nominal_authority_of CHN`, because it is the Chinese side of the Tibet line (decision 14). Seat on 1 January 1936: Ya'an, by the Liu Wenhui article; the Xikang infobox lists both "Ya'an (1935–1936)" and "Kangding (1935–1949)", so the seat is estimated, low.
- **"Tunganistan" (Ma Hushan).** "an exonym for the territory in southern Xinjiang administered by the New 36th Division of the National Revolutionary Army from 1934 to 1937", centred on Khotan, with Kargilik, Maralbeshi, Guma, Karakash, Keriya, Charkhlik and Charchan; "no formal government was ever set up" ([Tunganistan](https://en.wikipedia.org/wiki/Tunganistan)). Recommendation: not a polity; keep it with the Xinjiang faction and say so in the region note (decision 8).
- **Mongol Local Autonomy Political Affairs Committee (Bailingmiao Council).** A Mongol body "between 1934 and 1936. The Nationalist government authorised its establishment in March 1934" ([Mongol Local Autonomy Political Affairs Committee](https://en.wikipedia.org/wiki/Mongol_Local_Autonomy_Political_Affairs_Committee)). It had no defined territory in the sources read. Recommendation: omit.
- **Shandong (Han Fuju)** "ruled Shandong from 1930 to 1937" ([Han Fuju](https://en.wikipedia.org/wiki/Han_Fuju)); the [Warlord Era](https://en.wikipedia.org/wiki/Warlord_Era) article lists him among warlords who kept influence in the 1930s. Not assessed here (decision 15).

### Excluded by date

- **Mongol Military Government**: "Formed on May 12, 1936" ([Mengjiang](https://en.wikipedia.org/wiki/Mengjiang)). After the start date.
- **Fujian People's Government**: "Anti-Kuomintang government in China (1933–1934)" ([Fujian People's Government](https://en.wikipedia.org/wiki/Fujian_People%27s_Government)). Gone before the start date.

## Tibet's eastern boundary

### Who controlled what on 1 January 1936

- **The 1932 partition of Kham on the Jinsha (upper Yangtze).** "In 1932, an agreement signed between Chinese warlord Liu Wenhui and Tibetan forces formalized the partition of Kham into two regions: Eastern Kham, which was administered by Chinese forces, and Western Kham, which was administered by Tibet. Eastern Kham subsequently became the actual area of control of China's Xikang province. The border between eastern and western Kham is the Upper Yangtze – Dri Chu in Tibetan and Jinsha Jiang respectively, in Chinese", and "The border between Sichuan and Tibet Autonomous Region has remained at the Yangtze River" ([Kham](https://en.wikipedia.org/wiki/Kham)). "The then-independent Tibet controlled the portion of Kham west of the Upper Yangtze River" ([Xikang](https://en.wikipedia.org/wiki/Xikang)). Kham dates the agreement to 1932; the Sino-Tibetan War article (below) dates the truces to 1933.
- **The 1918 line is not the 1936 line (a conflict between articles).** [Tibet (1912–1951)](https://en.wikipedia.org/wiki/Tibet_(1912%E2%80%931951)) says of **1918**: "In 1918, Lhasa regained control of Chamdo and western Kham. A truce set the border at the Yangtze River. At this time, the government of Tibet controlled all of Ü-Tsang and Kham west of the Yangtze River, roughly the same borders as the Tibet Autonomous Region has today." But the map captions in [Kham](https://en.wikipedia.org/wiki/Kham) and [Xikang](https://en.wikipedia.org/wiki/Xikang) say the ROC "was pushed back to the brown line during 1918–1932", and Xikang says that in 1932 Liu Wenhui occupied Garzê and Xinlong, "Dêgê and other counties east of the Jinshajiang River". So between 1918 and 1932 Lhasa held land east of the Jinsha. The 1918 sentence is not used for 1936; the 1932 partition is.
- **Tibet (Lhasa).** The regent from 1934 ruled after the 13th Dalai Lama died in December 1933; a Nanjing "condolence mission" was allowed "to open an office" in Lhasa ([Tibet (1912–1951)](https://en.wikipedia.org/wiki/Tibet_(1912%E2%80%931951))).
- **The 1930–1933 war set the line on the Jinsha (upper Yangtze).** Liu Wenhui's brigade re-occupied Garzê and Xinlong "and all territories east of the Jinsha River" ([Liu Wenhui](https://en.wikipedia.org/wiki/Liu_Wenhui)); "The Tibetans were pushed back to the other side of the Jinsha River … Ma and Liu warned Tibetan officials not to cross the Jinsha River again", and "Separate truces were signed by Ma and Liu with the Tibetans in 1933" ([Sino-Tibetan War of 1930–1932](https://en.wikipedia.org/wiki/Sino-Tibetan_War_of_1930%E2%80%931932)). Ma Bufang "recaptured several counties in Xikang province. Shiqu, Dege and other counties were seized from the Tibetans" ([Qinghai–Tibet War](https://en.wikipedia.org/wiki/Qinghai%E2%80%93Tibet_War)).
- **Kham east of the Jinsha (Xikang)** was Liu Wenhui's (see "Other regimes found").
- **Qinghai (Amdo and Yushu)** was the Ma family's: "Qinghai was controlled by ethnic Hui and pro-Kuomintang warlord Ma Bufang" ([Tibet (1912–1951)](https://en.wikipedia.org/wiki/Tibet_(1912%E2%80%931951))); after the 1932 war "Chinese control of the border areas of Kham and Yushu was guarded by the Qinghai army" ([Qinghai–Tibet War](https://en.wikipedia.org/wiki/Qinghai%E2%80%93Tibet_War)).
- The Tibet–Qinghai line across the Changtang is not described in the sources read: **unknown**.

### How the line is drawn today

R_TIB is the OHM relation "Tibet" with `boundaryBasis: historical`, about 1,782,000 km². Measured against Natural Earth admin-1 (spherical areas from the built regions, planar clipping in degrees, so approximate):

| Modern province | Area | Inside R_TIB | Inside R_CHN |
|---|---|---|---|
| Xizang (CHN-1662) | 1,131,000 km² | 1,091,000 km² | 34,000 km² |
| Qinghai (CHN-1151) | 714,000 km² | **615,000 km²** | 99,000 km² |
| Sichuan (CHN-1809) | 485,000 km² | **48,000 km²** | 437,000 km² |
| Xinjiang (CHN-1756) | 1,628,000 km² | 12,000 km² | 1,613,000 km² |
| Yunnan (CHN-1810) | 386,000 km² | 5,000 km² | 378,000 km² |
| Gansu (CHN-1150) | 405,000 km² | 4,000 km² | 401,000 km² |

Point checks (county seats, coordinates from their Wikipedia articles):

- **In R_TIB although the sources put them on the Chinese side in 1936:** Yushu (Qinghai army), Maqên, Golmud and Delingha (Qinghai), Garzê (re-occupied by Liu Wenhui) and Sêrxü/Shiqu (taken by Ma Bufang).
- **In R_CHN although they lie west of the Jinsha, in Lhasa's Kham:** Jomda and Gonjo.
- **As expected:** Lhasa, Nagqu, Chamdo and Markam are in R_TIB; Batang, Dêgê and Kangding are in R_CHN.

So the OHM line puts almost all of Qinghai (everything except the north-east around Xining and Qinghai Lake) and part of western Sichuan in Tibet. That contradicts the sources above. The southern boundary with British India and Bhutan is already in the owner review (`docs/research/owner-review-stage1.md`, section 4, "Tibet's borders": R_DISPUTED_IND_TIB and R_DISPUTED_BHU_TIB); it is not repeated here.

### How it could be drawn

- **Option A (recommended).** Tibet = the part of R_TIB and R_CHN inside Natural Earth admin-1 Xizang (CHN-1662). On the Sichuan side this rests on the 1932 partition of Kham at the Jinsha, the 1933 truces, and "The border between Sichuan and Tibet Autonomous Region has remained at the Yangtze River" ([Kham](https://en.wikipedia.org/wiki/Kham)). On the Qinghai side it rests only on "Qinghai was controlled by … Ma Bufang" and the Yushu quotes above; the exact line there is unknown. The parts of R_TIB in modern Qinghai, Sichuan, Xinjiang, Yunnan and Gansu go to China (or to the Qinghai and Xikang factions, if approved). R_TIB becomes `boundaryBasis: approximate` with a note. Known residual error: the Jinsha is not exactly the modern Xizang–Sichuan line everywhere, and the Changtang line with Qinghai and Xinjiang is unsourced.
- **Option B.** Keep the OHM line (no change) and record the conflict in the owner review.
- **Implementation notes for later steps.** The `carve` op adds the carved area to an existing territory (`addToTerritory`), so carving TIB's non-Xizang parts into CHN and CHN's Xizang part into TIB should work, but this must be tested in Step 4. The India and Bhutan zones are cut from the OHM overlaps after carves (step order: carve, then subtract, then zone); they must still come out the same.

## Approximation method

- **Basis.** Each faction region is cut from R_CHN with `carve` rules using Natural Earth admin-1 (modern provinces) from the pinned fetch, plus hand-drawn polygons (`extraFile`, under `tools/map-pipeline/rules/extra/`) where the 1936 province differs from any modern one. Every such region, and the R_CHN it is cut from, gets **`boundaryBasis: 'approximate'`**, and the UI labels it "Approximate boundary".
- **Natural Earth gives only provinces.** The pinned China admin-1 file has 31 province-level units and no prefectures or counties, so every sub-provincial line below is hand-drawn.

| Faction | Natural Earth admin-1 units | Hand-drawn cuts |
|---|---|---|
| Shanxi (+ Suiyuan) | Shanxi CHN-1805 | Suiyuan: a polygon in central Inner Mongolia (CHN-1838); its 1936 line is not sourced |
| Guangxi | Guangxi CHN-1152 | minus the coastal strip (Qinzhou, Hepu, Fangchenggang, Beihai), which goes to Guangdong |
| Guangdong | Guangdong CHN-1180, Hainan CHN-1775 | plus the Guangxi coastal strip |
| Yunnan | Yunnan CHN-1810 | none |
| Sichuan | Sichuan CHN-1809, Chongqing CHN-1154 | minus Xikang (roughly modern Garzê prefecture east of the Jinsha; Ya'an and Xichang were Liu Wenhui's until a 1936 reorganisation of unknown month) |
| Xikang (if approved) | none | the Xikang polygon above |
| Xinjiang | Xinjiang CHN-1756 | Tunganistan only if it is made a separate region (decision 8) |
| Qinghai | Qinghai CHN-1151 | none (with Tibet option A) |
| Ningxia | Ningxia CHN-1803 | the pre-1947 additions now in Inner Mongolia, if a source is found; otherwise modern Ningxia |
| CCP base | none | a polygon around Wayaobu in northern Shaanxi (CHN-1804) and the Gansu border, extent unsourced |
| Hebei–Chahar | Hebei CHN-1811, Beijing CHN-1155, Tianjin CHN-1816 | plus Chahar from Inner Mongolia (CHN-1838); minus East Hebei |
| East Hebei | none | a polygon for the 22 counties between Beiping, Tianjin and the Great Wall |
| Tibet (option A) | Xizang CHN-1662 | none |

- **1936 provinces that no modern unit matches.**
  - Chahar and Suiyuan are now in Inner Mongolia, Hebei and Shanxi ("In 1952 … the province was abolished and divided into parts of Inner Mongolia, Beijing Municipality and Hebei", [Chahar Province](https://en.wikipedia.org/wiki/Chahar_Province)).
  - Xikang is now split between Sichuan and Xizang.
  - **Rehe (Jehol)** was in Manchukuo by 1936 ("in 1933, Operation Nekka detached the province of Jehol/Rehe from the Republic of China", [Actions in Inner Mongolia (1933–1936)](https://en.wikipedia.org/wiki/Actions_in_Inner_Mongolia_(1933%E2%80%931936))). It is already in R_MAN.
- **Rule order 1: carves run before `subtract`.** The order in applyRules is splitParts, then carve, then subtract, then zone. The OHM China relation overlaps Manchukuo, which is only removed by the later `subtract CHN minus MAN`.
  - A carve from CHN with Hebei or Inner Mongolia admin areas would therefore take Rehe (now partly in modern Hebei and Inner Mongolia) into the faction.
  - The same applies to Kwangchowan (KWA) in a Guangdong carve.
  - Each such faction needs its own `subtract <faction> minus MAN` (or `minus KWA`), or the carve must be clipped first.
- **Rule order 2: carves run in list order, on what is left.** A carve clips its `from` territory as it stands when the carve runs. An area already carved away is simply absent from later carves, with no error unless the whole carve misses. So each "minus" sub-area in the table must either be carved **before** the province that contains it, or be carved **`from` the faction** after it. For example:
  - The Guangxi coast (to Guangdong): carve it before the Guangxi carve (CHN-1152), or carve it `from` the Guangxi faction. Otherwise it stays with Guangxi, silently.
  - East Hebei: carve it before the Hebei–Chahar carve (CHN-1811, CHN-1155, CHN-1816), or `from` the Hebei–Chahar faction. Otherwise the East Hebei carve from CHN finds nothing and fails.
  - Xikang: carve it before the Sichuan carve (CHN-1809), or `from` the Sichuan faction.
- **Checkpoints proposed for Step 3.** Each sub-area and each overlap needs a point inside it, so that a wrong order fails a test. Coordinates are from the places' Wikipedia articles, and each point was checked against today's regions.

  | Place | lon, lat | Expected | Today | Guards |
  |---|---|---|---|---|
  | Beihai | 109.120, 21.481 | Guangdong faction | R_CHN | Guangxi coast carved before Guangxi |
  | Tongzhou | 116.6564, 39.91 | East Hebei | R_CHN | East Hebei carved before Hebei–Chahar |
  | Garzê | 100.001, 31.623 | Xikang (or CHN if Xikang is not approved) | R_TIB | Xikang order; Tibet option A |
  | Chengde | 117.96, 40.95 | MAN | R_MAN | Rehe kept out of a Hebei carve. **Already exists** in `tests/data/map-checkpoints.test.ts` |
  | Chifeng | 118.8825, 42.255 | MAN | R_MAN | the Manchukuo part of modern Inner Mongolia kept out of a Suiyuan or Chahar carve |
  | Zhanjiang (Fort-Bayard) | 110.3575, 21.2701 | KWA | R_KWA | Kwangchowan kept out of a Guangdong carve |

  The Chifeng point is Wikipedia's coordinate for [Chifeng](https://en.wikipedia.org/wiki/Chifeng) (via the API; the article takes it from Wikidata). [Zhanjiang](https://en.wikipedia.org/wiki/Zhanjiang) lists "Fort Bayard (pre-1946)" as a former name and says the French established "a 99-year concession known as Guangzhouwan (historically Kwangchowan …)".
- **Carve residue (ruling R39)** gives detached islands near a carve's admin areas to the carved polity, within 60 km (`RESIDUE_MAX_KM`). This matters for the offshore islands of Guangdong and Hainan. It does not matter for the Paracels: no part of R_CHN lies there on the built map, and they are about 300 km from Hainan, beyond the residue distance. (The statement that the Paracels "stay in R_CHN", in `owner-review-stage1.md` section 4 and `overseas-parts-1936.md`, does not match the built map either; this is for the owner review, not changed here.)

## Decisions for the owner

Each question can be answered yes or no. My recommendation is in brackets.

1. Should Shanxi under Yan Xishan be a separate playable polity (`autonomous_regime`, `nominal_authority_of CHN`)? [yes]
2. If yes, should it include Suiyuan (governed by his officer Fu Zuoyi)? [yes]
3. a. Should Guangxi under Li Zongren and Bai Chongxi be a separate playable polity? [yes]
   b. Should Guangdong under Chen Jitang be a separate playable polity? [yes]
4. Should Guangdong and Guangxi instead be one "Southwest" polity? [no]
5. Should Yunnan under Long Yun be a separate playable polity? [yes]
6. Should Sichuan be a separate playable polity under Liu Xiang, although five or six warlords shared the province and only Liu Xiang's own area (Chongqing and around it) is sourced? [yes, with a note and low confidence on territory]
7. Should Xinjiang under Sheng Shicai be a separate playable polity with both `nominal_authority_of CHN` and `client_of SOV`? [yes]
8. Should Ma Hushan's southern Xinjiang ("Tunganistan") stay inside the Xinjiang faction, with a note, rather than become its own region? [yes]
9. a. Should the Ma family's provinces be playable polities at all (rather than stay in China)? [yes]
   b. If yes, should Qinghai (Ma Lin / Ma Bufang) and Ningxia (Ma Hongkui) be two separate polities, rather than one "Ma clique" polity? [yes]
10. Should the CCP base in northern Shaanxi be a playable polity with status `unrecognised_state` and a hand-drawn region of unsourced extent? [yes]
11. Should the Hebei–Chahar Political Council be a separate playable polity? [yes]
12. Should East Hebei be a separate polity (`unrecognised_state`, `client_of JPN`, `sovereignty_claimed_by CHN`) and playable? [yes]
13. Should northern Chahar, overrun by Japanese-backed Mongol forces from 24 December 1935, stay with the Hebei–Chahar faction (with a note) rather than become an undefined or disputed zone? [yes]
14. Should Xikang under Liu Wenhui be a separate playable polity? [yes]
15. Should Shandong under Han Fuju be researched as an additional candidate before any faction is added to the map? [no; it can wait for a later stage]
16. Should Tibet be redrawn as modern Xizang (option A), moving the Qinghai and western Sichuan parts of today's R_TIB to the Chinese side? [yes]
17. May the approved factions be added to the map now, with every fact marked as "estimated, single source" until a second, non-Wikipedia source can be checked? (No means: wait for a second source first.) [yes]
