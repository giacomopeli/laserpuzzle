// Prove in un browser vero (Chrome, Chromium o Edge):
//  1. SVG e DXF esportati hanno le stesse misure e gli stessi tracciati
//  2. i comandi dell'interfaccia fanno quello che devono
const C = require('../src/core.js'), fs = require('fs'), os = require('os'), path = require('path');
const { execFile } = require('child_process'), { pathToFileURL } = require('url');
const root = path.join(__dirname, '..');
const found = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'].find(p => p && fs.existsSync(p));
if (!found) { console.error('Nessun browser trovato: indica il percorso nella variabile CHROME'); process.exit(1); }

/* ---- 1. Esportazioni ---- */
const D={type:'classic',w:200,h:150,cols:6,rows:4,diameter:200,rings:3,sectors:6,hub:28,hole:8,adaptive:true,pieces:30,regular:50,band:42,breaks:15,symmetry:true,engrave:true,hexEdge:'trim',hexRegular:false,radius:4,tabStyle:'classic',tabSize:20,jitter:4,seed:42,wall:2,frame:true,frameW:12,base:true,kerfOn:false,kerf:.15,kerfMode:'single',clearance:.05,spacing:3,numbers:true,numSize:5};
// parser DXF indipendente: lunghezza e ingombro per livello
function dxf(t){const l=t.trim().split(/\r?\n/);if(l.length%2)throw 'righe dispari';const g=[];for(let i=0;i<l.length;i+=2)g.push([+l[i],l[i+1]]);if(g.at(-1)[1]!=='EOF')throw 'EOF';
const E=[];let P=null,V=null;for(const [c,v] of g){if(c===0){if(v==='POLYLINE'){P={v:[],c:0,layer:''};E.push(P);V=null}else if(v==='VERTEX'){V={b:0};P.v.push(V)}else if(v==='SEQEND'){P=null;V=null}continue}if(!P)continue;if(V){if(c===10)V.x=+v;if(c===20)V.y=+v;if(c===42)V.b=+v}else{if(c===8)P.layer=v;if(c===70)P.c=+v&1}}
const R={len:{},box:[1e9,1e9,-1e9,-1e9],n:E.length};for(const p of E){const n=p.v.length;for(let i=0;i<(p.c?n:n-1);i++){const a=p.v[i],b=p.v[(i+1)%n],d=Math.hypot(b.x-a.x,b.y-a.y);let L=d;if(a.b){const th=4*Math.atan(a.b),r=d/2/Math.sin(Math.abs(th)/2);L=r*Math.abs(th);
 const mx=(a.x+b.x)/2,my=(a.y+b.y)/2,s=a.b*d/2;const q=[mx+(b.y-a.y)/d*s,my-(b.x-a.x)/d*s];R.box=[Math.min(R.box[0],q[0]),Math.min(R.box[1],q[1]),Math.max(R.box[2],q[0]),Math.max(R.box[3],q[1])]}
R.len[p.layer]=(R.len[p.layer]||0)+L;R.box=[Math.min(R.box[0],a.x),Math.min(R.box[1],a.y),Math.max(R.box[2],a.x),Math.max(R.box[3],a.y)]}}return R}
const out=[];for(const type of ['classic','hex','natural','circular','celtic','voronoi'])for(const k of [0,1,2]){const p={...D,type:type==='natural'?'hex':type,hexEdge:type==='natural'?'natural':'trim',kerfOn:k>0,kerfMode:k===2?'separate':'single'};const d=C.compose(C.generate(p)),r=dxf(C.toDXF(d));
out.push({n:type+k,W:d.W,H:d.H,len:r.len,svg:C.toSVG(d),box:r.box.map(v=>+v.toFixed(3)),num:r.n,items:d.items.length})}
const exportPage = ('<body><pre id=o></pre><script>const T='+JSON.stringify(out)+`;let s='',ko=0;for(const t of T){const d=document.createElement('div');d.innerHTML=t.svg.replace(/^<\\?.*\\n/,'');document.body.append(d);const v=d.querySelector('svg');const bb=v.getBBox();const px=v.getBoundingClientRect();const L={};d.querySelectorAll('g').forEach(g=>{L[g.id]=[...g.querySelectorAll('path')].reduce((a,p)=>a+p.getTotalLength(),0)});
let e=0;for(const k in t.len)e=Math.max(e,Math.abs(t.len[k]/L[k]-1));const mm=px.width/96*25.4;const bad=e>2e-3||Math.abs(mm-t.W)>.05||Math.abs(bb.x+bb.width-t.box[2])>.02||Math.abs(bb.x-t.box[0])>.02||Math.abs(bb.height-(t.box[3]-t.box[1]))>.02||Object.keys(t.len).length!=Object.keys(L).length||t.num!=t.items;ko+=bad;s+=(bad?'KO ':'ok ')+t.n+' foglio '+t.W.toFixed(2)+'x'+t.H.toFixed(2)+' svg reale '+mm.toFixed(2)+'mm box svg '+[bb.x,bb.y,bb.width,bb.height].map(x=>x.toFixed(2))+' dxf '+t.box+' scarto lungh '+(e*100).toFixed(3)+'%\\n';d.remove()}document.getElementById('o').textContent=s+'KO='+ko;</script>`);

/* ---- 2. Interfaccia ---- */
let h = fs.readFileSync(path.join(root, 'LaserPuzzle.html'), 'utf8');
h=h.replace('</body>',()=>`<script>
const R=[],$=i=>document.getElementById(i),w=ms=>new Promise(r=>setTimeout(r,ms)),T=(n,c)=>R.push((c?'ok ':'KO ')+n);
window.onerror=(m)=>R.push('KO errore '+m);const dl=[];const oc=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){dl.push(this.download)};
const set=(id,v,ev='input')=>{const e=$(id);if(e.type==='checkbox')e.checked=v;else e.value=v;e.dispatchEvent(new Event(ev,{bubbles:true}))};
(async()=>{const res=()=>$('res').textContent,conc=()=>$('h__conc').textContent;
console.warn=m=>R.push('KO '+m);set('lang','it','change');
T('kerf disabilitato all avvio',$('s_kerf').disabled&&$('f_kerf').disabled);
set('f_kerfOn',true,'change');await w(400);T('interruttore abilita il cursore',!$('s_kerf').disabled);
set('s_kerf',.3);await w(400);T('kerf linea unica cambia il foglio',res().includes('224,3 × 174,3'));
document.querySelector('[data-v=separate]').click();await w(600);T('pezzi separati',!$('w_clearance').hidden&&!res().includes('224,3 × 174,3'));
set('f_kerfOn',false,'change');await w(400);T('kerf spento torna nominale',res().includes('224 × 174'));
for(const [r,f] of [[0,12],[10,12],[10,25.5],[25,5]]){set('f_radius',r);set('f_frameW',f);await w(400);R.push('-- '+r+'/'+f+': '+conc())}
set('f_radius',4);set('f_frameW',12);
$('auto').click();set('f_cols',8);await w(400);T('manuale: in sospeso, non ricalcola',document.body.classList.contains('pending')&&res().startsWith('Pezzi24'));
$('recalc').click();await w(100);T('Ricalcola applica',!document.body.classList.contains('pending')&&res().startsWith('Pezzi32'));
$('auto').click();const s=$('f_seed').value;$('vary').click();await w(200);T('nuova variante',$('f_seed').value!==s);
set('f_cols',999);T('valore fuori limite segnalato',$('f_cols').parentNode.classList.contains('bad'));set('f_cols',999,'change');await w(900);T('riportato al limite',$('f_cols').value==='40');
T('numeri spenti: cursore disabilitato',$('s_numSize').disabled&&!$('lay').textContent.includes('Numeri'));set('f_numbers',true,'change');await w(900);T('numeri accesi: livello presente',!$('s_numSize').disabled&&$('lay').textContent.includes('Numeri'));
for(const t of ['hex','circular','celtic','voronoi','classic']){document.querySelector('[data-k=type][data-v='+t+']').click();await w(900);T('tipo '+t+' '+[...document.querySelectorAll('#chk b')].map(b=>b.textContent).join(', '),!document.querySelector('#chk .err'))}
$('svg').click();$('dxf').click();T('export '+dl.join(' '),dl.length===2);
$('help').click();T('guida',$('dlg').open);$('dlg').close();
$('lang').focus();set('lang','en','change');T('inglese: pannelli e guida',document.documentElement.lang==='en'&&$('recalc').textContent.trim()==='Recalculate'&&$('res').textContent.includes('Sheet')&&!$('dlg').querySelector('div[lang=en]').hidden&&$('dlg').querySelector('div[lang=it]').hidden);
const IT=/\\b(pezz[io]|tagli[oe]?|incastr[io]|cornice|bordo|raccord[io]|larghezza|altezza|nessun[ao]?|foglio|livell[io]|dimensione|spessore|numeri|gioco|raggio)\\b/i;
for(const ty of ['classic','hex','circular','celtic','voronoi']){document.querySelector('[data-k=type][data-v='+ty+']').click();for(const st of ['classic','none']){document.querySelector('[data-v='+st+'][data-k=tabStyle]').click();set('f_radius',40);set('f_kerfOn',st==='none','change');await w(700);const tx=['form','info','stMsg','view'].map(i=>$(i).innerText).join(' ')+[...document.querySelectorAll('[title],[aria-label]')].map(e=>(e.title||'')+' '+(e.getAttribute('aria-label')||'')).join(' ');const m=tx.match(IT);T('inglese '+ty+'/'+st+(m?': resta "'+m[0]+'"':''),!m)}}
const SV=[];const B0=Blob;window.Blob=function(a,o){SV.push(a[0]);return new B0(a,o)};dl.length=0;$('svg').click();$('dxf').click();T('export in inglese '+dl.join(' '),SV[0].includes('INNER_CUT')&&SV[1].includes('INNER_CUT')&&!SV.join('').includes('TAGLIO_')&&/puzzle_classic|puzzle_voronoi/.test(dl[0]));
set('lang','it','change');T('ritorno all italiano',$('recalc').textContent.trim()==='Ricalcola'&&$('res').textContent.includes('Foglio'));
$('reset').click();await w(300);T('ripristina',$('f_cols').value==='6');
const o=document.createElement('pre');o.id='OUT';o.textContent='\\n'+R.join('\\n')+'\\n';document.body.append(o)})()</`+`script></body>`);

/* ---- Esecuzione ---- */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'laserpuzzle-'));
const run = (name, html) => new Promise((ok, ko) => {
  const f = path.join(tmp, name + '.html'); fs.writeFileSync(f, html);
  execFile(found, ['--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + path.join(tmp, name), '--window-size=1440,900', '--virtual-time-budget=30000', '--dump-dom', pathToFileURL(f).href],
    { maxBuffer: 1 << 28, timeout: 90000 }, (err, out) => err ? ko(err) : ok(out));
});
(async () => {
  let bad = 0;
  try {
    const [a, b] = await Promise.all([run('export', exportPage), run('interfaccia', h)]);
    for (const [title, text] of [['Esportazioni', (a.match(/<pre id="o">([\s\S]*?)<\/pre>/) || [])[1]], ['Interfaccia', (b.match(/<pre id="OUT">([\s\S]*?)<\/pre>/) || [])[1]]]) {
      const l = (text || 'KO nessun risultato').split('\n').filter(x => /^(ok|KO) /.test(x)), k = l.filter(x => x.startsWith('KO'));
      console.log(`${title}: ${l.length - k.length} prove superate, ${k.length} fallite`); k.forEach(x => console.log('  ' + x)); bad += k.length;
    }
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {} }
  process.exit(bad ? 1 : 0);
})();
