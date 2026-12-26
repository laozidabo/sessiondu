// Generate a portable offline document from the same files used in development.
// Hash the scripts so the bundled app needs no blanket inline-script permission.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8').then(s => s.replace(/\r\n/g, '\n'));
let html = await read('index.html');
const hashes = [];
for (const [tag, name] of html.matchAll(/<script src="([^"]+)"><\/script>/g)) {
  const source = await read(name);
  if (/<\/script/i.test(source)) throw Error('Unexpected closing tag in ' + name);
  hashes.push("'sha256-" + createHash('sha256').update(source).digest('base64') + "'");
  html = html.replace(tag, () => '<script>' + source + '</script>');
}
const styles = await read('src/style.css');
html = html.replace('<link rel="stylesheet" href="src/style.css">', () => '<style>' + styles + '</style>')
  .replace("script-src 'self'", () => 'script-src ' + hashes.join(' '));
if (!hashes.length || html.includes('src="src/') || html.includes('href="src/')) throw Error('Unbundled assets');
await writeFile(new URL('ScrollPatch.html', root), html);
console.log('Built ScrollPatch.html (' + Buffer.byteLength(html) + ' bytes)');
