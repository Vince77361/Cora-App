import { defineConfig } from 'vitest/config';

export default defineConfig({
  // .tsx 컴포넌트를 import하는 테스트도 돌도록 React 17+ 자동 JSX 변환을 쓴다.
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
