const { withAndroidManifest } = require("@expo/config-plugins");

const SMS_PERMISSIONS = [
  "android.permission.READ_SMS",
  "android.permission.RECEIVE_SMS",
  "android.permission.POST_NOTIFICATIONS",
];

module.exports = function withFloatSmsPermissions(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    if (!manifest["uses-permission"]) {
      manifest["uses-permission"] = [];
    }
    const existing = new Set(
      manifest["uses-permission"].map((item) => item?.$?.["android:name"]).filter(Boolean)
    );
    for (const perm of SMS_PERMISSIONS) {
      if (!existing.has(perm)) {
        manifest["uses-permission"].push({
          $: { "android:name": perm },
        });
      }
    }
    return modConfig;
  });
};
