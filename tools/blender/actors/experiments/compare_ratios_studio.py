"""단독 렌더 비율 비교판: 행 = 비율, 열 = 에서 전신/얼굴/근심, 아브라함 전신/얼굴/누움."""
import sys, os
from PIL import Image, ImageDraw, ImageFont

root = sys.argv[1]  # scratchpad/actors/sol
out = sys.argv[2]
sets = [("r55", "1 : 5.5"), ("r40", "1 : 4"), ("r25", "1 : 2.5")]
cols = [("esau_three_quarter", "에서"), ("esau_portrait", "얼굴"), ("esau_portrait_worry", "근심"),
        ("abraham_old_three_quarter", "아브라함"), ("abraham_old_portrait", "얼굴"), ("abraham_old_pose_lie_Actor rig", "누움")]
W, H, LW, TH = 300, 400, 120, 40
try:
    font = ImageFont.truetype("C:/Windows/Fonts/malgun.ttf", 22)
except OSError:
    font = ImageFont.load_default()
sheet = Image.new("RGB", (LW + W * len(cols), TH + H * len(sets)), (30, 30, 30))
d = ImageDraw.Draw(sheet)
for j, (_, label) in enumerate(cols):
    d.text((LW + j * W + 10, 6), label, fill=(255, 255, 255), font=font)
for i, (s, label) in enumerate(sets):
    d.text((10, TH + i * H + H // 2 - 12), label, fill=(255, 255, 255), font=font)
    for j, (c, _) in enumerate(cols):
        im = Image.open(os.path.join(root, "shots_" + s, c + ".png")).convert("RGB").resize((W, H))
        sheet.paste(im, (LW + j * W, TH + i * H))
p = os.path.join(out, "compare_ratios_studio.png")
sheet.save(p)
print(p)
