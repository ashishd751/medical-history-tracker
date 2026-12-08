/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['react-native-gesture-handler/jestSetup'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // Reanimated 4's own mock imports react-native-worklets, which has no Jest native module, so a
  // minimal inert stand-in is used instead. Gesture handlers and animations run on devices (T10).
  moduleNameMapper: {
    '^react-native-reanimated$': '<rootDir>/jest/reanimatedMock.js',
  },
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  // ADR-083: a 12-core machine ran one Jest worker per core, and each worker holds the React Native
  // preset, the testing library and a `node:sqlite` database; peak resident memory was several GB and
  // twice in Phase 7 a worker died (`SIGSEGV` in `rows.test.ts` once, a dead worker in the final gate
  // once) with no assertion failure — the suite passed on a re-run. Half the cores plus recycling a
  // worker whose idle heap passes 512 MB keeps the peak flat without making the gate slow: the full
  // suite still finishes in well under a minute.
  maxWorkers: '50%',
  workerIdleMemoryLimit: '512MB',
};
