import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

// The Firebase plugin parses Firestore rules; TypeScript is checked separately
// by `tsc` in the `lint` script.
export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*']
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
