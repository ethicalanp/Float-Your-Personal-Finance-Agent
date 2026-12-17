const { withAndroidManifest } = require("@expo/config-plugins");

/**
 * Expo config plugin to register Android "Share to Float" SEND (text/plain) intent filter
 * on MainActivity so users can share suspicious SMS/WhatsApp/UPI links directly to Protect.
 */
module.exports = function withFloatShareIntent(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (!app || !Array.isArray(app.activity)) return cfg;

    const mainActivity =
      app.activity.find((a) => a.$?.["android:name"] === ".MainActivity") || app.activity[0];
    if (!mainActivity) return cfg;

    mainActivity["intent-filter"] = mainActivity["intent-filter"] || [];
    const alreadyHasSend = mainActivity["intent-filter"].some((f) =>
      (f.action || []).some((a) => a.$?.["android:name"] === "android.intent.action.SEND")
    );
    if (!alreadyHasSend) {
      mainActivity["intent-filter"].push({
        action: [{ $: { "android:name": "android.intent.action.SEND" } }],
        category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
        data: [{ $: { "android:mimeType": "text/plain" } }],
      });
    }
    return cfg;
  });
};
