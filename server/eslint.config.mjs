// Next 16 removed `next lint`, and ESLint 10 removed `.eslintrc.json`: this
// project's lint script had been pointing at a file ESLint no longer reads,
// which is exactly what the first CI run found. `eslint-config-next` 16 ships
// flat config, so the two presets drop straight in.
import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },
  ...coreWebVitals,
  ...typescript,
  {
    // Last, so it wins: the presets set `version: "detect"`, and
    // `eslint-plugin-react` 7.37 does that detection by walking up from the
    // filename with an API ESLint 10 removed — it crashes rather than
    // falling back. Naming the version skips that path entirely.
    settings: { react: { version: "19.2" } },
    rules: {
      // `const { location: _x, ...rest } = query` is how this codebase drops
      // a field on purpose. Flagging it trains people to delete the discard
      // and keep the field.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];

export default config;
