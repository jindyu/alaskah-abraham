# 콘티 판 만들기 (단계 1-1): 구도 3장(가로) + 세로 썸네일 + 메모 + 팔레트
#   보통은 `npm run qa:storyboard` (촬영까지 한 번에). 이 파일만: python3 tools/qa/storyboard.py <저장소 경로>
#   Pillow 와 한글 글꼴이 필요하다 (macOS·Windows 기본 글꼴, 리눅스는 Noto Sans CJK). 다른 글꼴: 환경 변수 KO_FONT
import os
import sys
from PIL import Image, ImageDraw, ImageFont
root = sys.argv[1]
RAW = root + "/docs/reboot/shots/stage1/storyboard_raw/"
OUT = root + "/docs/reboot/shots/stage1/"
# (경로, 굵은 글꼴 index 또는 경로, 보통 글꼴 index 또는 경로)
FONTS = [
    ("/System/Library/Fonts/AppleSDGothicNeo.ttc", 6, 0),
    ("C:/Windows/Fonts/malgun.ttf", "C:/Windows/Fonts/malgunbd.ttf", "C:/Windows/Fonts/malgun.ttf"),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 1, 1),
    ("/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc", 1, 1),
]
if os.environ.get("KO_FONT"):
    FONTS.insert(0, (os.environ["KO_FONT"], os.environ["KO_FONT"], os.environ["KO_FONT"]))
def font(kind, size):
    for path, bold, regular in FONTS:
        if os.path.exists(path):
            v = bold if kind == "bold" else regular
            return ImageFont.truetype(v, size) if isinstance(v, str) else ImageFont.truetype(path, size, index=v)
    sys.exit("한글 글꼴을 찾지 못했다: 환경 변수 KO_FONT 에 .ttf/.otf 경로를 준다")
f_title = font("bold", 34)
f_head = font("bold", 24)
f_body = font("regular", 19)
f_small = font("regular", 16)

SHEETS = {
  "A": dict(
    title="장면 A — 브엘세바, 아브라함의 장막 (밤)",
    sub="무대 beersheba · 시간 night(임시) · 회색 상자 단계: 사람·장막은 자리표시",
    swatches=[("모래", "#cfb48b"), ("흙길", "#9d7b57"), ("풀", "#8a9157"), ("바위", "#857669"),
              ("달빛", "#9db2dd"), ("등불", "#ffae5a"), ("밤하늘", "#1d2540")],
    shots=[
      ("a1_tent_close", "a1", "A1 장막 안 가까이 · cam_tent_close · fov 50",
       ["앞쪽을 가로지르는 아브라함의 몸, 그 머리 곁에 무릎 꿇은 에서의 얼굴.",
        "빛: 오른쪽 등불 하나가 두 사람을 옆에서 — 나머지는 어둠에 묻는다.",
        "쓰임: 아브라함과 에서의 대화 (이야기의 틀)."]),
      ("a2_tent_mid", "a2", "A2 장막 안 중간 · cam_tent_mid · fov 55",
       ["서남쪽 구석에서: 등불 · 누운 아브라함 · 무릎 꿇은 에서가 대각선.",
        "빛: 등불이 중심, 장막 벽은 따뜻한 어둠. 오른쪽 뒤로 열린 앞자락.",
        "쓰임: 장면 들어올 때 · 지점 이동 (등불, 물병, 깔개 살펴보기)."]),
      ("a3_camp_wide", "a3", "A3 장막촌 멀리 · cam_camp_wide · fov 36",
       ["어두운 장막들 가운데 한 곳에서만 등불이 샌다. 길이 그 장막으로 모인다.",
        "빛: 달빛은 차갑고 약하게, 따뜻한 점은 하나뿐.",
        "쓰임: 장(章) 시작의 첫 그림 · 장면 전환."]),
    ],
    todo=["밤 색조·하늘은 임시 (1-2 렌더 양식에서 툰 단계·하늘·후처리)",
          "장막·사람은 상자 (1-4 소품, 1-5 인물)  ·  장막 안 벽이 너무 검다 → 등불 반사광 보강"],
  ),
  "B": dict(
    title="장면 B — 시날 평지, 무너진 탑의 기단 (해질녘)",
    sub="무대 babel_plain · 시간 dusk · 회색 상자 단계: 사람·종려·성은 자리표시",
    swatches=[("모래", "#c8b38c"), ("흙길", "#9a7856"), ("풀", "#7f8a4c"), ("벽돌", "#a07a58"),
              ("해", "#ffb070"), ("하늘", "#8f86b2"), ("안개", "#d8a184")],
    shots=[
      ("b1_base_wide", "b1", "B1 기단 멀리 · cam_base_wide · fov 40",
       ["벽돌 운반로가 무너진 계단식 기단으로 이끈다. 길 위의 작은 에서.",
        "빛: 등 뒤 낮은 해, 기단 정면은 그늘. 멀리 동쪽 성벽이 안개에 묻힌다.",
        "쓰임: 장면 시작 · 기단으로 걸어가는 이동."]),
      ("b2_base_mid", "b2", "B2 기단 발치 · cam_base_mid · fov 62",
       ["에서의 어깨 뒤 낮은 눈높이: 사람 하나 대 하늘을 가린 벽.",
        "빛: 벽 전체가 그늘 한 덩어리, 위쪽 모서리만 노을.",
        "쓰임: 벽돌 조사 (gate_babel_bricks) · 기억이 열리는 자리."]),
      ("b3_river_far", "b3", "B3 강가 멀리 · cam_river_far · fov 30",
       ["강 → 풀밭 띠 → 들판 → 기단, 겹이 쌓이는 원경. 종려가 오른쪽을 닫는다.",
        "빛: 역광에 가까운 노을, 안개로 깊이를 낸다.",
        "쓰임: 장면 끝 · 떠나는 그림."]),
    ],
    todo=["하늘 단색·물은 평판 (1-2 하늘, 1-3 물)  ·  종려는 우산 모양 상자 (1-4 소품)",
          "기단 벽이 밋밋하다 → 벽돌 무늬 타일(1-3)·무너진 단 모양 보강"],
  ),
}

SHOT_W, SHOT_H = 960, 540
P_W, P_H = 200, 433
PAD = 36
TEXT_W = 560
def hexrgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

for key, sh in SHEETS.items():
    W = PAD + SHOT_W + 20 + P_W + 30 + TEXT_W + PAD
    head_h = 150
    row_h = SHOT_H + 30
    foot_h = 110
    H = head_h + row_h * 3 + foot_h
    im = Image.new("RGB", (W, H), "#f3efe8")
    d = ImageDraw.Draw(im)
    d.text((PAD, 30), sh["title"], font=f_title, fill="#2b2520")
    d.text((PAD, 80), sh["sub"], font=f_body, fill="#6b6158")
    # 팔레트
    x = W - PAD - len(sh["swatches"]) * 92
    for name, hx in sh["swatches"]:
        d.rectangle((x, 34, x + 80, 74), fill=hexrgb(hx), outline="#2b2520")
        d.text((x, 80), name, font=f_small, fill="#2b2520")
        d.text((x, 100), hx, font=f_small, fill="#6b6158")
        x += 92
    y = head_h
    for raw, por, head, notes in sh["shots"]:
        im.paste(Image.open(RAW + raw + ".png").convert("RGB").resize((SHOT_W, SHOT_H)), (PAD, y))
        px = PAD + SHOT_W + 20
        im.paste(Image.open(RAW + "portrait/" + por + ".png").convert("RGB").resize((P_W, P_H)), (px, y))
        d.text((px, y + P_H + 6), "세로 화면", font=f_small, fill="#6b6158")
        tx = px + P_W + 30
        d.text((tx, y + 4), head, font=f_head, fill="#2b2520")
        ty = y + 50
        for line in notes:
            # 줄바꿈
            words, cur = line.split(" "), ""
            for w in words:
                t = (cur + " " + w).strip()
                if d.textlength(t, font=f_body) > TEXT_W:
                    d.text((tx, ty), cur, font=f_body, fill="#3b342e"); ty += 28; cur = w
                else:
                    cur = t
            d.text((tx, ty), cur, font=f_body, fill="#3b342e"); ty += 40
        y += row_h
    d.text((PAD, y + 6), "다음 작업에서 고칠 것", font=f_head, fill="#2b2520")
    for k, t in enumerate(sh["todo"]):
        d.text((PAD, y + 42 + k * 28), "· " + t, font=f_body, fill="#3b342e")
    out = OUT + f"storyboard_{key}.png"
    im.save(out)
    print(out, im.size)
