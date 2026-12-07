// Rebuild the public source-art atlas from the paths used by the texture generator.
import '../texgen.js';
import {WAKER_ART} from '../waker-art.js';
import {writeFile} from 'node:fs/promises';
const cells=Object.entries(WAKER_ART).map(([name,a],i)=>{
 const paths=a.marks.map(m=>`<${m.width?'polyline':'polygon'} points="${m.points.map(p=>p.map(v=>(v*224).toFixed(2)).join(',')).join(' ')}" ${m.width?`fill="none" stroke="${a.colors[m.tone]}" stroke-width="${m.width*224}" stroke-linecap="round" stroke-linejoin="round"`:`fill="${a.colors[m.tone]}"`}/>`).join('');
 return `<g transform="translate(${24+(i%3)*256} ${24+Math.floor(i/3)*280})"><rect width="224" height="224" fill="${a.colors[0]}"/>${paths}<text y="246" fill="#153a43" font-family="system-ui,sans-serif" font-size="14">${name.replace('ww_','').toUpperCase()}</text></g>`;
});
await writeFile(new URL('../studies/wind-waker/authored-art.svg',import.meta.url),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 792 848" role="img"><title>Nine original coastal texture motifs</title><rect width="792" height="848" fill="#f5f3e9"/>${cells.join('')}</svg>\n`);
