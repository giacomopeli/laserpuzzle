// Crea site/index.html: LaserPuzzle.html più i tag che servono solo al sito
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), page = fs.readFileSync(path.join(root, 'LaserPuzzle.html'), 'utf8');
const head = fs.readFileSync(path.join(__dirname, 'sito-head.html'), 'utf8').trim();
if (!page.includes('<meta charset="UTF-8">\n')) throw new Error('Intestazione della pagina non trovata');
fs.mkdirSync(path.join(root, 'site'), { recursive: true });
fs.writeFileSync(path.join(root, 'site', 'index.html'), page.replace('<meta charset="UTF-8">\n', m => m + head + '\n'));
console.log('Creato site/index.html');
