const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");
const rnA11y = require("eslint-plugin-react-native-a11y");

module.exports = defineConfig([
  expoConfig,
  {
    plugins: {
      "react-native-a11y": rnA11y,
    },
    rules: {
      "react-native-a11y/has-accessibility-hint": "off",
      "react-native-a11y/has-valid-accessibility-role": "error",
      "react-native-a11y/has-valid-accessibility-state": "error",
      "react-native-a11y/no-nested-touchables": "error",
    },
  },
  {
    files: ["jest.setup.js", "tests/**/*"],
    languageOptions: {
      globals: {
        jest: "readonly",
        describe: "readonly",
        it: "readonly",
        expect: "readonly",
        beforeEach: "readonly",
        afterEach: "readonly",
      },
    },
  },
  {
    ignores: ["dist/*", ".expo/*", "node_modules/*"],
  },
]);
