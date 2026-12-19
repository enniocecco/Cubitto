module.exports = {
  rootDir: '../..',
  testMatch: ['<rootDir>/test/server/*.test.ts'],
  testEnvironment: 'node',
  transform: { '\\.[jt]sx?$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testTimeout: 180_000,
  verbose: true,
  watchman: false,
};
