import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

// Biến và import thừa do TypeScript chặn (noUnusedLocals). App mobile có cấu hình riêng trong mobile/.
export default tseslint.config(
  { ignores: ['dist/**', 'dist-server/**', 'mobile/**', 'experiments/**', 'docs/**', 'data*/**', 'tmp/**', '**/*.mjs', '**/*.js', '**/*.cjs'] },
  {
    files: ['src/**/*.{ts,tsx}', 'server/**/*.ts'],
    extends: [tseslint.configs.recommended],
    rules: { '@typescript-eslint/no-unused-vars': 'off' },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
)
