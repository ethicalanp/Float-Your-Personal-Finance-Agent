import fs from "fs";
import path from "path";

describe("Android release signing configuration", () => {
  const mobileRoot = path.resolve(__dirname, "..");

  it("registers withFloatReleaseSigning and versionCode in app.json", () => {
    const appJson = JSON.parse(
      fs.readFileSync(path.join(mobileRoot, "app.json"), "utf-8")
    );
    expect(appJson.expo.android.versionCode).toBeGreaterThanOrEqual(1);
    expect(appJson.expo.plugins).toContain("./plugins/withFloatReleaseSigning");
  });

  it("enforces release signing env vars and HTTPS EXPO_PUBLIC_API_URL in plugin", () => {
    const pluginSrc = fs.readFileSync(
      path.join(mobileRoot, "plugins", "withFloatReleaseSigning.js"),
      "utf-8"
    );
    for (const key of [
      "FLOAT_KEYSTORE_FILE",
      "FLOAT_KEYSTORE_PASSWORD",
      "FLOAT_KEY_ALIAS",
      "FLOAT_KEY_PASSWORD",
    ]) {
      expect(pluginSrc).toContain(key);
    }
    expect(pluginSrc).toContain('startsWith("https://")');
    expect(pluginSrc).toContain("GradleException");
  });

  it("ignores keystore and APK binaries in root .gitignore", () => {
    const repoRoot = path.resolve(mobileRoot, "..", "..");
    const gitignore = fs.readFileSync(path.join(repoRoot, ".gitignore"), "utf-8");
    for (const pattern of ["*.apk", "*.aab", "*.keystore", "*.jks"]) {
      expect(gitignore).toContain(pattern);
    }
  });
});
