module.exports = {
  preset: "jest-expo",
  testTimeout: 45000,
  maxWorkers: 2,
  moduleDirectories: ["node_modules", "<rootDir>/node_modules"],
  setupFilesAfterEnv: ["<rootDir>/jest.setup.js"],
  testMatch: ["<rootDir>/tests/**/*.test.(ts|tsx)"],
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|lucide-react-native|@float/.*)",
  ],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
    "^@float/api-client$": "<rootDir>/../../packages/api-client/src/index.ts",
    "^@float/ui-tokens$": "<rootDir>/../../packages/ui-tokens/src/index.ts",
  },
};
