const { getDefaultConfig } = require("expo/metro-config");

// This folder stands alone (pnpm-workspace.yaml): nothing is shared with the
// rest of the repo, so Metro has no reason to look outside it.
module.exports = getDefaultConfig(__dirname);
