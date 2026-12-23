// The rules are about mistakes, not style.
import js from '@eslint/js'
import globals from 'globals'
export default [
  { ignores: ['**/vendor/**', '.venv/**', 'node_modules/**'] },
  { ...js.configs.recommended, languageOptions: { ecmaVersion: 2025, sourceType: 'module', globals: { ...globals.browser, ...globals.node } } },
  { rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', ignoreRestSiblings: true }], 'no-control-regex': 'off', 'no-loss-of-precision': 'off' } },
  { files: ['**/sw.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['**/sw.template.js'], languageOptions: { globals: { ...globals.serviceworker, __SHELL__: 'readonly' } } },
]
