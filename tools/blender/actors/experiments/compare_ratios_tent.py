"""장막 장면 비율 비교판: 행 = 비율(r55/r40/r25), 열 = tent_close 평온 / tent_close 근심 / tent_mid 평온."""
import sys, os
from PIL import Image, ImageDraw, ImageFont

base = sys.argv[1]  # docs/reboot/shots/stage1/actors_scene
out = sys.argv[2]
sets = [("r55", "1 : 5.5 (지금)"), ("r40", "1 : 4"), ("r25", "1 : 2.5 (SD)")]
cols = [("tent_close_calm", "클로즈업 · 평온"), ("tent_close_worry", "클로즈업 · 근심"), ("tent_mid_calm", "중간 구도")]
W, H, LW, TH = 640, 360, 170, 40
try:
    font = ImageFont.truetype("C:/Windows/Fonts/malgun.ttf", 24)
except OSError:
    font = ImageFont.load_default()
sheet = Image.new("RGB", (LW + W * len(cols), TH + H * len(sets)), (30, 30, 30))
d = ImageDraw.Draw(sheet)
for j, (_, label) in enumerate(cols):
    d.text((LW + j * W + 10, 6), label, fill=(255, 255, 255), font=font)
for i, (s, label) in enumerate(sets):
    d.text((10, TH + i * H + H // 2 - 14), label, fill=(255, 255, 255), font=font)
    for j, (c, _) in enumerate(cols):
        im = Image.open(os.path.join(base, s, c + ".png")).convert("RGB").resize((W, H))
        sheet.paste(im, (LW + j * W, TH + i * H))
p = os.path.join(out, "compare_ratios_tent.png")
sheet.save(p)
print(p)
