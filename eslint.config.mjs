import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated / vendored artifacts in public/ (Serwist service worker and
    // bundled PDF.js workers). These are build outputs, not hand-written source.
    "public/sw.js",
    "public/**/*.min.mjs",
    "public/pdf/**",
    "ds-bundle/**",
    "supabase/.temp/**",
    // Agent scratch space: `.claude/worktrees/*` are FULL second checkouts of
    // this repo (their own node_modules, their own generated public/sw.js and
    // bundled PDF.js workers). Linting them reports errors from vendored build
    // output that no longer exists on this branch, and from whatever stale
    // commit the worktree sits on — never from the code under review. CI checks
    // out a clean tree and never sees them, so only local runs were wrong.
    // Mirrors the same exclusion vitest already carries (vitest.config.ts).
    ".claude/**",
    // Bundled scripts (esbuild output of a scripts/*.ts, committed so the box
    // can run it with plain `node`, e.g. scripts/sync-all-to-koha.bundle.cjs).
    // Generated, not hand-written — and a .cjs is outside the files the
    // react-hooks plugin is registered for, so the rules block below made
    // ESLint crash on it ("could not find plugin react-hooks").
    "scripts/**/*.bundle.cjs",
    // A fragment of the mockup's script, kept to read timings from. It is not a
    // module and nothing imports it.
    "docs/journals-redesign/motion/reference.js",
  ]),
  {
    // These rules flag patterns that are either intentional (dynamic Supabase
    // query-result rows) or working as-is in production (React effect/render
    // patterns). Keep them visible as warnings rather than blocking CI; they can
    // be tightened incrementally without a risky large-scale refactor.
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/refs": "warn",
    },
  },
]);

export default eslintConfig;
