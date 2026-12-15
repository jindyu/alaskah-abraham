"""무대 babel_plain — 1-3 무너진 탑 (바벨 밖 평원). 1-4: 손으로 빚은 듯한 로우폴리 디오라마 판.

구도 (plans/stage1.md 1-1, 승인됨 — 카메라 마커는 옮기지 않는다):
  cam_base_wide   기단 앞 넓게 — 운반로 위의 작은 에서, 뒤로 거대한 계단식 기단
  cam_base_mid    기단 발치 — 에서의 어깨 뒤 낮은 눈높이에서 우뚝 선 벽을 올려다봄
  cam_river_far   강 건너 원경 — 갈대와 물, 평원, 기단, 지평선의 성벽과 성문

폐허·식생 모양 도우미는 stagelib_ruins.py (R). 기단은 비탈진 벽 + 벽감 리듬 + 닳은 어깨 + 남동쪽 무너진 흉터,
흉터에서 흘러내린 잔해 비탈은 지형 높이(땅)와 소품 비탈 조각이 함께 만든다.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import stagelib as L  # noqa: E402
import stagelib_ruins as R  # noqa: E402
from mathutils import Vector, noise  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else "art/stages/babel_plain.blend"

SIZE, RES, GRID, SPLAT_GRID = 400.0, 401, 201, 801
RIVER = [(-120 + 18 * math.sin(y * 0.012), y) for y in range(-220, 221, 20)]
ROAD = [(-100, -2), (-60, 6), (-22, 18), (-12, 22)]  # 옛 벽돌 운반로: 강 나루 → 기단 서쪽
BASE = (40.0, 40.0)
WATER_Z = -1.6
ROT = 8.0                      # 기단이 돌아앉은 각도
HALF = (42.0, 39.0)            # 1단 반폭 (기단 로컬)
SC_ANGLE = -135.0              # 무너진 흉터 방향 (기단 로컬 각도, 남서 모서리 — 빛받는 쪽, 구도 둘 다에서 보임)
SK = 2.2                       # 기단 발치로 흘러내린 잔해 비탈 높이


def to_local(x, y):
    dx, dy = x - BASE[0], y - BASE[1]
    c, s = math.cos(math.radians(-ROT)), math.sin(math.radians(-ROT))
    return c * dx - s * dy, s * dx + c * dy


def foot_dist(x, y):
    """1단 밑면 직사각형까지의 부호 있는 거리 (안쪽 음수)"""
    lx, ly = to_local(x, y)
    qx, qy = abs(lx) - HALF[0], abs(ly) - HALF[1]
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0)


def fan_local(lx, ly):
    """흉터에서 남동쪽 땅으로 흘러내린 잔해 비탈의 높이 (기단 로컬)"""
    a = math.radians(SC_ANGLE)
    cd, sd = math.cos(a), math.sin(a)
    u = lx * cd + ly * sd
    v = -lx * sd + ly * cd
    u0, ln, hf = 44.0, 40.0, 12.5
    s_ = max(0.0, (u - u0) / ln)
    if s_ >= 1.0:
        return 0.0
    w = 13.0 + 22.0 * s_
    return hf * (1.0 - s_) ** 1.5 * math.exp(-(v / w) ** 2) * L.smooth((u - 24.0) / 12.0)


def fan_world(x, y):
    return fan_local(*to_local(x, y))


def ground_h(x, y):
    h = 0.6 * noise.noise(Vector((x * 0.01, y * 0.01, 0.7))) + 0.25 * noise.noise(Vector((x * 0.05, y * 0.05, 3.3)))
    dr = L.dist_to_polyline(x, y, RIVER)
    river = 1.0 - L.smooth((dr - 12.0) / 12.0)
    h -= 3.4 * river
    droad = L.dist_to_polyline(x, y, ROAD)
    h -= 0.15 * (1.0 - L.smooth((droad - 2.0) / 2.5))
    return h


def fields(x, y):
    h = ground_h(x, y)
    dr = L.dist_to_polyline(x, y, RIVER)
    river = 1.0 - L.smooth((dr - 12.0) / 12.0)
    bank = 1.0 - L.smooth((dr - 18.0) / 16.0)
    droad = L.dist_to_polyline(x, y, ROAD)
    road = 1.0 - L.smooth((droad - 2.0) / 2.5)
    # 기단 발치: 흘러내린 잔해 비탈 + 흉터 쪽 큰 비탈 (무너진 면은 메시뿐 아니라 땅에서도 이어진다)
    d = foot_dist(x, y)
    skn = 0.65 + 0.7 * (noise.noise(Vector((x * 0.09, y * 0.09, 6.0))) * 0.5 + 0.5)
    h += SK * skn * (1.0 - L.smooth(d / 24.0))
    fan = fan_world(x, y)
    h += 0.55 * fan
    rubble = max(1.0 - L.smooth((d - 3.0) / 17.0), L.smooth(fan / 2.5))
    edge = max(abs(x), abs(y)) / (SIZE / 2)
    h *= 1.0 - L.smooth((edge - 0.86) / 0.12)  # 가장자리는 0 (지평선 고리와 맞춤)

    # 물가의 젖은 가장자리: 수면 근처 높이를 어두운 젖은 흙으로 칠한다 (칠하는 해상도가 메시와 무관)
    wet = (1.0 - L.smooth((h - WATER_Z) / 0.8)) * (1.0 if dr < 40 else 0.0)
    reeds = bank * (1.0 - river * 0.8)
    scrub = L.smooth((noise.noise(Vector((x * 0.04, y * 0.04, 8.1))) - 0.3) / 0.3) * 0.35
    grass = max(reeds, scrub) * (1.0 - road) * (1.0 - rubble) * (1.0 - wet)
    dirt = max(road, river * 0.6, wet)
    rock = rubble * 0.8 * (1.0 - road)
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

    mats = {
        "light": L.material("mudbrick_light", (0.66, 0.50, 0.36)),
        "mid": L.material("mudbrick", (0.60, 0.45, 0.32)),
        "dark": L.material("mudbrick_dark", (0.50, 0.37, 0.27)),
        "core": L.material("mudbrick_core", (0.56, 0.41, 0.28)),
        "bit": L.material("mudbrick_bitumen", (0.30, 0.22, 0.16)),
        "reed": L.material("reed", (0.50, 0.52, 0.25)),
        "reed2": L.material("reed_dry", (0.46, 0.42, 0.21)),
        "reedhead": L.material("reed_head", (0.34, 0.20, 0.12)),
        "trunk": L.material("palm_trunk", (0.38, 0.28, 0.19)),
        "trunk2": L.material("palm_trunk_dark", (0.29, 0.21, 0.15)),
        "frond": L.material("palm_frond", (0.30, 0.42, 0.20)),
        "frond2": L.material("palm_frond_light", (0.40, 0.48, 0.22)),
    }
    brick = mats["mid"]
    water = L.material("water", (0.07, 0.25, 0.34))  # 게임이 이 이름의 재질을 수면 재질로 바꾼다 (water.ts)
    plain = L.material("far_plain", (0.71, 0.62, 0.48))
    esau_m = L.material("esau_robe", (0.58, 0.28, 0.16))
    skin = L.material("skin", (0.72, 0.52, 0.38))

    # 무너진 계단식 기단 (R.ziggurat: 비탈진 벽 + 벽감 리듬 + 닳은 어깨 + 한쪽 흉터)
    bx, by = BASE
    z0 = ground_h(bx, by)
    tf = R.make_tf((bx, by, z0), ROT)

    def g_local(lx, ly):
        x, y, _ = tf((lx, ly, 0.0))
        return H(x, y) - z0

    tower = R.MB(tf)
    tiers = [
        dict(a=HALF[0], b=HALF[1], H=17, o=(0, 0), rot=0, batter=0.10, jag=0.06, niche=1.1, chamfer=4.5),
        dict(a=27, b=24, H=14, o=(2, 3), rot=3, batter=0.10, jag=0.12, niche=0.9, chamfer=4.0),
        dict(a=15, b=13, H=9, o=(5, 6), rot=-4, batter=0.10, jag=0.2, niche=0.7, chamfer=3.0),
    ]
    R.ziggurat(tower, mats, tiers, dict(angle=SC_ANGLE, width=0.42, cut=0.62, inward=10.0), seed=21, lean=0.012)
    rs = random.Random(5)
    R.temple_remnants(tower, mats, rs, 5, 6, 39.5, (14, 11))
    R.stair(tower, mats, rs, -8.0, -36.0, 16.0, 30.0, 11.0, 28, g_local)
    n_tower = tower.tris()
    tower.flush("tower", props)

    # 흘러내린 잔해: 비탈 조각 + 더미 + 벽돌 덩어리 (월드 좌표)
    rub = R.MB()
    rr = random.Random(9)
    cd, sd = math.cos(math.radians(SC_ANGLE)), math.sin(math.radians(SC_ANGLE))

    def lw(lx, ly):
        x, y, _ = tf((lx, ly, 0.0))
        return x, y
    cx_, cy_ = lw(70 * cd, 70 * sd)
    R.fan_patch(rub, mats, fan_world, H, cx_ - 34, cy_ - 34, cx_ + 34, cy_ + 34, 3.0, rr, thresh=0.5, scale=1.0)
    for (u, v, rad, hgt) in [(52, -2, 7.5, 6.0), (60, 12, 6.0, 4.0), (62, -16, 7.0, 4.5), (72, 4, 6.0, 2.8), (80, -9, 5.0, 2.0),
                             (50, 16, 5.5, 3.5)]:
        hx, hy = lw(u * cd - v * sd, u * sd + v * cd)
        R.heap(rub, mats, hx, hy, H, rad, hgt, rr, sides=9, rings=4, chunks=5)
    for k in range(46):  # 흉터에서 굴러 내린 큰 벽돌 덩어리
        u = 46 + rr.random() ** 1.3 * 42
        v = rr.uniform(-1, 1) * (8 + (u - 46) * 0.55)
        x, y = lw(u * cd - v * sd, u * sd + v * cd)
        fh = fan_world(x, y)
        if fh < 0.7:
            continue
        sz = rr.uniform(1.4, 3.4) * (1.3 if k < 8 else 1.0)
        R.chunk(rub, R.pick_brick(mats, rr), (x, y, max(H(x, y), fh * 0.9) + 0.25), (sz * 1.5, sz, sz * 0.8), rr, tilt=30)
    # 발치에 쌓인 더미 (운반로는 비워 둔다)
    for (lx, ly, rad, hgt) in [(-50, -30, 5.0, 2.6), (-48, 26, 4.5, 2.2), (-28, -52, 5.5, 3.0), (-10, -50, 4.0, 2.0),
                               (30, -46, 5.0, 2.8), (52, 28, 6.0, 3.4), (44, 48, 5.0, 2.4), (-40, 60, 5.0, 2.4)]:
        hx, hy = lw(lx, ly)
        if L.dist_to_polyline(hx, hy, ROAD) < 8:
            continue
        R.heap(rub, mats, hx, hy, H, rad, hgt, rr, sides=8, rings=3, chunks=3)
    for k in range(34):  # 벽돌 덩어리가 평원에 흩어짐
        a = rr.random() * math.tau
        r = 48 + rr.random() * 40
        x, y = bx + math.cos(a) * r, by + math.sin(a) * r
        if L.dist_to_polyline(x, y, ROAD) < 7 or abs(x) > 190 or abs(y) > 190:
            continue
        sz = 0.8 + rr.random() * 1.8
        R.chunk(rub, R.pick_brick(mats, rr), (x, y, H(x, y)), (sz * 1.5, sz, sz * 0.7), rr, tilt=20)
    n_rub = rub.tris()
    rub.flush("rubble", props)

    # 벽돌 무더기 (운반로 옆)
    pil = R.MB()
    for k, (x, y) in enumerate([(-84, 3), (-73, 10), (-64, -1), (-41, 17), (-33, 6), (-47, 12)]):
        R.brick_pile(pil, mats, (x, y, H(x, y) - 0.05), rr, rr.random() * 60, layers=4 + k % 3,
                     size=(2.3 + rr.random() * 0.8, 1.3 + rr.random() * 0.5))
    n_pile = pil.tris()
    pil.flush("brick_piles", props)

    # 유프라테스 수면: 납작한 띠 (강바닥보다 위, 평원보다 아래). 게임이 정점을 느리게 출렁인다
    river_line = [(-120 + 18 * math.sin(y * 0.012), y) for y in range(-240, 241, 20)]
    L.water_ribbon("water_euphrates", river_line, 48, WATER_Z, water, props, seg=10.0, across=4)

    # 갈대: 물가(수면 높이 근처)에 덤불로 모아 심는다. 카메라 가까운 서쪽 둑에 더 촘촘히
    veg = R.MB()
    rv = random.Random(14)
    spots = []
    for _ in range(4000):
        yy = rv.uniform(-215, 215)
        cxr = -120 + 18 * math.sin(yy * 0.012)
        xx = cxr + rv.uniform(-26, 26)
        hh = H(xx, yy)
        if WATER_Z - 0.3 < hh < WATER_Z + 0.8:
            near = math.hypot(xx + 148, yy + 70) < 55
            if near or rv.random() < 0.12:
                spots.append((xx, yy, hh))
        if len(spots) >= 30:
            break
    for (xx, yy, hh) in spots:
        for _ in range(rv.randint(2, 4)):
            px, py = xx + rv.uniform(-2.5, 2.5), yy + rv.uniform(-2.5, 2.5)
            pz = H(px, py)
            if pz < WATER_Z - 0.4:
                continue
            R.reed_clump(veg, mats, (px, py, pz - 0.05), rv, blades=rv.randint(5, 7), height=rv.uniform(2.4, 3.6), spread=0.9)
    # 대추야자 숲
    for g, (gx, gy) in enumerate([(-92, -60), (-96, 70), (-150, 20)]):
        for k in range(6):
            x, y = gx + rv.uniform(-12, 12), gy + rv.uniform(-12, 12)
            R.palm(veg, mats, (x, y, H(x, y) - 0.1), rv, height=rv.uniform(7, 10), fronds=8)
    n_veg = veg.tris()
    veg.flush("veg", props)
    print(f"[babel_plain] prop tris(est): tower {n_tower}, rubble {n_rub}, piles {n_pile}, veg {n_veg}, reed spots {len(spots)}")

    # 지평선: 바깥 평원 고리 + 동쪽 성벽과 성문(검문)
    L.horizon_ring("far_plain", SIZE / 2, 3000, 0.0, plain, props)
    # 원경 성벽 실루엣: 한 덩어리 메시 (벽·성가퀴·망루). y=±20 이 성문(검문), 문루 둘
    L.far_wall("far_wall", (225, -260), (225, 260), 15, 8, brick, props, gaps=[(240, 280)], gate_tower=(14, 26))
    rnd = random.Random(9)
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
        palette={"sand": "#c8b38c", "dirt": "#6f5640", "grass": "#7f8a4c", "rock": "#a07a58"},
        jitter=0.3, seed=33, sun_dir=[0.6, -0.28, 0.75], time="dusk")
    L.save(OUT, "babel_plain")


main()
