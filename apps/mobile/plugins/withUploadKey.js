const { withAppBuildGradle } = require("expo/config-plugins");

// A release is signed with Weered's upload key when scripts/build.sh hands it
// over, and with the debug key otherwise (a test build on this machine). Expo
// writes android/ afresh each time, so this puts it back.
const DEBUG_RELEASE = `            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug`;

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    const before = c.modResults.contents;
    const after = before
      .replace(
        "    signingConfigs {\n",
        `    signingConfigs {
        upload {
            if (System.getenv("WEERED_UPLOAD_STORE")) {
                storeFile file(System.getenv("WEERED_UPLOAD_STORE"))
                storePassword System.getenv("WEERED_UPLOAD_PASSWORD")
                keyAlias "upload"
                keyPassword System.getenv("WEERED_UPLOAD_PASSWORD")
            }
        }
`,
      )
      .replace(
        DEBUG_RELEASE,
        `            signingConfig System.getenv("WEERED_UPLOAD_STORE") ? signingConfigs.upload : signingConfigs.debug`,
      );
    if (!after.includes("signingConfigs.upload : ") || !after.includes("        upload {"))
      throw new Error("withUploadKey: Expo's build.gradle has changed; nothing would be signed");
    c.modResults.contents = after;
    return c;
  });
