export const PHASES=['Powerplay','Middle','Death'];
export const phase=o=>o<=6?0:o<=15?1:2;
export const isHundred=(r,meta)=>meta.competitions[meta.matches[r[0]][5]]?.startsWith('The Hundred');
export const phaseFor=(r,meta)=>isHundred(r,meta)?(r[6]<=5?0:r[6]<=15?1:2):phase(r[6]);
export const safe=(a,b)=>b?a/b:null;
export function filtered(rows,meta,f={},mode='Batting'){
 const has=(key,v)=>!f[key]?.length||f[key].includes(v);
 return rows.filter(r=>{
  const m=meta.matches[r[0]],bow=mode==='Bowling';
  return has('years',r[22])&&has('events',m[6])&&has('teams',r[bow?3:2])&&has('opps',r[bow?2:3])&&
   has('venues',m[2])&&has('phases',phaseFor(r,meta))&&has('positions',r[7])&&
   has('styles',meta.players[r[5]]?.style??'Unclassified')&&
   has('batters',r[4])&&has('bowlers',r[5])&&
   (!f.from||m[1]>=f.from)&&(!f.to||m[1]<=f.to);
 });
}
export function aggregate(rows,meta,mode='Batting',byYear=false,byTeam=false){
 const groups=new Map(),bow=mode==='Bowling',matchup=mode==='Matchup';
 for(const r of rows){
  if((bow||matchup)&&(r[5]<0||!r[21]))continue;
  const player=bow?r[5]:r[4],team=r[bow?3:2],year=r[22];
  const key=[player,matchup?r[5]:-1,byYear?year:0,byTeam?team:-1].join(':');
  let g=groups.get(key);
  if(!g){
   g={Player:meta.players[player].name,player,Team:byTeam?meta.teams[team]:null,Season:byYear?year:null,
    Runs:0,Balls:0,Dismissals:0,Fours:0,Sixes:0,Dots:0,Wickets:0,'Runs Conceded':0,
    expectedRuns:0,expectedWickets:0,ballsPerOver:isHundred(r,meta)?5:6,matchSet:new Set(),inningsSet:new Set()};
   if(matchup){g.Batter=g.Player;g.Bowler=meta.players[r[5]].name;g.bowler=r[5];}
   groups.set(key,g);
  }
  g.matchSet.add(r[0]);
  const active=bow?(r[14]||r[15]||r[16]):(r[9]||r[8]||r[10]);
  if(active)g.inningsSet.add(r[0]+':'+r[1]);
  const b=meta.baseline?.[year+':'+phase(r[6])]??[0,0,0];
  if(bow){
   g.Balls+=r[14];g['Runs Conceded']+=r[15];g.Wickets+=r[16];g.Dots+=r[17];
   g.expectedRuns+=r[14]*b[1];g.expectedWickets+=r[14]*b[2];
  }else{
   g.Runs+=r[8];g.Balls+=r[9];g.Dismissals+=matchup?r[11]:r[10];
   g.Fours+=r[12];g.Sixes+=r[13];g.Dots+=r[18];g.expectedRuns+=r[14]*b[0];
  }
 }
 return [...groups.values()].map(g=>{
  g.Matches=g.matchSet.size;g.Innings=g.inningsSet.size;
  delete g.matchSet;delete g.inningsSet;
  if(bow){
   g.Average=safe(g['Runs Conceded'],g.Wickets);g.SR=safe(g.Balls,g.Wickets);
   g.ER=safe(g.ballsPerOver*g['Runs Conceded'],g.Balls);g['Wicket %']=safe(100*g.Wickets,g.Balls);
   g['Runs Saved']=g.expectedRuns-g['Runs Conceded'];g.WAA=g.Wickets-g.expectedWickets;
  }else{
   g.Average=safe(g.Runs,g.Dismissals);g.SR=safe(100*g.Runs,g.Balls);
   g['Boundary %']=safe(100*(g.Fours+g.Sixes),g.Balls);
   g['Balls/Boundary']=safe(g.Balls,g.Fours+g.Sixes);g.RAA=g.Runs-g.expectedRuns;
   g['Balls/4']=safe(g.Balls,g.Fours);g['Balls/6']=safe(g.Balls,g.Sixes);
   g['Non-boundary SR']=safe(100*(g.Runs-4*g.Fours-6*g.Sixes),g.Balls-g.Fours-g.Sixes);
  }
  g['Dot %']=safe(100*g.Dots,g.Balls);
  delete g.expectedRuns;delete g.expectedWickets;delete g.Dots;delete g.ballsPerOver;
  return g;
 });
}
export function sorted(rows,key,asc=false){
 return [...rows].sort((a,b)=>a[key]==null?(b[key]==null?0:1):b[key]==null?-1:
  (typeof a[key]==='string'?a[key].localeCompare(b[key]):a[key]-b[key])*(asc?1:-1));
}
// Context records use the same filter dimensions as the scorecard records.
export function contextRow(c,year){
 const r=Array(23).fill(0);
 for(let i=0;i<8;i++)r[i]=c[i];
 r[22]=year;r[23]=c.slice(8);return r;
}
export function withContext(results,context,meta,mode='Batting',byYear=false,byTeam=false){
 const bow=mode==='Bowling',matchup=mode==='Matchup',groups=new Map();
 const key=(p,q,y,t)=>[p,matchup?q:-1,byYear?y:0,byTeam?t:''].join(':');
 for(const r of context){
  const v=r[23],p=r[bow?5:4],t=meta.teams[r[bow?3:2]];
  const k=key(p,r[5],r[22],t);
  let g=groups.get(k);if(!g){g=Array(10).fill(0);g.innings=new Set();g.adjusted=false;groups.set(k,g);}
  for(let i=0;i<8;i++)g[i]+=v[i];
  if(v.length>=10){g[8]+=v[8];g[9]+=v[9];g.adjusted=true;}
  if(v[7]>0||v[2]!==0||v[5]!==0)g.innings.add(r[0]+':'+r[1]);
 }
 return results.map(r=>{
  const v=groups.get(key(r.player,r.bowler,r.Season,r.Team));
  const available=!!v;
  const raa=available?v[bow?3:0]:null,waa=available?v[bow?4:1]:null,
   impact=available?v[bow?5:2]:null,wpa=available?v[6]*(bow?-1:1):null,balls=available?v[7]:0;
  return {...r,RAA:raa,WAA:waa,Impact:impact,WPA:wpa,
   'Impact/100':available?safe(100*impact,balls):null,'RAA/100':available?safe(100*raa,balls):null,
   'WAA/100':available?safe(100*waa,balls):null,'Impact/Innings':available?safe(impact,v.innings.size):null,
   'Adjusted Impact':v?.adjusted?v[bow?9:8]:null,
   'Adjusted Impact/100':v?.adjusted?safe(100*v[bow?9:8],balls):null,
   'Opposition adjustment':v?.adjusted?v[bow?9:8]-impact:null,
   'Context balls':balls,'Context innings':available?v.innings.size:0,'Runs Saved':bow?raa:r['Runs Saved']};
 });
}
