const expoPreset = require("jest-expo/jest-preset");
const jsTransformer = expoPreset.transform["\\.[jt]sx?$"];

/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  setupFilesAfterEnv: ["./jest.setup.ts"],
  // The backend (server/) has its own test runner (node:test); keep it out of
  // the app's Jest run.
  testPathIgnorePatterns: ["/node_modules/", "/server/"],
  modulePathIgnorePatterns: ["/server/"],
  moduleNameMapper: {
    "\\.css$": "<rootDir>/__mocks__/fileMock.js",
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  transform: {
    ...expoPreset.transform,
    "\\.mjs$": jsTransformer,
  },
  transformIgnorePatterns: [
    "<rootDir>/node_modules/.pnpm/(?!(?:react-native(?:-.+)?|@react-native\\+[^@]+|expo(?:-.+)?|@expo\\+[^@]+|zustand|msw|rettime|until-async|@open-draft\\+[^@]+|@bundled-es-modules\\+[^@]+|strict-event-emitter|outvariant)@)",
    "node_modules/(?!.pnpm|react-native|react-native-.+|@react-native|expo|expo-.+|@expo|zustand|msw|rettime|until-async|@open-draft|@bundled-es-modules|strict-event-emitter|outvariant)",
  ],
  testMatch: ["**/__tests__/**/*.test.[jt]s?(x)"],

  /**
   * Measure every source file, not only the ones a test happened to import.
   *
   * Without this, coverage is computed over the loaded modules alone, so a
   * file nobody tests is simply absent from the report and the percentage
   * goes *up* the more code is left untested. That is the opposite of what
   * the number is for.
   */
  collectCoverageFrom: [
    "src/**/*.{ts,tsx}",
    "!src/**/*.d.ts",
    // Route files are one-line re-exports of a screen; the screen is what
    // has behaviour worth covering.
    "!src/app/**",
    // The dev-only component gallery.
    "!src/**/playground.tsx",
    // Barrels: re-exports with nothing to execute.
    "!src/**/index.ts",
    /**
     * The platform boundary.
     *
     * Each of these exists so the rest of the app never imports the native
     * module behind it — the Stripe sheet, the socket, the image picker, the
     * OS location prompt. Every test replaces them with a double *by
     * design*, so "covering" them would mean asserting that someone else's
     * SDK works. What matters about them is the contract, and that is
     * covered where the doubles are used.
     */
    "!src/features/chat/lib/chat-socket.ts",
    "!src/features/payments/lib/stripe-checkout.ts",
    "!src/features/profile/lib/pick-avatar.ts",
    "!src/features/notifications/lib/notification-handler.ts",
    "!src/features/notifications/lib/push-token.ts",
    "!src/shared/lib/device-location.ts",
    "!src/shared/lib/image-picker.ts",
    "!src/shared/lib/file-upload*.ts",
    "!src/features/services/lib/pick-service-image.ts",
    // Type-only modules: nothing compiles out of them to run.
    "!src/features/*/domain/types.ts",
  ],

  /**
   * The floor, enforced.
   *
   * **Critical** here means the code that decides things: domain use-cases
   * and validation, the stores, the query layer, the pure libs and the
   * hooks. Those get 80%. Screens are held lower on purpose — their
   * uncovered lines are mostly layout branches, and a high bar there buys
   * tests written to the number rather than to the behaviour.
   *
   * Branches sit below statements everywhere. Most of what is missing is
   * `??` fallbacks on API fields that the server always sends; the bar is
   * set where it locks in today's level rather than at a number that would
   * be met by asserting defaults.
   */
  coverageThreshold: {
    /**
     * What is left after the globs below claim their files: screens,
     * components and the two notification hooks. Jest removes a file from
     * the global pool as soon as a path key matches it, so this number is
     * the *UI* floor, not the project's.
     */
    global: {
      statements: 65,
      branches: 60,
      functions: 55,
      lines: 65,
    },
    "./src/features/*/domain/**/*.ts": {
      statements: 80,
      branches: 60,
      functions: 80,
      lines: 80,
    },
    "./src/features/*/stores/**/*.ts": {
      statements: 80,
      branches: 60,
      functions: 80,
      lines: 80,
    },
    "./src/features/*/queries/**/*.ts": {
      statements: 80,
      branches: 50,
      functions: 80,
      lines: 80,
    },
    "./src/features/*/lib/**/*.ts": {
      statements: 80,
      branches: 70,
      functions: 80,
      lines: 80,
    },
    "./src/shared/lib/**/*.ts": {
      statements: 80,
      branches: 70,
      functions: 80,
      lines: 80,
    },
    "./src/shared/stores/**/*.ts": {
      statements: 80,
      branches: 70,
      functions: 80,
      lines: 80,
    },
  },
  testEnvironmentOptions: {
    // MSW recommends clearing RN custom export conditions so Jest resolves CJS builds.
    customExportConditions: [""],
  },
  testEnvironment: "jest-fixed-jsdom",
};
