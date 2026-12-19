/** @type {Detox.DetoxConfig} */
module.exports = {
  /**
   * Detox runs the real app on a real device, through the real network.
   *
   * That is the whole point and also the whole cost: it is the only layer
   * that can catch "the screens are each fine and the flow between them is
   * broken", and it is slow, native and tied to a built APK. The Jest suites
   * stay the first line; this is for the handful of paths that only exist
   * when the pieces are assembled.
   *
   * Android only. There is no iOS entry because the machine this is
   * developed on is Windows, and a config nobody can run is a config that
   * rots.
   */
  testRunner: {
    args: {
      $0: "jest",
      config: "e2e/jest.config.js",
    },
    jest: {
      // One e2e case can legitimately take a minute: a cold app start plus a
      // round trip to a real backend.
      setupTimeout: 120000,
    },
  },

  apps: {
    "android.debug": {
      type: "android.apk",
      binaryPath:
        "android/app/build/outputs/apk/debug/app-debug.apk",
      // Detox needs the instrumentation APK as well as the app itself.
      build:
        "cd android && gradlew.bat assembleDebug assembleAndroidTest -DtestBuildType=debug",
      reversePorts: [8081],
    },
    "android.release": {
      type: "android.apk",
      binaryPath:
        "android/app/build/outputs/apk/release/app-release.apk",
      build:
        "cd android && gradlew.bat assembleRelease assembleAndroidTest -DtestBuildType=release",
    },
  },

  devices: {
    emulator: {
      type: "android.emulator",
      device: {
        // The AVD this project is developed against. CI overrides it with
        // whatever the runner created.
        avdName: process.env.DETOX_AVD_NAME || "Phone",
      },
    },
    attached: {
      type: "android.attached",
      device: { adbName: process.env.DETOX_ADB_NAME || ".*" },
    },
  },

  configurations: {
    "android.emu.debug": {
      device: "emulator",
      app: "android.debug",
    },
    "android.emu.release": {
      device: "emulator",
      app: "android.release",
    },
    /**
     * For a device already running, which is how this is driven locally: the
     * emulator is usually up and rebooting it costs more than the test.
     *
     * **Use the release one.** A development build is hostile to Detox: the
     * dev client opens its own server picker instead of the app, its
     * floating menu button sits on top of the UI's top-right corner and eats
     * taps there, and the developer-menu sheet it opens covers everything
     * until someone dismisses it. All three were hit in practice; none are
     * the app's fault, and none can be worked around from the test.
     */
    "android.attached.release": {
      device: "attached",
      app: "android.release",
    },
    "android.attached.debug": {
      device: "attached",
      app: "android.debug",
    },
  },
};
