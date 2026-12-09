import { build, Platform, Arch } from 'electron-builder';
import path from 'node:path';
process.env.ELECTRON_BUILDER_CACHE = path.resolve('.cache/electron-builder');
process.env.ELECTRON_CACHE = path.resolve('.cache/electron');
await build({ targets: Platform.WINDOWS.createTarget(['zip'], Arch.x64), config: {
  appId: 'com.promptmanager.desktop', productName: 'Prompt Manager',
  directories: { output: 'release' },
  files: ['dist/index.html', 'dist/assets/**/*', 'desktop-dist/*.cjs', 'package.json', '!node_modules/**/*'],
  extraMetadata: { main: 'desktop-dist/main.cjs', dependencies: {} },
  asar: true, npmRebuild: false,
  win: { icon: 'assets/icon.ico', signAndEditExecutable: false, artifactName: 'Prompt-Manager-${version}-win-x64.${ext}' },
  publish: null,
} });
