/**
 * 색 등급 (D1-3): 시간층마다 색조·채도·대비 + 비네트. 후처리 한 번의 패스에서 쓴다.
 * 단계 1 은 두 가지: present(현재, 에서의 여정) · tent(장막, 임종의 액자). origin·memory 는 단계 2 이후.
 */
export interface Grade {
  /** 노출 배수 */
  exposure: number;
  /** 채도 (1 = 그대로) */
  saturation: number;
  /** 대비 (1 = 그대로, 중간 회색 기준) */
  contrast: number;
  /** 어두운 쪽 색조 (곱) */
  shadowTint: [number, number, number];
  /** 밝은 쪽 색조 (곱) */
  highlightTint: [number, number, number];
  /** 비네트 세기 (0..1) */
  vignette: number;
  /** 블룸을 켰을 때 세기 */
  bloom: number;
}

export const GRADES: Record<string, Grade> = {
  present: {
    exposure: 1.0, saturation: 0.92, contrast: 1.06,
    shadowTint: [0.94, 0.97, 1.06], highlightTint: [1.05, 1.0, 0.93],
    vignette: 0.22, bloom: 0.25,
  },
  tent: {
    exposure: 1.05, saturation: 0.86, contrast: 1.14,
    shadowTint: [0.86, 0.93, 1.12], highlightTint: [1.1, 0.98, 0.84],
    vignette: 0.48, bloom: 0.45,
  },
};

export function gradeOrDefault(name: string | null | undefined): [string, Grade] {
  return name && GRADES[name] ? [name, GRADES[name]] : ['present', GRADES.present];
}
