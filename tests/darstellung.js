// Prüft auf allen Seiten (412/360 px, hell/dunkel): abgeschnittene Knöpfe, Inhalt außerhalb des Bildes, zu kleine Knöpfe, schlecht lesbare Schrift.
// Start wie smoke.js, Testdaten kommen von dort.
const fs=require('fs');const {chromium,devices}=require('playwright');
const src=fs.readFileSync(__dirname + '/smoke.js','utf8');
const teil=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b));
const {ROUTES,urlFuer,seed}=new Function(teil('const ROUTES','(async () => {\n  const b')+';return {ROUTES,urlFuer,seed}')();
const X={chromium,devices,ROUTES,urlFuer,seed,B:'http://localhost:8765/',
 async seite(b,w,dark,init){const c=await b.newContext({...devices['Pixel 7'],viewport:{width:w,height:839},deviceScaleFactor:1,colorScheme:dark?'dark':'light',locale:'de-DE',reducedMotion:'reduce',serviceWorkers:'block'});const p=await c.newPage();p.setDefaultTimeout(4000);p.fehler=[];p.on('pageerror',e=>p.fehler.push(e.message));p.on('console',m=>{if(m.type()=='error'&&!/ERR_|Failed to load/.test(m.text()))p.fehler.push('console '+m.text())});await p.addInitScript(()=>sessionStorage.setItem('splash','1'));if(init)await p.addInitScript(init);await p.goto(this.B+'#/');await p.waitForTimeout(500);return p;}};
async function lauf(b,w,dark){const p=await X.seite(b,w,dark);const ids=await X.seed(p);await p.reload();await p.waitForTimeout(500);const seen={};
for(const r of X.ROUTES){await p.evaluate(h=>{location.hash=h},'#'+X.urlFuer(r,ids));await p.waitForTimeout(330);
const l=await p.evaluate(()=>{const out=[];const vis=e=>e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
if(document.documentElement.scrollWidth>innerWidth+1)out.push('BREIT '+document.documentElement.scrollWidth);
document.querySelectorAll('main details').forEach(d=>d.open=true);
const cv=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
const rgb=c=>{cv.clearRect(0,0,1,1);cv.fillStyle=c;cv.fillRect(0,0,1,1);const d=cv.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255]};
const lum=c=>{const f=c.slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*f[0]+.7152*f[1]+.0722*f[2]};
const bg=e=>{const st=[];for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(s.backgroundImage!='none')return null;const c=rgb(s.backgroundColor);if(c[3]>0)st.push(c);if(c[3]>=.99)break}let r=rgb(getComputedStyle(document.body).backgroundColor).slice(0,3);if(!st.length)return r;for(const c of st.reverse())r=r.map((v,i)=>v*(1-c[3])+c[i]*c[3]);return r};
for(const e of document.querySelectorAll('main *, header *, nav *')){if(!vis(e)||e.closest('.invoice-doc,svg'))continue;
const t=[...e.childNodes].filter(n=>n.nodeType==3&&n.data.trim());const s=getComputedStyle(e);
if(e.matches('.btn,.qa>*,button,.badge,.chip,nav a,.kpi,.monat-stats a')&&e.scrollWidth>e.clientWidth+2&&s.display!='inline')out.push('ABGESCHNITTEN "'+e.innerText.trim().slice(0,30)+'" '+e.scrollWidth+'>'+e.clientWidth+' .'+e.className);
if(e.matches('a.btn,button.btn,.rund')){const q=e.getBoundingClientRect();if(q.height<36||q.width<36)out.push('KLEIN "'+e.innerText.trim().slice(0,20)+'" '+Math.round(q.width)+'x'+Math.round(q.height))}
const qq=e.getBoundingClientRect();if(qq.right>innerWidth+1&&qq.width>0&&!(()=>{for(let n=e.parentElement;n&&n.tagName!='MAIN';n=n.parentElement){if(['auto','scroll'].includes(getComputedStyle(n).overflowX))return 1}})())out.push('RAUS '+Math.round(qq.right)+' .'+e.className+' '+e.tagName);
if(t.length){const g=bg(e);if(g&&!e.closest('[disabled]')){const c=rgb(s.color);const f=c.slice(0,3).map((v,i)=>v*c[3]+g[i]*(1-c[3]));const a=lum(f),d=lum(g);const k=(Math.max(a,d)+.05)/(Math.min(a,d)+.05);if(k<(parseFloat(s.fontSize)>=20?3:3.8))out.push('KONTRAST '+k.toFixed(1)+' "'+t[0].data.trim().slice(0,25)+'" .'+(e.className||e.parentElement.className+'>'+e.tagName))}
if(s.textOverflow=='ellipsis'&&e.scrollWidth>e.clientWidth+1)out.push('PUNKTE "'+e.innerText.slice(0,40)+'"');}}
return [...new Set(out)]});
for(const m of l){(seen[m]??=[]).push(r)}}
const funde=Object.entries(seen).filter(([m])=>!m.startsWith('PUNKTE')).map(([m,r])=>`${m} | ${r.slice(0,3).join(' ')}`);
const fehler=p.fehler.filter(f=>!/open-meteo/.test(f));
console.log(`${w} px ${dark?'dunkel':'hell'}: ${X.ROUTES.length} Seiten, ${funde.length+fehler.length?'PROBLEME':'alles ok'}`);[...funde,...fehler].forEach(f=>console.log('  '+f));return funde.length+fehler.length}
(async()=>{const b=await X.chromium.launch();const n=await Promise.all([lauf(b,412,false),lauf(b,360,true),lauf(b,360,false)]);await b.close();process.exit(n.some(Boolean)?1:0)})();
