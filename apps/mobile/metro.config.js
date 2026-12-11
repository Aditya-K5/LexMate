const { getDefaultConfig } = require('expo/metro-config');
const fs = require('fs');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Watch only mobile workspace, shared packages, and root node_modules (ignore backend uploads/builds)
config.watchFolders = [
  projectRoot,
  path.resolve(monorepoRoot, 'packages'),
  path.resolve(monorepoRoot, 'node_modules'),
].filter((dir) => fs.existsSync(dir));

// 2. Let Metro know where to resolve packages and in what order
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// 3. Explicit emptyModulePath for pnpm monorepo resolution
config.resolver.emptyModulePath = path.resolve(
  monorepoRoot,
  'node_modules/metro-runtime/src/modules/empty-module.js',
);

// 4. Anchor serverRoot to projectRoot during Gradle export:embed and monorepoRoot for Expo Go
const isExportEmbed = process.argv.some((arg) => arg.includes('export:embed'));
config.projectRoot = projectRoot;
config.server = {
  ...(config.server || {}),
  unstable_serverRoot: isExportEmbed ? projectRoot : monorepoRoot,
};
if ('tls' in config.server) {
  delete config.server.tls;
}

module.exports = config;
