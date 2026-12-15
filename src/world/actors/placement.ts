import { Quaternion, Vector3, type Object3D } from 'three';
import type { Marker } from '../stage/markers.ts';

/**
 * 마커(R14: Blender 빈 객체, 로컬 +Y = 앞, +Z = 위) 에 인물을 놓는다.
 * 인물은 glTF +Z 를 보고, 마커의 앞은 glTF -Z(= Blender +Y 를 glTF 로 바꾼 것)이므로 마커 회전에 Y 180° 를 더해 앞을 맞춘다.
 * 마커에 회전이 없으면(항등) 인물은 glTF -Z 를 향한다.
 */
export interface ActorPlacement {
  /** 마커 앞 기준 추가 회전 (도, 위에서 봐서 반시계가 +) */
  yawDeg?: number;
  /** 월드 좌표 이동 (m) */
  dx?: number;
  dy?: number;
  dz?: number;
}

const Y_AXIS = new Vector3(0, 1, 0);
const tmpQ = new Quaternion();

export function placeActor(target: Object3D, marker: Marker, cfg: ActorPlacement = {}): void {
  target.position.set(marker.position.x + (cfg.dx ?? 0), marker.position.y + (cfg.dy ?? 0), marker.position.z + (cfg.dz ?? 0));
  target.quaternion.copy(marker.quaternion);
  target.quaternion.multiply(tmpQ.setFromAxisAngle(Y_AXIS, Math.PI + ((cfg.yawDeg ?? 0) * Math.PI) / 180));
  target.updateMatrixWorld(true);
}
