const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [
  path.resolve(monorepoRoot, "packages/ui-tokens"),
  path.resolve(monorepoRoot, "packages/api-client"),
];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules"),
];

config.resolver.extraNodeModules = {
  "@float/ui-tokens": path.resolve(monorepoRoot, "packages/ui-tokens"),
  "@float/api-client": path.resolve(monorepoRoot, "packages/api-client"),
};

config.resolver.unstable_enableSymlinks = true;

module.exports = config;
