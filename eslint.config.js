import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist', 'dist-sim', 'coverage', 'node_modules', 'vendor'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser } } },
  { files: ['scripts/**/*.mjs'], languageOptions: { globals: { ...globals.node } } },
  {
    // The simulation, server host and protocol must stay pure: they run in Nakama's JS runtime.
    files: [
      'src/sim/**/*.ts',
      'src/server/**/*.ts',
      'src/net/protocol.ts',
      'src/net/simVersion.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'three',
                'three/*',
                '**/render/**',
                '**/ui/**',
                '**/input/**',
                '**/hub/**',
                '**/game/**',
                '@metaverse/*',
              ],
              message:
                'src/sim, src/server and the protocol must not import Three.js, DOM, render, ui, input, hub or game code.',
            },
          ],
        },
      ],
    },
  },
  {
    // Nakama's goja runtime has no Intl, and its Number#toLocaleString(arg) is toString(radix),
    // so locale APIs throw or differ on the server. Use src/sim/format.ts instead.
    files: ['src/sim/**/*.ts', 'src/server/**/*.ts', 'src/net/**/*.ts', 'src/config/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'Intl', message: 'No Intl in goja (Nakama). Use src/sim/format.ts.' },
      ],
      'no-restricted-properties': [
        'error',
        ...[
          'toLocaleString',
          'toLocaleDateString',
          'toLocaleTimeString',
          'toLocaleUpperCase',
          'toLocaleLowerCase',
          'localeCompare',
        ].map((property) => ({
          property,
          message: `${property} throws or differs in goja (Nakama). Use src/sim/format.ts or a plain comparison.`,
        })),
      ],
    },
  },
  prettier,
);
