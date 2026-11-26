/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  // 14개 무대를 모두 짓는 테스트는 부하 시 기본 5초를 넘긴다 — 전역 제한을 넉넉히
  // 무대(복셀) 빌드가 무거운 테스트가 많아, 코어 수만큼 워커를 띄우면 메모리 압박으로 전체가 수십 배 느려진다(시간 초과).
  // 워커 3개로 제한: 이 저장소 기준 약 45초에 전체가 끝난다
  test: { testTimeout: 60000, maxWorkers: 3, minWorkers: 1 },
  build: {
    target: mode === 'android' ? 'chrome80' : 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) {
            return 'three';
          }
        },
      },
    },
  },
}));
