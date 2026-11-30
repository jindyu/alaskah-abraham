import type * as THREE from 'three';
import { shotMark } from '../../scenes/shotMark';

/**
 * 행동 샷 표식 (tools/qa/book1Shots.json 의 chNN_kit): 대표 조작이 돌고 구도가 잡힌 순간 한 번.
 * 대상 이름은 샷 리스트의 subjects 이름 그대로 (주인공은 'player'). 플레이어가 없으면(테스트 대역) 아무것도 하지 않는다.
 */
export function kitShot(ch: number, player: { root: THREE.Object3D } | null | undefined, target: THREE.Object3D | null | undefined, name: string): void {
  if (!player || !target) return;
  shotMark(`ch${String(ch).padStart(2, '0')}_kit`, [player.root, target], ['player', name]);
}
