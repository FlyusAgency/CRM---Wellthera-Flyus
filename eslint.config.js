import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'src/**/*', 'public/**/*', 'wellthera_google_apps_script.js'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
