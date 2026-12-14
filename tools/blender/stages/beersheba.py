"""무대 beersheba — 1-1 마지막 계절 (브엘세바 장막촌). 단계 1 콘티(회색 상자) 판.

구도 (plans/stage1.md 1-1):
  cam_tent_close  장막 안 가까이 — 북동쪽 낮은 눈높이: 앞쪽을 가로지르는 아브라함의 몸, 그 머리 곁에 무릎 꿇은 에서의 얼굴, 오른쪽 등불
  cam_tent_mid    장막 안 서남쪽 구석 — 등불·아브라함·에서가 대각선으로, 오른쪽 열린 앞자락 너머 밤
  cam_camp_wide   장막촌 밖 넓게 — 가운데 아브라함의 장막, 구릉과 우물·양 우리
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import stagelib as L  # noqa: E402
from mathutils import Vector, noise  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else "art/stages/beersheba.blend"

SIZE, RES, GRID, SPLAT_GRID = 256.0, 257, 129, 513
WADI = [(-128, -72), (-60, -58), (-10, -78), (50, -70), (128, -88)]
TRACKS = [
    [(0, -4), (-14, -14), (-32, -22)],     # 우물로
    [(0, -4), (18, 8), (34, 22)],          # 양 우리로
    [(0, -4), (20, -40), (50, -70), (90, -128)],  # 남동쪽 길 (와디를 건넘)
]
CAMP_R = 34.0


def base_height(x, y):
    return (3.6 * noise.noise(Vector((x * 0.012, y * 0.012, 0.4)))
            + 1.1 * noise.noise(Vector((x * 0.035, y * 0.035, 2.1))))


C0 = None  # 장막촌 바닥 높이 (main 에서 정함)


def fields(x, y):
    h = base_height(x, y)
    r = math.hypot(x, y)
    flat = 1.0 - L.smooth((r - CAMP_R) / 30.0)
    h = h * (1 - flat) + C0 * flat
    edge = max(abs(x), abs(y)) / (SIZE / 2)
    h += 9.0 * L.smooth((edge - 0.62) / 0.38)  # 지평선 쪽 언덕
    dw = L.dist_to_polyline(x, y, WADI)
    wadi = 1.0 - L.smooth((dw - 4.0) / 9.0)
    h -= 2.6 * wadi
    dt = min(L.dist_to_polyline(x, y, t) for t in TRACKS)
    track = 1.0 - L.smooth((dt - 0.8) / 1.6)

    g = noise.noise(Vector((x * 0.05, y * 0.05, 5.5)))
    grass = L.smooth((g - 0.15) / 0.35) * 0.65 * (1.0 - flat * 0.85) * (1.0 - wadi)
    dirt = max(track, flat * 0.35 * L.smooth((CAMP_R - r) / 10.0), wadi * 0.5)
    rock = wadi * 0.45
    sand = max(0.0, 1.0 - grass - dirt - rock)
    veg = grass * 0.9 + wadi * 0.3
    return h, (sand, dirt, grass, rock), (1.0, veg, 0.0, 0.0)


def main():
    global C0
    L.reset()
    noise.seed_set(21)
    C0 = base_height(0, 0)
    terrain = L.Terrain(SIZE, RES, GRID, SPLAT_GRID, fields)
    terrain.build()
    H = terrain.height
    props = L.collection("PROPS")
    markers = L.collection("MARKERS")

    goat = L.material("tent_goat_hair", (0.17, 0.13, 0.11))
    goat2 = L.material("tent_goat_hair_worn", (0.25, 0.19, 0.15))
    rug = L.material("rug_red", (0.50, 0.19, 0.13))
    cloth = L.material("cloth_light", (0.78, 0.71, 0.58))
    wood = L.material("wood", (0.36, 0.25, 0.16))
    clay = L.material("clay", (0.66, 0.44, 0.29))
    stone = L.material("stone", (0.55, 0.50, 0.44))
    lamp = L.material("lamp_flame", (1.0, 0.62, 0.22), emit=1.0)
    esau_m = L.material("esau_robe", (0.58, 0.28, 0.16))
    abraham_m = L.material("abraham_robe", (0.86, 0.84, 0.78))
    skin = L.material("skin", (0.72, 0.52, 0.38))
    beard = L.material("white_hair", (0.88, 0.86, 0.82))

    c = C0
    # 아브라함의 장막: 앞(남쪽)을 걷어 올림
    L.tent("tent_abraham", 10.0, 5.0, 2.5, 1.4, (0, 0, c), goat, props, open_front=True, flap_mat=goat2)
    rnd = random.Random(5)
    for k, (x, y, rz, ln) in enumerate([(-24, 14, 12, 8), (20, 19, -8, 7), (-31, -4, 96, 7), (31, -2, 18, 8), (-8, 27, 4, 6)]):
        L.tent(f"tent_{k}", ln, 4.2, 2.1 + rnd.random() * 0.3, 1.2, (x, y, H(x, y)), goat if k % 2 else goat2, props, rot_z=rz)

    # 장막 안
    L.box("rug", 3.4, 2.4, 0.03, (-1.3, 0.35, c), rug, props)
    L.box("pillow", 0.5, 0.35, 0.16, (-2.75, 0.45, c + 0.03), cloth, props)
    L.figure("abraham", "lie", (-1.55, 0.45, c + 0.03), 90, abraham_m, props, head_mat=beard)
    L.figure("esau", "kneel", (-1.95, -0.4, c), 0, esau_m, props, head_mat=skin)
    L.cylinder("lamp_stand", 0.14, 0.32, (-2.7, 1.25, c), wood, props, segments=6)
    L.cylinder("lamp", 0.09, 0.1, (-2.7, 1.25, c + 0.32), lamp, props, segments=6, r_top=0.05)
    L.box("low_table", 0.9, 0.55, 0.32, (1.2, 1.9, c), wood, props)
    L.cylinder("water_jar", 0.22, 0.55, (2.8, 1.7, c), clay, props, segments=8, r_top=0.12)
    for k in range(3):
        L.cylinder(f"bedroll_{k}", 0.22, 1.4, (-4.3 + k * 0.5, 1.6, c + 0.22), cloth, props, segments=6).rotation_euler = (math.radians(90), 0, 0)

    # 우물·물통, 양 우리, 화덕
    L.cylinder("well", 1.3, 0.8, (-32, -22, H(-32, -22)), stone, props, segments=10)
    L.box("trough", 2.4, 0.6, 0.45, (-29, -24.5, H(-29, -24.5)), stone, props, rot_z=20)
    for k in range(14):
        if k in (3, 4):
            continue  # 우리 입구
        a = k / 14 * math.tau
        x, y = 34 + math.cos(a) * 8, 22 + math.sin(a) * 8
        L.box(f"pen_{k}", 3.7, 0.5, 0.8, (x, y, H(x, y)), stone, props, rot_z=math.degrees(a) + 90)
    for k in range(7):
        a = k / 7 * math.tau
        L.rock(f"fire_{k}", (2.5 + math.cos(a) * 0.7, -7 + math.sin(a) * 0.7, c), 0.25, stone, props, 40 + k)

    # 마커
    L.marker("spawn_player", (0, -8, c), markers)
    L.marker("act_abraham", (-1.55, 0.45, c), markers, label="아브라함")
    L.marker("act_esau", (-1.95, -0.4, c), markers, label="에서")
    L.marker("act_lamp", (-2.7, 1.25, c + 0.5), markers, label="등불", light="lamp")
    L.marker("cam_tent_close", (-0.6, 1.3, c + 0.85), markers, look_at=(-2.3, 0.1, c + 0.45), fov=50)
    L.marker("cam_tent_mid", (-4.4, -1.7, c + 1.35), markers, look_at=(-1.9, 0.4, c + 0.45), fov=55)
    L.marker("cam_camp_wide", (34, -40, c + 11), markers, look_at=(0, 1, c + 1.2), fov=36)

    L.stage_template(
        palette={"sand": "#cfb48b", "dirt": "#9d7b57", "grass": "#8a9157", "rock": "#857669"},
        jitter=0.3, seed=21, sun_dir=[0.4, -0.6, 0.5], time="night")
    L.save(OUT, "beersheba")


main()
