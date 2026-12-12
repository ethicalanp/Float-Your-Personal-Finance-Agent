const { withAppBuildGradle } = require("@expo/config-plugins");

const RELEASE_SIGNING_BLOCK = `
// BEGIN FLOAT RELEASE SIGNING (managed by withFloatReleaseSigning.js)
def floatProp = { String name ->
    def envVal = System.getenv(name)
    if (envVal != null && !envVal.trim().isEmpty()) return envVal.trim()
    if (project.hasProperty(name)) {
        def pVal = project.property(name)?.toString()
        if (pVal != null && !pVal.trim().isEmpty()) return pVal.trim()
    }
    return null
}

android {
    signingConfigs {
        release {
            def ksFile = floatProp("FLOAT_KEYSTORE_FILE")
            def ksPass = floatProp("FLOAT_KEYSTORE_PASSWORD")
            def ksAlias = floatProp("FLOAT_KEY_ALIAS")
            def ksKeyPass = floatProp("FLOAT_KEY_PASSWORD")
            if (ksFile != null) {
                storeFile file(ksFile)
                storePassword ksPass
                keyAlias ksAlias
                keyPassword ksKeyPass
            }
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
        }
    }
}

gradle.taskGraph.whenReady { taskGraph ->
    def isReleaseTask = taskGraph.allTasks.any { t ->
        t.name.contains("Release") && (t.name.startsWith("assemble") || t.name.startsWith("bundle") || t.name.startsWith("package"))
    }
    if (isReleaseTask) {
        ["FLOAT_KEYSTORE_FILE", "FLOAT_KEYSTORE_PASSWORD", "FLOAT_KEY_ALIAS", "FLOAT_KEY_PASSWORD"].each { k ->
            if (floatProp(k) == null) {
                throw new GradleException("Missing required release signing config: " + k)
            }
        }
        def apiUrl = System.getenv("EXPO_PUBLIC_API_URL") ?: ""
        if (!apiUrl.startsWith("https://")) {
            throw new GradleException("Release builds require EXPO_PUBLIC_API_URL to start with https:// (got: '" + apiUrl + "')")
        }
    }
}
// END FLOAT RELEASE SIGNING
`;

module.exports = function withFloatReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    if (!contents.includes("BEGIN FLOAT RELEASE SIGNING")) {
      modConfig.modResults.contents = `${contents}\n${RELEASE_SIGNING_BLOCK}`;
    }
    return modConfig;
  });
};
