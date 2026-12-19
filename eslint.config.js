const expo = require('eslint-config-expo/flat');
const { defineConfig } = require('eslint/config');

module.exports = defineConfig([
  expo,
  { ignores: ['.expo/*', 'dist/*', 'ios/*', 'android/*', 'coverage/*'] },
  {
    // The app handles a password: nothing it knows may end up in the phone's log.
    files: ['src/**'],
    rules: { 'no-console': 'error' },
  },
]);
