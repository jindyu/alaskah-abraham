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

import bmesh

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import stagelib as L  # noqa: E402
import stagelib_craft as C  # noqa: E402
from mathutils import Vector, noise  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else "art/stages/beersheba.blend"

SIZE, RES, GRID, SPLAT_GRID = 256.0, 257, 129, 513
WADI = [(-128, -72), (-60, -58), (-10, -78), (50, -70), (128, -88)]
TRACKS = [
    [(0, -4), (-9, -9), (-15, -13)],       # 우물로
    [(0, -4), (13, 1), (19, 6)],           # 양 우리로
    [(0, -4), (20, -40), (50, -70), (90, -128)],  # 남동쪽 길 (와디를 건넘)
]
CAMP_R = 34.0
HILLS = [(-70, 70, 30, 7.0), (30, 95, 36, 8.0), (-112, 22, 28, 6.0), (98, 62, 30, 6.5), (-40, 118, 22, 5.0)]  # 장막촌 뒤로 완만한 구릉


def base_height(x, y):
    return (3.6 * noise.noise(Vector((x * 0.012, y * 0.012, 0.4)))
            + 1.1 * noise.noise(Vector((x * 0.035, y * 0.035, 2.1))))


C0 = None  # 장막촌 바닥 높이 (main 에서 정함)


def fields(x, y):
    h = base_height(x, y)
    r = math.hypot(x, y)
    flat = 1.0 - L.smooth((r - CAMP_R) / 30.0)
    h = h * (1 - flat) + C0 * flat
    h += (1 - flat) * sum(ph * math.exp(-((x - hx) ** 2 + (y - hy) ** 2) / (2 * hs * hs)) for hx, hy, hs, ph in HILLS)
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
    veg = (grass * 0.9 + wadi * 0.3) * 0.7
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

    M = L.material
    # ---- 팔레트: 밤의 따뜻한 땅색 (염소털 갈색 · 점토 · 돌 · 마른 풀) ----
    palettes = [
        dict(a=M("goat_a1", (0.40, 0.29, 0.20)), b=M("goat_b1", (0.30, 0.22, 0.16))),
        dict(a=M("goat_a2", (0.46, 0.34, 0.23)), b=M("goat_b2", (0.35, 0.26, 0.18))),
        dict(a=M("goat_a3", (0.34, 0.25, 0.19)), b=M("goat_b3", (0.44, 0.33, 0.24))),
    ]
    goat_dark = M("goat_dark", (0.19, 0.14, 0.11))   # 줄무늬 사이의 어두운 띠 (세 장막이 함께 씀)
    lining = M("tent_lining", (0.62, 0.40, 0.24))
    rope = M("rope", (0.55, 0.45, 0.30))
    wood = M("wood", (0.38, 0.26, 0.16))
    wood_d = M("wood_dark", (0.26, 0.18, 0.12))
    wattle = M("wattle", (0.52, 0.39, 0.25))
    stones = [M("stone_a", (0.58, 0.52, 0.45)), M("stone_b", (0.50, 0.45, 0.40)), M("stone_c", (0.64, 0.57, 0.47))]
    clay = M("clay", (0.68, 0.45, 0.30))
    clay_d = M("clay_dark", (0.50, 0.32, 0.22))
    cloth = M("cloth_light", (0.78, 0.71, 0.58))
    flame = M("lamp_flame", (1.0, 0.62, 0.22), emit=1.0)
    char = wood_d
    pool = M("well_pool", (0.05, 0.08, 0.11))
    fol = [M("tamarisk_a", (0.31, 0.41, 0.22)), M("tamarisk_b", (0.40, 0.47, 0.25))]
    scrub = [M("scrub_a", (0.40, 0.40, 0.20)), M("scrub_b", (0.46, 0.40, 0.22)), wood_d]
    wool = M("wool", (0.80, 0.75, 0.64))
    sheep_d = M("sheep_dark", (0.21, 0.16, 0.13))
    rugm = [M("rug_field", (0.50, 0.16, 0.11)), M("rug_border", (0.15, 0.14, 0.27)), M("rug_light", (0.82, 0.63, 0.31)),
            M("rug_diamond", (0.74, 0.40, 0.17)), M("rug_dark", (0.17, 0.09, 0.09)), cloth]
    esau_m = M("esau_robe", (0.58, 0.28, 0.16))
    abraham_m = M("abraham_robe", (0.86, 0.84, 0.78))
    skin = M("skin", (0.72, 0.52, 0.38))
    beard = M("white_hair", (0.88, 0.86, 0.82))

    c = C0

    def tm(k, **kw):
        d = dict(palettes[k % 3], c=goat_dark)
        d.update(lining=lining, rope=rope, wood=wood)
        d.update(kw)
        return d

    # ---- 장막 5채: 가운데가 아브라함의 장막 (앞 휘장을 동쪽으로 걷어 묶음), 나머지는 크기·기울기·방향이 제각각 ----
    C.tent("tent_abraham", 10.0, 5.0, 2.5, 1.4, (0, 0, c), tm(0), props, seed=5, open_front=True, lining=True, keep=True)
    for k, (x, y, rz, ln, dp, rg) in enumerate([(-24, 14, 12, 8.6, 4.4, 2.3), (8, 25, -8, 6.6, 3.9, 2.0),
                                              (-31, -4, 96, 7.4, 4.2, 2.2), (31, -2, 18, 5.6, 3.6, 1.9)]):
        C.tent(f"tent_{k}", ln, dp, rg, 1.2 + 0.1 * (k % 2), (x, y, H(x, y)), tm(k + 1), props, rot_z=rz, seed=20 + k, keep=True)

    # ---- 장막 안: 무늬 깔개, 베개, 기름등잔, 물동이, 낮은 상, 말아 둔 잠자리, 자루 ----
    C.rug("rug", 3.4, 2.4, (-1.3, 0.35, c), rugm, props, rot_z=1.5, seed=3)
    C.cushion("pillow", (-2.78, 0.45, c + 0.03), (0.55, 0.38, 0.2), [cloth, rugm[1]], props, rot_z=8, seed=2)
    L.figure("abraham", "lie", (-1.55, 0.45, c + 0.03), 90, abraham_m, props, head_mat=beard)
    L.figure("esau", "kneel", (-1.95, -0.4, c), 0, esau_m, props, head_mat=skin)
    bm = bmesh.new()
    C.add_lathe(bm, [(0.0, 0.0), (0.22, 0.0), (0.20, 0.03), (0.11, 0.17), (0.075, 0.26), (0.12, 0.29), (0.14, 0.31), (0.0, 0.31)], segs=8, mi=0,
                rnd=random.Random(8), jit=0.05)
    C.make_obj("lamp_stand", bm, [wood], props, (-2.7, 1.25, c))
    C.oil_lamp("lamp", (-2.7, 1.25, c + 0.31), [clay, flame], props, seed=4)
    C.low_table("low_table", (1.25, 1.9, c), [wood, wood_d], props, rot_z=7, seed=6)
    C.bowl("table_bowl", (1.1, 1.9, c + 0.32), 0.17, 0.08, clay_d, props, seed=2)
    C.bowl("table_cup", (1.5, 1.82, c + 0.32), 0.07, 0.07, clay, props, seed=3, segs=7)
    C.jar("water_jar", (2.8, 1.7, c), [clay, clay_d], props, scale=1.0, seed=3)
    C.jar("water_jar_small", (3.4, 1.35, c), [clay_d, clay], props, scale=0.65, seed=5, rot=(0, 0, 0))
    C.sack("sack_0", (3.9, 1.85, c), 0.26, [cloth, rope], props, seed=3, rot_z=20)
    C.sack("sack_1", (3.45, 2.1, c), 0.22, [cloth, rope], props, seed=4, rot_z=-10)
    for k in range(3):
        C.bedroll(f"bedroll_{k}", (-4.25 + (k % 2) * 0.46, 1.95, c + (0.38 if k == 2 else 0.0)), 1.0, 0.19, [cloth if k != 1 else rugm[2], rope], props,
                  rot_z=90 + (k - 1) * 4, seed=10 + k)

    # ---- 우물: 쌓은 돌 테두리 + 나무 틀 + 두레박, 옆에 돌 물통. 장막촌 안쪽 (남서) ----
    wx, wy = -17.0, -13.0
    C.well("well", (wx, wy, H(wx, wy)), [stones[0], stones[1], stones[0], wood, wood, pool], props, seed=3)
    C.trough("trough", (wx + 3.4, wy - 1.6, H(wx + 3.4, wy - 1.6)), [stones[0], stones[1], pool], props, rot_z=24, seed=2)
    C.jar("well_jar_0", (wx - 1.8, wy - 1.9, H(wx - 1.8, wy - 1.9)), [clay, clay_d], props, scale=0.9, seed=9, rot=(0, 0, 0))
    C.jar("well_jar_1", (wx - 2.3, wy - 1.4, H(wx - 2.3, wy - 1.4)), [clay_d, clay], props, scale=0.7, seed=10, rot=(12, 0, 0))

    # ---- 양 우리: 들쭉날쭉한 말뚝 + 엮은 가지, 안에 양 ----
    px, py, pr = 24.0, 10.0, 6.5
    pen_parts = [C.wattle_pen("pen", (px, py), pr, [wood, wood_d, wattle, stones[1]], props, gate=(3.78, 4.18), seed=7, n=26, ground=H)]
    rs = random.Random(31)
    placed = []
    for k in range(9):
        for _ in range(30):
            a, r = rs.random() * math.tau, rs.random() * (pr - 1.4)
            sx, sy = px + math.cos(a) * r, py + math.sin(a) * r
            if all(math.hypot(sx - ox, sy - oy) > 1.2 for ox, oy in placed):
                break
        placed.append((sx, sy))
        pen_parts.append(C.sheep(f"sheep_{k}", (sx, sy, H(sx, sy)), [wool, sheep_d], props, rot_z=rs.random() * 360, seed=40 + k, scale=0.9 + rs.random() * 0.25))
    C.combine("pen", pen_parts, keep=True)   # 우리 + 양 떼를 한 덩어리로 (등불 범위 밖이라 그림자 패스에서 컬링됨)

    # ---- 화덕 (장막 앞) · 나무 · 덤불 · 길가 돌 ----
    camel_m = [M("camel", (0.66, 0.51, 0.34)), M("camel_dark", (0.44, 0.33, 0.23))]
    C.camel("camel_0", (11.0, -9.5, H(11, -9.5)), camel_m, props, rot_z=205, seed=3)
    C.camel("camel_1", (-9.5, 9.5, H(-9.5, 9.5)), camel_m, props, rot_z=-20, seed=4, scale=0.92)
    # 장막 앞뒤의 살림: 장작 더미, 바깥 항아리
    bm = bmesh.new()
    rw = random.Random(12)
    for k in range(7):
        C.add_bar(bm, (rw.random() * 0.2, -0.5 + k * 0.17 + rw.random() * 0.04, 0.1 + (k % 2) * 0.09), (1.1 + rw.random() * 0.3, -0.5 + k * 0.17, 0.1 + (k % 2) * 0.09), 0.055, 0.05, sides=5, mi=0, rnd=rw, jit=0.1)
    C.make_obj("firewood", bm, [wood], props, (5.6, -4.6, c), (0, 0, 18))
    C.jar("outer_jar_0", (-5.8, -3.9, c), [clay, clay_d], props, scale=0.95, seed=21)
    C.jar("outer_jar_1", (-6.4, -3.5, c), [clay_d, clay], props, scale=0.7, seed=22, rot=(0, 0, 0))
    C.campfire("fire", (2.5, -7.0, c), stones[:2] + [wood_d, char, flame], props, seed=2)
    C.tamarisk("tamarisk_0", (-13.0, 17.5, H(-13, 17.5)), [wood_d] + fol, props, seed=4, height=6.4, spread=4.0)
    C.tamarisk("tamarisk_1", (-22.5, -17.0, H(-22.5, -17.0)), [wood_d] + fol, props, seed=9, height=5.0, spread=3.3)
    rb = random.Random(77)
    for k, (x, y) in enumerate([(-6, 12), (14, 15), (-19, 4), (17, -9), (-4, -16), (26, -12), (6, 17), (-10, -24)]):
        x += rb.random() - 0.5
        C.bush(f"bush_{k}", (x, y, H(x, y)), scrub, props, size=0.55 + rb.random() * 0.45, seed=60 + k, n=1 + k % 2)
    for k, (x, y) in enumerate([(-8, -6), (12, -6), (-14, 6), (22, -16)]):
        C.stone_pile(f"stones_{k}", (x, y, H(x, y)), stones, props, n=3 + k % 3, spread=0.7, seed=80 + k, size=0.3 + 0.06 * (k % 3))

    # 원경 구릉: 무대 바깥 (지형 반변 128m 너머). 안개에 녹는 실루엣 (height = 꼭대기 z)
    hills = L.material("far_hills", (0.30, 0.26, 0.24))
    L.far_ridge("far_hills_n", (0, 0), 205, (5, 175), 30, hills, props, seed=11, steps=20, base_z=4.0)
    L.far_ridge("far_hills_s", (0, 0), 225, (185, 355), 22, hills, props, seed=12, steps=18, base_z=4.0)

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
