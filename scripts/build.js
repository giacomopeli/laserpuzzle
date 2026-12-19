// Unisce motore e interfaccia in un'unica pagina: LaserPuzzle.html
// La versione sta solo in package.json: da qui arriva a pagina, exe e README.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), file = (...p) => path.join(root, ...p);
const read = (...p) => fs.readFileSync(file(...p), 'utf8');
const version = JSON.parse(read('package.json')).version;

const core = read('src', 'core.js').replace(/if \(typeof module[^\n]*\n/, '');
const page = read('src', 'interfaccia.html');
for (const s of ['/*__CORE__*/', '__VERSIONE__']) if (!page.includes(s)) throw new Error(`Segnaposto ${s} assente in interfaccia.html`);
fs.writeFileSync(file('LaserPuzzle.html'), page.replaceAll('__VERSIONE__', version).replace('/*__CORE__*/', () => core));

fs.writeFileSync(file('windows', 'versione.txt'), version + '\n');
fs.writeFileSync(file('windows', 'Versione.cs'), `[assembly: System.Reflection.AssemblyVersion("${version}.0")]\n`);
fs.writeFileSync(file('README.md'), read('README.md')
  .replace(/releases\/download\/v[\d.]+\/LaserPuzzle-[\d.]+\.(exe|html)/g, `releases/download/v${version}/LaserPuzzle-${version}.$1`)
  .replace(/LaserPuzzle-\d+\.\d+\.\d+\.(exe|html)/g, `LaserPuzzle-${version}.$1`));
console.log(`LaserPuzzle ${version}: creato LaserPuzzle.html (${Math.round(fs.statSync(file('LaserPuzzle.html')).size / 1024)} KB)`);
