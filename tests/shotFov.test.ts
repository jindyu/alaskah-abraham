import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOT_FOV, fitVerticalFov, MAX_VFOV, shotFovFromProps } from '../src/world/camera/shotFov.ts';

const hfov = (v: number, aspect: number) => (2 * Math.atan(Math.tan((v * Math.PI) / 360) * aspect) * 180) / Math.PI;

describe('구도 카메라 시야각', () => {
  it('가로 화면(16:9 이상)에서는 그대로', () => {
    expect(fitVerticalFov(40, 16 / 9)).toBe(40);
    expect(fitVerticalFov(40, 21 / 9)).toBe(40);
  });

  it('좁은 화면에서는 가로 시야가 16:9 때와 같게 넓힌다', () => {
    const design = hfov(40, 16 / 9);
    expect(hfov(fitVerticalFov(40, 4 / 3), 4 / 3)).toBeCloseTo(design, 6);
    expect(hfov(fitVerticalFov(30, 1), 1)).toBeCloseTo(hfov(30, 16 / 9), 6);
  });

  it('세로 화면에서 너무 넓어지면 상한에서 멈춘다', () => {
    expect(fitVerticalFov(52, 390 / 844)).toBe(MAX_VFOV);
    expect(fitVerticalFov(30, 390 / 844)).toBeLessThan(MAX_VFOV);
  });

  it('마커 속성의 fov, 없거나 이상하면 기본값', () => {
    expect(shotFovFromProps({ fov: 35 })).toBe(35);
    expect(shotFovFromProps({})).toBe(DEFAULT_SHOT_FOV);
    expect(shotFovFromProps({ fov: 'wide' })).toBe(DEFAULT_SHOT_FOV);
    expect(shotFovFromProps({ fov: 170 })).toBe(DEFAULT_SHOT_FOV);
  });
});
