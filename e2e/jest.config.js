/**
 * Jest for Detox, kept entirely apart from the unit/integration config.
 *
 * Different environment (a real device, not jsdom), different timeouts by an
 * order of magnitude, and no transforms: these files run in Node and talk to
 * the app over a socket. Sharing one config would mean one of the two
 * running under the wrong rules.
 */
module.exports = {
  rootDir: "..",
  testMatch: ["<rootDir>/e2e/**/*.e2e.js"],
  testTimeout: 120000,
  maxWorkers: 1,
  globalSetup: "detox/runners/jest/globalSetup",
  globalTeardown: "detox/runners/jest/globalTeardown",
  reporters: ["detox/runners/jest/reporter"],
  testEnvironment: "detox/runners/jest/testEnvironment",
  verbose: true,
};
