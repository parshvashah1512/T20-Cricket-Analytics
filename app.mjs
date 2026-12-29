import {PHASES,phaseFor,filtered,aggregate,sorted,contextRow,withContext} from './engine.mjs';
const $=s=>document.querySelector(s), app=$('#app');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,d=1)=>v==null||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
let M,coverageAudit=null,rows=[],context=[],homeCache,route='',profileId=0,profileMode='Batting',profileYearFrom=0,profileYearTo=0,profileTeams=[],profileWindow=3;
let selectedCompetition='',activeMatches=[],activeEvents=[],loading=false;
const competitionCache=new Map();
const hundredChoice=choice=>choice!=='all'&&M.competitions[+choice]?.startsWith('The Hundred');
const t20Ids=()=>M.competitions.map((_,i)=>i).filter(i=>!hundredChoice(i));
const calc=(data,mode,byYear=false,byTeam=false,ctx=context)=>
 withContext(aggregate(data,M,mode,byYear,byTeam),ctx,M,mode,byYear,byTeam);
const ctxFilter=(f,mode)=>filtered(context,M,f,mode);
let mode='Batting',view='Overall',sortKey='Runs',asc=false,page=1,display='Table',axisX='SR',axisY='Average';
const empty=()=>({years:[],events:[],teams:[],opps:[],venues:[],phases:[],styles:[],positions:[],batters:[],bowlers:[],from:'',to:'',minBalls:0,minInnings:0,minImpact:'',byTeam:false});
let draft=empty(),applied=empty(),ma=0,mb=0,matchYears=[];
const metricDigits=k=>['Rank','Season','Matches','Innings','Runs','Balls','Dismissals','Fours','Sixes','Wickets','Runs Conceded'].includes(k)?0:2;
const name=i=>M.players[i]?.name??'Unknown';
const phaseNames=PHASES;
const metricCards=items=>'<div class="metrics">'+items.map(([k,v,n='',digits=0])=>`<div class="metric"><div class="label">${esc(k)}</div><div class="value">${fmt(v,digits)}</div><div class="hint">${esc(n)}</div></div>`).join('')+'</div>';
function leader(title,items,key,bar=false){
 const list=sorted(items.filter(x=>x[key]!=null),key).slice(0,8),max=Math.max(1,...list.map(x=>Math.abs(x[key])));
 return `<section class="panel"><div class="panel-head">${esc(title)} <span>Top ${list.length}</span></div>`+
 list.map((r,i)=>`<div class="row"><span class="rank ${i===0?'first':''}">${i+1}</span><button class="link name" data-profile="${r.player}">${esc(r.Player)}</button>${bar?`<div class="track"><div class="fill" style="width:${Math.abs(r[key])/max*100}%"></div></div>`:''}<span class="num ${i===0?'first':''}">${fmt(r[key],metricDigits(key))}</span></div>`).join('')+'</section>';
}
function bars(title,entries,amber=false){
 const max=Math.max(1,...entries.map(x=>Math.abs(x[1]??0)));
 return `<section class="panel"><div class="panel-head">${esc(title)}</div><div class="phase">`+
 entries.map(([k,v])=>`<div class="phase-line"><span class="label">${esc(k)}</span><b class="num">${fmt(v,1)}</b></div><div class="phase-track"><div class="fill ${amber?'amber':''}" style="width:${Math.abs(v??0)/max*100}%"></div></div>`).join('')+'</div></section>';
}
function table(list,cols,{sortable=false,key='',ascending=false}={}){
 if(!list.length)return '<div class="panel empty">No records match your selection.</div>';
 const head=cols.map(c=>`<th>${sortable?`<button data-sort="${esc(c)}">${esc(c)} ${key===c?(ascending?'▲':'▼'):''}</button>`:esc(c)}</th>`).join('');
 const body=list.map(r=>'<tr>'+cols.map(c=>{
  let v=r[c];if(c==='Player'||c==='Batter')return `<td><button class="link" data-profile="${r.player}">${esc(v)}</button></td>`;
  if(c==='Bowler'&&r.bowler!=null)return `<td><button class="link" data-profile="${r.bowler}">${esc(v)}</button></td>`;
  return `<td>${typeof v==='number'?(/season|year/i.test(c)?String(v):fmt(v,metricDigits(c))):esc(v??'—')}</td>`;
 }).join('')+'</tr>').join('');
 return `<section class="panel table-wrap"><table class="table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></section>`;
}
function title(name,desc=''){return `<h1>${esc(name)}</h1>${desc?`<p class="muted">${esc(desc)}</p>`:''}`;}
function home(){
 const [bat,bowl]=homeCache;
 const matches=[...activeMatches].reverse().slice(0,10).map(m=>({Date:m[1],Venue:M.venues[m[2]],Match:M.teams[m[3]]+' vs '+M.teams[m[4]]}));
 return title('T20 overview',selectedCompetition==='all'?'Explore all loaded T20 competitions.':'Explore '+M.competitions[+selectedCompetition]+' through ball-by-ball statistics.')+
 metricCards([['Seasons',M.years.length,M.years[0]+'–'+M.years.at(-1)],['Matches',activeMatches.length,'Super overs excluded'],
 ['Legal balls',M.legal,'Recorded deliveries'],['Runs',M.runs,'Off the bat']])+
 (hundredChoice(selectedCompetition)?'<p class="hint">The Hundred uses five-ball sets. Contextual T20 metrics are unavailable for this format.</p>':'')+
 '<div class="grid">'+(hundredChoice(selectedCompetition)?'':leader('Highest batting Impact',bat.filter(r=>r.Balls>=100),'Impact',true)+leader('Highest bowling Impact',bowl.filter(r=>r.Balls>=100),'Impact',true))+
 leader('Most runs',bat,'Runs',true)+leader('Most wickets',bowl,'Wickets',true)+
 leader('Most sixes',bat,'Sixes')+leader('Highest strike rate · 200+ balls',bat.filter(r=>r.Balls>=200),'SR')+'</div>'+
 '<h2>Latest matches in the database</h2>'+table(matches,['Match','Date','Venue']);
}
const allPlayers=()=>M.players.map((p,i)=>({v:i,l:p.name,active:p.active!==false})).filter(p=>p.active).sort((a,b)=>a.l.localeCompare(b.l));
function playerOptions(){
 const counts=new Map();M.players.forEach(p=>counts.set(p.name,(counts.get(p.name)||0)+1));
 return allPlayers().map(p=>({v:p.v,l:counts.get(p.l)>1?p.l+' · '+M.players[p.v].id:p.l}));
}
function selectField(label,field,options,value='',extra=''){
 return `<label class="field"><span class="label">${esc(label)}</span><select data-field="${esc(field)}" ${extra}>`+
 options.map(o=>`<option value="${esc(o.v)}" ${String(o.v)===String(value)?'selected':''}>${esc(o.l)}</option>`).join('')+'</select></label>';
}
const opts=a=>a.map(v=>({v,l:v}));
const indexOpts=a=>a.map((l,v)=>({v,l}));
const blank=(label)=>({v:'',l:label});
function multiField(label,key,options){
 return selectField(label,'add:'+key,[blank('Add '+label.toLowerCase()+'…'),...options],'');
}
function fieldInput(label,key,type,value,min=''){
 return `<label class="field"><span class="label">${esc(label)}</span><input type="${type}" data-field="${key}" value="${esc(value)}" ${type==='number'?'step="any"':''} ${min!==''?'min="'+min+'"':''}></label>`;
}
function filterPanel(){
 const players=playerOptions();
 let s=multiField('Seasons','years',opts(M.years))+multiField('Tournament','events',opts(activeEvents))+multiField('Team(s)','teams',indexOpts(M.teams))+
 multiField('Opposition(s)','opps',indexOpts(M.teams))+multiField('Phase','phases',indexOpts(phaseNames))+
 multiField('Venue(s)','venues',indexOpts(M.venues))+multiField('Bowling type','styles',opts(['Pace','Spin','Unclassified']))+
 multiField('Batting position','positions',indexOpts(M.positions));
 if(mode==='All-rounders')s+=multiField('Player(s)','batters',players);
 else {
  if(mode!=='Bowling')s+=multiField('Batter(s)','batters',players);
  if(mode!=='Batting')s+=multiField('Bowler(s)','bowlers',players);
 }
 s+=fieldInput('Minimum balls','minBalls','number',draft.minBalls,0)+fieldInput('Minimum innings','minInnings','number',draft.minInnings,0)+
 fieldInput('Minimum Impact / 100','minImpact','number',draft.minImpact)+
 fieldInput('Date from','from','date',draft.from)+fieldInput('Date to','to','date',draft.to);
 const labels={years:v=>v,events:v=>v,teams:v=>M.teams[v],opps:v=>M.teams[v],phases:v=>phaseNames[v],
 venues:v=>M.venues[v],styles:v=>v,positions:v=>M.positions[v],batters:name,bowlers:name};
 const tags=Object.keys(labels).flatMap(k=>draft[k].map(v=>`<button class="tag" data-remove="${k}" data-value="${esc(v)}">${esc(labels[k](v))} ×</button>`)).join('');
 return `<details class="panel" open><summary class="panel-head">Filters</summary><div class="filters"><div class="filter-grid">${s}</div>
 <label class="actions"><input type="checkbox" data-field="byTeam" ${draft.byTeam?'checked':''}> Separate teams</label>
 <div class="tags">${tags}</div><div class="actions"><button class="primary" data-action="apply">Apply filters</button><button data-action="reset">Reset</button></div></div></details>`;
}
const batMetrics=['Impact','Impact/100','Impact/Innings','RAA','WAA','RAA/100','WAA/100','WPA','Runs','Average','SR','Boundary %','Dot %','Balls/Boundary','Balls/4','Balls/6','Non-boundary SR','Balls','Fours','Sixes','Dismissals','Innings','Matches'];
const bowlMetrics=['Impact','Impact/100','Impact/Innings','RAA','WAA','RAA/100','WAA/100','WPA','Wickets','Average','SR','ER','Dot %','Wicket %','Runs Saved','Runs Conceded','Balls','Innings','Matches'];
let customColumns={};
const defaultColumns=m=>m==='Bowling'?['Balls','Wickets','ER','Average','Impact','Impact/100','RAA','WAA','WPA']:
 ['Balls','Runs','Average','SR','Impact','Impact/100','RAA','WAA','WPA'];
const allMetrics=['Total Impact','Total Impact/Innings','Total Impact/100','Batting Impact','Bowling Impact','RAA','WAA','WPA','Runs','Wickets','Balls','Innings','Matches'];
function allRounderResults(f){
 const filters={...f,bowlers:[]},byYear=view==='By season',byTeam=f.byTeam;
 const b=calc(filtered(rows,M,filters,'Batting'),'Batting',byYear,byTeam,ctxFilter(filters,'Batting'));
 // The player selector is role-neutral in this view.
 const bb=calc(filtered(rows,M,{...filters,batters:[]},'Bowling').filter(r=>!f.batters.length||f.batters.includes(r[5])),
  'Bowling',byYear,byTeam,ctxFilter({...filters,batters:[],bowlers:f.batters},'Bowling'));
 const groups=new Map(),key=r=>[r.player,r.Season,r.Team].join(':');
 function add(r,bow){
  let g=groups.get(key(r));if(!g){g={Player:r.Player,player:r.player,Season:r.Season,Team:r.Team,Runs:0,Wickets:0,
   Balls:0,Innings:0,Matches:0,'Batting Impact':null,'Bowling Impact':null,RAA:null,WAA:null,WPA:null,contextInnings:0,contextBalls:0};groups.set(key(r),g);}
  g[bow?'Bowling Impact':'Batting Impact']=r.Impact;
  g[bow?'Wickets':'Runs']=r[bow?'Wickets':'Runs'];g.Balls+=r.Balls;g.Innings+=r.Innings;
  for(const m of ['RAA','WAA','WPA'])if(r[m]!=null)g[m]=(g[m]??0)+r[m];
  g.contextInnings+=r['Context innings'];g.contextBalls+=r['Context balls'];
 }
 b.forEach(r=>add(r,false));bb.forEach(r=>add(r,true));
 const matches=new Map();
 for(const role of ['Batting','Bowling']){
  const ff=role==='Batting'?filters:{...filters,batters:[],bowlers:f.batters};
  for(const r of filtered(rows,M,ff,role)){
   const p=r[role==='Bowling'?5:4],t=M.teams[r[role==='Bowling'?3:2]];
   const k=[p,byYear?r[22]:null,byTeam?t:null].join(':');
   if(!matches.has(k))matches.set(k,new Set());matches.get(k).add(r[0]);
  }
 }
 return [...groups.values()].map(g=>{
  const x=g['Batting Impact'],y=g['Bowling Impact'];
  g['Total Impact']=x==null&&y==null?null:(x??0)+(y??0);
  g['Total Impact/Innings']=g['Total Impact']==null?null:(g.contextInnings?g['Total Impact']/g.contextInnings:null);
  g['Total Impact/100']=g['Total Impact']==null?null:(g.contextBalls?100*g['Total Impact']/g.contextBalls:null);
  g.Matches=matches.get(key(g))?.size??0;return g;
 });
}
function builder(){
 let f=applied;
 let data=filtered(rows,M,f,mode);
 let result=mode==='All-rounders'?allRounderResults(f):mode==='Matchup'&&!f.batters.length&&!f.bowlers.length?[]:calc(data,mode,view==='By season',f.byTeam,ctxFilter(f,mode));
 const impactRate=mode==='All-rounders'?'Total Impact/100':'Impact/100';
 result=result.filter(r=>r.Balls>=f.minBalls&&r.Innings>=f.minInnings&&(f.minImpact===''||r[impactRate]!=null&&r[impactRate]>=Number(f.minImpact)));

 result=sorted(result,sortKey,asc);lastResults=result;
 const metrics=mode==='All-rounders'?allMetrics:mode==='Bowling'?bowlMetrics:batMetrics;
 const sortOptions=[...metrics,'Player',...(mode==='Matchup'?['Bowler']:[]),...(view==='By season'?['Season']:[]),...(f.byTeam?['Team']:[])];
 const controls=selectField('View','view',opts(['Overall','By season']),view)+selectField('Sort by','sortKey',opts(sortOptions),sortKey)+
 selectField('Order','order',opts(['Descending','Ascending']),asc?'Ascending':'Descending')+
 selectField('Display','display',opts(['Table','Scatter']),display);
 const cols=mode==='All-rounders'?['Player','Innings','Runs','Wickets','Batting Impact','Bowling Impact','Total Impact','Total Impact/Innings','Total Impact/100','WPA']:
 ['Player',...(customColumns[mode]??defaultColumns(mode))];
 if(mode==='Matchup')cols.splice(1,0,'Bowler');
 if(view==='By season')cols.splice(1,0,'Season');
 if(f.byTeam)cols.splice(1,0,'Team');
 let out=title('Stat Builder','Build custom batting, bowling and head-to-head tables.')+
 `<div class="actions">${['Batting','Bowling','All-rounders','Matchup'].map(x=>`<button class="${x===mode?'primary':''}" data-mode="${x}">${x}</button>`).join('')}</div>`+
 filterPanel()+`<div class="filter-grid">${controls}</div>
 ${mode==='All-rounders'?'':`<details class="panel"><summary class="panel-head">Table columns</summary><div class="column-picker">
 ${metrics.map(k=>`<label><input type="checkbox" data-column="${esc(k)}" ${(customColumns[mode]??defaultColumns(mode)).includes(k)?'checked':''}> ${esc(k)}</label>`).join('')}
 </div></details>`}`+
 `<p class="hint">${fmt(result.length,0)} rows · ${fmt(new Set(data.map(r=>r[0])).size,0)} matches</p>`;
 if(mode==='Matchup'&&!f.batters.length&&!f.bowlers.length)return out+'<div class="panel empty">Select a batter or bowler and apply the filters.</div>';
 if(!result.length)return out+'<div class="panel empty">No records match these filters.</div>';
 if(display==='Scatter'){
  if(!metrics.includes(axisX))axisX=metrics[2]??metrics[0];if(!metrics.includes(axisY))axisY=metrics[1];
  return out+`<div class="grid">${selectField('X axis','axisX',opts(metrics),axisX)}${selectField('Y axis','axisY',opts(metrics),axisY)}</div>`+
   scatter(result,axisX,axisY)+`<div class="actions"><button data-action="csv">Download CSV</button></div>`;
 }
 const pages=Math.max(1,Math.ceil(result.length/50));page=Math.min(page,pages);
 const sliced=result.slice((page-1)*50,page*50);
 return out+table(sliced,cols,{sortable:true,key:sortKey,ascending:asc})+
 `<div class="actions"><span class="hint">${(page-1)*50+1}–${Math.min(page*50,result.length)} of ${result.length}</span>
 <button data-action="prev" ${page===1?'disabled':''}>←</button><span>${page} / ${pages}</span><button data-action="next" ${page===pages?'disabled':''}>→</button>
 <button data-action="csv">Download CSV</button></div>`;
}
let lastResults=[];
function scatter(list,x,y){
 const pts=list.filter(r=>r[x]!=null&&r[y]!=null).slice(0,600);
 if(!pts.length)return '<div class="panel empty">No values available for these axes.</div>';
 const xs=pts.map(r=>r[x]),ys=pts.map(r=>r[y]);
 const xmin=Math.min(0,...xs),xmax=Math.max(1,...xs),ymin=Math.min(0,...ys),ymax=Math.max(1,...ys);
 const px=v=>75+(v-xmin)/(xmax-xmin)*630,py=v=>270-(v-ymin)/(ymax-ymin)*235;
 let s='<svg viewBox="0 0 760 320" role="img" aria-label="Interactive scatter plot">';
 for(let i=0;i<=5;i++){
  let xv=xmin+(xmax-xmin)*i/5,yv=ymin+(ymax-ymin)*i/5,X=px(xv),Y=py(yv);
  s+=`<line class="gridline" x1="${X}" x2="${X}" y1="35" y2="270"/><text x="${X}" y="288" text-anchor="middle">${fmt(xv,1)}</text>
   <line class="gridline" x1="75" x2="705" y1="${Y}" y2="${Y}"/><text x="65" y="${Y+4}" text-anchor="end">${fmt(yv,1)}</text>`;
 }
 for(const r of pts)s+=`<circle cx="${px(r[x])}" cy="${py(r[y])}" r="4.5" fill="#28744c" opacity=".7" data-profile="${r.player}" tabindex="0"><title>${esc(r.Player)} · ${esc(x)} ${fmt(r[x],2)} · ${esc(y)} ${fmt(r[y],2)}</title></circle>`;
 s+=`<text x="390" y="311" text-anchor="middle">${esc(x)}</text><text x="12" y="20">${esc(y)}</text></svg>`;
 return `<section class="panel"><div class="panel-head">${esc(y)} vs ${esc(x)}</div><div class="chart">${s}</div><p class="hint" style="padding:0 14px">Select a dot to open its player profile. Up to 600 rows are shown.</p></section>`;
}
function combo(years,kind){
 const [a,b]=kind==='Batting'?['Average','SR']:['Wickets','ER'];
 const valid=sorted(years,'Season',true).filter(r=>r[a]!=null||r[b]!=null);
 if(!valid.length)return '';
 const lookup=new Map(valid.map(r=>[r.Season,r]));
 const data=M.years.filter(y=>y>=valid[0].Season&&y<=valid.at(-1).Season).map(y=>lookup.get(y)??{Season:y});
 const maxA=Math.max(1,...data.map(r=>r[a]??0)),maxB=Math.max(1,...data.map(r=>r[b]??0));
 const step=620/data.length,px=i=>65+step*(i+.5),pa=v=>255-210*v/maxA,pb=v=>255-210*v/maxB;
 let s='<svg viewBox="0 0 760 305" role="img" aria-label="Season performance chart">';
 for(let i=0;i<=4;i++){
  const y=255-i*52.5;s+=`<line class="gridline" x1="65" x2="685" y1="${y}" y2="${y}"/><text x="55" y="${y+4}" text-anchor="end">${fmt(maxA*i/4,0)}</text><text x="695" y="${y+4}">${fmt(maxB*i/4,0)}</text>`;
 }
 let points=[];
 data.forEach((r,i)=>{
  if(r[a]!=null)s+=`<rect x="${px(i)-step*.3}" y="${pa(r[a])}" width="${step*.6}" height="${255-pa(r[a])}" rx="2" fill="#21814b" opacity=".9"><title>${r.Season} · ${a} ${fmt(r[a],2)}</title></rect>`;
  if(r[b]!=null)points.push([px(i),pb(r[b]),r]);else points.push(null);
  if(data.length<=10||i%2===0)s+=`<text x="${px(i)}" y="275" text-anchor="middle">${r.Season}</text>`;
 });
 let last=null;
 for(const pt of points){
  if(!pt){last=null;continue;}
  if(last)s+=`<line x1="${last[0]}" y1="${last[1]}" x2="${pt[0]}" y2="${pt[1]}" stroke="#263746" stroke-width="2.5"/>`;
  s+=`<circle cx="${pt[0]}" cy="${pt[1]}" r="4" fill="#263746" stroke="#fff" stroke-width="1.5"><title>${pt[2].Season} · ${b} ${fmt(pt[2][b],2)}</title></circle>`;last=pt;
 }
 s+=`<text x="65" y="22">${a}</text><text x="685" y="22" text-anchor="end">${b}</text></svg>`;
 return `<section class="panel"><div class="panel-head">Season by season</div><div class="chart">${s}<div class="hint"><span class="first">■ ${a}</span> · <span>● ${b}</span></div></div></section>`;
}
function profilePicker(){
 const options=playerOptions();
 const current=options.find(o=>o.v===profileId)?.l??'';
 return `<form id="profile-form" class="actions"><label class="field" style="flex:1"><span class="label">Find a player</span><input id="profile-search" list="players" value="${esc(current)}" autocomplete="off" required></label>
 <datalist id="players">${options.map(o=>`<option value="${esc(o.l)}" data-id="${o.v}"></option>`).join('')}</datalist><button class="primary">Open profile</button></form>`;
}
function profile(){
 let out=title('Player profiles')+profilePicker();
 const yrs=M.years;
 out+=`<div class="actions">${['Batting','Bowling'].map(x=>`<button class="${x===profileMode?'primary':''}" data-pmode="${x}">${x}</button>`).join('')}</div>
 <div class="filter-grid">${selectField('Year from','pfrom',opts(yrs),profileYearFrom||yrs[0])}
 ${selectField('Year to','pto',opts(yrs),profileYearTo||yrs.at(-1))}
 ${selectField('Team','pteam',[blank('All teams'),...indexOpts(M.teams)],profileTeams[0]??'')}</div>`;
 const from=profileYearFrom||yrs[0],to=profileYearTo||yrs.at(-1);
 if(from>to)return out+'<div class="panel empty">Choose a valid year range.</div>';
 const f={years:yrs.filter(y=>y>=from&&y<=to),teams:profileTeams,
  [profileMode==='Batting'?'batters':'bowlers']:[profileId]};
 const data=filtered(rows,M,f,profileMode),ctx=ctxFilter(f,profileMode),tot=calc(data,profileMode,false,false,ctx);
 const sub=(test,kind=profileMode,byYear=false)=>calc(data.filter(test),kind,byYear,false,ctx.filter(test));
 if(!tot.length)return out+'<div class="panel empty">No records for this player in the selected period.</div>';
 const r=tot[0],bat=profileMode==='Batting';
 out+=`<h2>${esc(name(profileId))}</h2>`+metricCards(bat?
 [['Impact',r.Impact,'Run value',2],['Impact / 100',r['Impact/100'],'',2],['RAA',r.RAA,'',2],['WAA',r.WAA,'',2],['RAA / 100',r['RAA/100'],'',2],['WAA / 100',r['WAA/100'],'',2],['WPA',r.WPA,'Probability change',3],['Innings',r.Innings],['Runs',r.Runs],['Average',r.Average,'',2],['Strike rate',r.SR,'',2],
 ['Boundary %',r['Boundary %'],'',2],['Dot %',r['Dot %'],'',2]]:
 [['Impact',r.Impact,'Run value',2],['Impact / 100',r['Impact/100'],'',2],['RAA',r.RAA,'Runs saved',2],['WAA',r.WAA,'',2],['RAA / 100',r['RAA/100'],'',2],['WAA / 100',r['WAA/100'],'',2],['WPA',r.WPA,'Probability change',3],['Innings',r.Innings],['Wickets',r.Wickets],['ER',r.ER,'',2],['Average',r.Average,'',2],
 ['Strike rate',r.SR,'',2],['Dot %',r['Dot %'],'',2]]);
 const otherMode=bat?'Bowling':'Batting',of={years:f.years,teams:profileTeams,
  [bat?'bowlers':'batters']:[profileId]};
 const other=calc(filtered(rows,M,of,otherMode),otherMode,false,false,ctxFilter(of,otherMode))[0];
 if(other?.Impact!=null&&r.Impact!=null){
  const total=r.Impact+other.Impact,n=r['Context innings']+other['Context innings'];
  out+=metricCards([['Total Impact',total,'Batting + bowling',2],['Total Impact / innings',n?total/n:null,'Per role innings',2]]);
 }
 const metrics=bat?['Impact','Impact/100','RAA','WAA','RAA/100','WAA/100','WPA','Average','SR','Runs','Boundary %','Dot %']:['Impact','Impact/100','RAA','WAA','RAA/100','WAA/100','WPA','ER','Average','SR','Wickets','Dot %'];
 const chosen=metrics.includes(phaseMetric)?phaseMetric:metrics[0];
 out+=selectField('Breakdown metric','phaseMetric',opts(metrics),chosen);
 const phaseValues=PHASES.map((p,i)=>[p,sub(d=>phaseFor(d,M)===i)[0]?.[chosen]??null]);
 const innValues=[1,2].map(i=>[i===1?'First innings':'Second innings',sub(d=>d[1]===i)[0]?.[chosen]??null]);
 const phaseCards=PHASES.map((label,i)=>{
  const q=sub(d=>phaseFor(d,M)===i)[0];
  return `<div class="phase-card"><div class="label">${esc(label)}</div>
   <div class="value">${q?(bat?fmt(q.Runs,0)+' <small>('+fmt(q.Balls,0)+')</small>':fmt(q.Wickets,0)+' <small> / '+fmt(q['Runs Conceded'],0)+'</small>'):'—'}</div>
   <div class="hint">${q?(bat?'SR '+fmt(q.SR,1):'Econ '+fmt(q.ER,2)):'No data'}</div>
   <div class="impact-text">Impact: ${q?.Impact==null?'—':(q.Impact>=0?'+':'')+fmt(q.Impact,1)}</div></div>`;
 }).join('');
 out+=`<div class="phase-cards">${phaseCards}</div>`+
 '<div class="grid">'+bars('Phase '+chosen,phaseValues,!bat)+bars('By innings · '+chosen,innValues,true)+'</div>';
 const yearly=sub(()=>true,profileMode,true);
 const yearMap=new Map(yearly.map(r=>[r.Season,r]));
 const rolling=new Map();
 const calendar=Array.from({length:yrs.at(-1)-yrs[0]+1},(_,i)=>yrs[0]+i);
 for(let i=profileWindow-1;i<calendar.length;i++){
  const ys=calendar.slice(i-profileWindow+1,i+1),entries=ys.map(y=>yearMap.get(y));
  if(entries.some(r=>!r||r.Impact==null))continue;
  rolling.set(calendar[i],{Impact:entries.reduce((s,r)=>s+r.Impact,0)});
 }
 out+=lineChart([{name:name(profileId),values:new Map(yearly.map(r=>[r.Season,r]))}],M.years,'Impact')+
 selectField('Rolling Impact window','profileWindow',opts([2,3,4,5]),profileWindow)+
 lineChart([{name:profileWindow+'-season total',values:rolling}],M.years,'Impact',profileWindow+'-season rolling Impact')+
 combo(yearly,profileMode)+table(sorted(yearly,'Season',false),bat?
 ['Season','Innings','Balls','Runs','Average','SR','Impact','RAA','WAA']:['Season','Innings','Balls','Wickets','Average','ER','Impact','RAA','WAA']);
 const byTeam=calc(data,profileMode,false,true,ctx);
 out+='<h2>By team</h2>'+table(byTeam,bat?['Team','Innings','Balls','Runs','Average','SR']:['Team','Innings','Balls','Wickets','Average','ER']);
 if(selectedCompetition==='all'){
  const byComp=[];
  for(let i=0;i<M.competitions.length;i++){
   const dr=data.filter(r=>M.matches[r[0]][5]===i),cr=ctx.filter(r=>M.matches[r[0]][5]===i);
   if(!dr.length)continue;
   const q=calc(dr,profileMode,false,false,cr)[0];
   if(q)byComp.push({...q,Competition:M.competitions[i]});
  }
  out+='<h2>By competition</h2>'+table(byComp,bat?
   ['Competition','Innings','Balls','Runs','Average','SR','Impact','RAA','WAA']:
   ['Competition','Innings','Balls','Wickets','Average','ER','Impact','RAA','WAA']);
 }
 const byOver=[];
 for(let o=1;o<=20;o++){
  const q=sub(d=>d[6]===o)[0];if(q)byOver.push({...q,Over:o,Set:o});
 }
 out+=`<details class="panel"><summary class="panel-head">${hundredChoice(selectedCompetition)?'By set':'By over'}</summary>`+table(byOver,bat?
 [hundredChoice(selectedCompetition)?'Set':'Over','Innings','Balls','Runs','Average','SR']:[hundredChoice(selectedCompetition)?'Set':'Over','Innings','Balls','Wickets','Average','ER'])+'</details>';
 if(bat){
  const positions=[];
 M.positions.forEach((p,i)=>{const q=sub(d=>d[7]===i,'Batting')[0];if(q)positions.push({...q,Position:p});});
  out+=`<details class="panel"><summary class="panel-head">By batting position</summary>`+table(positions,['Position','Innings','Balls','Runs','Average','SR'])+'</details>';
 }
 const h=calc(data,'Matchup',false,false,ctx).filter(q=>q.Balls>=12);
 out+='<h2>'+(bat?'Bowler matchups':'Bowling nightmares')+'</h2><p class="hint">Minimum 12 balls in the selected period.</p>'+
 table(sorted(h,bat?'Runs':'SR',false).slice(0,15),bat?['Bowler','Balls','Runs','Dismissals','Average','SR']:['Batter','Balls','Runs','Dismissals','Average','SR']);
 return out;
}
let phaseMetric='';
function matchupPage(){
 const players=playerOptions();
 let out=title('Batter–bowler matchups')+`<form id="matchup-form">
 <div class="grid"><label class="field"><span class="label">Batter</span><input id="match-bat" list="match-players" value="${esc(name(ma))}" required></label>
 <label class="field"><span class="label">Bowler</span><input id="match-bowl" list="match-players" value="${esc(name(mb))}" required></label></div>
 <datalist id="match-players">${players.map(o=>`<option value="${esc(o.l)}" data-id="${o.v}"></option>`).join('')}</datalist>
 <div class="actions"><button class="primary">Compare</button></div></form>`;
 const f={batters:[ma],bowlers:[mb]};
 const data=filtered(rows,M,f,'Matchup'),res=calc(data,'Matchup',false,false,ctxFilter(f,'Matchup'));
 if(!res.length)return out+'<div class="panel empty">No recorded deliveries for this matchup.</div>';
 const r=res[0];
 out+=`<h2>${esc(name(ma))} vs ${esc(name(mb))}</h2>`+metricCards([['Balls',r.Balls],['Runs',r.Runs],['Strike rate',r.SR,'',2],
 ['Average',r.Average,'',2],['Dismissals',r.Dismissals],['Dot %',r['Dot %'],'',2],['Boundary %',r['Boundary %'],'',2],['Impact',r.Impact,'',2],['RAA',r.RAA,'',2],['WAA',r.WAA,'',2]]);
 const games=new Map();
 for(const d of data){if(!games.has(d[0]))games.set(d[0],[]);games.get(d[0]).push(d);}
 const recent=[...games.entries()].sort((a,b)=>b[0]-a[0]).slice(0,25).map(([id,g])=>{
  const q=aggregate(g,M,'Matchup')[0];return {Date:M.matches[id][1],Match:M.teams[g[0][2]]+' vs '+M.teams[g[0][3]],Balls:q?.Balls??0,Runs:q?.Runs??0,Dismissals:q?.Dismissals??0,SR:q?.SR??null};
 });
 return out+'<h2>Recent matchups</h2>'+table(recent,['Date','Match','Balls','Runs','Dismissals','SR']);
}
let compareIds=[0],compareMode='Batting',compareMetric='Impact',rollingYears=3,minSeasons=3,minMatches=5,allWindows=false;
let formMode='Batting',formYear=2026,venueId=0,teamId=0,askText='',askResult=null;
const routes=[['home','Home'],['builder','Stat Builder'],['profiles','Player Profiles'],['adjusted','Adjusted Impact'],['ask','Ask'],
 ['form','Form Guide'],['matchups','Matchups'],['teams','Teams'],['venues','Venues'],
 ['compare','Compare'],['peaks','Rolling Peaks'],['articles','Articles'],['about','About']];
const navIcons={home:'◉',builder:'⊞',profiles:'⊕',adjusted:'↗',ask:'◎',form:'▲',matchups:'⇌',teams:'⊙',venues:'◈',compare:'▥',peaks:'↗',articles:'✦',about:'◌'};
let adjustedRole='Batting',adjustedYear=0,adjustedMin=1000;
function adjustedPage(){
 const intro=title('Adjusted Impact','Compare raw Impact with an opponent-quality adjustment.');
 if(hundredChoice(selectedCompetition))return intro+'<div class="panel empty">Adjusted Impact is available for T20 and T20I only.</div>';
 if(!M.adjustment)return intro+'<div class="panel empty">Adjustment data is unavailable.</div>';
 const f={years:adjustedYear?[adjustedYear]:[]},d=filtered(context,M,f,adjustedRole);
 const list=sorted(calc(d,adjustedRole,false,false,d).filter(r=>r['Context balls']>=adjustedMin&&r['Adjusted Impact']!=null),'Adjusted Impact')
  .slice(0,100).map((r,i)=>({...r,Rank:i+1}));
 return intro+`<section class="panel phase"><p>Opponent ratings are estimated retrospectively across all supplied T20 competitions, separately for men and women. The current competition and season filters select the performances shown. Ratings use a ${fmt(M.adjustment.priorBalls,0)}-ball shrinkage prior.</p>
 <p class="hint">Experimental estimates. Missing competitions and opposition overlap can affect ratings. The original Impact remains available throughout the site.</p></section>
 <div class="filter-grid">${selectField('Role','adjustedRole',opts(['Batting','Bowling']),adjustedRole)}
 ${selectField('Season','adjustedYear',[{v:0,l:'All seasons'},...opts(M.years)],adjustedYear)}
 ${selectField('Minimum model balls','adjustedMin',opts([100,300,500,1000,2000,3000]),adjustedMin)}</div>`+
 table(list,['Rank','Player','Context balls','Impact','Adjusted Impact','Adjusted Impact/100','Opposition adjustment','RAA','WAA']);
}
function articlesPage(){
 return title('Articles','Notes on cricket metrics and the T20 database.')+
 [['Understanding Impact','Impact values a delivery through the change in projected runs. A boundary early in an innings can have a different value from one at the death.'],
 ['Reading RAA and WAA','RAA describes scoring above the contextual baseline. WAA captures the difference between expected and actual wickets. Together they show the trade-off between scoring and survival.'],
 ['Reading WPA','Win Probability Added measures the change in the batting side’s estimated chance of winning. The bowling side receives the opposite change.']].map(([t,b])=>
 `<section class="panel phase"><div class="label">Explainer</div><h2>${esc(t)}</h2><p>${esc(b)}</p><a href="#about">Read the methodology →</a></section>`).join('');
}
function lineChart(series,years,metric,heading=metric+' by season'){
 const vals=series.flatMap(s=>years.map(y=>s.values.get(y)?.[metric])).filter(v=>v!=null&&Number.isFinite(v));
 if(!vals.length)return '<div class="panel empty">No chart values for this selection.</div>';
 const lo=Math.min(0,...vals),hi=Math.max(lo+1,...vals),X=i=>60+i*620/Math.max(1,years.length-1),Y=v=>235-(v-lo)*195/(hi-lo);
 let svg='<svg viewBox="0 0 740 275" role="img" aria-label="Season comparison">';
 for(let i=0;i<=4;i++){let v=lo+(hi-lo)*i/4,y=Y(v);
  svg+=`<line class="gridline" x1="60" x2="680" y1="${y}" y2="${y}"/><text x="50" y="${y+4}" text-anchor="end">${fmt(v,1)}</text>`;}
 years.forEach((y,i)=>{if(years.length<=10||i%2===0)svg+=`<text x="${X(i)}" y="258" text-anchor="middle">${y}</text>`;});
 const colors=['#20543c','#c36d18','#7856a3','#247aa5','#bd445b','#59752b'];
 series.forEach((s,j)=>{let prev=null,col=colors[j%colors.length];
  years.forEach((year,i)=>{let v=s.values.get(year)?.[metric];if(v==null){prev=null;return;}
   let x=X(i),y=Y(v);if(prev)svg+=`<line x1="${prev[0]}" y1="${prev[1]}" x2="${x}" y2="${y}" stroke="${col}" stroke-width="2.5"/>`;
   svg+=`<circle cx="${x}" cy="${y}" r="4" fill="${col}"><title>${esc(s.name)} · ${year}: ${fmt(v,2)}</title></circle>`;prev=[x,y];});
 });
 return `<section class="panel"><div class="panel-head">${esc(heading)}</div><div class="chart">${svg}</svg>
 <div class="legend">${series.map((s,j)=>`<span><i style="background:${colors[j%colors.length]}"></i>${esc(s.name)}</span>`).join('')}</div></div></section>`;
}
function comparePage(){
 if(!compareIds.length)return title('Player Comparison')+selectField('Add player','compareAdd',[blank('Select player…'),...playerOptions()])+'<div class="panel empty">Add a player to compare.</div>';
 const f={[compareMode==='Batting'?'batters':'bowlers']:compareIds};
 const data=filtered(rows,M,f,compareMode),ctx=ctxFilter(f,compareMode);
 const yearly=calc(data,compareMode,true,false,ctx),total=calc(data,compareMode,false,false,ctx);
 const series=compareIds.map(id=>({name:name(id),values:new Map(yearly.filter(r=>r.player===id).map(r=>[r.Season,r]))}));
 return title('Player Comparison','Compare players across the selected competitions and seasons.')+
 `<div class="actions">${['Batting','Bowling'].map(x=>`<button data-extra-mode="${x}" class="${compareMode===x?'primary':''}">${x}</button>`).join('')}</div>
 <div class="filter-grid">${selectField('Add player','compareAdd',[blank('Select player…'),...playerOptions()])}
 ${selectField('Metric','compareMetric',opts(compareMode==='Batting'?batMetrics:bowlMetrics),compareMetric)}</div>
 <div class="tags">${compareIds.map(id=>`<button class="tag" data-compare-remove="${id}">${esc(name(id))} ×</button>`).join('')}</div>`+
 lineChart(series,M.years,compareMetric)+table(total,['Player','Innings','Balls','Impact','Impact/100','RAA','WAA','WPA']);
}
function peaksPage(){
 const metrics=compareMode==='Batting'?batMetrics:bowlMetrics;
 if(!metrics.includes(compareMetric))compareMetric='Impact';
 const f={[compareMode==='Batting'?'batters':'bowlers']:compareIds};
 const d=filtered(rows,M,f,compareMode),c=ctxFilter(f,compareMode),out=[];
 for(const id of compareIds){
  let candidates=[];
  for(let i=0;i+rollingYears<=M.years.length;i++){
   let ys=M.years.slice(i,i+rollingYears);if(ys.at(-1)-ys[0]!==rollingYears-1)continue;
   const dr=d.filter(r=>r[compareMode==='Batting'?4:5]===id&&ys.includes(r[22]));
   const cr=c.filter(r=>r[compareMode==='Batting'?4:5]===id&&ys.includes(r[22]));
   let n=new Set(dr.map(r=>r[22])).size;if(n<minSeasons)continue;
   let r=calc(dr,compareMode,false,false,cr)[0];if(!r||r.Matches<minMatches||r[compareMetric]==null)continue;
   candidates.push({...r,'Start season':ys[0],'End season':ys.at(-1),'Seasons played':n});
  }
  const ascending=['Average','ER','SR'].includes(compareMetric)&&compareMode==='Bowling'||compareMetric==='Balls/Boundary';
  candidates=sorted(candidates,compareMetric,ascending);out.push(...(allWindows?candidates:candidates.slice(0,1)));
 }
 return title('Rolling Peaks','Analyse performances across consecutive calendar seasons.')+
 `<div class="actions">${['Batting','Bowling'].map(x=>`<button data-extra-mode="${x}" class="${compareMode===x?'primary':''}">${x}</button>`).join('')}</div>
 <div class="filter-grid">${selectField('Add player','compareAdd',[blank('Select player…'),...playerOptions()])}
 ${selectField('Peak metric','compareMetric',opts(metrics),compareMetric)}
 ${selectField('Window length (years)','rollingYears',opts([1,2,3,4,5,6,7]),rollingYears)}
 ${selectField('Minimum seasons played','minSeasons',opts(Array.from({length:rollingYears},(_,i)=>i+1)),minSeasons)}
 ${selectField('Minimum matches played','minMatches',opts([1,5,10,15,20,30]),minMatches)}</div>
 <div class="tags">${compareIds.map(id=>`<button class="tag" data-compare-remove="${id}">${esc(name(id))} ×</button>`).join('')}</div>
 <label class="actions"><input type="checkbox" data-field="allWindows" ${allWindows?'checked':''}> Show all qualifying windows</label>`+
 table(out,['Player','Start season','End season','Seasons played','Matches','Innings','Balls',compareMetric])+
 '<p class="hint">Windows cover consecutive calendar years. Lower the minimum seasons to allow gaps. Rates use combined totals.</p>';
}
function formPage(){
 const f={years:[formYear]},d=filtered(rows,M,f,formMode),c=ctxFilter(f,formMode);
 const list=sorted(calc(d,formMode,false,false,c).filter(r=>r.Balls>=100&&r.Innings>=5),'Impact').slice(0,50);
 return title('Form Guide','Season rankings with a minimum of 100 balls and 5 innings.')+
 `<div class="actions">${['Batting','Bowling'].map(x=>`<button data-form-mode="${x}" class="${formMode===x?'primary':''}">${x}</button>`).join('')}</div>`+
 selectField('Season','formYear',opts(M.years),formYear)+table(list,['Player','Innings','Balls','Impact','Impact/100','RAA','WAA','WPA']);
}
function locationPage(kind){
 const venue=kind==='Venues',id=venue?venueId:teamId,options=venue?M.venues:M.teams;
 const f=venue?{venues:[id]}:{teams:[id]};
 const d=filtered(rows,M,f,'Batting'),c=ctxFilter(f,'Batting');
 const bat=calc(d,'Batting',false,false,c),bowl=calc(filtered(rows,M,f,'Bowling'),'Bowling',false,false,ctxFilter(f,'Bowling'));
 return title(kind,venue?'Explore scoring and player records by ground.':'Explore team records across the selected competitions.')+
 selectField(venue?'Ground':'Team',venue?'venueId':'teamId',indexOpts(options),id)+
 metricCards([['Matches',new Set(d.map(r=>r[0])).size],['Runs',d.reduce((s,r)=>s+r[8],0)],['Players',bat.length]])+
 '<div class="grid">'+leader('Most runs',bat,'Runs',true)+leader('Most wickets',bowl,'Wickets',true)+
 leader('Batting Impact',bat.filter(r=>r.Balls>=60),'Impact',true)+leader('Bowling Impact',bowl.filter(r=>r.Balls>=60),'Impact',true)+'</div>';
}
function askPage(){
 return title('Ask','Query the selected T20 competitions using a supported cricket question.')+
 `<form id="ask-form" class="panel ask-box"><label class="field"><span class="label">Your question</span>
 <textarea id="ask-input" placeholder="What is Virat Kohli’s Impact in 2016?" required>${esc(askText)}</textarea></label>
 <div class="actions"><button class="primary">Ask</button></div></form>
 <p class="hint">Try a player name, a metric, a season and a phase. Supported metrics include runs, wickets, average, strike rate, economy, Impact, RAA, WAA and WPA.</p>
 ${askResult??''}`;
}
function runAsk(q){
 const low=q.toLowerCase(),p=playerOptions().filter(o=>low.includes(o.l.toLowerCase())).sort((a,b)=>b.l.length-a.l.length)[0];
 const years=(q.match(/\b20\d\d\b/g)||[]).map(Number).filter(y=>M.years.includes(y));
 const bowling=/bowl|wicket|economy|\ber\b/.test(low),m=bowling?'Bowling':'Batting';
 const metric=/impact/.test(low)?'Impact':/\braa\b/.test(low)?'RAA':/\bwaa\b/.test(low)?'WAA':/\bwpa\b/.test(low)?'WPA':
 /economy/.test(low)?'ER':/strike rate|\bsr\b/.test(low)?'SR':/average|\bavg\b/.test(low)?'Average':bowling?'Wickets':'Runs';
 const phaseId=/powerplay/.test(low)?0:/middle/.test(low)?1:/death/.test(low)?2:null;
 if(!p)return '<div class="panel empty">Include a full player name from the database, for example Virat Kohli.</div>';
 const f={[bowling?'bowlers':'batters']:[p.v],years,phases:phaseId==null?[]:[phaseId]};
 const r=calc(filtered(rows,M,f,m),m,false,false,ctxFilter(f,m))[0];
 return r?`<section class="panel ask-box"><h2>${esc(name(p.v))} · ${esc(metric)}</h2>
 <div class="value">${fmt(r[metric],2)}</div><p class="hint">${esc(selectedCompetition==='all'?'All competitions':M.competitions[+selectedCompetition])} · ${years.join(', ')||'All seasons'} · ${phaseId==null?'All phases':PHASES[phaseId]} · ${r.Balls} balls</p>
 <details><summary>Query details</summary><pre>${esc(JSON.stringify({role:m,metric,player:name(p.v),years,phase:phaseId==null?'All':PHASES[phaseId]},null,2))}</pre></details></section>`:
 '<div class="panel empty">No matching records.</div>';
}
function coveragePanel(){
 if(!coverageAudit)return '<p>Coverage audit unavailable.</p>';
 const all=coverageAudit.competitions;
 const selected=selectedCompetition==='all'?all.filter(c=>!c.name.startsWith('The Hundred')):[all[+selectedCompetition]].filter(Boolean);
 const sum=k=>selected.reduce((s,c)=>s+c[k],0);
 const reasons={};
 for(const c of selected)for(const [k,v] of Object.entries(c.contextExclusions))reasons[k]=(reasons[k]??0)+v;
 return `<section class="panel phase"><h3>Coverage audit</h3>
 <p>The supplied archive was reconciled against the website by match ID, delivery count and innings totals. Missing matches in scope · ${coverageAudit.sourceMatchesMissing.length}. Delivery-count mismatches · ${coverageAudit.deliveryMismatches.length}. Scorecard mismatches · ${coverageAudit.scorecardMismatches?.length??'Not checked'}.</p>
 <p>Current selection · ${fmt(sum('matches'),0)} matches, ${fmt(sum('eligibleMatches'),0)} eligible for contextual metrics, ${fmt(sum('modelBalls'),0)} model balls.</p>
 <details><summary>Why some matches have no contextual metrics</summary>
 <ul>${Object.entries(reasons).map(([k,v])=>'<li>'+esc(k)+' · '+fmt(v,0)+'</li>').join('')||'<li>None in this selection.</li>'}</ul></details>
 <details><summary>Coverage by competition</summary><div class="table-wrap"><table class="table"><thead><tr><th>Competition</th><th>Matches</th><th>Context matches</th><th>Model balls</th><th>First date</th><th>Last date</th></tr></thead><tbody>
 ${all.map(c=>`<tr><td>${esc(c.name)}</td><td>${fmt(c.matches,0)}</td><td>${fmt(c.eligibleMatches,0)}</td><td>${fmt(c.modelBalls,0)}</td><td>${esc(c.firstDate)}</td><td>${esc(c.lastDate)}</td></tr>`).join('')}
 </tbody></table></div></details>
 <p class="hint">The Hundred is available separately for conventional statistics. Its contextual metrics are unavailable. One expunged IPL match is excluded. Cricsheet does not cover every match worldwide. See its <a href="https://cricsheet.org/missing/">missing matches</a> and <a href="https://cricsheet.org/coverage/">coverage</a> pages.</p></section>`;
}
function aboutPage(){
 return title('Methods & data','How the T20 database and contextual metrics are calculated.')+
 `<section class="panel phase"><h3>Coverage</h3><p>${fmt(M.matches.length,0)} matches across ${M.competitions.length} competition groups, including The Hundred. Conventional statistics cover the supplied archive. Contextual metrics exclude shortened, rain-adjusted and incomplete matches. The Hundred has conventional statistics only.</p>
 <h3>RAA and WAA</h3><p>Batting RAA is runs scored minus expected runs. Batting WAA is expected wickets minus wickets lost. Bowling reverses the team’s contextual run and wicket values. Team wickets include run-outs, so contextual WAA can differ from conventional credited bowling wickets. Expectations use balls left, wickets down, par and innings.</p>
 <h3>Impact</h3><p>Impact measures the change in projected final runs after a delivery using a fitted DL-style resource curve. Bowling reverses the team’s ball Impact. Non-wide team runs and wickets are used for contextual metrics, including extras. Wicket value is assigned to the dismissed batter. Impact / 100 is per 100 model balls.</p>
 <h3>Adjusted Impact</h3><p>Experimental opponent ratings are fitted retrospectively across the supplied T20 data, separately by gender, with a 200-ball shrinkage prior. The adjustment adds the opponent’s role rating per model ball. Cross-league strength is not separately calibrated. Published Primer figures differ substantially from this model. See the <a href="audit-primer_ipl_2026_v2.csv">validation comparison</a> and <a href="audit-adjustment_diagnostics.json">sensitivity results</a>.</p>
 <h3>WPA</h3><p>Win Probability Added measures the change in estimated win probability. The model uses a score-ratio curve. A WPA of +0.05 represents five percentage points.</p>
 <h3>Sources and limitations</h3><p>Ball data from <a href="https://cricsheet.org/">Cricsheet</a>. Methodology informed by <a href="https://hganjoo.github.io/t20basics/">Himanish Ganjoo’s T20 Primer</a>. The men’s baseline is fitted retrospectively on the Primer’s five-competition cohort from 2015 to the archive end. Other men’s competitions use that baseline as an approximation. Women’s models use all supplied competitions through 2023. See the <a href="audit-full_validation.html">combined validation report</a>, <a href="audit-validation_summary.json">validation summary</a>, <a href="audit-primer_ipl_2026_v2.csv">player comparisons</a> and <a href="audit-wpa_holdout_validation.json">WPA holdout calibration</a>. This independent model still differs from the published results. Bowling styles and batting positions may be incomplete or inferred. Some players retain Cricsheet’s abbreviated names.</p></section>`+coveragePanel();
}
function render(keep=false){
 if(!M)return;
 const y=window.scrollY;
 const [r,id]=location.hash.slice(1).split('/');route=routes.some(x=>x[0]===r)?r:'home';
 if(route==='profiles'&&id!==undefined&&Number.isInteger(+id)&&M.players[+id])profileId=+id;
 $('#nav').innerHTML=routes.map(([k,l])=>`<a href="#${k}" class="${k===route?'active':''}" ${k===route?'aria-current="page"':''}><span aria-hidden="true">${navIcons[k]}</span> ${l}</a>`).join('');
 app.innerHTML=route==='home'?home():route==='builder'?builder():route==='profiles'?profile():
 route==='matchups'?matchupPage():route==='compare'?comparePage():route==='peaks'?peaksPage():
 route==='adjusted'?adjustedPage():route==='form'?formPage():route==='venues'?locationPage('Venues'):route==='teams'?locationPage('Teams'):
 route==='ask'?askPage():route==='articles'?articlesPage():aboutPage();
 if(keep)window.scrollTo(0,y);else window.scrollTo(0,0);
}
function resolveInput(value){
 const found=playerOptions().find(o=>o.l===value.trim());return found?.v;
}
function exportCSV(){
 const columns=mode==='All-rounders'?['Player','Season','Team',...allMetrics]:['Player',...(mode==='Matchup'?['Bowler']:[]),'Season','Team',
 ...new Set([...(customColumns[mode]??defaultColumns(mode)),'Innings','Matches','Impact','Impact/100','RAA','WAA','WPA'])];
 const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const csv=[columns.map(quote).join(','),...lastResults.map(r=>columns.map(c=>quote(r[c])).join(','))].join('\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='t20_'+mode.toLowerCase()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-profile],[data-mode],[data-pmode],[data-sort],[data-remove],[data-action],[data-extra-mode],[data-form-mode],[data-compare-remove],#theme');
 if(!el)return;
 if(el.id==='theme'){document.body.classList.toggle('dark');try{localStorage.setItem('ipl-theme',document.body.classList.contains('dark')?'dark':'light')}catch{}return;}
 if(el.dataset.extraMode){compareMode=el.dataset.extraMode;compareMetric='Impact';render(true);return;}
 if(el.dataset.formMode){formMode=el.dataset.formMode;render(true);return;}
 if(el.dataset.compareRemove!==undefined){compareIds=compareIds.filter(x=>x!==+el.dataset.compareRemove);render(true);return;}
 if(el.dataset.profile!==undefined){location.hash='profiles/'+el.dataset.profile;return;}
 if(el.dataset.mode){
  mode=el.dataset.mode;sortKey=mode==='All-rounders'?'Total Impact':mode==='Bowling'?'Wickets':'Runs';asc=false;page=1;
  for(const f of [draft,applied]){if(mode==='Batting'||mode==='All-rounders')f.bowlers=[];if(mode==='Bowling')f.batters=[];}
  render(true);return;
 }
 if(el.dataset.pmode){profileMode=el.dataset.pmode;phaseMetric='';render(true);return;}
 if(el.dataset.sort){const k=el.dataset.sort;if(sortKey===k)asc=!asc;else{sortKey=k;asc=mode==='Bowling'&&['Average','SR','ER'].includes(k);}page=1;render(true);return;}
 if(el.dataset.remove){const k=el.dataset.remove;draft[k]=draft[k].filter(v=>String(v)!==el.dataset.value);render(true);return;}
 switch(el.dataset.action){
  case 'apply':applied=structuredClone(draft);page=1;render(true);break;
  case 'reset':draft=empty();applied=empty();page=1;render(true);break;
  case 'prev':page=Math.max(1,page-1);render(true);break;
  case 'next':page++;render(true);break;
  case 'csv':exportCSV();break;
 }
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.dataset.column!==undefined){
  const current=[...(customColumns[mode]??defaultColumns(mode))],col=el.dataset.column;
  customColumns[mode]=el.checked?[...new Set([...current,col])]:current.filter(x=>x!==col);
  if(!customColumns[mode].length)customColumns[mode]=defaultColumns(mode);
  render(true);return;
 }
 const k=el.dataset.field;if(!k)return;
 if(k==='adjustedRole'){adjustedRole=el.value;render(true);return;}
 if(k==='adjustedYear'){adjustedYear=+el.value;render(true);return;}
 if(k==='adjustedMin'){adjustedMin=+el.value;render(true);return;}
 if(k==='compareAdd'){if(el.value!==''&&!compareIds.includes(+el.value)&&compareIds.length<6)compareIds.push(+el.value);render(true);return;}
 if(k==='compareMetric')compareMetric=el.value;
 else if(k==='rollingYears'){rollingYears=+el.value;minSeasons=rollingYears;}
 else if(k==='minSeasons')minSeasons=+el.value;
 else if(k==='minMatches')minMatches=+el.value;
 else if(k==='allWindows')allWindows=el.checked;
 else if(k==='formYear')formYear=+el.value;
 else if(k==='venueId')venueId=+el.value;
 else if(k==='teamId')teamId=+el.value;
 else if(k==='profileWindow')profileWindow=+el.value;
 else {
 if(k.startsWith('add:')){
  if(el.value==='')return;
  const key=k.slice(4),v=['years','teams','opps','phases','venues','positions','batters','bowlers'].includes(key)?Number(el.value):el.value;
  if(!draft[key].includes(v))draft[key].push(v);render(true);return;
 }
 if(['minBalls','minInnings'].includes(k)){draft[k]=Math.max(0,Number(el.value)||0);return;}
 if(k==='minImpact'){draft[k]=el.value;return;}
 if(['from','to'].includes(k)){draft[k]=el.value;return;}
 if(k==='byTeam'){draft.byTeam=el.checked;return;}
 if(k==='view'){view=el.value;page=1;if(sortKey==='Season'){sortKey=mode==='Bowling'?'Wickets':'Runs';asc=false;}}
 else if(k==='sortKey'){sortKey=el.value;asc=mode==='Bowling'&&['Average','SR','ER'].includes(sortKey)||sortKey==='Balls/Boundary';page=1;}
 else if(k==='order')asc=el.value==='Ascending';
 else if(k==='display')display=el.value;
 else if(k==='axisX')axisX=el.value;
 else if(k==='axisY')axisY=el.value;
 else if(k==='pfrom')profileYearFrom=+el.value;
 else if(k==='pto')profileYearTo=+el.value;
 else if(k==='pteam')profileTeams=el.value===''?[]:[+el.value];
 else if(k==='phaseMetric')phaseMetric=el.value;
 else return;
 }
 render(true);
});
document.addEventListener('submit',async e=>{
 if(e.target.id==='global-search'){
  e.preventDefault();const id=resolveInput($('#global-player').value);
  if(id!=null){$('#global-player').value='';await openPlayer(id);}
  else {$('#global-player').setCustomValidity('Select a player from the list.');$('#global-player').reportValidity();}
 }
 if(e.target.id==='ask-form'){e.preventDefault();askText=$('#ask-input').value;askResult=runAsk(askText);render(true);}
 if(e.target.id==='profile-form'){
  e.preventDefault();const id=resolveInput($('#profile-search').value);
  if(id==null){$('#profile-search').setCustomValidity('Select a player from the list.');$('#profile-search').reportValidity();return;}
  profileYearFrom=0;profileYearTo=0;profileTeams=[];phaseMetric='';
  await openPlayer(id);
 }
 if(e.target.id==='matchup-form'){
  e.preventDefault();const a=resolveInput($('#match-bat').value),b=resolveInput($('#match-bowl').value);
  if(a==null||b==null){alert('Select both players from the list.');return;}
  ma=a;mb=b;render(true);
 }
});
document.addEventListener('input',e=>{if(['profile-search','global-player'].includes(e.target.id))e.target.setCustomValidity('');});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('circle[data-profile]'))location.hash='profiles/'+e.target.dataset.profile;});
window.addEventListener('hashchange',()=>render());
async function loadSelection(choice){
 if(loading)return false;
 loading=true;const select=$('#competition'),status=$('#load-status');
 select.disabled=true;status.textContent='Loading…';
 try{
  const ids=choice==='all'?t20Ids():[+choice];
  const parts=[];
  for(let i=0;i<ids.length;i+=4){
   const batch=await Promise.all(ids.slice(i,i+4).map(async id=>{
    if(competitionCache.has(id))return competitionCache.get(id);
    const names=id===26?['c26a.json','c26b.json']:['c'+id+'.json'];
    const chunks=await Promise.all(names.map(async name=>{
     const response=await fetch('./'+name);
     if(!response.ok)throw Error('Competition data could not be loaded: '+name);
     return await response.json();
    }));
    const part=chunks.length===1?chunks[0]:chunks.flat();
    competitionCache.set(id,part);return part;
   }));
   parts.push(...batch);status.textContent='Loading '+Math.min(i+4,ids.length)+' / '+ids.length;
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  rows=parts.flat();context=rows.filter(r=>r[23]!=null);
  selectedCompetition=String(choice);select.value=selectedCompetition;
  const chosen=new Set(ids);
  activeMatches=M.matches.filter(m=>chosen.has(m[5])).sort((a,b)=>a[1].localeCompare(b[1])||a[0].localeCompare(b[0]));
  M.years=[...new Set(activeMatches.map(m=>+m[1].slice(0,4)))].sort((a,b)=>a-b);
  activeEvents=[...new Set(activeMatches.map(m=>m[6]).filter(Boolean))].sort();
  M.legal=rows.reduce((s,r)=>s+r[14],0);M.runs=rows.reduce((s,r)=>s+r[8],0);
  homeCache=[calc(rows,'Batting'),calc(rows,'Bowling')];
  draft=empty();applied=empty();page=1;adjustedYear=0;profileYearFrom=0;profileYearTo=0;profileTeams=[];
  formYear=M.years.at(-1);compareIds=[profileId];askResult=null;
  const latest=activeMatches.at(-1)?.[1]??'Unknown';
  $('#updated').textContent='Latest match in selection · '+latest+' · '+fmt(activeMatches.length,0)+' matches';
  status.textContent=fmt(activeMatches.length,0)+' matches loaded';
  render();return true;
 }catch(err){status.textContent='Load failed';app.innerHTML='<div class="panel empty">'+esc(err.message)+'</div>';return false;}
 finally{loading=false;select.disabled=false;}
 }
async function openPlayer(id){
 const choices=M.players[id]?.competitions??[];
 const current=selectedCompetition==='all'?choices.some(i=>t20Ids().includes(i)):choices.includes(+selectedCompetition);
 if(!current&&choices.length){const t20=choices.filter(i=>t20Ids().includes(i));if(!await loadSelection(t20.length>1?'all':String(t20[0]??choices[0])))return;}
 profileId=id;profileYearFrom=0;profileYearTo=0;profileTeams=[];phaseMetric='';
 if(location.hash==='#profiles/'+id)render();else location.hash='profiles/'+id;
}
async function init(){
 try{if(localStorage.getItem('ipl-theme')==='dark')document.body.classList.add('dark');}catch{}
 try{
  const resp=await fetch('./meta.json');if(!resp.ok)throw Error('Metadata could not be loaded.');
  M=await resp.json();
  try{const audit=await fetch('./coverage-audit.json');if(audit.ok)coverageAudit=await audit.json();}catch{}
  const ipl=M.competitions.findIndex(c=>c==='Indian Premier League · Men');
  $('#competition').innerHTML='<option value="all">All T20 competitions</option>'+M.competitions.map((c,i)=>'<option value="'+i+'">'+esc(c)+'</option>').join('');
  $('#competition').addEventListener('change',e=>loadSelection(e.target.value));
  const kohli=M.players.findIndex(p=>p.name==='Virat Kohli');profileId=kohli>=0?kohli:0;ma=profileId;
  const bumrah=M.players.findIndex(p=>p.name==='Jasprit Bumrah');mb=bumrah>=0?bumrah:0;
  $('#global-players').innerHTML=playerOptions().map(o=>'<option value="'+esc(o.l)+'"></option>').join('');
  const deep=location.hash.match(/^#profiles\/(\d+)$/);
  let initial=String(ipl>=0?ipl:0);
  if(deep&&M.players[+deep[1]]){
   const c=M.players[+deep[1]].competitions??[];
   if(c.length&&!c.includes(+initial)){const t20=c.filter(i=>t20Ids().includes(i));initial=t20.length>1?'all':String(t20[0]??c[0]);}
  }
  await loadSelection(initial);
 }catch(err){app.innerHTML='<div class="panel empty">Unable to load the database. Serve this folder through GitHub Pages or a local web server. '+esc(err.message)+'</div>';}
}
init();
