# 단계 1-5 인물 시험 기록 (2026-12-15)

> 단계 1 아트 테스트의 1-5(인물 두 명: 에서 `esau`, 노년 아브라함 `abraham_old`)를 어떻게 시험했고 무엇을 알았는지. 단계 1 보고서(`stage1.md`)를 쓸 때 이 기록을 옮긴다.
> 이미지는 로컬 전용(R18) — 아래 "다시 만드는 법"으로 다시 찍는다.

## 결론 (먼저)

1. **스크립트 모델링(AI 두 모델)도, 파라미터 생성(MPFB)도 "마음에 드는 인물"에는 못 미쳤다** (사용자 평가: "생긴 게 별로 마음에 안 든다"). 기술 경로(뼈대·포즈·표정·내보내기·게임 로드)는 셋 다 동작했다.
2. → **O1(인물을 직접 만들지 외주로 할지)의 근거**: 주요 인물의 생김새는 사람 손(아티스트: 조각·옷·머리 디자인)이 필요하다. 05 문서 §2의 권장(주요 인물은 ③ 직접 모델링/외주)과 같다.
3. 생김새는 나중에 `public/actors/*.glb`만 갈아 끼우면 바뀐다(게임 코드 수정 없음). **비율(등신)은 구도·소품 크기·애니메이션을 묶으므로 먼저 정해야 한다** — 권장 1:4, **아직 미정**(사용자 결정 대기).
4. 사용자가 원하는 결: "좀 더 캐주얼하게", "심즈 정도". 심즈 성인 비율은 약 1:6.5~7(실제 사람보다 머리가 조금 큼) — 원하는 것은 비율보다 호감 가는 얼굴·옷의 결로 보인다.

## 진행 방식

- **지휘**: Claude(Claude Code)가 지시서·검수·비교·보고. conductor 플러그인으로 연주자 호출.
- **연주자**: Codex `gpt-6.2-sol`(역할 `codex-impl`, 쓰기 허용, 작업 폴더 한정) · agy `Gemini 4 Neon (High)`(역할 `agy-research`, 셸 불가 → 스크립트만 작성, 실행·렌더는 지휘자).
- **공정 비교**: 같은 지시서([brief_r1.md](stage1_actors/brief_r1.md)), 같은 렌더 틀(`tools/blender/actors/experiments/render_actor.py` — Workbench, 정면·측면·3/4·얼굴·근심 얼굴·포즈별), 같은 장막 장면 촬영(`tools/qa/actor_compare.mjs`).
- **게임 쪽**: 인물 로더 `src/world/actors/actorLoader.ts`(툰 재질 변환, 포즈 클립 접두사 찾기, 숨쉬기 additive, `setExpression`), 배치 `placement.ts`(`act_<id>` 마커), 뷰어 `&actors=<set>&pose_esau=&pose_abraham=&expr=worry`.

## 회차별

### 1차 — 두 엔진 비교 (외부 소재 없이 스크립트만)
지시: [brief_r1.md](stage1_actors/brief_r1.md), [Sol 호출](stage1_actors/prompt_sol_r1.md), [Neon 호출](stage1_actors/prompt_neon_r1.md). 계획 D1-4(CC0 인물 바탕 + 손질)와 달리 1차는 엔진 실력을 같은 조건에서 보려고 외부 소재 없이 했다.

| | Codex gpt-6.2-sol | agy Gemini 4 Neon |
|---|---|---|
| 방식 | 스스로 Blender 실행·렌더 보며 3회 수정 (935초) | 스크립트 2,386줄 작성(531초), 지휘자 실행 — 첫 실행에 오류 없음 |
| 삼각형 (에서/아브라함) | 5,888 / 5,862 | 4,598 / 4,660 |
| 얼굴 | 둥글고 부드러움, 홍채·눈빛, 에서가 15세로 보임 | 각진 면, 눈이 검은 다이아몬드, 에서가 20대로 보임 |
| 근심 표정 | 입 모양까지 바뀜 | 눈썹 위주, 구별은 됨 |
| 포즈 | `lie`·`kneel` 정상 | **`lie` 실패**(손이 허공, 소매 조각 분리) |

→ Sol을 바탕으로 결정. 스크립트: `tools/blender/actors/experiments/sol_make_actors.py`(2차 반영본), `neon_make_actors.py`.

### 2차 — 세 비율 + 캐주얼 (Sol)
지시: [prompt_sol_r2.md](stage1_actors/prompt_sol_r2.md). `--ratio 5.5 | 4 | 2.5`, 체형 전체를 비율에 맞춤, 캐주얼하게(둥근 형태·큰 눈·밝은 색), 1차 약점 수정(털옷이 피부와 같은 색, 가시 같은 털옷 단, 콧구멍, 어두운 아브라함 피부).

| 비율 | 키 (에서/아브라함) | 삼각형 | 인상 |
|---|---|---|---|
| 1:5.5 | 1.62 / 1.69 m | 5,804 / 5,798 | 단정, 넓은 구도에서 얼굴이 작음 |
| 1:4 | 1.39 / 1.45 m | 같음 | 균형, 소년·노인으로 읽힘 — **권장** |
| 1:2.5 | 1.15 / 1.21 m | 같음 | 귀엽지만 에서가 어린아이, 누운 아브라함이 인형 같음 |

장막 장면에서 보니 **클로즈업 구도가 키 1.75m 자리표시에 맞춰져 있어** 비율이 낮을수록 인물이 화면 아래로 내려가고 아브라함 얼굴이 잘리거나 어둠에 묻힌다 → 비율을 정하면 구도·등불을 다시 잡아야 한다.

### 3차 — MPFB (MakeHuman for Blender) 시험
사용자 질문 "심즈 정도로 만들 수 있나"에 대한 시험. 스크립트: `tools/blender/actors/experiments/mpfb_make_actors.py`.

- **설치**: Blender 4.0.2는 최신 MPFB(2.0.8+, 확장 플랫폼 형식, Blender 4.2 이상)를 못 쓴다 → 레거시 애드온 `mpfb-2.0-b1.zip`(내부 2.0.5)을 `<blender>\4.0\scripts\addons\mpfb`에 설치. 에셋 팩은 `%APPDATA%\Blender Foundation\Blender\4.0\mpfb\data`.
- **라이선스**: MPFB 코드 GPL-3.0-or-later(도구만). 에셋은 `files.makehumancommunity.org`의 `makehuman_system_assets_cc0`, `bodyparts05_cc0`, `suits02_cc0`, `hair01_cc0`(로그인 불필요). 쓴 것은 헤더로 CC0 확인한 것만: 몸 프록시 `male1591`, 눈 `low-poly`+`brownlight`, 눈썹 `eyebrow001/004`, 속눈썹 `eyelashes01`, 머리 `short04`/`short02`, 피부 `young_caucasian_male`/`old_caucasian_male`. **제외**: 헤더가 AGPL3인 수염 2종, .obj 헤더에 AGPL3 문구가 있는 바이킹 수염·튜닉·머리(팩 json은 CC0지만 확정 못 함). 수염·튜닉·로브는 직접 모델링. 출시 전 법무 확인 필요("생성물은 CC0"라는 MPFB 명시 문구는 못 찾음).
- **된 것**: `HumanService.deserialize_from_dict`로 나이·체형·프록시·game_engine 리그(53본)·눈·눈썹·머리·재질 한 번에. 포즈 액션 4종, `worry` 셰이프 키(얼굴 뼈가 없어 정점 변위로 직접), glb 내보내기, 게임 로드(피부·머리 알파 유지, 로더 수정 없음).
- **우회**: 한 Blender 프로세스에서 두 인물 생성 시 애드온 재등록 오류 → 인물마다 따로 실행. glTF가 불투명 텍스처를 PNG로 넣어 JPEG로 바꿔 끼움(약 4배 감소).
- **수치**: 에서 5,474 / 아브라함 8,064 삼각형, 재질 6/7, 파일 1.0/1.1MB. 장막 장면 전체 207콜(Sol 시안 655콜 대비 — 인물 메시 수가 적어서).
- **평가**: 사실적 피부의 평범한 얼굴 + 저폴리 마네킹 몸. 옷이 자루 같고 수염이 흰 판. 심즈의 호감은 아티스트의 조각·디자인에서 나오며 MPFB는 "사실적인 사람 바탕"까지만 준다. 쓰임새: 외주에 넘길 체형·비율·뼈대 바탕.

## 남은 문제 (기술)

- **인물 드로우콜**: Sol 시안은 부품이 많아 장막 장면이 647~656콜(예산 120). 인물마다 메시를 하나로 합치고 색을 정점에 구우면 인물당 1~2콜. 해 그림자 + 등불 6면 그림자가 부품 수를 몇 배로 늘린다.
- **장막 구도·조명**: 아브라함 얼굴이 등불 반대쪽 어둠에 있다. 비율이 정해지면 `cam_tent_close`와 등불 위치를 다시 잡는다.
- **자리표시 상자**: 무대 소품에 `abraham`·`esau`(+`_head`) 상자가 남아 있어 로더가 `&actors`일 때 빼고 있다(`PLACEHOLDER_NODES`). 무대 스크립트에서 지우면 우회가 필요 없다. `act_*` 마커에 방향(회전)도 직접 주는 것이 좋다(지금은 우연히 맞음).
- 합격 기준 4(대화 구도에서 얼굴 ≥ 화면 높이 1/4): 1:5.5 자리표시 구도에서 14~18% — 구도를 당겨야 한다.

## 사용자 결정 대기

1. 머리 비율 (권장 1:4) — 05 문서 "1:5~1:6"을 바꾸는 다시 엶.
2. 인물 제작 경로 — 제안: 인물 컨셉 그림(참고 이미지 2~3장) → 외주 + MPFB 바탕. 그동안 자리표시 인물(1:4 Sol 또는 MPFB)로 1-6~1-8 진행.
3. 원숭이섬식 흐름(소지품 + 장 단위 허브 + 퍼즐 의존도)과 여정 구간의 텍스트 어드벤처식 처리(열린 결정 O9) — 결정 초안 R19를 쓸지.

## 다시 만드는 법

```
# Sol 인물 (비율별)
blender -b --factory-startup --python tools/blender/actors/experiments/sol_make_actors.py -- --out public/actors/_test/r40 --ratio 4
# Neon 인물
blender -b --factory-startup --python tools/blender/actors/experiments/neon_make_actors.py -- --out <폴더>
# MPFB 인물 (MPFB 2.0-b1 애드온과 CC0 에셋 팩 설치 필요, 인물마다 따로)
blender -b --factory-startup --python tools/blender/actors/experiments/mpfb_make_actors.py -- esau
blender -b --factory-startup --python tools/blender/actors/experiments/mpfb_make_actors.py -- abraham_old
# 단독 렌더
blender -b --factory-startup --python tools/blender/actors/experiments/render_actor.py -- <glb> <출력폴더>
# 장막 장면 촬영 (세트 = public/actors/_test/<세트>/)
npx vite build
node tools/qa/actor_compare.mjs r55 r40 r25 mpfb
# 비교판 (Pillow)
py -3 -I tools/blender/actors/experiments/compare_ratios_tent.py docs/reboot/shots/stage1/actors_scene docs/reboot/shots/stage1/actors_scene
```
