"""무대 babel_plain — 1-3 무너진 탑 (바벨 밖 평원). 단계 1 콘티(회색 상자) 판.

구도 (plans/stage1.md 1-1):
  cam_base_wide   기단 앞 넓게 — 운반로 위의 작은 에서, 뒤로 거대한 계단식 기단
  cam_base_mid    기단 발치 — 에서의 어깨 뒤 낮은 눈높이에서 우뚝 선 벽을 올려다봄
  cam_river_far   강 건너 원경 — 갈대와 물, 평원, 기단, 지평선의 성벽과 성문
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import stagelib as L  # noqa: E402
from mathutils import Vector, noise  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else "art/stages/babel_plain.blend"

SIZE, RES, GRID, SPLAT_GRID = 400.0, 401, 201, 801
RIVER = [(-120 + 18 * math.sin(y * 0.012), y) for y in range(-220, 221, 20)]
ROAD = [(-100, -2), (-60, 6), (-22, 18), (-12, 22)]  # 옛 벽돌 운반로: 강 나루 → 기단 서쪽
BASE = (40.0, 40.0)
WATER_Z = -1.6


def fields(x, y):
    h = 0.6 * noise.noise(Vector((x * 0.01, y * 0.01, 0.7))) + 0.25 * noise.noise(Vector((x * 0.05, y * 0.05, 3.3)))
    dr = L.dist_to_polyline(x, y, RIVER)
    river = 1.0 - L.smooth((dr - 12.0) / 12.0)
    bank = 1.0 - L.smooth((dr - 18.0) / 16.0)
    h -= 3.4 * river
    droad = L.dist_to_polyline(x, y, ROAD)
    road = 1.0 - L.smooth((droad - 2.0) / 2.5)
    h -= 0.15 * road
    db = max(abs(x - BASE[0]), abs(y - BASE[1]))
    rubble = 1.0 - L.smooth((db - 46.0) / 14.0)
    edge = max(abs(x), abs(y)) / (SIZE / 2)
    h *= 1.0 - L.smooth((edge - 0.86) / 0.12)  # 가장자리는 0 (지평선 고리와 맞춤)

    reeds = bank * (1.0 - river * 0.8)
    scrub = L.smooth((noise.noise(Vector((x * 0.04, y * 0.04, 8.1))) - 0.3) / 0.3) * 0.35
    grass = max(reeds, scrub) * (1.0 - road)
    dirt = max(road, river * 0.6)
    rock = rubble * 0.75 * (1.0 - road)
    sand = max(0.0, 1.0 - grass - dirt - rock)
    return h, (sand, dirt, grass, rock), (0.0 if river > 0.6 else 1.0, grass, river, 0.0)


def main():
    L.reset()
    noise.seed_set(33)
    terrain = L.Terrain(SIZE, RES, GRID, SPLAT_GRID, fields)
    terrain.build()
    H = terrain.height
    props = L.collection("PROPS")
    markers = L.collection("MARKERS")

    brick = L.material("mudbrick", (0.62, 0.46, 0.32))
    brick_dark = L.material("mudbrick_bitumen", (0.40, 0.31, 0.24))
    water = L.material("water_euphrates", (0.33, 0.42, 0.44))
    plain = L.material("far_plain", (0.71, 0.62, 0.48))
    trunk = L.material("palm_trunk", (0.38, 0.28, 0.19))
    frond = L.material("palm_frond", (0.36, 0.42, 0.22))
    esau_m = L.material("esau_robe", (0.58, 0.28, 0.16))
    skin = L.material("skin", (0.72, 0.52, 0.38))

    # 무너진 계단식 기단
    bx, by = BASE
    z0 = H(bx, by) - 0.5
    L.stepped_mound("base", [(86, 86, 17), (62, 62, 14), (40, 40, 9)], (bx, by, z0), brick, props, rot_z=8)
    L.box("top_stub", 18, 12, 7, (bx - 6, by + 4, z0 + 40), brick, props, rot_z=20, tilt=(0, 9))  # 부러진 꼭대기
    L.box("stair", 12, 70, 3, (bx - 5, by - 70, z0 - 1), brick_dark, props, rot_z=8, tilt=(16, 0))
    # 무너진 남동쪽: 기울어진 큰 덩어리와 흘러내린 벽돌 비탈
    L.box("collapse_slab", 44, 18, 14, (bx + 40, by - 32, z0 - 3), brick, props, rot_z=-30, tilt=(0, 26))
    L.box("collapse_slope", 36, 30, 8, (bx + 54, by - 48, z0 - 4), brick, props, rot_z=-40, tilt=(20, 0))
    rnd = random.Random(9)
    for k in range(28):
        a = rnd.random() * math.tau
        r = 52 + rnd.random() * 18
        x, y = bx + math.cos(a) * r, by + math.sin(a) * r
        if L.dist_to_polyline(x, y, ROAD) < 6:
            continue  # 운반로는 비워 둔다
        L.rock(f"rubble_{k}", (x, y, H(x, y)), 0.8 + rnd.random() * 2.2, brick, props, 300 + k, squash=0.5)
    for k, (x, y) in enumerate([(-84, 3), (-73, 10), (-64, -1), (-41, 17), (-33, 6)]):  # 운반로 옆 벽돌 무더기
        L.box(f"brick_pile_{k}", 2.4, 1.6, 0.9 + rnd.random() * 0.5, (x, y, H(x, y)), brick, props, rot_z=rnd.random() * 40)

    # 유프라테스 수면 (강바닥보다 위, 평원보다 아래)
    L.box("euphrates", 90, 460, 0.05, (-120, 0, WATER_Z), water, props)
    # 대추야자 숲 (자리표시)
    for g, (gx, gy) in enumerate([(-92, -60), (-96, 70), (-150, 20)]):
        for k in range(7):
            x, y = gx + rnd.uniform(-12, 12), gy + rnd.uniform(-12, 12)
            hgt = 7 + rnd.random() * 3
            L.cylinder(f"palm_{g}_{k}", 0.25, hgt, (x, y, H(x, y)), trunk, props, segments=5, r_top=0.18)
            L.cylinder(f"palm_{g}_{k}_crown", 2.6, 1.4, (x, y, H(x, y) + hgt - 0.6), frond, props, segments=7, r_top=0.4)

    # 지평선: 바깥 평원 고리 + 동쪽 성벽과 성문(검문)
    L.horizon_ring("far_plain", SIZE / 2, 3000, 0.0, plain, props)
    for k, y in enumerate(range(-260, 261, 40)):
        if abs(y) < 20:
            continue  # 성문 자리
        L.box(f"wall_{k}", 8, 40, 15, (225, y, 0), brick, props)
    for k, y in enumerate(range(-260, 261, 80)):
        L.box(f"tower_{k}", 12, 12, 21, (225, y, 0), brick, props)
    for y in (-14, 14):
        L.box(f"gate_tower_{y}", 14, 12, 26, (225, y, 0), brick_dark, props)
    for k in range(9):  # 성벽 너머 도시 덩어리
        L.box(f"city_{k}", 30 + rnd.random() * 30, 30 + rnd.random() * 40, 10 + rnd.random() * 14,
              (255 + rnd.random() * 60, -200 + k * 50, 0), brick, props)

    # 에서 (콘티: 구도마다 자리가 다르다 — 게임에서는 지점 사이를 걸어간다)
    ex, ey = -52.0, 4.0
    L.figure("esau", "stand", (ex, ey, H(ex, ey)), -60, esau_m, props, head_mat=skin)
    mx, my = -12.0, 20.0
    L.figure("esau_at_base", "stand", (mx, my, H(mx, my)), -50, esau_m, props, head_mat=skin)

    # 마커
    L.marker("spawn_player", (ex, ey, H(ex, ey)), markers)
    L.marker("act_esau", (ex, ey, H(ex, ey)), markers, label="에서")
    L.marker("act_base_foot", (mx, my, H(mx, my)), markers, label="기단 발치")
    L.marker("gate_babel_bricks", (bx - 47, by - 4, H(bx - 47, by - 4)), markers, label="역청 묻은 벽돌")
    L.marker("cam_base_wide", (-100, -22, 3.2), markers, look_at=(20, 40, 19), fov=40)
    L.marker("cam_base_mid", (-16.5, 16.0, H(-16.5, 16.0) + 1.35), markers, look_at=(8, 38, 12.5), fov=62)
    L.marker("cam_river_far", (-150, -72, 4), markers, look_at=(34, 34, 20), fov=30)

    L.stage_template(
        palette={"sand": "#c8b38c", "dirt": "#9a7856", "grass": "#7f8a4c", "rock": "#a07a58"},
        jitter=0.3, seed=33, sun_dir=[0.6, -0.28, 0.75], time="dusk")
    L.save(OUT, "babel_plain")


main()
