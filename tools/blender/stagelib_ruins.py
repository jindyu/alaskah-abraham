"""폐허·식생 손질용 도우미 (Blender 4.0, 헤드리스) — babel_plain 1-4.

stagelib.py 는 건드리지 않고, 여기서는 "상자 쌓기"가 아닌 손으로 빚은 듯한 덩어리를 만든다.
핵심 도구
  MB        재질별로 면을 모아 두었다가 재질당 객체 하나로 내보내는 메시 모음 (소품은 불러올 때 재질별로 합쳐지므로 재질이 많아도 콜은 늘지 않는다)
  ziggurat  비탈진 벽(배틀) + 벽기둥/벽감 리듬 + 둥글게 닳은 어깨 + 들쭉날쭉한 윗선 + 한쪽이 무너진 흉터(워프)
  stair     깨진 계단 잔해, temple_remnants 꼭대기 벽 조각
  heap/chunk/fan_patch/brick_pile  흘러내린 잔해 더미·벽돌 덩어리·비탈 조각·벽돌 무더기
  reed_clump/palm                  갈대 덤불, 휘어진 줄기와 잎이 있는 대추야자
시드가 고정된 random 과 mathutils.noise(시드 고정)만 쓴다 → 다시 내보내도 같은 바이트.
"""
import math
import random

import bpy
from mathutils import Vector, noise

import stagelib as L


def make_tf(origin, rot_deg):
    """탑 로컬 좌표(z 는 기준면 위 높이) → 월드 좌표."""
    ox, oy, oz = origin
    ca, sa = math.cos(math.radians(rot_deg)), math.sin(math.radians(rot_deg))

    def tf(p):
        x, y, z = p
        return (ox + ca * x - sa * y, oy + sa * x + ca * y, oz + z)
    return tf


class MB:
    """재질별 면 모음. face(mat, 점...) 로 모으고 flush 로 재질당 객체 하나씩 만든다."""

    def __init__(self, tf=None):
        self.d = {}
        self.tf = tf

    def face(self, mat, *pts):
        ent = self.d.setdefault(mat.name, [mat, [], []])
        base = len(ent[1])
        for p in pts:
            if self.tf:
                p = self.tf(p)
            ent[1].append((round(p[0], 4), round(p[1], 4), round(p[2], 4)))
        ent[2].append(tuple(range(base, base + len(pts))))

    def flush(self, name, col):
        out = []
        for key in sorted(self.d):
            mat, vs, fs = self.d[key]
            me = bpy.data.meshes.new(f"{name}_{key}")
            me.from_pydata(vs, [], fs)
            me.update()
            me.materials.append(mat)
            ob = bpy.data.objects.new(f"{name}_{key}", me)
            col.objects.link(ob)
            out.append(ob)
        self.d = {}
        return out

    def tris(self):
        n = 0
        for _m, _v, fs in self.d.values():
            n += sum(len(f) - 2 for f in fs)
        return n


def lobe(ang, center, width):
    d = (ang - center + math.pi) % math.tau - math.pi
    return 1.0 - L.smooth(abs(d) / width)


def _perim(a, b, c, nx, ny):
    pts = []

    def side(p0, p1, n, nrm):
        for i in range(n + 1):
            t = i / n
            pts.append(((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t), nrm, i, n))
    side((-a + c, -b), (a - c, -b), nx, (0, -1))
    side((a, -b + c), (a, b - c), ny, (1, 0))
    side((a - c, b), (-a + c, b), nx, (0, 1))
    side((-a, b - c), (-a, -b + c), ny, (-1, 0))
    return pts


def ziggurat(mb, mats, tiers, scar, seed=1, z0=0.0, lean=0.012):
    """계단식 기단. tiers 아래→위: dict(a, b 반폭, H 높이, o=(ox,oy) 중심 어긋남, rot 도, batter 벽 기울기(높이당 안쪽 비율),
    jag 윗선 들쭉날쭉, niche 벽감 깊이, chamfer 모서리 깎임). scar = dict(angle 도, width 라디안, cut, inward) — 한쪽이 무너진 흉터.
    mats: dark/mid/light/core/bit. 로컬 z 는 기준면(z0) 위 높이."""
    rnd = random.Random(seed)
    total_h = sum(t["H"] for t in tiers)
    sc_ang = math.radians(scar["angle"])

    def fscar(x, y):
        return L.smooth(min(1.0, lobe(math.atan2(y, x), sc_ang, scar["width"]) * 3.0))

    def warp(x, y, z):
        f = fscar(x, y)
        zt = max(0.0, z) / total_h
        if f > 0:
            z = z * (1.0 - scar["cut"] * f * L.smooth(zt * 3.0))
            r = math.hypot(x, y) or 1.0
            sh = scar["inward"] * f * L.smooth(zt * 2.2)
            x -= x / r * sh
            y -= y / r * sh
        return (x + lean * z, y - lean * 0.6 * z, z)

    zb = 0.0
    for ti, cfg in enumerate(tiers):
        a, b, H = cfg["a"], cfg["b"], cfg["H"]
        ox, oy = cfg.get("o", (0.0, 0.0))
        rot = math.radians(cfg.get("rot", 0.0))
        cr, sr = math.cos(rot), math.sin(rot)
        c = cfg.get("chamfer", 4.0)
        jag = cfg.get("jag", 0.1)
        nd = cfg.get("niche", 0.9)
        Bw = cfg.get("batter", 0.17) * H
        nx = 4 * max(1, round(2 * a / 13.0))
        ny = 4 * max(1, round(2 * b / 13.0))
        K = max(4, round(H / 1.9))
        # (t, inset, dz): 땅속 플레어 + 코스마다 한 고리 + 둥글게 닳은 어깨
        prof = [(-0.13, -0.8, 0.0)]
        for k in range(K):
            t = k / K
            prof.append((t, Bw * t, 0.0))
        prof += [(0.97, Bw * 0.97 + 0.5, -0.2), (1.0, Bw + 1.5, -0.6)]
        nz_x, nz_y = rnd.random() * 50, rnd.random() * 50
        rings = []
        npts = len(_perim(a, b, c, nx, ny))
        jr = []
        for i in range(npts):
            v = noise.noise(Vector((i * 0.31 + nz_x, nz_y, 1.7)))
            jr.append(max(0.0, min(1.0, v * 1.5 + 0.25)))
        for (t, inset, dz) in prof:
            pts = _perim(a - inset, b - inset, c, nx, ny)
            ring = []
            for idx, ((x, y), (nxn, nyn), i, n) in enumerate(pts):
                tt = max(t, 0.0)
                niche = 1.0 if (0 < i < n and i % 4 in (1, 2)) else 0.0
                off = -nd * niche * (1.0 - tt) ** 0.7
                zz = H * t
                e = noise.noise(Vector((x * 0.11 + nz_x, y * 0.11 + nz_y, zz * 0.15)))
                off += e * (0.12 + 1.1 * tt ** 2.2) + rnd.uniform(-0.08, 0.08) * (0.3 + tt)
                px, py = x + nxn * off, y + nyn * off
                pz = zz * (1.0 - jag * jr[idx] * L.smooth((tt - 0.5) / 0.5)) + dz
                rx, ry = ox + cr * px - sr * py, oy + sr * px + cr * py
                ring.append(warp(rx, ry, zb + pz))
            rings.append(ring)
        P = npts

        flags = [(0 < i < n and i % 4 in (1, 2)) for (_p, _n, i, n) in _perim(a, b, c, nx, ny)]

        def pick(face_pts, t_mid, niche):
            cx = sum(p[0] for p in face_pts) / len(face_pts)
            cy = sum(p[1] for p in face_pts) / len(face_pts)
            cz = sum(p[2] for p in face_pts) / len(face_pts)
            f = fscar(cx, cy)
            if f > 0.3 and t_mid > 0.1:
                band = int(cz / 1.9)
                return mats["bit"] if band % 5 == 2 else (mats["light"] if band % 5 == 4 else mats["core"])
            g = noise.noise(Vector((cx * 0.035, cy * 0.035, cz * 0.12))) * 1.6
            if t_mid < 0.14:
                g -= (0.14 - t_mid) * 5.0
            if t_mid > 0.9:
                g += (t_mid - 0.9) * 6.0
            if niche or 0.80 < t_mid < 0.90:
                return mats["dark"]
            return mats["dark"] if g < -0.28 else (mats["light"] if g > 0.3 else mats["mid"])

        for k in range(len(rings) - 1):
            tm = (prof[k][0] + prof[k + 1][0]) / 2
            r0, r1 = rings[k], rings[k + 1]
            for i in range(P):
                j = (i + 1) % P
                fp = (r0[i], r0[j], r1[j], r1[i])
                mb.face(pick(fp, tm, flags[i] and flags[j]), *fp)
        # 윗면: 어깨 고리 → 안쪽 고리(살짝 솟음) → 가운데
        top = rings[-1]
        cxy = (sum(p[0] for p in top) / P, sum(p[1] for p in top) / P)
        inner = []
        for p in top:
            q = (cxy[0] + (p[0] - cxy[0]) * 0.58, cxy[1] + (p[1] - cxy[1]) * 0.58,
                 p[2] + 0.3 + noise.noise(Vector((p[0] * 0.2, p[1] * 0.2, 4.0 + ti))) * 0.35)
            inner.append(q)
        center = (cxy[0], cxy[1], sum(p[2] for p in inner) / P + 0.4)
        for i in range(P):
            j = (i + 1) % P
            fp = (top[i], top[j], inner[j], inner[i])
            g = noise.noise(Vector((fp[0][0] * 0.2, fp[0][1] * 0.2, 9.0)))
            mb.face(mats["light"] if g > -0.1 else mats["mid"], *fp)
            mb.face(mats["mid"] if g > 0.1 else mats["light"], inner[i], inner[j], center)
        zb += H


def _hex(mb, mat, c, bottom=False):
    """c: 8 꼭짓점 (아래 4: 앞좌·앞우·뒤우·뒤좌 → 위 4)."""
    mb.face(mat, c[4], c[5], c[6], c[7])
    mb.face(mat, c[0], c[1], c[5], c[4])
    mb.face(mat, c[1], c[2], c[6], c[5])
    mb.face(mat, c[2], c[3], c[7], c[6])
    mb.face(mat, c[3], c[0], c[4], c[7])
    if bottom:
        mb.face(mat, c[3], c[2], c[1], c[0])


def block(mb, mat, x0, x1, y0, y1, zb, zt_front, zt_back, rnd, jit=0.12):
    j = lambda: rnd.uniform(-jit, jit)  # noqa: E731
    c = [(x0, y0, zb), (x1, y0, zb), (x1, y1, zb), (x0, y1, zb),
         (x0 + j(), y0 + j() * 0.5, zt_front + j()), (x1 + j(), y0 + j() * 0.5, zt_front + j()),
         (x1 + j(), y1 + j() * 0.5, zt_back + j()), (x0 + j(), y1 + j() * 0.5, zt_back + j())]
    _hex(mb, mat, c)


def chunk(mb, mat, loc, size, rnd, tilt=22.0, rot=None, jit=0.16, bottom=False):
    """흩어진 벽돌 덩어리: 찌그러진 육면체, 임의 회전·기울기. loc = 바닥 가운데."""
    sx, sy, sz = size
    rz = math.radians(rnd.uniform(0, 360) if rot is None else rot)
    tx, ty = math.radians(rnd.uniform(-tilt, tilt)), math.radians(rnd.uniform(-tilt, tilt))
    base = [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
    pts = []
    for (u, v, w) in base:
        x = u * sx / 2 * (1 + rnd.uniform(-jit, jit))
        y = v * sy / 2 * (1 + rnd.uniform(-jit, jit))
        z = w * sz * (1 + rnd.uniform(-jit, jit))
        y, z = y * math.cos(tx) - z * math.sin(tx), y * math.sin(tx) + z * math.cos(tx)
        x, z = x * math.cos(ty) + z * math.sin(ty), -x * math.sin(ty) + z * math.cos(ty)
        x, y = x * math.cos(rz) - y * math.sin(rz), x * math.sin(rz) + y * math.cos(rz)
        pts.append((loc[0] + x, loc[1] + y, loc[2] + z - sz * 0.12))
    _hex(mb, mat, pts, bottom)


def pick_brick(mats, rnd):
    r = rnd.random()
    return mats["dark"] if r < 0.28 else (mats["light"] if r > 0.78 else mats["mid"])


def heap(mb, mats, cx, cy, ground, radius, height, rnd, sides=10, rings=4, chunks=0):
    """흘러내린 잔해 더미: 불규칙한 원뿔 + 얹힌 벽돌 덩어리. ground(x, y) = 땅 높이."""
    z_c = ground(cx, cy)
    rot0 = rnd.random() * math.tau
    ring_pts = []
    for j in range(rings):
        u = j / rings
        r = radius * (1.0 - u) ** 0.9
        zr = height * (1.0 - (1.0 - u) ** 1.7) if j else 0.0
        ring = []
        for i in range(sides):
            a = rot0 + math.tau * i / sides + rnd.uniform(-0.18, 0.18)
            rr = r * (1.0 + rnd.uniform(-0.22, 0.22)) if j else r * (1.0 + rnd.uniform(-0.1, 0.1))
            x, y = cx + math.cos(a) * rr, cy + math.sin(a) * rr
            if j == 0:
                z = ground(x, y) - 0.4
            else:
                z = max(ground(x, y), z_c) + zr * (1.0 + rnd.uniform(-0.12, 0.12))
            ring.append((x, y, z))
        ring_pts.append(ring)
    apex = (cx + rnd.uniform(-0.3, 0.3) * radius * 0.2, cy, z_c + height)
    for j in range(rings - 1):
        r0, r1 = ring_pts[j], ring_pts[j + 1]
        for i in range(sides):
            k = (i + 1) % sides
            fp = (r0[i], r0[k], r1[k], r1[i])
            mb.face(pick_brick(mats, rnd), *fp)
    top = ring_pts[-1]
    for i in range(sides):
        k = (i + 1) % sides
        mb.face(pick_brick(mats, rnd), top[i], top[k], apex)
    for _ in range(chunks):
        a = rnd.random() * math.tau
        rr = radius * rnd.uniform(0.1, 0.85)
        x, y = cx + math.cos(a) * rr, cy + math.sin(a) * rr
        u = 1.0 - rr / radius
        z = ground(x, y) + height * (1.0 - (1.0 - u) ** 1.7) if u > 0 else ground(x, y)
        s = rnd.uniform(0.7, 1.9) * max(0.5, radius / 7)
        chunk(mb, pick_brick(mats, rnd), (x, y, z), (s * 1.4, s, s * 0.8), rnd, tilt=28)


def fan_patch(mb, mats, fan_h, ground, x0, y0, x1, y1, cell, rnd, thresh=0.35, scale=1.0):
    """무너진 면에서 흘러내린 비탈 조각: 월드 격자에 fan_h(x, y) 를 얹고 능선 잡음을 더한다. 높이가 낮은 곳은 땅 밑으로 묻는다."""
    nxn, nyn = int((x1 - x0) / cell), int((y1 - y0) / cell)
    grid = []
    for j in range(nyn + 1):
        row = []
        for i in range(nxn + 1):
            x = x0 + i * cell + rnd.uniform(-0.3, 0.3) * cell
            y = y0 + j * cell + rnd.uniform(-0.3, 0.3) * cell
            f = fan_h(x, y) * scale
            g = ground(x, y)
            if f < thresh:
                row.append((x, y, g - 0.45, False))
            else:
                ridge = (noise.noise(Vector((x * 0.16, y * 0.16, 5.5))) * 2.4 + noise.noise(Vector((x * 0.5, y * 0.5, 7.5))) * 0.8) * min(1.0, f / 4.0)
                row.append((x, y, max(g + 0.2, f + ridge), True))
        grid.append(row)
    for j in range(nyn):
        for i in range(nxn):
            q = (grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
            if not any(p[3] for p in q):
                continue
            n = noise.noise(Vector((q[0][0] * 0.17, q[0][1] * 0.17, 2.2)))
            mat = mats["dark"] if n < -0.05 else (mats["light"] if n > 0.4 else mats["mid"])
            mb.face(mat, *[(p[0], p[1], p[2]) for p in q])


def stair(mb, mats, rnd, x0, y_wall, z_top, run, width, steps, ground):
    """깨진 계단 (탑 로컬, 남쪽 면에서 −y 로 뻗음). 아래쪽은 온전, 위쪽은 닳아 비탈이 된다. 양옆에 부서진 난간 벽."""
    y_foot = y_wall - run
    zg = ground(x0, y_foot)
    tread = run / steps
    prev = zg
    for i in range(steps):
        ya, yb = y_foot + i * tread, y_foot + (i + 1) * tread
        zt = zg + (z_top - zg) * (i + 1) / steps
        wear = max(0.0, (i - steps * 0.62) / (steps * 0.38))
        zt -= wear * rnd.uniform(0.6, 3.2) * (0.5 + 0.5 * wear)
        zt = max(zt, prev + 0.05) if wear < 0.2 else zt
        wl = width / 2 - wear * rnd.uniform(0, 2.2) - rnd.uniform(0, 0.25)
        wr = width / 2 - wear * rnd.uniform(0, 2.2) - rnd.uniform(0, 0.25)
        mat = pick_brick(mats, rnd) if wear < 0.3 else mats["mid"]
        side = mats["dark"]
        c = [(x0 - wl, ya, zg - 1.6), (x0 + wr, ya, zg - 1.6), (x0 + wr, yb, zg - 1.6), (x0 - wl, yb, zg - 1.6),
             (x0 - wl + rnd.uniform(-.1, .1), ya, zt), (x0 + wr + rnd.uniform(-.1, .1), ya, zt),
             (x0 + wr, yb, zt + rnd.uniform(-.1, .1)), (x0 - wl, yb, zt + rnd.uniform(-.1, .1))]
        zlow = max(prev - 0.02, zg - 1.6)
        c[0] = (c[0][0], c[0][1], zlow)
        c[1] = (c[1][0], c[1][1], zlow)
        mb.face(mat, c[4], c[5], c[6], c[7])
        mb.face(mat, c[0], c[1], c[5], c[4])
        mb.face(side, c[1], c[2], c[6], c[5])
        mb.face(side, c[3], c[0], c[4], c[7])
        prev = zt
    # 난간 벽: 비탈을 따라 세 토막, 위쪽이 부서짐
    for sgn in (-1, 1):
        n = 3
        for j in range(n):
            if j == 2 and sgn == 1:
                continue  # 오른쪽 위 난간은 사라짐
            ya, yb = y_foot + run * j / n, y_foot + run * (j + 1) / n - rnd.uniform(0.2, 2.0)
            za = zg + (z_top - zg) * j / n
            zb2 = zg + (z_top - zg) * (j + 1) / n
            hgt = 1.6 + rnd.uniform(-0.3, 0.8) - (0.9 if j == 2 else 0.0)
            xi = x0 + sgn * (width / 2 + 0.15)
            xo = x0 + sgn * (width / 2 + 2.1)
            xa, xb = (xi, xo) if sgn > 0 else (xo, xi)
            block(mb, mats["mid"], xa, xb, ya, yb, zg - 1.8, za + hgt, zb2 + hgt - rnd.uniform(0, 0.7), rnd, jit=0.2)


def temple_remnants(mb, mats, rnd, cx, cy, z, size):
    """꼭대기에 남은 신당 벽 조각: 부러진 벽 토막이 'ㄷ' 자 둘레에 서 있다 (탑 로컬 좌표)."""
    wx, wy = size
    segs = [((-wx / 2, -wy / 2), (wx * 0.12, -wy / 2), 6.5), ((wx * 0.28, -wy / 2), (wx / 2, -wy / 2), 3.0),
            ((wx / 2, -wy / 2), (wx / 2, wy * 0.05), 4.6), ((-wx / 2, -wy / 2), (-wx / 2, wy * 0.3), 7.5),
            ((-wx / 2, wy * 0.42), (-wx * 0.05, wy / 2), 2.4)]
    for (p0, p1, h) in segs:
        n = 4
        for k in range(n):
            t0, t1 = k / n, (k + 1) / n
            ax, ay = cx + p0[0] + (p1[0] - p0[0]) * t0, cy + p0[1] + (p1[1] - p0[1]) * t0
            bx, by = cx + p0[0] + (p1[0] - p0[0]) * t1, cy + p0[1] + (p1[1] - p0[1]) * t1
            hh = h * (1.0 - 0.85 * rnd.random() ** 1.5) * (1.0 - 0.18 * k)
            dx, dy = bx - ax, by - ay
            ln = math.hypot(dx, dy) or 1.0
            nx_, ny_ = -dy / ln * 1.2, dx / ln * 1.2
            c = [(ax - nx_, ay - ny_, z - 0.5), (bx - nx_, by - ny_, z - 0.5), (bx + nx_, by + ny_, z - 0.5), (ax + nx_, ay + ny_, z - 0.5)]
            tops = [(ax - nx_ * 0.6, ay - ny_ * 0.6, z + hh * rnd.uniform(0.75, 1.0)),
                    (bx - nx_ * 0.6, by - ny_ * 0.6, z + hh * rnd.uniform(0.6, 1.0)),
                    (bx + nx_ * 0.6, by + ny_ * 0.6, z + hh * rnd.uniform(0.6, 1.0)),
                    (ax + nx_ * 0.6, ay + ny_ * 0.6, z + hh * rnd.uniform(0.75, 1.0))]
            # 바깥(−n 쪽)이 앞면이 되게 감는 방향을 맞춘다: 선분 진행 방향 기준 오른쪽이 바깥
            _hex(mb, pick_brick(mats, rnd), c + tops)


def brick_pile(mb, mats, loc, rnd, rot, layers=5, size=(2.5, 1.5)):
    """벽돌 무더기: 조금씩 어긋나고 기운 판이 위로 갈수록 좁아지는 더미 + 옆에 흘린 벽돌 몇 장."""
    x, y, z = loc
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    h = 0.2
    for k in range(layers):
        s = 1.0 - k * 0.14
        ox_, oy_ = rnd.uniform(-0.12, 0.12) * size[0], rnd.uniform(-0.1, 0.1) * size[1]
        chunk(mb, pick_brick(mats, rnd), (x + ca * ox_ - sa * oy_, y + sa * ox_ + ca * oy_, z + k * h * 0.92),
              (size[0] * s, size[1] * s, h * 1.15), rnd, tilt=4.0, rot=rot + rnd.uniform(-9, 9), jit=0.07)
    for _ in range(3):
        a = rnd.random() * math.tau
        r = rnd.uniform(1.6, 2.4)
        chunk(mb, pick_brick(mats, rnd), (x + math.cos(a) * r, y + math.sin(a) * r, z), (0.5, 0.3, 0.16), rnd, tilt=8, jit=0.08)


def reed_clump(mb, mats, base, rnd, blades=6, height=3.0, spread=0.8):
    """갈대 덤불: 가는 세모 단면 잎이 바깥으로 휘며 자란다. 몇 줄기는 끝에 갈색 이삭."""
    x, y, z = base
    for k in range(blades):
        a = rnd.random() * math.tau
        r = spread * rnd.random() ** 0.7
        bx, by = x + math.cos(a) * r, y + math.sin(a) * r
        h = height * rnd.uniform(0.6, 1.25)
        la = a + rnd.uniform(-0.6, 0.6)
        lx, ly = math.cos(la) * 0.55 * h, math.sin(la) * 0.55 * h

        def ring(s, w):
            ox_ = lx * s * s
            oy_ = ly * s * s
            return [(bx + ox_ + math.cos(m) * w, by + oy_ + math.sin(m) * w, z + h * s * (1.0 - 0.18 * s))
                    for m in (0.5, 0.5 + math.tau / 3, 0.5 + 2 * math.tau / 3)]
        r0, r1, tip = ring(0.0, 0.07), ring(0.55, 0.05), ring(1.0, 0.0)[0]
        m_ = mats["reed"] if k % 3 else mats["reed2"]
        for i in range(3):
            j = (i + 1) % 3
            mb.face(m_, r0[i], r0[j], r1[j], r1[i])
            mb.face(m_, r1[i], r1[j], tip)
        if k % 4 == 0:
            tx, ty, tz = tip
            head = [(tx + math.cos(m) * 0.1, ty + math.sin(m) * 0.1, tz - 0.55) for m in (0.5, 0.5 + math.tau / 3, 0.5 + 2 * math.tau / 3)]
            hh = [(tx, ty, tz + 0.18)]
            for i in range(3):
                j = (i + 1) % 3
                mb.face(mats["reedhead"], head[i], head[j], (tx, ty, tz + 0.1))


def palm(mb, mats, base, rnd, height=8.0, lean=None, fronds=8):
    """대추야자: 휘어진 줄기(밑이 불룩) + 바깥으로 휘어 늘어지는 잎."""
    x, y, z = base
    la = rnd.random() * math.tau if lean is None else lean
    lm = height * rnd.uniform(0.05, 0.16)
    lx, ly = math.cos(la), math.sin(la)
    N, S = 6, 5
    centers, rings = [], []
    for k in range(N + 1):
        s = k / N
        cx = x + lx * lm * s ** 1.7
        cy = y + ly * lm * s ** 1.7
        cz = z + height * s
        r = 0.3 * (1.0 - 0.42 * s) * (1.45 if k == 0 else (1.15 if k == 1 else 1.0))
        centers.append((cx, cy, cz))
        rings.append([(cx + math.cos(m) * r, cy + math.sin(m) * r, cz) for m in (math.tau * i / S + 0.3 for i in range(S))])
    for k in range(N):
        for i in range(S):
            j = (i + 1) % S
            mb.face(mats["trunk"] if k % 2 == 0 else mats["trunk2"], rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i])
    top = centers[-1]
    for i in range(S):
        j = (i + 1) % S
        mb.face(mats["trunk2"], rings[-1][i], rings[-1][j], (top[0], top[1], top[2] + 0.35))
    for f in range(fronds):
        a = math.tau * f / fronds + rnd.uniform(-0.25, 0.25)
        dx, dy = math.cos(a), math.sin(a)
        sx_, sy_ = -dy, dx
        L_ = rnd.uniform(4.2, 5.6)
        up = 0.9 if f % 2 == 0 else 0.5
        M = 4
        rr = []
        for k in range(M + 1):
            s = k / M
            px = top[0] + dx * L_ * s
            py = top[1] + dy * L_ * s
            pz = top[2] + 0.25 + L_ * (up * s - 0.95 * s * s)
            w = 0.62 * math.sin(math.pi * min(1.0, s * 0.85 + 0.12)) if k < M else 0.0
            rr.append([(px + sx_ * w, py + sy_ * w, pz - 0.05), (px, py, pz + 0.12), (px - sx_ * w, py - sy_ * w, pz - 0.05)])
        mf = mats["frond"] if f % 2 == 0 else mats["frond2"]
        for k in range(M):
            a0, a1 = rr[k], rr[k + 1]
            mb.face(mf, a0[0], a0[1], a1[1], a1[0])
            mb.face(mf, a0[1], a0[2], a1[2], a1[1])
            mb.face(mf, a0[2], a0[0], a1[0], a1[2])
    # 대추 송이
    mb.face(mats["trunk2"], (top[0] + 0.3, top[1], top[2] - 0.2), (top[0] - 0.1, top[1] + 0.3, top[2] - 0.2), (top[0], top[1], top[2] - 1.1))
