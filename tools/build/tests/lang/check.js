const fs=require('fs'),vm=require('vm'),path=require('path');const R=path.resolve(__dirname,'../../../../app/src/renderer')+'/';
const ctx={window:{},document:{documentElement:{}}};vm.createContext(ctx);
for(const f of fs.readdirSync(R+'lang'))vm.runInContext(fs.readFileSync(R+'lang/'+f,'utf8'),ctx);
vm.runInContext(fs.readFileSync(R+'i18n.js','utf8'),ctx);
const D=ctx.window.I18N.dicts,en=D.en;const ph=s=>(s.match(/\{\w+\}/g)||[]).sort().join();
for(const [l,d] of Object.entries(D)){if(l==='en')continue;const miss=Object.keys(en).filter(k=>!(k in d)),extra=Object.keys(d).filter(k=>!(k in en)),bad=Object.keys(d).filter(k=>k in en&&ph(d[k])!==ph(en[k]));
console.log(l,Object.keys(d).length,'miss',miss.join(' '),'extra',extra.join(' '),'ph',bad.join(' '));}
