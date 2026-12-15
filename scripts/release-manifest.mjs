import { installers,releaseText } from '../src/distribution.js';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const output = new URL('release/v' + version + '/', root);
const lines = [];
for (const {name:filename} of installers('v'+version)) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(new URL(filename, output))) hash.update(chunk);
  lines.push(hash.digest('hex') + '  ' + filename);
}
await copyFile(new URL('desktop/使用说明.txt', root), new URL('使用说明.txt', output));
await writeFile(new URL('SHA256SUMS.txt', output), lines.join('\n') + '\n');
await writeFile(new URL('Release.md',output),releaseText('v'+version));
console.log(lines.join('\n'));
