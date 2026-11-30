# 1권 샷 검사 + 장별 캡처 색인

## 샷 검사 (R4-C, tools/qa/book1Shots.json)

- 가로 960×600: PASS 42 · FAIL 2 · NOT MARKED 1 / 45
- 세로 390×844: PASS 36 · FAIL 8 · NOT MARKED 1 / 45
- 판정 상세: shots_check.json · 표식 뒤 400ms 에 찍음

| 컷 | 가로 | 세로 | 가로 근거 | 세로 근거 |
|---|---|---|---|---|
| ch00_intro | PASS | PASS | lum 0.1243 void 0.1506 brazier:c(0.431,0.435) h0.157 in1 esau:c(0.569,0.657) h0.18 in1 abraham:c(0.421,0.305) h0.237 in1 [shots/ch00_intro.png] | lum 0.1614 void 0.2916 brazier:c(0.339,0.393) h0.106 in1 esau:c(0.659,0.543) h0.121 in1 abraham:c(0.316,0.306) h0.159 in1 [shots/ch00_intro_portrait.png] |
| ch00_kit | PASS | FAIL | lum 0.1461 void 0.1186 player:c(0.499,0.402) h0.166 in1 target:c(0.482,0.286) h0.092 in1 [shots/ch00_kit.png] | **void** void 0.5998 > 0.35 · lum 0.1353 void 0.5998 player:c(0.499,0.4) h0.056 in1 target:c(0.479,0.361) h0.031 in1 [shots/ch00_kit_portrait.png] |
| ch00_result_shadow | PASS | PASS | lum 0.1696 void 0.094 doll:c(0.538,0.62) h0.195 in1 wall_shadow:c(0.486,0.368) h0.431 in1 [shots/ch00_result_shadow.png] | lum 0.1793 void 0.3167 doll:c(0.581,0.48) h0.118 in1 wall_shadow:c(0.472,0.327) h0.261 in1 [shots/ch00_result_shadow_portrait.png] |
| ch01_intro | PASS | PASS | lum 0.2278 void 0 sand_table:c(0.5,0.516) h0.377 in1 city_model:c(0.5,0.432) h0.445 in1 (2 captures) [shots/ch01_intro.png] | lum 0.2315 void 0.1913 sand_table:c(0.498,0.445) h0.139 in1 city_model:c(0.498,0.414) h0.165 in1 (2 captures) [shots/ch01_intro_portrait.png] |
| ch01_kit | PASS | FAIL | lum 0.2183 void 0.1892 player:c(0.499,0.402) h0.165 in1 tower:c(0.532,0.268) h0.044 in1 [shots/ch01_kit.png] | **void** void 0.5956 > 0.35 · lum 0.2096 void 0.5956 player:c(0.498,0.393) h0.055 in1 tower:c(0.536,0.348) h0.015 in1 [shots/ch01_kit_portrait.png] |
| ch01_result_tower | PASS | PASS | lum 0.2191 void 0 tower:c(0.428,0.539) h0.513 in0.975 [shots/ch01_result_tower.png] | lum 0.2568 void 0.0356 tower:c(0.392,0.425) h0.224 in0.901 [shots/ch01_result_tower_portrait.png] |
| ch02_intro | PASS | PASS | lum 0.4206 void 0.1351 throne:c(0.5,0.282) h0.189 in0.934 terah:c(0.449,0.689) h0.126 in1 [shots/ch02_intro.png] | lum 0.4207 void 0.2422 throne:c(0.5,0.322) h0.127 in1 terah:c(0.381,0.596) h0.085 in1 [shots/ch02_intro_portrait.png] |
| ch02_kit | FAIL | FAIL | **void** void 0.2802 > 0.25 · lum 0.573 void 0.2802 player:c(0.5,0.371) h0.217 in1 [shots/ch02_kit.png] | **void** void 0.4929 > 0.35 · lum 0.5704 void 0.4929 player:c(0.5,0.39) h0.073 in1 [shots/ch02_kit_portrait.png] |
| ch02_result_abram | PASS | PASS | lum 0.3521 void 0 abram:c(0.5,0.442) h0.233 in1 [shots/ch02_result_abram.png] | lum 0.3993 void 0.1149 abram:c(0.5,0.45) h0.079 in1 [shots/ch02_result_abram_portrait.png] |
| ch02_result_nimrod | PASS | PASS | lum 0.3234 void 0 nimrod:c(0.501,0.46) h0.272 in1 throne:c(0.5,0.523) h0.343 in1 [shots/ch02_result_nimrod.png] | lum 0.417 void 0.1553 nimrod:c(0.502,0.455) h0.101 in1 throne:c(0.5,0.478) h0.127 in1 [shots/ch02_result_nimrod_portrait.png] |
| ch02_result_terah | PASS | PASS | lum 0.3544 void 0 terah:c(0.496,0.494) h0.245 in1 [shots/ch02_result_terah.png] | lum 0.3824 void 0.1118 terah:c(0.497,0.466) h0.082 in1 [shots/ch02_result_terah_portrait.png] |
| ch03_intro | PASS | PASS | lum 0.3444 void 0 terah:c(0.498,0.522) h0.24 in1 idol_shelf:c(0.408,0.377) h0.27 in1 roof:absent 0 (2 captures) [shots/ch03_intro.png] | lum 0.3683 void 0 terah:c(0.497,0.454) h0.161 in1 idol_shelf:c(0.289,0.357) h0.182 in0.863 roof:absent 0 (2 captures) [shots/ch03_intro_portrait.png] |
| ch03_kit | PASS | PASS | lum 0.4166 void 0 player:c(0.5,0.399) h0.166 in1 target:c(0.466,0.29) h0.124 in1 [shots/ch03_kit.png] | lum 0.4824 void 0 player:c(0.499,0.404) h0.056 in1 target:c(0.459,0.368) h0.042 in1 [shots/ch03_kit_portrait.png] |
| ch03_kit_paint | PASS | PASS | lum 0.4292 void 0 player:c(0.5,0.357) h0.168 in1 target:c(0.466,0.249) h0.125 in1 [shots/ch03_kit_paint.png] | lum 0.4924 void 0 player:c(0.499,0.358) h0.053 in1 target:c(0.459,0.321) h0.042 in1 [shots/ch03_kit_paint_portrait.png] |
| ch03_result_twoshot | PASS | PASS | lum 0.3442 void 0 abram:c(0.466,0.443) h0.27 in1 terah:c(0.561,0.476) h0.295 in1 carved_idol:c(0.433,0.369) h0.171 in1 roof:absent 0 [shots/ch03_result_twoshot.png] | lum 0.3716 void 0 abram:c(0.431,0.406) h0.154 in1 terah:c(0.62,0.425) h0.168 in1 carved_idol:c(0.367,0.363) h0.097 in1 roof:absent 0 [shots/ch03_result_twoshot_portrait.png] |
| ch04_intro | PASS | PASS | lum 0.1924 void 0 abram:c(0.5,0.548) h0.174 in1 rooftop_rail:c(0.5,0.536) h0.255 in1 plaza:absent 0 palm:absent 0 [shots/ch04_intro.png] | lum 0.2852 void 0.0374 abram:c(0.5,0.485) h0.058 in1 rooftop_rail:c(0.5,0.481) h0.086 in1 plaza:absent 0 palm:absent 0 [shots/ch04_intro_portrait.png] |
| ch04_kit | PASS | FAIL | lum 0.2268 void 0.0165 player:c(0.5,0.397) h0.131 in1 target:c(0.443,0.155) h0.111 in1 (3 captures) [shots/ch04_kit.png] | **void** void 0.3698 > 0.35 · lum 0.2412 void 0.3698 player:c(0.5,0.37) h0.056 in1 target:c(0.636,0.292) h0.039 in1 (3 captures) [shots/ch04_kit_portrait__2.png] |
| ch04_result_sky | PASS | PASS | lum 0.3737 void 0 abram:c(0.5,0.734) h0.192 in0.85 light_pillar:c(0.5,0.573) h0.578 in1 [shots/ch04_result_sky.png] | lum 0.4227 void 0 abram:c(0.5,0.708) h0.148 in0.777 light_pillar:c(0.5,0.583) h0.447 in1 [shots/ch04_result_sky_portrait.png] |
| ch05_intro | PASS | PASS | lum 0.1268 void 0 big_idol:c(0.505,0.402) h0.376 in1 idol_ring:c(0.505,0.548) h0.109 in1 [shots/ch05_intro.png] | lum 0.1611 void 0 big_idol:c(0.512,0.366) h0.278 in1 idol_ring:c(0.512,0.474) h0.08 in1 [shots/ch05_intro_portrait.png] |
| ch05_kit | PASS | PASS | lum 0.1805 void 0 player:c(0.5,0.402) h0.177 in1 target:c(0.5,0.34) h0.129 in1 [shots/ch05_kit.png] | lum 0.1496 void 0 player:c(0.499,0.395) h0.059 in1 target:c(0.499,0.374) h0.043 in1 [shots/ch05_kit_portrait.png] |
| ch05_result_idol | PASS | PASS | lum 0.2968 void 0 big_idol:c(0.498,0.449) h0.41 in1 shards:c(0.498,0.742) h0.074 in1 roof:absent 0 [shots/ch05_result_idol.png] | lum 0.3481 void 0 big_idol:c(0.493,0.474) h0.454 in1 shards:c(0.493,0.8) h0.082 in0.893 roof:absent 0 [shots/ch05_result_idol_portrait.png] |
| ch06_intro | PASS | PASS | lum 0.374 void 0.1264 throne:c(0.5,0.263) h0.235 in0.799 nimrod:c(0.501,0.259) h0.182 in1 terah:c(0.428,0.521) h0.153 in1 [shots/ch06_intro.png] | lum 0.3181 void 0.0643 throne:c(0.5,0.252) h0.252 in0.822 nimrod:c(0.503,0.248) h0.196 in1 terah:c(0.232,0.529) h0.164 in1 [shots/ch06_intro_portrait.png] |
| ch06_kit | FAIL | FAIL | **subject** nimrod not passed to shotMark · lum 0.3472 void 0 player:c(0.5,0.293) h0.177 in1 [shots/ch06_kit.png] | **subject** nimrod not passed to shotMark · lum 0.4239 void 0.173 player:c(0.5,0.325) h0.059 in1 [shots/ch06_kit_portrait.png] |
| ch06_result_nimrod | PASS | PASS | lum 0.2786 void 0 nimrod:c(0.499,0.447) h0.33 in1 throne:c(0.5,0.556) h0.378 in1 [shots/ch06_result_nimrod.png] | lum 0.3981 void 0.1957 nimrod:c(0.498,0.452) h0.111 in1 throne:c(0.5,0.488) h0.127 in1 [shots/ch06_result_nimrod_portrait.png] |
| ch07_intro | PASS | PASS | lum 0.3308 void 0.1823 furnace:c(0.5,0.488) h0.65 in0.923 [shots/ch07_intro.png] | lum 0.3398 void 0.3269 furnace:c(0.5,0.462) h0.328 in1 [shots/ch07_intro_portrait.png] |
| ch07_kit | PASS | PASS | lum 0.3676 void 0 player:c(0.5,0.375) h0.162 in1 furnace:c(0.5,0.155) h0.237 in1 [shots/ch07_kit.png] | lum 0.3747 void 0.2346 player:c(0.5,0.356) h0.054 in1 furnace:c(0.5,0.282) h0.08 in1 [shots/ch07_kit_portrait.png] |
| ch07_result_haran | PASS | PASS | lum 0.2054 void 0 haran:c(0.503,0.478) h0.531 in1 [shots/ch07_result_haran.png] | lum 0.1955 void 0.0994 haran:c(0.504,0.43) h0.178 in1 [shots/ch07_result_haran_portrait.png] |
| ch07_result_terah | PASS | PASS | lum 0.1843 void 0 terah:c(0.349,0.489) h0.551 in1 [shots/ch07_result_terah.png] | lum 0.1712 void 0.0904 terah:c(0.322,0.435) h0.185 in1 [shots/ch07_result_terah_portrait.png] |
| ch07_result_thrown | PASS | PASS | lum 0.2858 void 0 abram:c(0.505,0.513) h0.444 in1 [shots/ch07_result_thrown.png] | lum 0.2465 void 0 abram:c(0.501,0.412) h0.149 in1 [shots/ch07_result_thrown_portrait.png] |
| ch08_intro_alley | PASS | PASS | lum 0.0991 void 0 terah:c(0.455,0.467) h0.238 in1 sarai:c(0.545,0.474) h0.24 in1 lot:c(0.505,0.533) h0.176 in1 [shots/ch08_intro_alley.png] | lum 0.1095 void 0 terah:c(0.395,0.417) h0.16 in1 sarai:c(0.605,0.422) h0.161 in1 lot:c(0.511,0.462) h0.118 in1 [shots/ch08_intro_alley_portrait.png] |
| ch08_intro_interlude | PASS | FAIL | lum 0.1244 void 0.1438 brazier:c(0.414,0.43) h0.157 in1 esau:c(0.585,0.606) h0.182 in1 [shots/ch08_intro_interlude.png] | **void** void 0.652 > 0.35 · lum 0.1211 void 0.652 brazier:c(0.402,0.445) h0.053 in1 esau:c(0.602,0.505) h0.061 in1 [shots/ch08_intro_interlude_portrait.png] |
| ch08_kit | PASS | PASS | lum 0.1171 void 0 player:c(0.5,0.388) h0.19 in1 patrol:c(0.844,0.922) h0.123 in1 [shots/ch08_kit.png] | lum 0.1225 void 0 player:c(0.502,0.371) h0.064 in1 patrol:c(0.903,0.551) h0.041 in1 [shots/ch08_kit_portrait.png] |
| ch08_result_gate | PASS | PASS | lum 0.1644 void 0.0677 procession:c(0.371,0.584) h0.318 in1 gate:c(0.484,0.436) h0.412 in1 [shots/ch08_result_gate.png] | lum 0.1465 void 0.0633 procession:c(0.347,0.496) h0.107 in1 gate:c(0.479,0.447) h0.138 in1 [shots/ch08_result_gate_portrait.png] |
| ch09_intro | PASS | PASS | lum 0.449 void 0 terah:c(0.431,0.507) h0.251 in1 terah_tent:c(0.42,0.587) h0.324 in1 (2 captures) [shots/ch09_intro.png] | lum 0.5045 void 0.1436 terah:c(0.341,0.443) h0.169 in1 terah_tent:c(0.314,0.497) h0.218 in0.902 (2 captures) [shots/ch09_intro_portrait.png] |
| ch09_kit | PASS | FAIL | lum 0.472 void 0.2281 player:c(0.526,0.359) h0.178 in1 grave_stone:c(0.629,0.242) h0.137 in1 [shots/ch09_kit.png] | **void** void 0.3952 > 0.35 · lum 0.4953 void 0.3952 player:c(0.53,0.36) h0.06 in1 grave_stone:c(0.65,0.32) h0.046 in1 [shots/ch09_kit_portrait.png] |
| ch09_result_grave | PASS | PASS | lum 0.2114 void 0.1271 grave_stone:c(0.586,0.501) h0.331 in1 cairn:c(0.443,0.488) h0.526 in1 [shots/ch09_result_grave.png] | lum 0.1934 void 0.0667 grave_stone:c(0.6,0.437) h0.111 in1 cairn:c(0.433,0.433) h0.177 in1 [shots/ch09_result_grave_portrait.png] |
| ch10_intro | PASS | PASS | lum 0.1969 void 0.0393 abraham:c(0.476,0.361) h0.371 in0.933 brazier:c(0.492,0.57) h0.159 in1 [shots/ch10_intro.png] | lum 0.2224 void 0.2326 abraham:c(0.447,0.316) h0.243 in1 brazier:c(0.482,0.453) h0.104 in1 [shots/ch10_intro_portrait.png] |
| ch10_kit | PASS | FAIL | lum 0.2279 void 0.0383 player:c(0.495,0.396) h0.178 in1 hearth:c(0.397,0.315) h0.148 in1 [shots/ch10_kit.png] | **void** void 0.5863 > 0.35 · lum 0.2338 void 0.5863 player:c(0.496,0.398) h0.06 in1 hearth:c(0.381,0.371) h0.05 in1 [shots/ch10_kit_portrait.png] |
| ch10_result_wide | NOT MARKED | NOT MARKED |  |  |
| ch11_intro | PASS | PASS | lum 0.1797 void 0 esau:c(0.309,0.7) h0.12 in1 nimrod_band:c(0.807,0.191) h0.201 in1 [shots/ch11_intro.png] | lum 0.1813 void 0.2798 esau:c(0.165,0.534) h0.054 in1 nimrod_band:c(0.935,0.307) h0.09 in1 [shots/ch11_intro_portrait.png] |
| ch11_kit | PASS | PASS | lum 0.2309 void 0 player:c(0.5,0.384) h0.189 in1 vision_cone:c(0.289,0.717) h0.526 in1 [shots/ch11_kit.png] | lum 0.2148 void 0.049 player:c(0.5,0.37) h0.064 in1 vision_cone:c(0.255,0.482) h0.177 in1 [shots/ch11_kit_portrait.png] |
| ch11_result_silhouette | PASS | PASS | lum 0.3264 void 0 nimrod:c(0.627,0.517) h0.337 in1 [shots/ch11_result_silhouette.png] | lum 0.2856 void 0.2875 nimrod:c(0.647,0.444) h0.113 in1 [shots/ch11_result_silhouette_portrait.png] |
| ch12_intro | PASS | PASS | lum 0.1497 void 0 cauldron:c(0.454,0.421) h0.21 in1 jacob:c(0.626,0.531) h0.223 in1 [shots/ch12_intro.png] | lum 0.1781 void 0.0553 cauldron:c(0.392,0.386) h0.141 in1 jacob:c(0.792,0.46) h0.15 in1 [shots/ch12_intro_portrait.png] |
| ch12_kit | PASS | PASS | lum 0.1836 void 0 player:c(0.5,0.439) h0.16 in1 cauldron:c(0.5,0.305) h0.168 in1 [shots/ch12_kit.png] | lum 0.1645 void 0.1478 player:c(0.5,0.392) h0.054 in1 cauldron:c(0.5,0.347) h0.056 in1 [shots/ch12_kit_portrait.png] |
| ch12_result_tent | PASS | PASS | lum 0.1135 void 0.1135 dark_tent:c(0.501,0.246) h0.293 in0.798 [shots/ch12_result_tent.png] | lum 0.1378 void 0.1349 dark_tent:c(0.5,0.278) h0.14 in0.899 [shots/ch12_result_tent_portrait.png] |

---

## 장별 캡처 색인

- 8장 막간 선택(esau_heart_1): HEART 인덱스 29, 고른 갈래 (기록 없음)
- 생성: 2026-11-30T13:03:18.578Z · 소요 780초

| 파일 | 장 | 종류 | 캡처 시점 자막 |
|---|---|---|---|
| ch00_intro.png | 0 | intro | (없음) |
| ch00_kit.png | 0 | kit | [kit:keep] 지피다 |
| ch00_portrait_intro.png | 0 | portrait intro | (없음) |
| ch00_portrait_kit.png | 0 | portrait kit | [kit:keep] 지피다 |
| ch00_portrait_result_01.png | 0 | portrait result | 장막은 답답해요. 할아버지, 갈대아 얘기 해 주세요! |
| ch00_result_01.png | 0 | result | 장막은 답답해요. 할아버지, 갈대아 얘기 해 주세요! |
| ch00_result_02.png | 0 | result | 셈 어른께 들은 이야기다. 노아가 취해 눕자, 함은 떠벌리고 셈과 야벳은 덮어 드렸지. |
| ch00_result_03.png | 0 | result | 셈의 하나님 여호와를 찬송하리로다. 가나안은 셈의 종이 되고, |
| ch00_result_04.png | 0 | result | 하나님이 야벳을 창대하게 하사 셈의 장막에 거하게 하시고, |
| ch00_result_05.png | 0 | result | 가나안은 저주를 받아 그 형제들의 종들의 종이 되기를 원하노라. |
| ch00_result_06.png | 0 | result | 아버지가 잘못했는데, 왜 아들이 저주를 받아요? |
| ch00_result_07.png | 0 | result | 나면서 종이고 나면서 주인이라니. 하늘의 뜻? 제비뽑기다. |
| ch00_result_08.png | 0 | result | 구스의 아들, 니므롯이다. 이 이름을 기억해 두거라. |
| shots/ch00_intro_portrait.png | 0 | portrait shot ch00_intro | (없음) |
| shots/ch00_intro.png | 0 | shot ch00_intro | (없음) |
| shots/ch00_kit_portrait.png | 0 | portrait shot ch00_kit | (없음) |
| shots/ch00_kit.png | 0 | shot ch00_kit | (없음) |
| shots/ch00_result_shadow_portrait.png | 0 | portrait shot ch00_result_shadow | (없음) |
| shots/ch00_result_shadow.png | 0 | shot ch00_result_shadow | (없음) |
| shots/ch01_intro_portrait.png | 0 | portrait shot ch01_intro | (없음) |
| shots/ch01_intro.png | 0 | shot ch01_intro | (없음) |
| ch01_intro.png | 1 | intro | (없음) |
| ch01_kit.png | 1 | kit | 벽돌을 굽자. 꼭대기가 하늘에 닿는 탑을 쌓자. |
| ch01_portrait_intro.png | 1 | portrait intro | (없음) |
| ch01_portrait_kit.png | 1 | portrait kit | 벽돌을 굽자. 꼭대기가 하늘에 닿는 탑을 쌓자. |
| ch01_portrait_result_01.png | 1 | portrait result | 벽돌을 굽자. 꼭대기가 하늘에 닿는 탑을 쌓자. |
| ch01_result_01.png | 1 | result | 벽돌을 굽자. 꼭대기가 하늘에 닿는 탑을 쌓자. |
| ch01_result_02.png | 1 | result | 홍수가 다시 와도 닿지 못하게. 하늘에 복수하리라. |
| ch01_result_03.png | 1 | result | …뭐라고? 자네 말을 하나도 모르겠네! |
| ch01_result_04.png | 1 | result | 자, 우리가 내려가서 그들의 언어를 혼잡하게 하여 서로 알아듣지 못하게 하자. |
| ch01_result_05.png | 1 | result | 보이지 않는 신이 나를 욕보이는가. 그렇다면 내가 보이는 신이 되겠다. |
| ch01_result_06.png | 1 | result | 그 니므롯이… 우르의 왕이 된 거예요? |
| ch01_result_07.png | 1 | result | 그래. 그 우르에서, 내가 태어났다. |
| shots/ch01_intro__2.png | 1 | shot ch01_intro | (없음) |
| shots/ch01_intro_portrait__2.png | 1 | portrait shot ch01_intro | (없음) |
| shots/ch01_kit_portrait.png | 1 | portrait shot ch01_kit | (없음) |
| shots/ch01_kit.png | 1 | shot ch01_kit | (없음) |
| shots/ch01_result_tower_portrait.png | 1 | portrait shot ch01_result_tower | (없음) |
| shots/ch01_result_tower.png | 1 | shot ch01_result_tower | (없음) |
| ch02_intro.png | 2 | intro | (없음) |
| ch02_kit.png | 2 | kit | [kit:stealth] 받들다 |
| ch02_portrait_intro.png | 2 | portrait intro | (없음) |
| ch02_portrait_kit.png | 2 | portrait kit | [kit:stealth] 받들다 |
| ch02_portrait_result_01.png | 2 | portrait result | 데라, 네가 빚어라. 집집마다 내 형상을 세워, 눈뜨면 내 얼굴부터 보게. |
| ch02_result_01.png | 2 | result | 데라, 네가 빚어라. 집집마다 내 형상을 세워, 눈뜨면 내 얼굴부터 보게. |
| ch02_result_02.png | 2 | result | …분부만 내리소서. |
| shots/ch02_intro_portrait.png | 2 | portrait shot ch02_intro | (없음) |
| shots/ch02_intro.png | 2 | shot ch02_intro | (없음) |
| shots/ch02_kit_portrait.png | 2 | portrait shot ch02_kit | (없음) |
| shots/ch02_kit.png | 2 | shot ch02_kit | (없음) |
| shots/ch02_result_abram_portrait.png | 2 | portrait shot ch02_result_abram | (없음) |
| shots/ch02_result_abram.png | 2 | shot ch02_result_abram | (없음) |
| shots/ch02_result_nimrod_portrait.png | 2 | portrait shot ch02_result_nimrod | (없음) |
| shots/ch02_result_nimrod.png | 2 | shot ch02_result_nimrod | (없음) |
| shots/ch02_result_terah_portrait.png | 2 | portrait shot ch02_result_terah | (없음) |
| shots/ch02_result_terah.png | 2 | shot ch02_result_terah | (없음) |
| shots/ch03_intro_portrait.png | 2 | portrait shot ch03_intro | (없음) |
| shots/ch03_intro.png | 2 | shot ch03_intro | (없음) |
| ch03_intro.png | 3 | intro | (없음) |
| ch03_kit.png | 3 | kit | [kit:timing] 깎다 |
| ch03_portrait_intro.png | 3 | portrait intro | (없음) |
| ch03_portrait_kit.png | 3 | portrait kit | [kit:timing] 깎다 |
| ch03_portrait_result_01.png | 3 | portrait result | 아버지. 어제 진흙이던 것이 오늘 신이 됩니까. |
| ch03_result_01.png | 3 | result | 아버지. 어제 진흙이던 것이 오늘 신이 됩니까. |
| ch03_result_02.png | 3 | result | 그 입 다물어라. 여기선 그 말이 곧 반역이다. |
| shots/ch03_intro__2.png | 3 | shot ch03_intro | (없음) |
| shots/ch03_intro_portrait__2.png | 3 | portrait shot ch03_intro | (없음) |
| shots/ch03_kit_paint_portrait.png | 3 | portrait shot ch03_kit_paint | (없음) |
| shots/ch03_kit_paint.png | 3 | shot ch03_kit_paint | (없음) |
| shots/ch03_kit_portrait.png | 3 | portrait shot ch03_kit | (없음) |
| shots/ch03_kit.png | 3 | shot ch03_kit | (없음) |
| shots/ch03_result_twoshot_portrait.png | 3 | portrait shot ch03_result_twoshot | (없음) |
| shots/ch03_result_twoshot.png | 3 | shot ch03_result_twoshot | (없음) |
| ch04_intro.png | 4 | intro | (없음) |
| ch04_kit.png | 4 | kit | 저 해가 온 땅을 데운다. 저것이 신인가. |
| ch04_portrait_intro.png | 4 | portrait intro | (없음) |
| ch04_portrait_kit.png | 4 | portrait kit | 저 해가 온 땅을 데운다. 저것이 신인가. |
| ch04_portrait_result_01.png | 4 | portrait result | 지는 것은 신이 아니다. 저것들을 띄우고 거두는 분이 따로 계시다. |
| ch04_result_01.png | 4 | result | 지는 것은 신이 아니다. 저것들을 띄우고 거두는 분이 따로 계시다. |
| ch04_result_02.png | 4 | result | 영광의 하나님이 메소보다미아에 있는 아브람에게 나타나셨다. |
| ch04_result_03.png | 4 | result | 네 고향과 친척을 떠나 내가 네게 보일 땅으로 가라. |
| shots/ch04_intro_portrait.png | 4 | portrait shot ch04_intro | (없음) |
| shots/ch04_intro.png | 4 | shot ch04_intro | (없음) |
| shots/ch04_kit__2.png | 4 | shot ch04_kit | (없음) |
| shots/ch04_kit__3.png | 4 | shot ch04_kit | (없음) |
| shots/ch04_kit_portrait__2.png | 4 | portrait shot ch04_kit | (없음) |
| shots/ch04_kit_portrait__3.png | 4 | portrait shot ch04_kit | (없음) |
| shots/ch04_kit_portrait.png | 4 | portrait shot ch04_kit | (없음) |
| shots/ch04_kit.png | 4 | shot ch04_kit | (없음) |
| shots/ch04_result_sky_portrait.png | 4 | portrait shot ch04_result_sky | (없음) |
| shots/ch04_result_sky.png | 4 | shot ch04_result_sky | (없음) |
| ch05_intro.png | 5 | intro | (없음) |
| ch05_kit.png | 5 | kit | 저녁에 한 여인이 신들께 바칠 밀가루를 두고 갔다. |
| ch05_portrait_intro.png | 5 | portrait intro | (없음) |
| ch05_portrait_kit.png | 5 | portrait kit | 저녁에 한 여인이 신들께 바칠 밀가루를 두고 갔다. |
| ch05_portrait_result_01.png | 5 | portrait result | 내가 믿건 안 믿건, 이건 국법이다! |
| ch05_result_01.png | 5 | result | 내가 믿건 안 믿건, 이건 국법이다! |
| shots/ch05_intro_portrait.png | 5 | portrait shot ch05_intro | (없음) |
| shots/ch05_intro.png | 5 | shot ch05_intro | (없음) |
| shots/ch05_kit_portrait.png | 5 | portrait shot ch05_kit | (없음) |
| shots/ch05_kit.png | 5 | shot ch05_kit | (없음) |
| shots/ch05_result_idol_portrait.png | 5 | portrait shot ch05_result_idol | (없음) |
| shots/ch05_result_idol.png | 5 | shot ch05_result_idol | (없음) |
| ch06_intro.png | 6 | intro | (없음) |
| ch06_kit.png | 6 | kit | 틀렸다, 공방집 아들아. |
| ch06_portrait_intro.png | 6 | portrait intro | (없음) |
| ch06_portrait_kit.png | 6 | portrait kit | 틀렸다, 공방집 아들아. |
| ch06_portrait_result_01.png | 6 | portrait result | 데라. 네 아들이 부순 건 흙이 아니다. 나다. |
| ch06_result_01.png | 6 | result | 데라. 네 아들이 부순 건 흙이 아니다. 나다. |
| ch06_result_02.png | 6 | result | 나는 불에 절한다. 끌고 가라, 풀무불이다! |
| shots/ch06_intro_portrait.png | 6 | portrait shot ch06_intro | (없음) |
| shots/ch06_intro.png | 6 | shot ch06_intro | (없음) |
| shots/ch06_kit_portrait.png | 6 | portrait shot ch06_kit | (없음) |
| shots/ch06_kit.png | 6 | shot ch06_kit | (없음) |
| shots/ch06_result_nimrod_portrait.png | 6 | portrait shot ch06_result_nimrod | (없음) |
| shots/ch06_result_nimrod.png | 6 | shot ch06_result_nimrod | (없음) |
| shots/ch07_intro_portrait.png | 6 | portrait shot ch07_intro | (없음) |
| shots/ch07_intro.png | 6 | shot ch07_intro | (없음) |
| ch07_intro.png | 7 | intro | [kit:hold] 걷다 |
| ch07_kit.png | 7 | kit | [kit:hold] 걷다 |
| ch07_portrait_intro.png | 7 | portrait intro | [kit:hold] 걷다 |
| ch07_portrait_kit.png | 7 | portrait kit | [kit:hold] 걷다 |
| ch07_portrait_result_01.png | 7 | portrait result | 아브람이 불 속에 던져졌다. 불길이 던진 자들까지 삼켰다. |
| ch07_result_01.png | 7 | result | 아브람이 불 속에 던져졌다. 불길이 던진 자들까지 삼켰다. |
| ch07_result_02.png | 7 | result | 아브람이 걸어 나왔다. 손목을 묶은 줄만 타서 끊어져 있었다. |
| ch07_result_03.png | 7 | result | 우연이다! 우연이야! |
| ch07_result_04.png | 7 | result | 데라, 네 아들이 하나 더 있지. 그놈도 같은 신을 믿나 보자. |
| ch07_result_05.png | 7 | result | 폐하, 하란은 상관없습니다— |
| ch07_result_06.png | 7 | result | 너는 누구 편이냐. |
| ch07_result_07.png | 7 | result | …아브람의, 신을, 믿습니다. |
| ch07_result_08.png | 7 | result | 하란은 불 속에 던져졌고, 아버지 데라보다 먼저 우르에서 죽었다. |
| ch07_result_09.png | 7 | result | 하…. 하란…. 하란아…. |
| shots/ch07_intro_portrait.png | 7 | portrait shot ch07_intro | (없음) |
| shots/ch07_intro.png | 7 | shot ch07_intro | (없음) |
| shots/ch07_kit_portrait.png | 7 | portrait shot ch07_kit | (없음) |
| shots/ch07_kit.png | 7 | shot ch07_kit | (없음) |
| shots/ch07_result_haran_portrait.png | 7 | portrait shot ch07_result_haran | (없음) |
| shots/ch07_result_haran.png | 7 | shot ch07_result_haran | (없음) |
| shots/ch07_result_terah_portrait.png | 7 | portrait shot ch07_result_terah | (없음) |
| shots/ch07_result_terah.png | 7 | shot ch07_result_terah | (없음) |
| shots/ch07_result_thrown_portrait.png | 7 | portrait shot ch07_result_thrown | (없음) |
| shots/ch07_result_thrown.png | 7 | shot ch07_result_thrown | (없음) |
| ch08_intro.png | 8 | intro | (없음) |
| ch08_kit.png | 8 | kit | 누구냐! …바람 소리였나. |
| ch08_portrait_intro.png | 8 | portrait intro | (없음) |
| ch08_portrait_kit.png | 8 | portrait kit | 누구냐! …바람 소리였나. |
| ch08_portrait_result_01.png | 8 | portrait result | 함의 땅을 뜬다. 셈의 땅, 가나안으로 간다. |
| ch08_result_01.png | 8 | result | 함의 땅을 뜬다. 셈의 땅, 가나안으로 간다. |
| ch08_result_02.png | 8 | result | 데라가 아들 아브람과 손자 롯과 며느리 사래를 데리고 갈대아 우르를 떠났다. |
| ch08_result_03.png | 8 | result | 그는 도망친 것이 아니라, 등을 돌린 것이었다. |
| shots/ch08_intro_alley_portrait.png | 8 | portrait shot ch08_intro_alley | (없음) |
| shots/ch08_intro_alley.png | 8 | shot ch08_intro_alley | (없음) |
| shots/ch08_intro_interlude_portrait.png | 8 | portrait shot ch08_intro_interlude | (없음) |
| shots/ch08_intro_interlude.png | 8 | shot ch08_intro_interlude | (없음) |
| shots/ch08_kit_portrait.png | 8 | portrait shot ch08_kit | (없음) |
| shots/ch08_kit.png | 8 | shot ch08_kit | (없음) |
| shots/ch08_result_gate_portrait.png | 8 | portrait shot ch08_result_gate | (없음) |
| shots/ch08_result_gate.png | 8 | shot ch08_result_gate | (없음) |
| shots/ch09_intro_portrait.png | 8 | portrait shot ch09_intro | (없음) |
| shots/ch09_intro.png | 8 | shot ch09_intro | (없음) |
| ch09_intro.png | 9 | intro | (없음) |
| ch09_kit.png | 9 | kit | [kit:hold] 돌을 돌무지 위로 들어 올리자 |
| ch09_portrait_intro.png | 9 | portrait intro | (없음) |
| ch09_portrait_kit.png | 9 | portrait kit | [kit:hold] 돌을 돌무지 위로 들어 올리자 |
| ch09_portrait_result_01.png | 9 | portrait result | 아브람이 하란을 떠날 때에 칠십오 세였더라. |
| ch09_result_01.png | 9 | result | 아브람이 하란을 떠날 때에 칠십오 세였더라. |
| shots/ch09_intro__2.png | 9 | shot ch09_intro | (없음) |
| shots/ch09_intro_portrait__2.png | 9 | portrait shot ch09_intro | (없음) |
| shots/ch09_kit_portrait.png | 9 | portrait shot ch09_kit | (없음) |
| shots/ch09_kit.png | 9 | shot ch09_kit | (없음) |
| shots/ch09_result_grave_portrait.png | 9 | portrait shot ch09_result_grave | (없음) |
| shots/ch09_result_grave.png | 9 | shot ch09_result_grave | (없음) |
| ch10_intro.png | 10 | intro | (없음) |
| ch10_kit.png | 10 | kit | [kit:rhythm] 살리다 |
| ch10_portrait_intro.png | 10 | portrait intro | (없음) |
| ch10_portrait_kit.png | 10 | portrait kit | [kit:rhythm] 살리다 |
| shots/ch10_intro_portrait.png | 10 | portrait shot ch10_intro | (없음) |
| shots/ch10_intro.png | 10 | shot ch10_intro | (없음) |
| shots/ch10_kit_portrait.png | 10 | portrait shot ch10_kit | (없음) |
| shots/ch10_kit.png | 10 | shot ch10_kit | (없음) |
| ch11_intro.png | 11 | intro | [kit:stealth] 쫓다 |
| ch11_kit.png | 11 | kit | [kit:stealth] 쫓다 |
| ch11_portrait_intro.png | 11 | portrait intro | [kit:stealth] 쫓다 |
| ch11_portrait_kit.png | 11 | portrait kit | [kit:stealth] 쫓다 |
| ch11_portrait_result_01.png | 11 | portrait result | 해를 등진 두 그림자가 엉켰다. 하나만 일어섰다. 달려든 니므롯의 두 사람도 에서가 눕혔다. |
| ch11_result_01.png | 11 | result | 해를 등진 두 그림자가 엉켰다. 하나만 일어섰다. 달려든 니므롯의 두 사람도 에서가 눕혔다. |
| ch11_result_02.png | 11 | result | …사람을, 죽였다. |
| ch11_result_03.png | 11 | result | 그는 시신에서 가죽옷을 벗겨 들고 달렸다. 뒤에서 뿔나팔이 울렸다. |
| shots/ch11_intro_portrait.png | 11 | portrait shot ch11_intro | (없음) |
| shots/ch11_intro.png | 11 | shot ch11_intro | (없음) |
| shots/ch11_kit_portrait.png | 11 | portrait shot ch11_kit | (없음) |
| shots/ch11_kit.png | 11 | shot ch11_kit | (없음) |
| shots/ch11_result_silhouette_portrait.png | 11 | portrait shot ch11_result_silhouette | (없음) |
| shots/ch11_result_silhouette.png | 11 | shot ch11_result_silhouette | (없음) |
| ch12_intro.png | 12 | intro | [kit:hold] 버티다 |
| ch12_kit.png | 12 | kit | [kit:hold] 버티다 |
| ch12_portrait_intro.png | 12 | portrait intro | [kit:hold] 버티다 |
| ch12_portrait_kit.png | 12 | portrait kit | [kit:hold] 버티다 |
| ch12_portrait_result_01.png | 12 | portrait result | 에서가 장자의 명분을 가볍게 여겼더라. |
| ch12_result_01.png | 12 | result | 에서가 장자의 명분을 가볍게 여겼더라. |
| ch12_result_02.png | 12 | result | 형이 한 맹세, 나는 잊지 않겠소. |
| ch12_result_03.png | 12 | result | 형, 남은 죽은… 할아버지 장막에 가져갈 죽이오. |
| ch12_result_04.png | 12 | result | 그날 저녁 그 장막의 일은, 이 이야기의 끝에서 말하겠다. |
| shots/ch12_intro_portrait.png | 12 | portrait shot ch12_intro | (없음) |
| shots/ch12_intro.png | 12 | shot ch12_intro | (없음) |
| shots/ch12_kit_portrait.png | 12 | portrait shot ch12_kit | (없음) |
| shots/ch12_kit.png | 12 | shot ch12_kit | (없음) |
| shots/ch12_result_tent_portrait.png | 12 | portrait shot ch12_result_tent | (없음) |
| shots/ch12_result_tent.png | 12 | shot ch12_result_tent | (없음) |

### 도달하지 못한 단계

- 없음
