import fs from 'node:fs';
import assert from 'node:assert/strict';
const handlers={},nodes={};
for(const key of ['#app','#nav','#updated','#global-players','#competition','#load-status'])nodes[key]={innerHTML:'',textContent:'',handlers:{},addEventListener(k,f){this.handlers[k]=f;}};
globalThis.document={querySelector:s=>nodes[s],addEventListener:(k,f)=>handlers[k]=f,
 body:{classList:{add(){},toggle(){},contains(){return false}}}};
globalThis.window={scrollY:0,scrollTo(){},addEventListener:(k,f)=>handlers[k]=f};
globalThis.location={hash:'#home'};
globalThis.localStorage={getItem(){return null},setItem(){}};
globalThis.fetch=async path=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(new URL(path,import.meta.url),'utf8'))});
await import('./app.mjs');
for(let i=0;i<300&&!nodes['#app'].innerHTML.includes('T20 overview');i++)await new Promise(r=>setTimeout(r,100));
assert.match(nodes['#app'].innerHTML,/T20 overview/);
for(const route of ['builder','profiles','compare','peaks','form','matchups','teams','venues','ask','articles','about']){
 location.hash='#'+route;handlers.hashchange();
 assert.ok(nodes['#app'].innerHTML.includes('<h1>'),route);
 console.log(route,'rendered',nodes['#app'].innerHTML.length);
}
const meta=JSON.parse(fs.readFileSync(new URL('./data/meta.json',import.meta.url),'utf8'));
const intl=meta.competitions.indexOf('T20 Internationals · Men');
location.hash='#home';await nodes['#competition'].handlers.change({target:{value:String(intl)}});
assert.match(nodes['#app'].innerHTML,/T20 Internationals/);
location.hash='#builder';handlers.hashchange();
handlers.click({target:{closest(){return {dataset:{mode:'All-rounders'}}}}});
assert.match(nodes['#app'].innerHTML,/Total Impact\/Innings/);
console.log('Multi-competition smoke tests passed.');
location.hash='#home';await nodes['#competition'].handlers.change({target:{value:'all'}});
assert.match(nodes['#app'].innerHTML,/All competitions|all loaded T20/);
console.log('All-competition loading passed',process.memoryUsage().rss/1024/1024,'MiB');
