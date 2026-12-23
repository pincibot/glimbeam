// Collects the licence text of everything that ships with the game.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const seen = new Map();
function add(name) {
  const dir = `node_modules/${name}`;
  if (seen.has(name) || !existsSync(`${dir}/package.json`)) return;
  const p = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
  seen.set(name, `${p.name} ${p.version} (${p.license})\n${'='.repeat(60)}\n${file ? readFileSync(`${dir}/${file}`, 'utf8').trim() : `Licence: ${p.license}. ${typeof p.repository === 'string' ? p.repository : p.repository?.url ?? ''}`}`);
  for (const d of Object.keys(p.dependencies ?? {})) add(d);
}
Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies).forEach(add);
writeFileSync('public/third-party-notices.txt', `Glimbeam uses these open source parts. Thank you to their authors.\n\n${[...seen.values()].join('\n\n\n')}\n`);
console.log(seen.size, 'notices');
for (const [n, t] of seen) if (/\nLicence: /.test(t)) console.log('no licence file:', n);
