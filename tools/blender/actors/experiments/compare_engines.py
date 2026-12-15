"""두 시안(Sol / Neon) 렌더를 같은 각도끼리 나란히 붙인 비교판."""
import sys, os
from PIL import Image, ImageDraw, ImageFont

root = sys.argv[1]
out = sys.argv[2]
sol = os.path.join(root, "sol", "shots2")
neon = os.path.join(root, "neon", "shots")
rows = [
    ("esau_three_quarter", "esau_three_quarter"),
    ("esau_face", "esau_face"),
    ("esau_face_worry", "esau_face_worry"),
    ("esau_pose_kneel_Actor rig", "esau_pose_kneel_actor_rig"),
    ("abraham_old_three_quarter", "abraham_old_three_quarter"),
    ("abraham_old_face", "abraham_old_face"),
    ("abraham_old_face_worry", "abraham_old_face_worry"),
    ("abraham_old_pose_lie_Actor rig", "abraham_old_pose_lie_actor_rig"),
]
W, H = 450, 600
try:
    font = ImageFont.truetype("C:/Windows/Fonts/malgun.ttf", 26)
except OSError:
    font = ImageFont.load_default()
for part, sel in (("esau", rows[:4]), ("abraham", rows[4:])):
    sheet = Image.new("RGB", (W * len(sel), H * 2 + 40), (40, 40, 40))
    d = ImageDraw.Draw(sheet)
    for i, (a, b) in enumerate(sel):
        for j, (folder, name) in enumerate(((sol, a), (neon, b))):
            im = Image.open(os.path.join(folder, name + ".png")).convert("RGB").resize((W, H))
            sheet.paste(im, (i * W, 40 + j * H))
    d.text((8, 6), "위: Codex gpt-6.2-sol   /   아래: agy Gemini 4 Neon", fill=(255, 255, 255), font=font)
    sheet.save(os.path.join(out, f"compare_{part}.png"))
    print(os.path.join(out, f"compare_{part}.png"))
