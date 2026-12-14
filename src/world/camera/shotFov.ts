/**
 * 구도 카메라의 시야각 (D1-7).
 * 구도는 가로 화면(DESIGN_ASPECT)에서 세로 시야각으로 정한다. 화면이 그보다 좁으면(세로 화면 등)
 * 가로 폭이 그대로 보이도록 세로 시야각을 넓힌다. 너무 넓어지면 MAX_VFOV 에서 멈춘다.
 */
export const DESIGN_ASPECT = 16 / 9;
export const MAX_VFOV = 100;
export const DEFAULT_SHOT_FOV = 45;

const DEG = Math.PI / 180;

export function fitVerticalFov(designVfov: number, aspect: number, designAspect = DESIGN_ASPECT, maxVfov = MAX_VFOV): number {
  if (!(aspect > 0) || aspect >= designAspect) return designVfov;
  const halfH = Math.atan(Math.tan((designVfov * DEG) / 2) * designAspect);
  const v = (2 * Math.atan(Math.tan(halfH) / aspect)) / DEG;
  return Math.min(v, maxVfov);
}

/** 마커 사용자 속성에서 시야각을 읽는다 (없거나 이상하면 기본값). */
export function shotFovFromProps(props: Record<string, unknown>): number {
  const f = props.fov;
  return typeof f === 'number' && f > 5 && f < 120 ? f : DEFAULT_SHOT_FOV;
}
