import globals from 'globals';
import appGlobals from './eslint.globals.json' with { type: 'json' };

// Classic scripts (no modules, no bundler): all public/js files share one
// global scope and must load in the order declared in index.html.
const sharedGlobals = Object.fromEntries(
  appGlobals.map((name) => [name, 'writable'])
);

export default [
  {
    files: ['public/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {
        ...globals.browser,
        ...globals.serviceworker,
        firebase: 'readonly',   // gstatic firebase compat scripts
        XLSX: 'readonly',       // SheetJS lazy-loaded
        google: 'readonly',
        ...sharedGlobals,
      },
    },
    rules: {
      // Core safety rules — errors only, tuned for legacy codebase
      'no-undef': 'error',
      // builtinGlobals:false — top-level decls intentionally redeclare the
      // shared globals listed in eslint.globals.json (cross-file scope)
      'no-redeclare': ['error', { builtinGlobals: false }],
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-unreachable': 'error',
      'no-fallthrough': 'error',
      'no-unsafe-negation': 'error',
      'no-constant-binary-expression': 'error',
      'valid-typeof': 'error',
      // Warnings — useful signal, not blocking
      // no-unused-vars stays off: functions are invoked from inline HTML
      // handlers and cross-file dynamic calls eslint cannot see
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-useless-escape': 'warn',
      'no-prototype-builtins': 'warn',
    },
  },
  {
    files: ['tests/**/*.mjs', 'tools/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Firebase deploy scripts & service worker
    files: ['public/sw.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: { ...globals.browser, ...globals.serviceworker },
    },
    rules: { 'no-undef': 'error' },
  },
  {
    ignores: ['node_modules/**', '.backups/**', 'data/**'],
  },
];
