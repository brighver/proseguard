import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extension = path.join(root, 'extensions', 'vscode');
const dist = path.join(extension, 'dist');
const files = ['src/engine.js', 'src/lint.js', 'src/config.js', 'src/rules/index.js', 'src/rules/commit.js', 'rules/rules.json'];
for (const relative of files) {
  const destination = path.join(dist, relative);
  mkdirSync(path.dirname(destination), { recursive: true });
  copyFileSync(path.join(root, relative), destination);
}
writeFileSync(path.join(dist, 'package.json'), '{"type":"module"}\n');
copyFileSync(path.join(root, 'LICENSE'), path.join(extension, 'LICENSE'));
console.log('Built the proseguard VS Code extension runtime.');
