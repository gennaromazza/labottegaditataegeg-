import { defineConfig } from 'vitest/config'

/** Solo la prova dal vivo contro Spediamo: `npm run test:spediamo` con SPEDIAMO_API_KEY impostata. */
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests-live/**/*.live.test.ts'],
    testTimeout: 90_000,
    hookTimeout: 90_000,
    fileParallelism: false,
  },
})
