import { readFile, writeFile } from 'node:fs/promises';

const read = file => readFile(new URL('../src/' + file, import.meta.url), 'utf8');
const engine = (await Promise.all(['record.mjs','core.mjs','demo.mjs','worker.js'].map(read)))
  .join('\n').replace("import {inspectLine} from './record.mjs';", '').replace(/^export function /gm, 'function ');
const view = await read('view.js');
if (/<\/script/i.test(engine + view)) throw new Error('Unexpected script end tag');
const output = (await read('shell.html'))
  .replace('/* ENGINE */', () => engine)
  .replace('/* STYLES */', await read('style.css'))
  .replace('/* VIEW */', () => view);
const target = new URL('../sessiondu.html', import.meta.url);
if (process.argv.includes('--check')) {
  if (output !== await readFile(target, 'utf8')) throw new Error('Rebuild with node browser/scripts/build.mjs');
} else {
  await writeFile(target, output);
}
