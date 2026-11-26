import { isGoal, type Interactions } from '../systems/interaction';

/** 안내 대상의 위치·높이·문구 (호출하는 쪽이 객체 하나를 재사용한다) */
export interface GuidanceTarget {
  x: number;
  z: number;
  height: number;
  label: string;
}

/** 안전망 상호작용의 id (createGame.addContinueInteraction 과 같은 값) */
export const SAFETY_NET_ID = 'story_continue';

/**
 * 플레이어 (px, pz) 에서 가장 가까운, 지금 할 수 있는(label 이 null 이 아닌) 상호작용을 out 에 채운다 (순수).
 * 우선순위: (1) 필수 단계로 표시된(goal) 대상 중 가장 가까운 것 → (2) 그 밖의 실제 상호작용 중 가장 가까운 것 → (3) '다음 이야기로'(안전망).
 * goal 표시가 하나도 없는 장은 예전과 같다 (이미 끝낸 일·구경거리도 가장 가까우면 가리킴).
 * 후보가 없으면 false (out 은 그대로).
 */
export function findGuidanceTarget(interactions: Interactions, px: number, pz: number, out: GuidanceTarget): boolean {
  let bestD = Infinity;
  let found = false;
  /** 지금 고른 후보의 등급: 0 안전망, 1 일반, 2 필수 단계 */
  let tier = -1;
  for (const it of interactions.values()) {
    const t = it.id === SAFETY_NET_ID ? 0 : isGoal(it) ? 2 : 1;
    if (t < tier) continue;
    const label = it.label();
    if (label === null) continue;
    if (t > tier) { tier = t; bestD = Infinity; } // 더 높은 등급이 나오면 아래 등급 후보는 버림
    const pos = it.pos();
    const dx = pos.x - px;
    const dz = pos.z - pz;
    const d = dx * dx + dz * dz;
    if (d < bestD) {
      bestD = d;
      out.x = pos.x;
      out.z = pos.z;
      out.height = it.height;
      out.label = label;
      found = true;
    }
  }
  return found;
}
