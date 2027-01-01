import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['**/dist/', 'reference/', 'test-results/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ['scripts/*.js'], languageOptions: { globals: { process: false, console: false } } },
  { files: ['{apps,tests}/web/**/*.{ts,tsx}'], extends: [reactHooks.configs.flat.recommended] },
);
