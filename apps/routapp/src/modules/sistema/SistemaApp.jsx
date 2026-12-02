// ============ RoutApp · datos, simulación y ruteo ============
import React from 'react';
import GpsBlePanel from './components/GpsBlePanel.jsx';
import QrHidValidator from './components/QrHidValidator.jsx';
import { useLiveGps } from './hooks/useLiveGps.js';
const {useState,useEffect,useRef,useMemo,useCallback,useContext,createContext,useId}=React;
const LR=window.LucideReact||{};
function Ic({n,s=18,className='',sw=2}){const C=LR[n]||LR.Circle;return C?<C size={s} strokeWidth={sw} className={className} aria-hidden="true"/>:<span style={{display:'inline-block',width:s,height:s}}/>;}

const BCV=877.90;
const CENTER=[10.4880,-66.8792];
const FARES={sup:{general:230,estudiante:115,mayor:0,disc:0},brt:{general:160,estudiante:80,mayor:0,disc:0}};
FARES.metro=FARES.brt;
const MODE_LABEL={sup:'Superficie',brt:'BRT',metro:'Metro'};
const PROFILES={
  general:{label:'General',short:'GENERAL',icon:'User',doc:null,rule:'Tarifa completa de Gaceta'},
  estudiante:{label:'Estudiante',short:'ESTUDIANTE',icon:'GraduationCap',doc:'Carnet estudiantil o constancia de estudio',rule:'50 % de descuento'},
  mayor:{label:'Adulto mayor',short:'EXONERADO ADULTO MAYOR',icon:'Heart',doc:'Cédula de identidad (verificación de edad)',rule:'Exonerado · mujeres ≥ 55, hombres ≥ 60'},
  disc:{label:'Persona con discapacidad',short:'EXONERADO CONAPDIS',icon:'Accessibility',doc:'Carnet CONAPDIS o informe médico certificado',rule:'Exonerado'}
};
const nf2=new Intl.NumberFormat('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2});
const nf0=new Intl.NumberFormat('es-VE',{maximumFractionDigits:0});
const fmtBs=v=>'Bs. '+nf2.format(v);
const fmtUsd=v=>'US$ '+nf2.format(v);
const fmtKg=v=>nf0.format(Math.max(0,Math.round(v)))+' kg';
const hhmm=ts=>new Date(ts).toLocaleTimeString('es-VE',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const rnd=(a,b)=>a+Math.random()*(b-a);
const rint=(a,b)=>Math.floor(rnd(a,b+1));
const uid=(p='')=>p+Date.now().toString(36).toUpperCase().slice(-5)+Math.random().toString(36).slice(2,6).toUpperCase();

// ---- 5 municipios y nodos georreferenciados ----
const MUNI={
  lib:{name:'Libertador',sub:'Distrito Capital',cls:'mz1',lab:[10.445,-67.02]},
  cha:{name:'Chacao',sub:'Miranda',cls:'mz2',lab:[10.5055,-66.861]},
  bar:{name:'Baruta',sub:'Miranda',cls:'mz3',lab:[10.405,-66.885]},
  suc:{name:'Sucre',sub:'Miranda',cls:'mz4',lab:[10.465,-66.755]},
  hat:{name:'El Hatillo',sub:'Miranda',cls:'mz5',lab:[10.385,-66.83]}
};
// Geometría real (OpenStreetMap, ODbL): límites oficiales de los 5 municipios, Ávila, vías y ríos
const GEO=window.RUTAPP_GEO||null;
function dec(a,start=0){const o=[];let la=0,lo=0;for(let i=start;i<a.length;i+=2){la+=a[i];lo+=a[i+1];o.push([la/1e5,lo/1e5]);}return o;}
const MUNI_GEO=GEO?Object.fromEntries(Object.entries(GEO.munis).map(([k,polys])=>[k,polys.map(p=>p.map(r=>dec(r)))])):{};
const AVILA_GEO=GEO?GEO.avila.map(p=>p.map(r=>dec(r))):[];
const ROADS_GEO=GEO?Object.fromEntries(Object.entries(GEO.roads).map(([k,arr])=>[k,arr.map(it=>typeof it[0]==='string'?{name:it[0],pts:dec(it,1)}:{pts:dec(it)})])):{};
let STREETS_GEO=null;const streetsGeo=()=>STREETS_GEO||(STREETS_GEO=(window.RUTAPP_STREETS||[]).map(a=>dec(a)));
const AREA_BOUNDS=GEO?[[GEO.bbox[0]-0.02,GEO.bbox[1]-0.03],[GEO.bbox[2]+0.02,GEO.bbox[3]+0.03]]:[[10.33,-67.10],[10.62,-66.68]];
const NODES={
  propatria:{n:'Propatria / Catia',ll:[10.5135,-66.9465],m:'lib',al:['propatria','catia']},
  enero:{n:'23 de Enero',ll:[10.5060,-66.9320],m:'lib',al:['23 de enero','veintitres de enero']},
  silencio:{n:'El Silencio / La Hoyada',ll:[10.5015,-66.9145],m:'lib',al:['el silencio','silencio','la hoyada','hoyada','centro']},
  sanber:{n:'San Bernardino',ll:[10.5110,-66.8990],m:'lib',al:['san bernardino','las flores']},
  paraiso:{n:'El Paraíso',ll:[10.4850,-66.9350],m:'lib',al:['el paraiso','paraiso']},
  caricuao:{n:'Caricuao',ll:[10.4350,-66.9750],m:'lib',al:['caricuao']},
  vega:{n:'La Vega',ll:[10.4680,-66.9420],m:'lib',al:['la vega']},
  valle:{n:'El Valle / La Bandera',ll:[10.4605,-66.9065],m:'lib',al:['el valle','la bandera','valle']},
  coche:{n:'Coche',ll:[10.4450,-66.9000],m:'lib',al:['coche']},
  pzvzla:{n:'Plaza Venezuela',ll:[10.4965,-66.8835],m:'lib',al:['plaza venezuela','sabana grande'],pilot:true},
  chacaito:{n:'Chacaíto',ll:[10.4920,-66.8675],m:'cha',al:['chacaito'],pilot:true},
  rosal:{n:'El Rosal',ll:[10.4890,-66.8630],m:'cha',al:['el rosal','rosal']},
  chacao:{n:'Casco de Chacao',ll:[10.4945,-66.8535],m:'cha',al:['casco de chacao','chacao']},
  altamira:{n:'Altamira',ll:[10.4975,-66.8485],m:'cha',al:['altamira']},
  palos:{n:'Los Palos Grandes',ll:[10.5020,-66.8420],m:'cha',al:['los palos grandes','palos grandes']},
  pedregal:{n:'El Pedregal',ll:[10.5100,-66.8490],m:'cha',al:['el pedregal','pedregal']},
  mercedes:{n:'Las Mercedes',ll:[10.4800,-66.8600],m:'bar',al:['las mercedes','mercedes']},
  chuao:{n:'Chuao',ll:[10.4840,-66.8420],m:'bar',al:['chuao']},
  cafetal:{n:'El Cafetal',ll:[10.4700,-66.8320],m:'bar',al:['el cafetal','cafetal']},
  baruta:{n:'Pueblo de Baruta',ll:[10.4330,-66.8760],m:'bar',al:['pueblo de baruta','baruta']},
  trinidad:{n:'La Trinidad',ll:[10.4310,-66.8660],m:'bar',al:['la trinidad','trinidad']},
  prados:{n:'Prados del Este',ll:[10.4480,-66.8580],m:'bar',al:['prados del este','prados']},
  doscaminos:{n:'Los Dos Caminos',ll:[10.4960,-66.8320],m:'suc',al:['los dos caminos','dos caminos']},
  boleita:{n:'Boleíta',ll:[10.5050,-66.8240],m:'suc',al:['boleita']},
  ruices:{n:'Los Ruices',ll:[10.4940,-66.8230],m:'suc',al:['los ruices','ruices']},
  california:{n:'La California',ll:[10.4870,-66.8160],m:'suc',al:['la california','california']},
  urbina:{n:'La Urbina',ll:[10.4890,-66.8040],m:'suc',al:['la urbina','urbina']},
  macaracuay:{n:'Macaracuay',ll:[10.4720,-66.8120],m:'suc',al:['macaracuay']},
  petare:{n:'Redoma de Petare / Palo Verde',ll:[10.4785,-66.8015],m:'suc',al:['petare','palo verde','redoma de petare']},
  naranjos:{n:'Los Naranjos',ll:[10.4420,-66.8350],m:'hat',al:['los naranjos','naranjos']},
  boyera:{n:'La Boyera',ll:[10.4280,-66.8520],m:'hat',al:['la boyera','boyera']},
  hatillo:{n:'Pueblo de El Hatillo',ll:[10.4240,-66.8250],m:'hat',al:['pueblo de el hatillo','el hatillo','hatillo']},
  lagunita:{n:'La Lagunita',ll:[10.4220,-66.8050],m:'hat',al:['la lagunita','lagunita']}
};
// Estaciones del Metro de Caracas (OpenStreetMap + mapa oficial): se integran como nodos de ruteo
if(GEO&&GEO.metro){
  const taken=new Set();Object.values(NODES).forEach(n=>n.al.forEach(a=>taken.add(a)));
  Object.entries(GEO.metro.nodes).forEach(([k,n])=>{NODES[k]={...n,al:n.al.filter(a=>!taken.has(a))};});
  Object.entries(GEO.metro.alias).forEach(([k,al])=>{if(NODES[k])al.forEach(a=>{if(!NODES[k].al.includes(a))NODES[k].al.push(a);});});
  NODES.pzvzla.al=NODES.pzvzla.al.filter(a=>a!=='sabana grande');
}
const NODE_KEYS=Object.keys(NODES);
const LABELED=['propatria','pzvzla','chacaito','petare','hatillo','trinidad','coche','sanber','altamira','mercedes'];

// ---- Rutas operativas ----
const ROUTES=[
  {id:'R1',code:'T1',name:'A.C. Propatria – Casalta – Chacaíto',tag:'Troncal Este-Oeste',stops:['propatria','enero','silencio','pzvzla','chacaito'],color:'#DC2626',mode:'sup',vehicle:'Encava ENT-610',cap:42,tare:9200,speed:20,op:'A.C. Propatria–Casalta'},
  {id:'R2',code:'P1',name:'Piloto Plaza Venezuela – Chacaíto – Petare',tag:'Piloto oficial',stops:['pzvzla','chacaito','altamira','doscaminos','california','petare'],color:'#1D6FE8',mode:'sup',vehicle:'Encava ENT-610',cap:42,tare:9200,speed:19,op:'Consorcio Piloto Este',pilot:true},
  {id:'R3',code:'102',name:'Metrobús Línea 102 / 103',tag:'Nodo Este – Sur',stops:['chacaito','mercedes','cafetal','naranjos','hatillo'],color:'#7C3AED',mode:'sup',vehicle:'Yutong ZK6118',cap:70,tare:11800,speed:22,op:'Metrobús'},
  {id:'R4',code:'BRT',name:'BusCaracas BRT · Corredor Norte-Sur',tag:'Carril exclusivo',stops:['sanber','silencio','valle','coche'],color:'#1E40AF',mode:'brt',vehicle:'Yutong ZK6126 BRT',cap:70,tare:12600,speed:26,op:'BusCaracas'},
  {id:'R5',code:'SE',name:'Línea Sur-Este Chacaíto – Baruta – La Trinidad',tag:'Unión Baruta',stops:['chacaito','mercedes','prados','baruta','trinidad'],color:'#EA6A0C',mode:'sup',vehicle:'Encava ENT-510',cap:32,tare:7400,speed:21,op:'Unión Baruta'}
];
if(GEO&&GEO.metro)Object.values(GEO.metro.lines).forEach(m=>ROUTES.push({id:m.id,code:m.code,name:m.name,tag:'Metro de Caracas',stops:m.stops,stn:m.stn,color:m.color,mode:'metro',vehicle:'Tren CAF / Alsthom · 6 coches',cap:1200,speed:m.id==='L1'?34:31,op:'C.A. Metro de Caracas',metro:true}));
const toRad=d=>d*Math.PI/180;
function hav(a,b){const R=6371,dLa=toRad(b[0]-a[0]),dLo=toRad(b[1]-a[1]);const x=Math.sin(dLa/2)**2+Math.cos(toRad(a[0]))*Math.cos(toRad(b[0]))*Math.sin(dLo/2)**2;return 2*R*Math.asin(Math.sqrt(x));}
const ROAD=1.22;
const RM={};
// Puntos críticos de tráfico de Caracas (peso = congestión adicional)
const TSTEP=0.2;
const HOTSPOTS=[[10.4965,-66.8835,0.28],[10.4920,-66.8675,0.22],[10.4785,-66.8015,0.36],[10.4890,-66.8630,0.18],[10.4760,-66.8930,0.32],[10.4605,-66.9065,0.22],[10.4800,-66.8600,0.18],[10.4555,-66.8590,0.24],[10.5135,-66.9465,0.22],[10.5015,-66.9145,0.26],[10.4975,-66.8485,0.16],[10.4870,-66.8160,0.2],[10.4450,-66.9000,0.18]];
ROUTES.forEach(r=>{
  r.pts=r.stops.map(k=>NODES[k].ll);
  const g=GEO&&(GEO.routes[r.id]||(GEO.metro&&GEO.metro.lines[r.id]));
  r.path=g?dec(g.path):r.pts.slice();
  r.D=[0];for(let i=1;i<r.path.length;i++)r.D.push(r.D[i-1]+hav(r.path[i-1],r.path[i])*(g?1:ROAD));
  const snaps=g?g.snap:r.pts;r.SI=[];let from=0;
  snaps.forEach((sp,k)=>{let bi=from,bd=Infinity;if(k===0)bi=0;else if(k===snaps.length-1)bi=r.path.length-1;else for(let i=from;i<r.path.length;i++){const d=hav(sp,r.path[i]);if(d<bd){bd=d;bi=i;}}r.SI.push(bi);from=bi;});
  r.S=r.SI.map(i=>r.D[i]);
  r.L=r.S[r.S.length-1];
  r.C=[];r.CI=[];const n=r.stops.length;
  for(let i=0;i<n;i++){r.C.push(r.S[i]);r.CI.push(i);}
  for(let i=n-2;i>=1;i--){r.C.push(2*r.L-r.S[i]);r.CI.push(i);}
  r.slopes=r.stops.map((_,i)=>[2.5,-3.1,4.6,-1.8,6.2,-4.4,1.2][(i+r.id.charCodeAt(1))%7]);
  // Paradas con nombre a lo largo del recorrido (nodos principales + intersecciones reales)
  const PD=(GEO&&GEO.paradas&&GEO.paradas[r.id])||r.stops.map((k,i)=>({n:r.stn?r.stn[i]:NODES[k].n,ll:(g&&g.snap&&g.snap[i])||NODES[k].ll,k}));
  r.P=[];let pi=0,lastS=0;
  PD.forEach(p=>{let s;const si=p.k?r.stops.indexOf(p.k):-1;if(si>-1){s=r.S[si];pi=r.SI[si];}else{const pr=projectOnPath(r,p.ll,pi);s=pr.s;pi=pr.i;}s=Math.max(s,lastS);lastS=s;r.P.push({n:p.n,ll:p.ll,k:si>-1?p.k:null,s});});
  if(!r.metro){r.vfree=r.speed*1.35;r.samp=[];for(let k=0;k*TSTEP<=r.L+1e-9;k++){const s=Math.min(k*TSTEP,r.L);const ll=posAt(r,s);let bias=0;HOTSPOTS.forEach(([a,b2,w])=>{const d=hav(ll,[a,b2]);bias+=w*Math.exp(-(d*d)/0.2);});r.samp.push({s,ll,bias,seed:(k*1.7+r.id.charCodeAt(1))%6.28});}}
  r.PC=[];r.PCI=[];const np=r.P.length;for(let j=0;j<np;j++){r.PC.push(r.P[j].s);r.PCI.push(j);}for(let j=np-2;j>=1;j--){r.PC.push(2*r.L-r.P[j].s);r.PCI.push(j);}
  RM[r.id]=r;
});
// Tipología de unidad: plazas sentadas y asientos preferenciales de ley (3ra edad y discapacidad)
const SEATING={R1:{seats:32,pref:4,doors:2},R2:{seats:32,pref:4,doors:2},R3:{seats:38,pref:6,doors:2},R4:{seats:34,pref:6,doors:3},R5:{seats:24,pref:4,doors:2}};
ROUTES.forEach(r=>Object.assign(r,SEATING[r.id]));
function projectOnPath(r,ll,from){let best={d:Infinity,s:r.D[from]||0,i:from||0};const kx=Math.cos(toRad(ll[0]))*111.32,ky=110.57;const px=ll[1]*kx,py=ll[0]*ky;
  for(let i=Math.max(0,from||0);i<r.path.length-1;i++){const a=r.path[i],b=r.path[i+1];const ax=a[1]*kx,ay=a[0]*ky,bx=b[1]*kx,by=b[0]*ky,dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy||1e-12;let t=((px-ax)*dx+(py-ay)*dy)/L2;t=Math.max(0,Math.min(1,t));const d=Math.hypot(px-ax-t*dx,py-ay-t*dy);if(d<best.d)best={d,i,s:r.D[i]+(r.D[i+1]-r.D[i])*t};}
  return best;}
const stName=(r,i)=>r.stn?r.stn[i]:NODES[r.stops[i]].n;
const busRoutes=()=>ROUTES.filter(r=>!r.metro);
const metroRoutes=()=>ROUTES.filter(r=>r.metro);
function nParBetween(r,a,b){const lo=Math.min(a,b),hi=Math.max(a,b);let n=0;r.P.forEach(p=>{if(p.s>lo+1e-6&&p.s<hi-1e-6)n++;});return n;}
const routesAt=k=>ROUTES.filter(r=>r.stops.includes(k));
function posAt(r,s){const D=r.D,P=r.path;s=Math.max(0,Math.min(r.L,s));let lo=0,hi=D.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(D[m]<=s)lo=m;else hi=m;}const f=(s-D[lo])/((D[hi]-D[lo])||1);const a=P[lo],b=P[hi];return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];}
const pathSlice=(r,i,j)=>{const a=r.SI[i],b=r.SI[j];return a<=b?r.path.slice(a,b+1):r.path.slice(b,a+1).reverse();};
const sOf=(b,r)=>b.c<=r.L?b.c:2*r.L-b.c;
const dirOf=(b,r)=>b.c<r.L?1:-1;
const segOf=(b,r)=>{const s=sOf(b,r);let i=0;while(i<r.S.length-2&&s>r.S[i+1])i++;return i;};
function occ(p,cap){const x=p/cap;if(x<0.6)return{k:'ok',label:'Asientos disponibles',msg:'Aforo bajo, viaja sentado',color:'Azul',pct:x};if(x<=0.88)return{k:'warn',label:'Solo espacio de pie',msg:'Pasillos disponibles',color:'Amarillo',pct:x};return{k:'bad',label:'Unidad saturada',msg:'Recomendación: esperar siguiente bus',color:'Rojo',pct:x};}

// ---- Flota simulada ----
const SIM=30; // 1 s real = 30 s del modelo
// ---- Reloj de simulación (avanza ×SIM) y horario oficial del Metro (PDF de horarios 10/2026) ----
const CLOCK={r0:Date.now(),m0:(()=>{const d=new Date();return d.getHours()*60+d.getMinutes()+d.getSeconds()/60;})()};
function modelNow(){return ((CLOCK.m0+(Date.now()-CLOCK.r0)/60000*SIM)%1440+1440)%1440;}
function setModelTime(m){CLOCK.r0=Date.now();CLOCK.m0=m;}
const fmtClock=m=>{m=((m%1440)+1440)%1440;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(Math.floor(m%60)).padStart(2,'0');};
const METRO_TT={open:330,close:1380,peaks:[[390,510],[1020,1170]],hw:{L1:[4,6],L2:[6,8],L2Z:[8,12],L3:[6,9],L4:[8,10],L5:[10,12]}};
const BUS_HOURS={R3:[307,1373]}; // Metrobús: 05:07–22:53 (Moovit)
const inPeak=m=>METRO_TT.peaks.some(([a,b])=>m>=a&&m<b);
const metroOpenNow=m=>m>=METRO_TT.open&&m<=METRO_TT.close;
const periodLabel=m=>!metroOpenNow(m)?'Metro cerrado':inPeak(m)?'Hora pico':'Hora valle';
function metroOff(r){if(r._off)return r._off;const dw=0.45,f=[0];for(let j=1;j<r.S.length;j++)f.push(f[j-1]+(r.S[j]-r.S[j-1])/r.speed*60+dw);const tot=f[f.length-1];return r._off={f,b:f.map(x=>tot-x),tot,dw};}
function metroDeps(r){if(r._deps)return r._deps;const o=[];let t=METRO_TT.open;while(t<=METRO_TT.close){o.push(t);t+=METRO_TT.hw[r.id][inPeak(t)?0:1];}return r._deps=o;}
function metroNext(r,i,dir,t0){if((dir>0&&i>=r.S.length-1)||(dir<0&&i<=0))return{dep:Infinity,bus:null};if(metroStationClosed(r,i)||metroSegBlocked(r,i,i+dir))return{dep:Infinity,bus:null};
  const slow=metroInc(r).some(x=>INC_TYPES[x.type].slow);const now=modelNow(),off=metroOff(r),o=dir>0?off.f[i]:off.b[i],target=now+(t0||0);const deps=metroDeps(r);
  for(let q=0;q<deps.length;q++){const d=deps[q];if(slow&&q%2)continue;const arr=d+o+(slow?3:0);if(arr>=target-1e-6)return{dep:arr-now,bus:{id:r.id+':'+dir+':'+d,train:true,depMin:d}};}return{dep:Infinity,bus:null};}
function posByEl(Sa,el,speed,dw){let t=0;for(let j=0;j<Sa.length-1;j++){const tr=(Sa[j+1]-Sa[j])/speed*60;if(el<t+tr)return Sa[j]+(Sa[j+1]-Sa[j])*Math.max(0,(el-t)/tr);t+=tr;if(el<t+dw)return Sa[j+1];t+=dw;}return Sa[Sa.length-1];}
const trainLoad=d=>inPeak(d)?Math.min(1.25,0.88+((d*37)%30)/100):0.38+((d*13)%32)/100;
function metroTrains(r){const now=modelNow(),off=metroOff(r),out0=[];const rev=r.S.map(x=>r.L-x).reverse();const susp=metroInc(r).filter(x=>INC_TYPES[x.type].suspend);const out={push:t=>{if(!susp.some(x=>t.s>r.S[x.i0]+0.05&&t.s<r.S[x.i1]-0.05))out0.push(t);}};
  metroDeps(r).forEach(d=>{const el=now-d;if(el<0||el>off.tot)return;
    out.push({id:r.id+':1:'+d,r,dir:1,s:posByEl(r.S,el,r.speed,off.dw),dep:d,load:trainLoad(d)});
    out.push({id:r.id+':-1:'+d,r,dir:-1,s:r.L-posByEl(rev,el,r.speed,off.dw),dep:d,load:trainLoad(d+2)});});
  return out0;}
function busInService(r,m){const h=BUS_HOURS[r.id];return !h||(m>=h[0]&&m<=h[1]);}
// ================= Tráfico, retrasos y eventualidades =================
const SIM_T0=Date.now();const simMin=()=>(Date.now()-SIM_T0)/60000*SIM;
const INC_TYPES={
  accidente:{label:'Accidente de tránsito',icon:'Car',color:'#DC2626',factor:0.22,dur:[25,60],src:'Detección por GPS (caída de velocidad) + reporte de chofer'},
  protesta:{label:'Protesta · vía cerrada',icon:'Megaphone',color:'#7C3AED',factor:0.15,closure:true,dur:[45,120],src:'Reporte de choferes'},
  lluvia:{label:'Lluvia fuerte · vías anegadas',icon:'CloudRain',color:'#2563EB',wide:true,dur:[40,100],src:'INAMEH + sensores de la flota'},
  alcabala:{label:'Alcabala / punto de control',icon:'ShieldAlert',color:'#0284C7',factor:0.45,dur:[20,45],src:'Reporte de choferes'},
  obras:{label:'Obras / hueco en la vía',icon:'Construction',color:'#CA8A04',factor:0.55,dur:[60,180],src:'Alcaldía'},
  falla:{label:'Falla mecánica de la unidad',icon:'Wrench',color:'#EA580C',bus:true,dur:[15,35],src:'Kit a bordo'},
  combustible:{label:'Unidad en cola por combustible',icon:'Fuel',color:'#B45309',bus:true,dur:[30,80],src:'Reporte del chofer'},
  metro_falla:{label:'Falla eléctrica en el Metro',icon:'ZapOff',color:'#991B1B',metro:true,suspend:true,dur:[20,60],src:'C.A. Metro de Caracas'},
  metro_retraso:{label:'Retrasos en el Metro',icon:'Clock',color:'#B45309',metro:true,slow:true,dur:[30,90],src:'C.A. Metro de Caracas'},
  incendio:{label:'Incendio',icon:'Flame',color:'#B91C1C',factor:0.15,closure:true,dur:[30,90],src:'Bomberos / reportes ciudadanos'},
  tranca:{label:'Tranca · tráfico detenido',icon:'AlertOctagon',color:'#EA580C',factor:0.3,dur:[20,50],src:'Reportes ciudadanos'},
  evento:{label:'Evento / festival',icon:'PartyPopper',color:'#DB2777',factor:0.35,closure:true,dur:[120,300],src:'Agenda de eventos (alcaldías)'}
};
const INC_W=[['accidente',22],['tranca',12],['alcabala',12],['obras',7],['protesta',6],['incendio',3],['lluvia',5],['falla',9],['combustible',6],['metro_retraso',11],['metro_falla',7]];
let INCIDENTS=[];
function activeIncidents(){const t=simMin();return INCIDENTS.filter(x=>!x.resolved&&x.end>t);}
function placeName(ll){let best='',bd=Infinity;busRoutes().forEach(r=>r.P.forEach(p=>{const d=hav(ll,p.ll);if(d<bd){bd=d;best=p.n;}}));return best;}
function addIncident(type,o={}){const T=INC_TYPES[type];const now=simMin();const inc={id:uid('INC-'),type,start:now,end:now+(o.dur||rnd(T.dur[0],T.dur[1])),radius:o.radius||(T.wide?3:T.closure?0.45:0.35),place:o.place||(o.ll?placeName(o.ll):''),...o};INCIDENTS=[inc,...INCIDENTS].slice(0,80);return inc;}
function resolveIncident(id){INCIDENTS=INCIDENTS.map(x=>x.id===id?{...x,resolved:true,end:simMin()}:x);}
function todCong(m){const g=(x,mu,sd)=>Math.exp(-((x-mu)**2)/(2*sd*sd));if(m<300||m>1350)return 0.04;return Math.min(1,0.1+0.62*g(m,465,75)+0.55*g(m,1095,85)+0.22*g(m,780,70));}
const congLabel=c=>c<0.35?'Fluido':c<0.6?'Moderado':c<0.8?'Lento':'Congestionado';
const congColor=c=>c<0.35?'#3B9EFF':c<0.6?'#CA8A04':c<0.8?'#EA580C':'#DC2626';
function facAt(r,s){if(!r.fac)return 0.74;return r.fac[Math.max(0,Math.min(r.samp.length-1,Math.round(s/TSTEP)))];}
function congAt(r,s){if(!r.cong)return 0.3;return r.cong[Math.max(0,Math.min(r.samp.length-1,Math.round(s/TSTEP)))];}
function updateTraffic(){const m=modelNow(),t=simMin(),tod=todCong(m),act=activeIncidents().filter(x=>x.confirmed!==false&&!INC_TYPES[x.type].bus&&!INC_TYPES[x.type].metro);
  busRoutes().forEach(r=>{const n=r.samp.length;if(!r.cong){r.cong=new Float32Array(n);r.cong0=new Float32Array(n);r.fac=new Float32Array(n);}
    for(let k=0;k<n;k++){const p=r.samp[k];let c=tod*(0.72+p.bias*1.5)+0.07*Math.sin(t/11+p.seed),f=1;r.cong0[k]=Math.max(0,Math.min(1,c));
      for(const inc of act){const T=INC_TYPES[inc.type];const d=hav(p.ll,inc.ll);if(d<inc.radius){if(T.wide)c+=0.32*(1-d/inc.radius);else{f=Math.min(f,T.factor+(1-T.factor)*(d/inc.radius)**2);c=Math.max(c,0.82);}}}
      c=Math.max(0,Math.min(1,c));r.cong[k]=c;r.fac[k]=Math.max(0.1,(1-0.68*c)*f);}
    const L2=2*r.L,K=Math.ceil(L2/TSTEP);const Tc=new Float32Array(K+1);
    for(let k=1;k<=K;k++){const cm=Math.min(L2,(k-0.5)*TSTEP);const s=cm<=r.L?cm:L2-cm;const len=Math.min(TSTEP,L2-(k-1)*TSTEP);Tc[k]=Tc[k-1]+len/(r.vfree*facAt(r,s))*60;}
    r.Tc=Tc;r.Tcyc=Tc[K];});}
function timeAlong(r,c){if(!r.Tc)updateTraffic();const Tc=r.Tc,K=Tc.length-1;const x=Math.max(0,Math.min(K,c/TSTEP));const k=Math.min(K-1,Math.floor(x));return Tc[k]+(Tc[k+1]-Tc[k])*(x-k);}
function rideMin(r,i,j,dir){if(r.metro)return Math.abs(r.S[j]-r.S[i])/r.speed*60;const L2=2*r.L;const a=dir>0?r.S[i]:L2-r.S[i],b=dir>0?r.S[j]:L2-r.S[j];return Math.max(0,timeAlong(r,b)-timeAlong(r,a));}
function busHalt(b){return activeIncidents().find(x=>x.busId===b.id&&INC_TYPES[x.type].bus)||null;}
function closureAt(ll){return activeIncidents().some(x=>x.confirmed!==false&&INC_TYPES[x.type].closure&&hav(ll,x.ll)<x.radius);}
function routeIncidents(r){return activeIncidents().filter(x=>{const T=INC_TYPES[x.type];if(T.metro||T.bus)return x.route===r.id;if(r.metro)return false;return r.samp.some(p=>hav(p.ll,x.ll)<x.radius);});}
function incImpact(inc,r){const T=INC_TYPES[inc.type];if(inc.confirmed===false)return 'por confirmar';
  if(T.metro)return T.suspend?`Sin servicio entre ${r.P[inc.i0].n} y ${r.P[inc.i1].n}`:`Trenes cada ${METRO_TT.hw[r.id][inPeak(modelNow())?0:1]*2} min`;
  if(T.bus)return 'Unidad detenida';
  if(!r.cong)return '';let extra=0;r.samp.forEach((p,k)=>{if(hav(p.ll,inc.ll)<inc.radius){const fNo=Math.max(0.1,1-0.68*r.cong0[k]);extra+=TSTEP/r.vfree*60*(1/r.fac[k]-1/fNo);}});
  return (T.closure?'Desvío · ':'')+'+'+Math.max(1,Math.round(extra))+' min';}
function metroInc(r){return activeIncidents().filter(x=>x.confirmed!==false&&x.route===r.id&&INC_TYPES[x.type].metro);}
function metroSegBlocked(r,a,b){const lo=Math.min(a,b),hi=Math.max(a,b);return metroInc(r).some(x=>INC_TYPES[x.type].suspend&&lo<x.i1&&hi>x.i0);}
function metroStationClosed(r,i){return metroInc(r).some(x=>INC_TYPES[x.type].suspend&&i>x.i0&&i<x.i1);}
// ---- Reportes ciudadanos (crowdsourcing): se confirman con 3 votos o con un chofer ----
function crowdTick(){const t=simMin();const done=[];INCIDENTS=INCIDENTS.map(x=>{if(x.crowd&&x.confirmed===false&&!x.resolved&&x.end>t&&Math.random()<0.22){const up=(x.up||1)+1;if(up>=3){const y={...x,up,confirmed:true,confirmedAt:t};done.push(y);return y;}return{...x,up};}return x;});return done;}
function voteIncident(id,good){let res=null;INCIDENTS=INCIDENTS.map(x=>{if(x.id!==id)return x;const y={...x};if(good){y.up=(y.up||0)+1;if(y.confirmed===false&&y.up>=3)y.confirmed=true;}else{y.down=(y.down||0)+1;if(y.down>=(y.confirmed===false?2:3)){y.resolved=true;y.end=simMin();}}res=y;return y;});return res;}
// Vías principales afectadas por un evento (para resaltarlas en el mapa)
const _incRoads={};
function segDistKm(p,a,b){const kx=111.32*Math.cos(toRad(p[0])),ky=110.57;const ax=(a[1]-p[1])*kx,ay=(a[0]-p[0])*ky,bx=(b[1]-p[1])*kx,by=(b[0]-p[0])*ky,dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy||1e-12;const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/L2));return Math.hypot(ax+t*dx,ay+t*dy);}
function incRoads(inc){if(_incRoads[inc.id])return _incRoads[inc.id];const out=[];const R=inc.radius;
  ['m','p','s'].forEach(kk=>(ROADS_GEO[kk]||[]).forEach(it=>{const P=it.pts;let run=[];const flush=()=>{if(run.length>1)out.push({pts:run,name:it.name||''});run=[];};
    for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1];if(Math.min(a[0],b[0])>inc.ll[0]+0.03||Math.max(a[0],b[0])<inc.ll[0]-0.03||Math.min(a[1],b[1])>inc.ll[1]+0.03||Math.max(a[1],b[1])<inc.ll[1]-0.03){flush();continue;}
      if(segDistKm(inc.ll,a,b)<R){if(!run.length)run.push(a);run.push(b);}else flush();}flush();}));
  return _incRoads[inc.id]=out;}
const incRoadNames=inc=>[...new Set(incRoads(inc).map(h=>h.name).filter(Boolean))];
// ---- Agenda de eventos programados del día (activación por el reloj de simulación) ----
const SCHED=[
  {sid:'s1',type:'evento',name:'Juego de béisbol · Estadio Monumental Simón Bolívar',node:'m_larinconada',from:1050,to:1350,radius:1.2},
  {sid:'s2',type:'evento',name:'Concierto y feria · Paseo Los Próceres',ll:[10.4718,-66.8935],from:960,to:1260,radius:0.6},
  {sid:'s3',type:'evento',name:'Feria artesanal · Plaza Francia (Altamira)',node:'altamira',from:540,to:840,radius:0.45},
  {sid:'s4',type:'evento',name:'Festival familiar · Parque del Este',node:'m_miranda',from:600,to:1080,radius:0.5},
  {sid:'s5',type:'evento',name:'Actividad cultural · Bulevar de Sabana Grande',node:'m_sabanagrande',from:480,to:780,radius:0.4},
  {sid:'s6',type:'obras',name:'Cierre parcial Autopista Gran Cacique Guaicaipuro (mantenimiento)',ll:[10.4895,-66.8430],from:1320,to:1740,radius:0.6}
];
const schedLL=e=>e.ll||(NODES[e.node]&&NODES[e.node].ll);
const schedActive=(e,m)=>e.to<=1440?(m>=e.from&&m<e.to):(m>=e.from||m<e.to-1440);
function syncSchedule(){const m=modelNow(),t=simMin();SCHED.forEach(e=>{const ex=INCIDENTS.find(x=>x.sid===e.sid&&!x.resolved&&x.end>t);const on=schedActive(e,m);
  if(on&&!ex){const rem=((e.to%1440)-m+1440)%1440||1;addIncident(e.type,{sid:e.sid,ll:schedLL(e),place:e.name,radius:e.radius,dur:rem,by:'Agenda de eventos (alcaldías)',scheduled:true,from:e.from,to:e.to});}
  else if(!on&&ex)resolveIncident(ex.id);});}
const upcomingSched=m=>SCHED.filter(e=>!schedActive(e,m)&&e.from>m).sort((a,b)=>a.from-b.from);
// ---- Pronóstico del clima del día (Open-Meteo si hay internet; si no, climatología de la temporada) ----
let WX={src:'sim',hours:null};
function seedRand(seed){let s=seed%2147483647;if(s<=0)s+=2147483646;return()=>(s=s*16807%2147483647)/2147483647;}
function simForecast(){const d=new Date();const rr=seedRand(d.getFullYear()*1000+d.getMonth()*40+d.getDate()+7);const tmin=17.5+rr()*2,tmax=26+rr()*3,peak=14.5+rr()*3,amp=0.35+rr()*0.45;const out=[];
  for(let h=0;h<24;h++){const t=tmin+(tmax-tmin)*Math.pow(Math.max(0,Math.sin(Math.PI*(h-6)/16)),1.2);const pp=Math.round(100*Math.min(0.95,0.06+amp*Math.exp(-((h-peak)**2)/6)));const code=pp>=70?(rr()<0.35?95:63):pp>=45?61:pp>=25?3:(rr()<0.5?1:2);out.push({h,t:Math.round(t),pp,code});}return out;}
WX.hours=simForecast();
function wxNow(){const h=Math.floor(modelNow()/60);return WX.hours[h]||WX.hours[0];}
const WX_INFO=c=>c>=95?['Tormenta','CloudLightning']:c>=61?['Lluvia','CloudRain']:c>=51?['Llovizna','CloudDrizzle']:c>=45?['Neblina','CloudFog']:c>=3?['Nublado','Cloud']:c>=2?['Parcialmente nublado','CloudSun']:['Despejado','Sun'];
function wxIcon(x){const ic=WX_INFO(x.code)[1];const night=x.h<6||x.h>=19;return night&&ic==='Sun'?'Moon':night&&ic==='CloudSun'?'CloudMoon':ic;}
async function loadRealForecast(){try{const r=await fetch('https://api.open-meteo.com/v1/forecast?latitude=10.49&longitude=-66.88&hourly=temperature_2m,precipitation_probability,weather_code&timezone=America%2FCaracas&forecast_days=1');if(!r.ok)return false;const j=await r.json();const H=j.hourly;if(!H||!H.time)return false;
  WX={src:'open-meteo',hours:H.time.map((tm,i)=>({h:i,t:Math.round(H.temperature_2m[i]),pp:H.precipitation_probability[i]==null?0:H.precipitation_probability[i],code:H.weather_code[i]})),updated:Date.now()};return true;}catch(e){return false;}}
// ---- Terminales principales (Fase II y III + catálogo de rutas) ----
const TERMINALS=[
  {id:'nuevocirco',name:'Terminal Urbano Nuevo Circo',node:'m_nuevocirco',muni:'lib',note:'Nodo central del oeste y del centro histórico. Conecta con la Línea 4 del Metro y el corredor BusCaracas. Salidas hacia La Guaira y hacia el sureste por la Autopista Prados del Este.',
   ext:[['661','Metrobús','Nuevo Circo – San Agustín','metrobus',12],['LG','Suburbana · Estado La Guaira','Caracas – Catia La Mar / Maiquetía / Macuto (Autopista Caracas–La Guaira)','suburbana',15],['SE*','Línea privada','Nuevo Circo – Baruta / El Hatillo / Hoyo de la Puerta','privada',18]]},
  {id:'silencio',name:'Terminal La Hoyada / El Silencio',node:'silencio',muni:'lib',note:'Terminal del centro. Más del 40 % de las unidades acortan su recorrido en terminales informales cercanos (Puente Llaguno, Av. Baralt, Parque Carabobo).',
   ext:[['641','Metrobús','El Silencio – Cuartel de la Montaña (4F)','metrobus',15],['CAR','A.C. Unión de Conductores de Caricuao','Caricuao – El Silencio – Zona Rental','privada',10],['LV','A.C. Conductores de La Vega','La Vega – El Silencio','privada',12],['SCP','Ruta Silencio – Chacaíto – Petare','Av. Baralt · Av. Universidad · Av. Fco. de Miranda','privada',8]]},
  {id:'propatria',name:'Terminal de Catia / Propatria',node:'propatria',muni:'lib',note:'Cabecera oeste de la Línea 1 del Metro y de la troncal Catia – Petare.',
   ext:[['501','Metrobús','Propatria – Casalta','metrobus',12],['CP','Ruta Catia – Petare','Av. Sucre · Av. Urdaneta · Av. Fco. de Miranda','privada',9]]},
  {id:'labandera',name:'Terminal La Bandera / Redoma de Coche',node:'m_labandera',muni:'lib',note:'Salidas suburbanas a los Valles del Tuy por la Autopista Valle–Coche y la ARC.',
   ext:[['VT','Suburbana · Valles del Tuy','La Bandera – Charallave / Cúa / Ocumare del Tuy','suburbana',20],['OS','A.C. Línea Oeste-Sur','El Valle – Coche – Centro (Intercomunal del Valle · Av. Roosevelt)','privada',10],['801','Metrobús','La Rinconada – Cacique Tiuna','metrobus',15]]},
  {id:'antimano',name:'Terminal de Antímano',node:'m_antimano',muni:'lib',note:'Terminal del suroeste, conectado con la Línea 2 del Metro.',
   ext:[['601','Metrobús','Antímano – Montalbán – La Paz','metrobus',15]]},
  {id:'pzvzla',name:'Zona de transferencia Plaza Venezuela',node:'pzvzla',muni:'lib',note:'El intercambiador multimodal más grande de la ciudad: Metro L1, L3, L4 y L5 y rutas hacia Baruta, El Valle, el centro y los Altos Mirandinos.',
   ext:[['314','Metrobús','Plaza Venezuela – Las Palmas','metrobus',12],['315','Metrobús','Plaza Venezuela – Colinas de Bello Monte','metrobus',12],['316','Metrobús','Plaza Venezuela – Simón Rodríguez – Sarría','metrobus',15],['AM','Suburbana · Altos Mirandinos','Plaza Venezuela / Zona Rental – Los Teques / San Antonio / Carrizal','suburbana',15]]},
  {id:'chacaito',name:'Terminal de Transferencia Chacaíto',node:'chacaito',muni:'cha',note:'Conexión entre la Línea 1 y las flotas que suben a Chacao, Baruta y El Hatillo.',
   ext:[['221','Metrobús','Chacaíto – Las Mercedes','metrobus',10],['222','Metrobús','Chacaíto – Terrazas del Club Hípico – Baruta','metrobus',15]]},
  {id:'petare',name:'Redoma y Terminal de Petare',node:'petare',muni:'suc',note:'El nodo de menor velocidad comercial y mayor volumen de pasajeros del país. Cerca del 60 % opera en paradas no demarcadas (puente Baloa, Calle La Paz, bajo el viaducto del Metro).',
   ext:[['011','Metrobús','Petare – Guarenas','metrobus',15],['013','Metrobús','Petare – Guatire','metrobus',15],['014','Metrobús','Petare – Terminal de Oriente','metrobus',12],['021','Metrobús','Palo Verde – Lomas del Ávila','metrobus',15],['PSL','A.C. Conductores de Petare – Santa Lucía','Petare – Santa Lucía (Valles del Tuy)','suburbana',20],['UPV','A.C. Unión Palo Verde – Petare – La Urbina','Palo Verde – Petare – La Urbina','privada',10]]},
  {id:'california',name:'Terminal La California',node:'california',muni:'suc',note:'Cabecera de rutas Metrobús del este y salidas a Guarenas – Guatire.',
   ext:[['001','Metrobús','La California – Macaracuay','metrobus',12],['002','Metrobús','La California – El Llanito','metrobus',12],['003','Metrobús','La California – El Marqués – La Urbina','metrobus',12],['0205','SITSSA','La California – Terminal de Guatire','suburbana',20]]},
  {id:'hatillo',name:'Terminal del Casco Central de El Hatillo',node:'hatillo',muni:'hat',note:'Depende de un único corredor vial (Carretera La Trinidad – El Hatillo); en horas valle se incumple hasta el 50 % de las frecuencias.',
   ext:[['202','Metrobús','Altamira – El Hatillo','metrobus',15,[307,1373]],['LU','A.C. Línea La Unión – El Hatillo','La Unión · Oripoto · Corralito','privada',20],['TG','Cooperativa de Transporte Turgua','Turgua (rústicos, zonas rurales)','privada',30]]}
];
function extDeps(line,m,n=3){const hw=line[4],hrs=line[5]||[300,1260];let hsh=0;for(const ch of line[0])hsh=(hsh*31+ch.charCodeAt(0))%997;const off=hsh%hw;const d0=hrs[0]+off;let d=m<=d0?d0:d0+Math.ceil((m-d0)/hw)*hw;const out=[];while(out.length<n&&d<=hrs[1]){out.push(d);d+=hw;}return out;}
function randomIncident(buses,kitId){const act=activeIncidents();if(act.length>=4)return null;const m=modelNow();let p=0.016*(inPeak(m)?1.6:1);if(m<300||m>1380)p*=0.3;if(Math.random()>p)return null;
  const wx=wxNow();const W=INC_W.map(([k,w])=>[k,k==='lluvia'?w*(wx.pp>=60?6:wx.pp>=40?2:0.3):w]);
  let x=Math.random()*W.reduce((s,w)=>s+w[1],0),type='accidente';for(const [k,w] of W){if((x-=w)<0){type=k;break;}}
  const T=INC_TYPES[type];
  if(T.metro){if(!metroOpenNow(m))return null;const ms=metroRoutes().filter(r=>r.P.length>3&&!act.some(a=>a.route===r.id));if(!ms.length)return null;const r=ms[rint(0,ms.length-1)];const i0=rint(0,r.P.length-3),i1=Math.min(r.P.length-1,i0+rint(2,3));return addIncident(type,{route:r.id,i0,i1,ll:posAt(r,(r.S[i0]+r.S[i1])/2),place:`${r.P[i0].n} – ${r.P[i1].n}`,by:T.src});}
  if(T.bus){const cand=buses.filter(b=>!b.off&&b.id!==kitId&&!busHalt(b));if(!cand.length)return null;const b=cand[rint(0,cand.length-1)];const r=RM[b.r];return addIncident(type,{busId:b.id,route:r.id,ll:posAt(r,sOf(b,r)),unit:b.unit,by:T.src});}
  if(T.wide&&act.some(a=>INC_TYPES[a.type].wide))return null;
  const rs=busRoutes();const r=rs[rint(0,rs.length-1)];const pt=r.samp[rint(2,r.samp.length-3)];return addIncident(type,{ll:pt.ll,by:T.src});}
const BUS_SEED=[];
const KIT_DEFAULT='U-01';
function initBuses(){
  // Sin buses simulados: solo se muestran unidades reales conectadas vía GPS en vivo (/api/gps/live).
  return [];
}
const PROFILE_MIX=[['general',0.66],['estudiante',0.18],['mayor',0.11],['disc',0.05]];
function pickProfile(){let x=Math.random();for(const [p,w] of PROFILE_MIX){if((x-=w)<0)return p;}return 'general';}
const SOCIAL=['estudiante','mayor','disc'];
const PRIO=['mayor','disc'];
function emptyComp(){return{general:0,estudiante:0,mayor:0,disc:0,noval:0};}
function removeOne(b){const c={...b.comp};const tot=Object.values(c).reduce((a,x)=>a+x,0);if(!tot)return;let x=Math.random()*tot;for(const k of Object.keys(c)){if((x-=c[k])<0){c[k]--;break;}}b.comp=c;}
function seating(b,r){const pax=b.pax,c=b.comp||emptyComp();const prioN=(c.mayor||0)+(c.disc||0);const prefPrio=Math.min(r.pref,prioN);const others=Math.max(0,pax-prioN);
  const prefOthers=Math.min(r.pref-prefPrio,Math.max(0,others-(r.seats-r.pref)));const prefOcc=prefPrio+prefOthers;
  return{seated:Math.min(pax,r.seats),standing:Math.max(0,pax-r.seats),prefPrio,prefOthers,prefOcc,prefFree:r.pref-prefOcc};}
// Recomendación para usuarios prioritarios: ¿la unidad que llega tiene asiento preferencial?
function prefAdvice(buses,routeId,stopKey,curId){const r=RM[routeId];const i=r.stops.indexOf(stopKey);if(i<0)return null;
  const list=buses.filter(b=>b.r===routeId).map(b=>({b,t:etaAny(b,r,i),s:seating(b,r),o:occ(b.pax,r.cap)})).sort((a,b)=>a.t-b.t);
  const cur=list.find(x=>x.b.id===curId)||list[0];if(!cur)return null;
  const need=cur.s.prefFree===0||cur.o.k!=='ok';
  const next=list.find(x=>x.b.id!==cur.b.id&&x.t>cur.t&&x.s.prefFree>0&&x.o.k!=='bad')||null;
  return{cur,need,next,r};}
function prefWarnText(adv){if(!adv||!adv.need)return '';
  const why=adv.cur.s.prefFree===0?'Esta unidad no tiene asientos preferenciales disponibles':'Esta unidad va con solo espacio de pie';
  if(!adv.next)return `${why} y las próximas unidades tampoco tienen asiento preferencial libre. Usa “Solicitar parada prioritaria” para que el chofer te espere.`;
  const n=adv.next.s.prefFree;return `${why}. Por tu seguridad, te recomendamos abordar la siguiente unidad (Unidad ${adv.next.b.unit}, viene a ${Math.max(1,Math.round(adv.next.t))} min con ${n} asiento${n>1?'s':''} preferencial${n>1?'es':''} libre${n>1?'s':''}).`;}
// ---- Cámaras 3D cenitales (ToF / estereoscópicas) sobre cada puerta ----
let CAMQ=[];
const CAM_H={adulto:[1.48,1.93],nino:[0.86,1.07],coche:[0.84,1.0],maleta:[0.55,0.76],mascota:[0.34,0.55]};
const CAM_KIND={adulto:'Adulto',nino:'Niño',coche:'Coche de bebé',maleta:'Maleta / bulto',mascota:'Mascota',est:'Salida estimada'};
function camEv(door,dir,kind,o={}){const H=CAM_H[kind];return{id:uid('C'),ts:Date.now()+(o.delay||0),door,dir,kind,h:rnd(H[0],H[1]),conf:kind==='adulto'?rnd(96.4,99.6):rnd(97.5,99.8),counted:kind==='adulto',dx:o.dx!=null?o.dx:rnd(-16,16),group:o.group||null,sinval:!!o.sinval,profile:o.profile||null};}
const doorIn=r=>0; // solo la puerta delantera tiene validador NFC/QR y cámara 3D: todos suben por ahí
const doorOut=r=>{const n=r.doors||2;return Math.random()<0.75?n-1:rint(0,Math.max(0,n-2));};
function crowdTx(b,r,p){p=p||pickProfile();return{id:uid('TX-'),ts:Date.now(),method:Math.random()<0.78?'QR':'NFC',profile:p,fare:FARES[r.mode][p],unit:b.unit,route:r.id,token:Math.random().toString(16).slice(2,10).toUpperCase(),who:'Pasajero anónimo',synced:false};}
function boardN(b,r,n,events,isKit){const lim=Math.round(r.cap*1.06);const gid=n>=3?uid('G'):null;b.din=(b.din||[0,0]).slice();
  for(let i=0;i<n&&b.pax<lim;i++){const p=pickProfile();b.pax++;b.load+=rnd(66,74);b.comp={...b.comp,[p]:(b.comp[p]||0)+1};
    const inGroup=gid&&i<3;const d=inGroup?0:doorIn(r);b.din[d]=(b.din[d]||0)+1;
    if(isKit){events.push(crowdTx(b,r,p));CAMQ.push(camEv(d,'IN','adulto',inGroup?{group:gid,dx:(i-1)*46,delay:0}:{delay:(i-(gid?2:0))*650,profile:p}));}}}
function alightN(b,n,isKit){n=Math.min(n,b.pax);if(n<=0)return;const r=RM[b.r];b.dout=(b.dout||[0,0]).slice();let rear=0;for(let i=0;i<n;i++){const d=doorOut(r);b.dout[d]=(b.dout[d]||0)+1;if(d===0){if(isKit)CAMQ.push(camEv(0,'OUT','adulto',{delay:i*550}));}else rear++;}
  if(rear){b.unc=Math.min(4,(b.unc||0)+rear*0.15);if(isKit)CAMQ.push({...camEv(1,'OUT','adulto'),kind:'est',counted:false,est:true,n:rear});}
  const avg=b.load/b.pax;for(let i=0;i<n;i++)removeOne(b);b.pax-=n;b.load=b.pax?b.load-avg*n:0;}
function stepBuses(buses,peak,kitId,reqs){
  const events=[];CAMQ=[];const served=[];const now=modelNow();
  const next=buses.map(b0=>{
    const b={...b0};const r=RM[b.r];const isKit=b.id===kitId;
    if(!isKit&&!busInService(r,now)){if(!b.off){b.off=true;b.c=0;alightN(b,b.pax,false);b.dwell=0;}return b;}
    if(b.off)b.off=false;
    const halt=busHalt(b);if(halt){b.halted=halt.type;b.delay=Math.min(90,(b.delay||0)+0.5);b.v=0;return b;}b.halted=null;
    if(b.surge>0){const n=Math.min(2,b.surge);b.surge-=n;boardN(b,r,n,events,isKit);}
    if(b.drain>0){const n=Math.min(3,b.drain);b.drain-=n;alightN(b,n,isKit);}
    if(b.dwell>0){b.dwell--;b.brake=b.dwell>0?0.02:0.14;return b;}
    const v=r.vfree*facAt(r,sOf(b,r));b.v=v;b.delay=Math.max(-3,Math.min(90,(b.delay||0)+0.5*(1-v/r.speed)));
    const prev=b.c,L2=2*r.L,c=prev+v/3600*SIM;
    let hit=null,hitX=Infinity,hitJ=0;
    r.PC.forEach((cp,ix)=>{const x=cp<=prev?cp+L2:cp;if(x>prev&&x<=c&&x<hitX){hit=cp;hitX=x;hitJ=r.PCI[ix];}});
    if(hit!==null){
      const P=r.P[hitJ];const term=hitJ===0||hitJ===r.P.length-1;const req=!!(reqs&&reqs[b.id]===hitJ);b.lastP=hitJ;
      const closed=!term&&closureAt(P.ll);
      if(!closed&&(term||P.k||req||Math.random()<0.6)){
        b.c=hit;b.dwell=(P.k||term)?2:1;b.brake=0.17;
        if(req)served.push({busId:b.id,j:hitJ});
        alightN(b,Math.round(b.pax*(term?rnd(0.55,0.8):P.k?rnd(0.05,0.18):rnd(0.02,0.09)))+(req?1:0),isKit);
        if(term){b.unc=0;b.delay=Math.max(0,(b.delay||0)-6);}
        if(isKit&&Math.random()<0.18)CAMQ.push(camEv(0,'IN',['nino','coche','maleta','mascota'][rint(0,3)],{delay:300}));
        let board=peak?rint(1,4):rint(0,2);if(P.k)board+=peak?2:1;if(term)board+=peak?4:2;
        boardN(b,r,board,events,isKit);
        return b;
      }
    }
    b.c=c>=L2?c-L2:c;b.brake=rnd(0.01,0.05);
    return b;
  });
  const cam=CAMQ;CAMQ=[];return {next,events,cam,served};
}
// Posición del bus respecto a sus paradas (para el viaje en vivo y el tablero del chofer)
function busProgress(b,r){const s=sOf(b,r),dir=dirOf(b,r),P=r.P;let next=-1;
  if(dir>0){for(let j=0;j<P.length;j++){if(P[j].s>s+0.004){next=j;break;}}}else{for(let j=P.length-1;j>=0;j--){if(P[j].s<s-0.004){next=j;break;}}}
  const prev=next<0?null:(next-dir>=0&&next-dir<P.length?next-dir:null);
  return{s,dir,next,prev,distNext:next>=0?Math.abs(P[next].s-s):0,at:b.dwell>0&&b.lastP!=null?b.lastP:null};}
function upcoming(b,r,max=12){const pr=busProgress(b,r);const out=[];if(pr.next<0)return out;let t=b.dwell>0?0.4:0,s=pr.s;
  for(let j=pr.next;j>=0&&j<r.P.length&&out.length<max;j+=pr.dir){t+=Math.abs(r.P[j].s-s)/r.speed*60;s=r.P[j].s;out.push({j,p:r.P[j],t});t+=0.4;}return out;}
function cycPos(r,i,dir){return dir>0?r.S[i]:(i===0?0:2*r.L-r.S[i]);}
function timeTo(b,r,i,dir){const L2=2*r.L;const cp=cycPos(r,i,dir);let d=timeAlong(r,cp===0&&dir<0?L2:cp)-timeAlong(r,b.c);if(d<0)d+=r.Tcyc;const h=busHalt(b);return d+(b.dwell>0?0.6:0)+(h?Math.max(0,h.end-simMin()):0);}
function etaAny(b,r,i){const n=r.stops.length;let t=Infinity;if(i<n-1)t=Math.min(t,timeTo(b,r,i,1));if(i>0)t=Math.min(t,timeTo(b,r,i,-1));return t;}
function nextBusAt(buses,routeId,stopKey){const r=RM[routeId];const i=r.stops.indexOf(stopKey);if(i<0)return null;let best=null;buses.filter(b=>b.r===routeId&&!b.off).forEach(b=>{const t=etaAny(b,r,i);if(!best||t<best.t)best={b,t};});return best;}
function nextDeparture(r,i,dir,t0,buses){if(r.metro)return metroNext(r,i,dir,t0);if(!busInService(r,modelNow()+t0))return{dep:Infinity,bus:null};const T=r.Tcyc||2*r.L/r.speed*60;let best=Infinity,bus=null;(buses||[]).filter(b=>b.r===r.id&&!b.off).forEach(b=>{let f=timeTo(b,r,i,dir);if(f<t0)f+=Math.ceil((t0-f)/T)*T;if(f<best){best=f;bus=b;}});if(!bus){const hw=r.hw||12;return{dep:t0+hw/2,bus:{id:'sched-'+r.id,unit:null,scheduled:true}};}return{dep:best,bus};}

// ---- RAPTOR simplificado (rondas = número de buses abordados) ----
const WALK_MAX=0.95;
const walkMin=km=>km*1.25/4.8*60;
const feederMin=km=>km*1.3/14*60+4;
function raptor(o,d,buses){
  if(!o||!d||o===d)return[];
  const served=k=>routesAt(k).length>0;
  const tau0={},par0={};
  const nearest=(from)=>NODE_KEYS.filter(served).map(k=>({k,km:hav(NODES[from].ll,NODES[k].ll)})).sort((a,b)=>a.km-b.km);
  const near0=nearest(o);
  near0.forEach(({k,km})=>{if(k===o){tau0[k]=0;par0[k]=null;}else if(km<=WALK_MAX){tau0[k]=walkMin(km);par0[k]={type:'walk',from:o,to:k,min:walkMin(km),km};}});
  if(!Object.keys(tau0).length){const {k,km}=near0[0];tau0[k]=feederMin(km);par0[k]={type:'feeder',from:o,to:k,min:feederMin(km),km};}
  const rounds=[{tau:tau0,par:par0}];const best={...tau0};
  for(let K=1;K<=3;K++){
    const prev=rounds[K-1].tau,tau={},par={};
    ROUTES.forEach(r=>{r.stops.forEach((p,i)=>{
      if(prev[p]==null)return;
      [1,-1].forEach(dir=>{
        if((dir>0&&i===r.stops.length-1)||(dir<0&&i===0))return;
        const t0=prev[p]+(K>1?2:0.5);
        const {dep,bus}=nextDeparture(r,i,dir,t0,buses);if(!bus)return;
        for(let j=i+dir;j>=0&&j<r.stops.length;j+=dir){
          if(r.metro&&metroSegBlocked(r,j-dir,j))break;
          if(!r.metro&&closureAt(r.pts[j]))continue;
          const q=r.stops[j];const ride=rideMin(r,i,j,dir)+nParBetween(r,r.S[i],r.S[j])*0.42;const arr=dep+ride;
          if(arr<(best[q]??Infinity)&&arr<(tau[q]??Infinity)){tau[q]=arr;par[q]={type:'ride',route:r.id,from:p,to:q,i,j,dir,wait:dep-prev[p],ride,dep,bus:bus.id,busEta:dep};}
        }
      });
    });});
    Object.keys(tau).forEach(q=>{best[q]=Math.min(best[q]??Infinity,tau[q]);});
    rounds.push({tau,par});
  }
  const egress=(q)=>{if(q===d)return{min:0,leg:null};const km=hav(NODES[q].ll,NODES[d].ll);if(km<=WALK_MAX)return{min:walkMin(km),leg:{type:'walk',from:q,to:d,min:walkMin(km),km}};return null;};
  let egressFallback=null;
  if(!NODE_KEYS.some(k=>served(k)&&(k===d||hav(NODES[k].ll,NODES[d].ll)<=WALK_MAX))){const nn=nearest(d)[0];egressFallback=nn.k;}
  const out=[];
  for(let K=1;K<=3;K++){
    let bestJ=null;
    Object.entries(rounds[K].tau).forEach(([q,t])=>{
      let e=egress(q);
      if(!e&&egressFallback===q){const km=hav(NODES[q].ll,NODES[d].ll);e={min:feederMin(km),leg:{type:'feeder',from:q,to:d,min:feederMin(km),km}};}
      if(!e)return;const tot=t+e.min;if(!bestJ||tot<bestJ.total)bestJ={q,total:tot,eg:e.leg};
    });
    if(!bestJ)continue;
    const legs=[];if(bestJ.eg)legs.unshift(bestJ.eg);
    let q=bestJ.q,k=K;
    while(k>=0){const p=rounds[k].par[q];if(!p)break;legs.unshift({...p});q=p.from;k--; if(p.type!=='ride')break;}
    const rides=legs.filter(l=>l.type==='ride');
    if(!rides.length)continue;
    out.push({legs,total:bestJ.total,transfers:rides.length-1,rides});
  }
  // Pareto: más transbordos sólo si ahorran ≥ 4 min
  const pareto=[];out.sort((a,b)=>a.transfers-b.transfers).forEach(j=>{if(!pareto.length||j.total<Math.min(...pareto.map(x=>x.total))-4)pareto.push(j);});
  const seen=new Set();
  return pareto.filter(j=>{const key=j.rides.map(r=>r.route+r.from+r.to).join('|');if(seen.has(key))return false;seen.add(key);return true;}).sort((a,b)=>a.total-b.total);
}
const fareOf=(j,profile)=>j.rides.reduce((s,l)=>s+FARES[RM[l.route].mode][profile],0);

// ---- Voz: detección de lugares ----
const DIACR=new RegExp('[\u0300-\u036f]','g');
const norm=s=>(s||'').toLowerCase().normalize('NFD').replace(DIACR,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
function findPlaces(text){
  const t=' '+norm(text)+' ';const hits=[];
  NODE_KEYS.forEach(k=>NODES[k].al.forEach(a=>{const re=new RegExp('(^|\\s)'+a.replace(/ /g,'\\s')+'(?=\\s|$)','g');let m;while((m=re.exec(t))){const st=m.index+m[1].length;hits.push({k,start:st,end:st+a.length,len:a.length});}}));
  hits.sort((a,b)=>b.len-a.len);const chosen=[];
  hits.forEach(h=>{if(!chosen.some(c=>!(h.end<=c.start||h.start>=c.end)))chosen.push(h);});
  chosen.sort((a,b)=>a.start-b.start);
  const res=[];chosen.forEach(c=>{if(!res.some(x=>x.k===c.k))res.push(c);});
  return {places:res,t};
}
function parseTrip(text,here){
  const {places,t}=findPlaces(text);
  if(!places.length)return null;
  if(places.length===1)return{o:here,d:places[0].k};
  let [a,b]=places;const di=t.indexOf(' desde ');
  if(di>-1&&di>a.start&&di<b.start)return{o:b.k,d:a.k};
  return{o:a.k,d:b.k};
}

// ---- Token QR offline firmado (MUNC2 HMAC-SHA256 con fallback MC1) ----
function fnv(s){let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193);}return (h>>>0).toString(16).toUpperCase().padStart(8,'0');}
const EDGE_KEY='MC-EDGE-2026-K1';
function makeToken(user,ctr){
  const exp=Date.now()+30000;
  const id='TK'+uid();
  const qrApi=typeof window!=='undefined'&&window.MoviLegacy&&window.MoviLegacy.qr;
  if(qrApi&&typeof qrApi.makeToken==='function'){
    const nameParts=String((user&&user.name)||'').trim().split(/\s+/).filter(Boolean);
    const nombres=(user&&user.nombres)||nameParts[0]||'Pasajero';
    const apellidos=(user&&user.apellidos)||nameParts.slice(1).join(' ')||'';
    const cedula=String((user&&user.cedula)||'').replace(/\D/g,'')||String((user&&user.wallet)||'').replace(/\D/g,'')||'20111222';
    const rol=(user&&(user.profile||user.rol))||'pasajero';
    const data=qrApi.makeToken({cedula,nombres,apellidos,rol});
    const parts=data.split('.');
    const credentialId=typeof qrApi.credentialId==='function'?qrApi.credentialId({cedula}):('UNC-'+uid());
    return{id,credentialId,format:'MUNC2',ctr,exp,created:Date.now(),payload:parts[1]||'',sig:parts[2]||'',data,status:'active'};
  }
  const payload=['MC1',user.wallet,ctr,exp,user.profile,id].join('|');
  const sig=fnv(payload+EDGE_KEY);
  return{id,credentialId:null,format:'MC1',ctr,exp,created:Date.now(),payload,sig,data:'MOVI:'+btoa(payload)+'.'+sig,status:'active'};
}
function verifyToken(tk){
  if(!tk)return false;
  if(tk.format==='MUNC2'||(typeof tk.data==='string'&&tk.data.startsWith('MUNC2.'))){
    const qrApi=typeof window!=='undefined'&&window.MoviLegacy&&window.MoviLegacy.qr;
    if(qrApi&&typeof qrApi.readToken==='function')return !!qrApi.readToken(tk.data).ok;
  }
  return fnv(tk.payload+EDGE_KEY)===tk.sig;
}

// ---- Sonido y voz ----
let AC=null;
function beep(ok){try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();const t=AC.currentTime;(ok?[[880,0],[1320,0.13]]:[[240,0],[170,0.2]]).forEach(([f,dl])=>{const o=AC.createOscillator(),g=AC.createGain();o.type=ok?'sine':'square';o.frequency.value=f;g.gain.setValueAtTime(0.0001,t+dl);g.gain.exponentialRampToValueAtTime(ok?0.2:0.08,t+dl+0.01);g.gain.exponentialRampToValueAtTime(0.0001,t+dl+0.17);o.connect(g).connect(AC.destination);o.start(t+dl);o.stop(t+dl+0.2);});}catch(e){}}
function speak(text){try{const s=window.speechSynthesis;if(!s)return false;s.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='es-VE';const v=s.getVoices().find(v=>/^es[-_](VE|US|MX|419|CO)/i.test(v.lang))||s.getVoices().find(v=>/^es/i.test(v.lang));if(v)u.voice=v;u.rate=1.02;s.speak(u);return true;}catch(e){return false;}}
const busName=(b)=>{const r=RM[b.r];return `Unidad ${b.unit} · ${r.vehicle}`;};
function fullSpeech(j,buses,dest,profile){const l=j.rides[0];const w=PRIO.includes(profile)?prefWarnText(prefAdvice(buses,l.route,l.from,l.bus)):'';return (w?'Atención prioritaria. '+w+' ':'')+planSpeech(j,buses,dest,profile);}
function alertChime(){try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();const t=AC.currentTime;[[660,0],[880,0.17],[1175,0.34]].forEach(([f,dl])=>{const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(0.0001,t+dl);g.gain.exponentialRampToValueAtTime(0.25,t+dl+0.01);g.gain.exponentialRampToValueAtTime(0.0001,t+dl+0.16);o.connect(g).connect(AC.destination);o.start(t+dl);o.stop(t+dl+0.18);});}catch(e){}}
const minTxt=v=>{const n=Math.max(1,Math.round(v));return n+(n===1?' minuto':' minutos');};
function planSpeech(j,buses,dest,profile){
  const parts=[];
  j.legs.forEach((l,ix)=>{
    if(l.type==='walk'&&ix===0)parts.push(`Camina ${Math.max(1,Math.round(l.min))} minutos hasta ${NODES[l.to].n}.`);
    if(l.type==='feeder'&&ix===0)parts.push(`Toma un alimentador hasta ${NODES[l.to].n}.`);
    if(l.type==='ride'){
      const r=RM[l.route];const b=buses.find(x=>x.id===l.bus);const o=b?occ(b.pax,r.cap):null;
      const ln=r.name.split(' · ')[0],tgt=l.dir>0?r.P[r.P.length-1].n:r.P[0].n;
      if(ix===0||(j.legs[0].type!=='ride'&&ix===1))parts.push(r.metro?`Toma el Metro, ${ln}, en la estación ${stName(r,l.i)} con dirección ${tgt}. El próximo tren pasa en ${minTxt(l.wait)}.`:`Aborda la ${b?('unidad '+b.unit):'próxima unidad'} de la línea ${r.name} en ${NODES[l.from].n}. Llega en ${minTxt(l.wait)}${o?`, semáforo ${o.color.toLowerCase()}: ${o.label.toLowerCase()}`:''}.`);
      else parts.push(r.metro?`En ${NODES[l.from].n} transborda al Metro, ${ln}, dirección ${tgt}, hasta ${stName(r,l.j)}.`:`En ${NODES[l.from].n} transborda a la ${r.name} hasta ${NODES[l.to].n}.`);
    }
  });
  const seenI=new Set();j.rides.forEach(l=>{const r=RM[l.route];routeIncidents(r).forEach(inc=>{if(seenI.has(inc.id))return;seenI.add(inc.id);const T=INC_TYPES[inc.type];parts.push(`Atención: ${T.label.toLowerCase()} ${T.metro?'en la '+r.name.split(' · ')[0]:'cerca de '+inc.place}. ${incImpact(inc,r).replace(/\+(\d+) min/,'Retraso estimado de $1 minutos')}.`);});});
  const lastL=j.legs[j.legs.length-1];if(lastL.type==='walk')parts.push(`Bájate en ${NODES[lastL.from].n} y camina ${Math.max(1,Math.round(lastL.min))} minutos.`);if(lastL.type==='feeder')parts.push(`Desde ${NODES[lastL.from].n} toma un alimentador.`);
  parts.push(`Llegas a ${NODES[dest].n} en unos ${Math.round(j.total)} minutos. Pasaje total ${nf2.format(fareOf(j,profile))} bolívares.`);
  return parts.join(' ');
}

// ---- Cuentas demo ----
const DEMO_PAX=[
  {id:'p1',name:'María González',cedula:'V-18.456.789',sexo:'F',edad:34,profile:'general',verif:'ok',doc:null,balance:2450,wallet:'W-18456789',nfc:{linked:false,uid:null},history:[],locked:false,phone:'0414-555 2190'},
  {id:'p2',name:'Andrés Pérez',cedula:'V-29.874.112',sexo:'M',edad:20,profile:'estudiante',verif:'ok',doc:'Carnet UCV 2026-1.pdf',balance:980,wallet:'W-29874112',nfc:{linked:false,uid:null},history:[],locked:false,phone:'0424-555 8812'},
  {id:'p3',name:'Carmen Rodríguez',cedula:'V-6.123.456',sexo:'F',edad:58,profile:'mayor',verif:'ok',doc:'Cédula V-6.123.456',balance:300,wallet:'W-6123456',nfc:{linked:true,uid:'04:A3:9F:2C:71:5B'},history:[],locked:false,phone:'0212-555 0147'},
  {id:'p4',name:'José Herrera',cedula:'V-14.555.210',sexo:'M',edad:41,profile:'disc',verif:'ok',doc:'Carnet CONAPDIS 0098812.jpg',balance:150,wallet:'W-14555210',nfc:{linked:false,uid:null},history:[],locked:false,phone:'0416-555 7730'}
];
const DEMO_DRIVER={name:'Luis Martínez',cedula:'V-15.330.918',turno:'Turno A · 05:00–13:00'};
DEMO_PAX.forEach(p=>{p.history=[{ts:Date.now()-86400000*1.2,amount:1000,desc:'Recarga Pago Móvil · Banesco',kind:'in'},{ts:Date.now()-86400000*0.6,amount:-FARES.sup[p.profile],desc:'Pasaje T1 · Unidad 12',kind:'out'}];});

// ============ RutApp · interfaz ============
const AppCtx=createContext(null);
const useApp=()=>useContext(AppCtx);

function Logo({size=36}){return(
  <span style={{width:size,height:size,borderRadius:Math.round(size*0.28),background:'#0F172A',display:'inline-flex',alignItems:'center',justifyContent:'center',padding:Math.max(4,Math.round(size*0.14)),flex:'none',boxShadow:'0 2px 8px rgba(15,23,42,.18)'}}>
    <img src="/brand/RutApp-Icon.png" alt="RoutApp" style={{width:'100%',height:'100%',display:'block',objectFit:'contain'}}/>
  </span>
);}

function Mountains({className=''}){
  const bld=[[150,18,30],[170,12,40],[184,16,26],[202,10,46],[214,18,34],[234,12,52],[248,16,38],[266,14,28],[282,10,44],[294,16,32]];
  return(<svg viewBox="0 0 400 120" preserveAspectRatio="none" className={className} aria-hidden="true">
    <path d="M0 70 L35 48 L62 56 L104 22 L140 44 L178 18 L210 38 L248 12 L288 40 L326 26 L366 48 L400 36 L400 120 L0 120Z" fill="var(--mtn3)" opacity=".8"/>
    <ellipse cx="120" cy="34" rx="40" ry="7" fill="var(--cloud)" opacity=".35"/><ellipse cx="300" cy="30" rx="46" ry="6" fill="var(--cloud)" opacity=".3"/>
    <path d="M0 88 L48 62 L92 76 L140 52 L192 74 L240 54 L292 76 L340 60 L400 80 L400 120 L0 120Z" fill="var(--mtn1)"/>
    <g fill="var(--city)" opacity=".9">{bld.map(([x,w,h],i)=><rect key={i} x={x} y={104-h} width={w} height={h} rx="1.5"/>)}</g>
    <path d="M0 108 C80 98 160 114 240 104 C300 97 360 110 400 102 L400 120 L0 120Z" fill="var(--mtn2)"/>
  </svg>);}

function LineChip({r,small}){return <span className="line-chip" style={{background:r.color,height:small?20:24,minWidth:small?28:34,fontSize:small?11:12}}>{r.code}</span>;}
function OccPill({o,compact}){return <span className={'chip soft-'+o.k}><i className={'bg-'+o.k} style={{width:8,height:8,borderRadius:9,display:'inline-block'}}/>{compact?o.color:o.label}</span>;}
function Semaforo({k}){return <div className="sem" role="img" aria-label={'Semáforo '+k}><i className={'bg-ok c-ok '+(k==='ok'?'on':'')}/><i className={'bg-warn c-warn '+(k==='warn'?'on':'')}/><i className={'bg-bad c-bad '+(k==='bad'?'on':'')}/></div>;}
function OccMeter({pax,cap}){const o=occ(pax,cap);return(<div className="meter" aria-hidden="true"><b className={'bg-'+o.k} style={{width:Math.min(100,pax/cap*100)+'%'}}/><span className="tick" style={{left:'60%'}}/><span className="tick" style={{left:'88%'}}/></div>);}
function PrefDots({r,s,size=16}){return <span className="inline-flex gap-1 flex-wrap" aria-hidden="true">{Array.from({length:r.pref}).map((_,i)=><i key={i} title={i<s.prefPrio?'Ocupado por 3ra edad / discapacidad':i<s.prefOcc?'Ocupado por otro pasajero':'Libre'} style={{width:size,height:size,borderRadius:Math.round(size/3),display:'inline-block',background:i<s.prefPrio?'var(--blue)':i<s.prefOcc?'var(--orange)':'transparent',border:'2px solid '+(i<s.prefOcc?'transparent':'var(--ok)')}}/>)}</span>;}
const mins=t=>t<1?'< 1 min':Math.round(t)+' min';

// ---------------- Mapa (Leaflet) ----------------
const cssv=n=>getComputedStyle(document.querySelector('.routapp-sistema')||document.documentElement).getPropertyValue(n).trim();
function roadStyle(role){const e=role.endsWith('e');const k=role[0];
  if(e)return{color:cssv(k==='m'?'--r-main-edge':'--r-edge'),opacity:1};
  if(k==='m')return{color:cssv('--r-main'),opacity:1};
  if(k==='w')return{color:cssv('--river'),opacity:.9};
  if(k==='r')return{color:cssv('--r-minor'),opacity:.95};
  return{color:cssv('--r-std'),opacity:1};}
const isDark=()=>{const a=document.documentElement.getAttribute('data-theme');if(a)return a==='dark';return window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches;};
const BUS_SVG='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>';

function fmtWalkDist(m){
  if(!Number.isFinite(m))return '—';
  if(m<1000)return `${Math.round(m)} m`;
  return `${(m/1000).toFixed(2).replace('.',',')} km`;
}
function geojsonToLatLngLines(geojson){
  if(!geojson||!geojson.coordinates)return [];
  if(geojson.type==='LineString'){
    return [geojson.coordinates.map(([lng,lat])=>[lat,lng])].filter(l=>l.length>=2);
  }
  if(geojson.type==='MultiLineString'){
    return geojson.coordinates.map(seg=>seg.map(([lng,lat])=>[lat,lng])).filter(l=>l.length>=2);
  }
  return [];
}

function MapView({buses,plan,height=280,focusBus,kitId:kitProp,routeFilter,extraGeoRoute,nearestMatch,pickedLocation,onPick,meBus,center,zoom,privateMode,onMapClick,pin,liveUnits:liveUnitsProp}){
  const clickRef=useRef(null);clickRef.current=onMapClick;const pinRef=useRef(null);
  const app=useApp();const kitId=kitProp||(app&&app.kitId);
  const liveUnits=liveUnitsProp||(app&&app.liveUnits)||[];
  const liveCenterReq=app&&app.liveCenterReq;
  const trafRef=useRef(null),incM=useRef({});const el=useRef(null),mapRef=useRef(null),liveBusM=useRef({}),routeL=useRef({}),planL=useRef(null),extraL=useRef(null),nearestL=useRef(null);
  useEffect(()=>{
    const map=L.map(el.current,{zoomControl:false,minZoom:11,maxZoom:17,maxBounds:AREA_BOUNDS,maxBoundsViscosity:1,preferCanvas:false}).setView(center||CENTER,zoom||12);
    map.on('click',e=>{clickRef.current&&clickRef.current([e.latlng.lat,e.latlng.lng]);});
    L.control.zoom({position:'bottomright'}).addTo(map);
    map.attributionControl.setPrefix(false);map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> (ODbL) · rutas OSRM');
    map.createPane('base');map.getPane('base').style.zIndex=250;
    map.createPane('streets');map.getPane('streets').style.zIndex=290;
    map.createPane('roads');map.getPane('roads').style.zIndex=300;
    map.createPane('mask');map.getPane('mask').style.zIndex=360;map.getPane('mask').style.pointerEvents='none';
    map.createPane('traffic');map.getPane('traffic').style.zIndex=425;map.createPane('routes');map.getPane('routes').style.zIndex=420;
    map.createPane('nodes');map.getPane('nodes').style.zIndex=440;
    Object.entries(MUNI_GEO).forEach(([k,polys])=>polys.forEach(p=>L.polygon(p,{pane:'base',className:'mz '+MUNI[k].cls,interactive:false}).addTo(map)));
    AVILA_GEO.forEach(p=>L.polygon(p,{pane:'base',className:'avila',interactive:false}).addTo(map));
    // máscara: todo lo que queda fuera de los 5 municipios
    const holes=[];Object.values(MUNI_GEO).forEach(polys=>polys.forEach(p=>holes.push(p[0])));
    L.polygon([[[-89,-179],[-89,179],[89,179],[89,-179]],...holes],{pane:'mask',className:'mask',interactive:false}).addTo(map);
    holes.forEach(h=>L.polygon(h,{pane:'mask',className:'mz-edge',fill:false,interactive:false}).addTo(map));
    const rRoads=L.canvas({pane:'roads',padding:0.3}),rStreets=L.canvas({pane:'streets',padding:0.3});
    const styled=[];const add=(lyr,role)=>{styled.push([lyr,role]);lyr.setStyle(roadStyle(role));return lyr;};
    const W={m:[7.5,4.5],p:[6,3.6],s:[4.6,2.8],t:[0,2],w:[0,2.4]};
    ['m','p','s'].forEach(k=>(ROADS_GEO[k]||[]).forEach(it=>add(L.polyline(it.pts,{renderer:rRoads,interactive:false,weight:W[k][0],lineCap:'round',lineJoin:'round'}),k+'e').addTo(map)));
    ['w','t','s','p','m'].forEach(k=>(ROADS_GEO[k]||[]).forEach(it=>{const pl=add(L.polyline(it.pts,{renderer:rRoads,interactive:!!it.name,weight:W[k][1],lineCap:'round',lineJoin:'round'}),k);if(it.name)pl.bindTooltip(it.name,{sticky:true,className:'stopname'});pl.addTo(map);}));
    let streetsL=null;
    const syncStreets=()=>{const z=map.getZoom();if(z>=14){if(!streetsL)streetsL=L.layerGroup(streetsGeo().map(p=>add(L.polyline(p,{renderer:rStreets,interactive:false,weight:1.6,lineCap:'round'}),'r')));if(!map.hasLayer(streetsL))streetsL.addTo(map);}else if(streetsL&&map.hasLayer(streetsL))map.removeLayer(streetsL);};
    map.on('zoomend',syncStreets);
    const mq=window.matchMedia?matchMedia('(prefers-color-scheme: dark)'):null;const restyle=()=>setTimeout(()=>styled.forEach(([l,role])=>l.setStyle(roadStyle(role))),30);
    if(mq&&mq.addEventListener)mq.addEventListener('change',restyle);const mo=new MutationObserver(restyle);mo.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    Object.values(MUNI).forEach(m=>L.marker(m.lab,{interactive:false,keyboard:false,icon:L.divIcon({className:'',iconSize:[0,0],html:`<div class="mlabel" style="transform:translate(-50%,-50%)">${m.name}</div>`})}).addTo(map));
    L.marker([10.536,-66.885],{interactive:false,keyboard:false,icon:L.divIcon({className:'',iconSize:[0,0],html:'<div class="mlabel park" style="transform:translate(-50%,-50%)">P.N. Waraira Repano (El Ávila)</div>'})}).addTo(map);
    L.marker([10.4905,-66.95],{interactive:false,keyboard:false,icon:L.divIcon({className:'',iconSize:[0,0],html:'<div class="mlabel park" style="transform:translate(-50%,-50%) rotate(-28deg);color:var(--river)">Río Guaire</div>'})}).addTo(map);
    ROUTES.forEach(r=>{
      const casing=L.polyline(r.path,{pane:'routes',className:'rt-case',weight:r.metro?10:8,interactive:false}).addTo(map);
      const line=L.polyline(r.path,{pane:'routes',color:r.color,weight:r.metro?6:4.5,opacity:.95,className:'rt '+(r.metro?'metro-rt':'bus-rt'),lineJoin:'round'}).addTo(map);
      if(r.metro)L.polyline(r.path,{pane:'routes',className:'metro-inner',weight:1.6,dashArray:'1 7',interactive:false}).addTo(map);
      line.bindTooltip(`${r.metro?'Metro ':''}${r.code} · ${r.name}`,{sticky:true,className:'stopname'});
      routeL.current[r.id]={casing,line};
    });
    NODE_KEYS.forEach(k=>{const n=NODES[k];const served=routesAt(k).length>0;
      const m=L.circleMarker(n.ll,{pane:'nodes',radius:n.pilot?7:served?4.5:3.2,weight:n.pilot?3:2,className:'node'+(n.pilot?' pilot':'')+(n.metro||routesAt(k).some(x=>x.metro)?' metro':''),fillOpacity:1});
      m.bindTooltip(`${n.n}${n.pilot?' · Nodo piloto':''}<br><span style="font-weight:600;color:var(--muted)">${MUNI[n.m].name}</span>`,{className:'stopname',direction:'top',offset:[0,-6],permanent:false});
      if(onPick)m.on('click',()=>onPick(k));
      m.addTo(map);
      if(LABELED.includes(k))L.marker(n.ll,{interactive:false,keyboard:false,pane:'nodes',icon:L.divIcon({className:'',iconSize:[0,0],html:`<div class="mlabel" style="transform:translate(8px,-6px);letter-spacing:.02em;text-transform:none;color:var(--ink);font-size:10.5px">${n.n.split(' / ')[0]}</div>`})}).addTo(map);
    });
    planL.current=L.layerGroup().addTo(map);
    // capa de tráfico por tramo (se recolorea en cada actualización)
    const rTraffic=L.canvas({pane:'traffic',padding:0.3});const trafL=L.layerGroup();const segs=[];
    busRoutes().forEach(r=>{for(let k=0;k<r.samp.length-1;k+=2){const k2=Math.min(r.samp.length-1,k+2);const pts=[];for(let q=k;q<=k2;q++)pts.push(r.samp[q].ll);const pl=L.polyline(pts,{renderer:rTraffic,weight:4,opacity:.95,interactive:false,lineCap:'round',color:'#3B9EFF'});pl.addTo(trafL);segs.push({pl,r,k:Math.min(k+1,r.samp.length-1)});}});
    trafRef.current={layer:trafL,segs};trafL.addTo(map);el.current.classList.add('traffic-on');
    const TC=L.Control.extend({onAdd(){const d=L.DomUtil.create('button','traffic-btn');d.type='button';d.innerHTML='<i></i>Tráfico';d.setAttribute('aria-pressed','true');d.title='Mostrar u ocultar el tráfico';L.DomEvent.disableClickPropagation(d);
      d.onclick=()=>{const on=!map.hasLayer(trafL);if(on)trafL.addTo(map);else map.removeLayer(trafL);d.setAttribute('aria-pressed',String(on));el.current&&el.current.classList.toggle('traffic-on',on);};return d;}});
    new TC({position:'topleft'}).addTo(map);
    // paradas con nombre de cada ruta de bus (visibles desde zoom 13)
    const parL=L.layerGroup();busRoutes().forEach(r=>r.P.forEach(p=>{if(p.k)return;const pm=L.circleMarker(p.ll,{pane:'nodes',radius:3.2,weight:1.6,className:'parada',fillOpacity:1});pm.bindTooltip(`${p.n}<br><span style="font-weight:600;color:var(--muted)">Parada · ${r.code}</span>`,{className:'stopname',direction:'top',offset:[0,-4]});pm.addTo(parL);}));
    const syncPar=()=>{if(map.getZoom()>=13){if(!map.hasLayer(parL))parL.addTo(map);}else if(map.hasLayer(parL))map.removeLayer(parL);};map.on('zoomend',syncPar);syncPar();
    mapRef.current=map;syncStreets();
    const ro=new ResizeObserver(()=>map.invalidateSize());ro.observe(el.current);
    return()=>{incM.current={};trafRef.current=null;ro.disconnect();mo.disconnect();if(mq&&mq.removeEventListener)mq.removeEventListener('change',restyle);map.remove();mapRef.current=null;liveBusM.current={};};
  },[]);
  // tráfico e incidentes (sin buses ni trenes simulados)
  useEffect(()=>{const map=mapRef.current;if(!map)return;
    if(trafRef.current)trafRef.current.segs.forEach(sg=>{const cc=sg.r.cong?sg.r.cong[sg.k]:0.3;const col=congColor(cc);if(sg.col!==col){sg.pl.setStyle({color:col});sg.col=col;}});
    const liveI={};activeIncidents().forEach(inc=>{const key=inc.id+(inc.confirmed===false?'p':'');liveI[key]=1;if(incM.current[key])return;const T=INC_TYPES[inc.type];const tip=`<b>${T.label}</b>${inc.confirmed===false?' · por confirmar':''}<br>${inc.unit?'Unidad '+inc.unit+' · ':''}${inc.place||''}`;const lyr=L.layerGroup();
      if(!T.wide&&!T.bus&&!T.metro&&inc.confirmed!==false)incRoads(inc).forEach(hh=>L.polyline(hh.pts,{pane:'traffic',color:T.closure?'#DC2626':'#EA580C',weight:7,opacity:.85,dashArray:T.closure?'1 9':null,lineCap:'round'}).bindTooltip(`${hh.name||'Vía'} · ${T.closure?'cerrada':'congestionada'}`,{sticky:true,className:'stopname'}).addTo(lyr));
      if(T.wide)L.circle(inc.ll,{radius:inc.radius*1000,pane:'base',className:'rain-zone',interactive:false}).addTo(lyr);
      L.marker(inc.ll,{zIndexOffset:2500,keyboard:false,icon:L.divIcon({className:'',iconSize:[24,24],iconAnchor:[12,12],html:`<div class="incm${inc.confirmed===false?' pending':''}" style="--ic:${T.color}">${inc.confirmed===false?'?':'!'}</div>`})}).bindTooltip(tip,{className:'stopname',direction:'top',offset:[0,-12]}).addTo(lyr);
      lyr.addTo(map);incM.current[key]=lyr;});
    Object.keys(incM.current).forEach(id=>{if(!liveI[id]){map.removeLayer(incM.current[id]);delete incM.current[id];}});
  },[buses,kitId,focusBus,meBus]);
  // capa dedicada de unidades GPS reales (GET /api/gps/live)
  useEffect(()=>{const map=mapRef.current;if(!map)return;
    const seen={};
    (liveUnits||[]).forEach(u=>{
      const lat=Number(u&&u.lat),lon=Number(u&&u.lon);
      if(!u||!u.unit_id||!Number.isFinite(lat)||!Number.isFinite(lon))return;
      seen[u.unit_id]=1;
      const stale=!!u.stale;
      const speedKmh=Number.isFinite(Number(u.speed_kmh))?Math.round(Number(u.speed_kmh)):0;
      const accTxt=u.accuracy_m!=null&&Number.isFinite(Number(u.accuracy_m))?`±${Math.round(Number(u.accuracy_m))} m`:'±— m';
      const occTxt=u.occupancy_aboard!=null?`${u.occupancy_aboard}/${u.occupancy_capacity||32} pax`:`—/${u.occupancy_capacity||32} pax`;
      const ageSec=Number.isFinite(Number(u.age_sec))?Math.max(0,Math.round(Number(u.age_sec))):0;
      const srcLab=u.src==='ble_bus_gps'?'BUS_GPS BLE':(u.src||'GPS real');
      const badgeColor=stale?'#D97706':'#059669';
      const ringColor=stale?'rgba(217,119,6,.35)':'rgba(16,185,129,.42)';
      const iconKey=`${u.unit_id}|${stale?'S':'A'}`;
      const makeIcon=()=>L.divIcon({
        className:'',
        iconSize:[34,34],
        iconAnchor:[17,17],
        html:`<div style="position:relative;width:34px;height:34px;display:grid;place-items:center;"><span style="position:absolute;inset:-6px;border-radius:9999px;background:${ringColor};animation:moviLivePulse 1.8s ease-out infinite;"></span><span style="position:relative;z-index:2;width:30px;height:30px;border-radius:9999px;background:${badgeColor};border:3px solid #2563EB;color:#fff;display:grid;place-items:center;box-shadow:0 3px 12px rgba(0,0,0,.35);">${BUS_SVG}</span><span style="position:absolute;top:-22px;left:50%;transform:translateX(-50%);white-space:nowrap;background:${badgeColor};color:#fff;font-weight:800;font-size:10px;padding:2px 7px;border-radius:9999px;border:1.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.28);letter-spacing:.02em;">${stale?'SIN SEÑAL':'EN VIVO'} · ${u.unit_id}</span></div>`
      });
      let m=liveBusM.current[u.unit_id];
      if(!m){
        m=L.marker([lat,lon],{icon:makeIcon(),zIndexOffset:3500,keyboard:false});
        m._lk=iconKey;
        m.bindTooltip('',{className:'stopname',direction:'top',offset:[0,-24]});
        m.addTo(map);
        liveBusM.current[u.unit_id]=m;
      } else {
        m.setLatLng([lat,lon]);
        if(m._lk!==iconKey){m.setIcon(makeIcon());m._lk=iconKey;m.setZIndexOffset(3500);}
      }
      m.setTooltipContent(`<b>EN VIVO · ${u.unit_id}</b>${u.route_name?' · '+u.route_name:''}<br>${speedKmh} km/h · precisión ${accTxt} · aforo ${occTxt}<br><span style="font-weight:600;color:var(--muted)">${srcLab} · hace ${ageSec}s</span>`);
    });
    Object.keys(liveBusM.current).forEach(id=>{if(!seen[id]){map.removeLayer(liveBusM.current[id]);delete liveBusM.current[id];}});
  },[liveUnits]);
  const primaryLive=useMemo(()=>(liveUnits||[]).find(u=>u.unit_id==='U-01')||(liveUnits||[])[0]||null,[liveUnits]);
  const centerOnLive=useCallback(()=>{
    const map=mapRef.current;
    if(!map||!primaryLive)return;
    const lat=Number(primaryLive.lat),lon=Number(primaryLive.lon);
    if(Number.isFinite(lat)&&Number.isFinite(lon))map.setView([lat,lon],16,{animate:true});
  },[primaryLive]);
  useEffect(()=>{if(liveCenterReq&&liveCenterReq.ts&&primaryLive)centerOnLive();},[liveCenterReq&&liveCenterReq.ts]);
  useEffect(()=>{el.current&&el.current.classList.toggle('private-mode',!!privateMode);},[privateMode]);
  useEffect(()=>{const map=mapRef.current;if(!map)return;if(pinRef.current){map.removeLayer(pinRef.current);pinRef.current=null;}if(pin){const mk=L.marker(pin,{zIndexOffset:3200,icon:L.divIcon({className:'',iconSize:[26,26],iconAnchor:[13,26],html:'<div class="pin d"></div>'})});if(pickedLocation&&pickedLocation.label)mk.bindTooltip(`<b>Destino:</b> ${pickedLocation.label}`,{className:'stopname',direction:'top',offset:[0,-24]});mk.addTo(map);pinRef.current=mk;}},[pin&&pin[0],pin&&pin[1],pickedLocation&&pickedLocation.label]);
  // filtro de ruta
  useEffect(()=>{Object.entries(routeL.current).forEach(([id,{line}])=>{const dim=(routeFilter&&routeFilter!==id)||(extraGeoRoute&&extraGeoRoute.route_code!==id)||!!nearestMatch||(plan&&!plan.rides.some(l=>l.route===id));const el2=line.getElement();if(el2)el2.classList.toggle('dim',!!dim);});
    if(routeFilter&&mapRef.current&&!plan&&!nearestMatch&&RM[routeFilter]){mapRef.current.fitBounds(L.latLngBounds(RM[routeFilter].path),{padding:[30,30]});}
  },[routeFilter,extraGeoRoute,nearestMatch,plan]);
  // ruta GeoJSON consolidada o PostGIS (soporta LineString y MultiLineString + paradas reales)
  useEffect(()=>{const map=mapRef.current;if(!map)return;if(extraL.current){map.removeLayer(extraL.current);extraL.current=null;}
    if(!extraGeoRoute||!extraGeoRoute.geojson)return;
    const lines=geojsonToLatLngLines(extraGeoRoute.geojson);
    if(!lines.length)return;
    const color=extraGeoRoute.color||(extraGeoRoute.metadata&&extraGeoRoute.metadata.color)||'#2563EB';
    const g=L.layerGroup().addTo(map);
    const allPts=[];
    lines.forEach(pts=>{
      allPts.push(...pts);
      L.polyline(pts,{pane:'routes',className:'rt-case',weight:11,interactive:false}).addTo(g);
      L.polyline(pts,{pane:'routes',color,weight:6.5,opacity:1,lineCap:'round'}).bindTooltip(`${extraGeoRoute.ref||extraGeoRoute.route_code} · ${extraGeoRoute.name}`,{sticky:true,className:'stopname'}).addTo(g);
    });
    if(Array.isArray(extraGeoRoute.stops)&&extraGeoRoute.stops.length){
      extraGeoRoute.stops.forEach((s,idx)=>{
        const isEnd=idx===0||idx===extraGeoRoute.stops.length-1;
        L.circleMarker([s.lat,s.lng],{pane:'nodes',radius:isEnd?6.5:4,weight:2.5,color:'#fff',fillColor:color,fillOpacity:1})
          .bindTooltip(`${s.nombre}<br><span style="font-weight:600;color:var(--muted)">Parada · ${extraGeoRoute.operadora||extraGeoRoute.route_code}</span>`,{className:'stopname',direction:'top',offset:[0,-5]})
          .addTo(g);
      });
    }else if(allPts.length){
      [allPts[0],allPts[allPts.length-1]].forEach(p=>L.circleMarker(p,{pane:'nodes',radius:7,weight:3,color:'#fff',fillColor:color,fillOpacity:1}).addTo(g));
    }
    extraL.current=g;
    if(!plan&&!nearestMatch&&allPts.length)map.fitBounds(L.latLngBounds(allPts),{padding:[36,36]});
    return()=>{if(extraL.current&&mapRef.current){mapRef.current.removeLayer(extraL.current);extraL.current=null;}};
  },[extraGeoRoute,nearestMatch,plan]);
  // capa de ruta más cercana + parada más cercana + tramo a pie (cualquier punto de Caracas)
  useEffect(()=>{const map=mapRef.current;if(!map)return;if(nearestL.current){map.removeLayer(nearestL.current);nearestL.current=null;}
    if(!nearestMatch||!pickedLocation)return;
    const g=L.layerGroup().addTo(map);
    const color=nearestMatch.color||'#2563EB';
    const lines=geojsonToLatLngLines(nearestMatch.geojson);
    lines.forEach(pts=>{
      L.polyline(pts,{pane:'routes',className:'rt-case',weight:11,interactive:false}).addTo(g);
      L.polyline(pts,{pane:'routes',color,weight:6,opacity:0.95,lineCap:'round'}).bindTooltip(`${nearestMatch.ref||nearestMatch.route_code} · ${nearestMatch.name}`,{sticky:true,className:'stopname'}).addTo(g);
    });
    (nearestMatch.stops||[]).forEach(s=>{
      L.circleMarker([s.lat,s.lng],{pane:'nodes',radius:3.6,weight:1.8,color:'#fff',fillColor:color,fillOpacity:0.95})
        .bindTooltip(s.nombre,{className:'stopname',direction:'top',offset:[0,-4]})
        .addTo(g);
    });
    const focusPts=[[pickedLocation.lat,pickedLocation.lng]];
    const ns=nearestMatch.nearest_stop;
    if(ns&&Number.isFinite(ns.lat)&&Number.isFinite(ns.lng)){
      focusPts.push([ns.lat,ns.lng]);
      L.marker([ns.lat,ns.lng],{
        zIndexOffset:3100,
        keyboard:false,
        icon:L.divIcon({
          className:'',
          iconSize:[26,26],
          iconAnchor:[13,13],
          html:`<div style="position:relative;width:26px;height:26px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.35);display:grid;place-items:center;color:#fff;font-weight:900;font-size:11px;">P</div>`
        })
      }).bindTooltip(`<b>Parada más cercana</b><br>${ns.nombre}`,{className:'stopname',direction:'top',offset:[0,-14],permanent:true}).addTo(g);
    }
    const wl=nearestMatch.walk_leg;
    if(wl&&wl.needed&&Array.isArray(wl.points)&&wl.points.length>=2){
      wl.points.forEach(p=>focusPts.push(p));
      L.polyline(wl.points,{pane:'routes',color:'#fff',weight:8,opacity:0.85,interactive:false,lineCap:'round'}).addTo(g);
      L.polyline(wl.points,{pane:'routes',color:'#EA580C',weight:4.5,opacity:1,dashArray:'7 9',lineCap:'round'})
        .bindTooltip(`Tramo a pie: ${fmtWalkDist(wl.distance_m)} · ~${wl.duration_min} min caminando`,{sticky:true,className:'stopname'})
        .addTo(g);
      const mid=wl.points[Math.floor(wl.points.length/2)];
      L.marker(mid,{
        zIndexOffset:3150,
        interactive:false,
        keyboard:false,
        icon:L.divIcon({
          className:'routapp-walk-pill',
          iconSize:null,
          html:`<span style="display:inline-block;width:max-content;transform:translate(-50%,-50%);white-space:nowrap;background:#C2410C;color:#FFFFFF;font-weight:800;font-size:11.5px;line-height:1.2;padding:4px 10px;border-radius:9999px;border:2px solid #FFFFFF;box-shadow:0 3px 10px rgba(0,0,0,.35);">🚶 ${fmtWalkDist(wl.distance_m)} · ~${wl.duration_min} min a pie</span>`
        })
      }).addTo(g);
    }
    nearestL.current=g;
    if(focusPts.length>=2){
      map.fitBounds(L.latLngBounds(focusPts),{padding:[56,56],maxZoom:16});
    }else if(lines.length){
      map.fitBounds(L.latLngBounds(lines.flat()),{padding:[36,36]});
    }
    return()=>{if(nearestL.current&&mapRef.current){mapRef.current.removeLayer(nearestL.current);nearestL.current=null;}};
  },[nearestMatch,pickedLocation]);
  // plan
  useEffect(()=>{const map=mapRef.current;if(!map)return;const g=planL.current;g.clearLayers();if(!plan)return;
    const all=[];
    plan.legs.forEach(l=>{
      if(l.type==='ride'){const r=RM[l.route];const pts=pathSlice(r,l.i,l.j);all.push(...pts);
        L.polyline(pts,{pane:'routes',className:'rt-case',weight:13,interactive:false}).addTo(g);
        L.polyline(pts,{pane:'routes',color:r.color,weight:8,opacity:1,interactive:false,lineCap:'round'}).addTo(g);
        L.circleMarker(r.pts[l.i],{pane:'nodes',radius:7,weight:3,className:'node pilot',fillOpacity:1}).addTo(g);}
      else{const a=NODES[l.from].ll,b=NODES[l.to].ll;all.push(a,b);L.polyline([a,b],{pane:'routes',className:'walk',weight:3.5,dashArray:'2 8',lineCap:'round',interactive:false}).addTo(g);}
    });
    const first=plan.legs[0],last=plan.legs[plan.legs.length-1];
    const o=NODES[first.from].ll,d=NODES[last.to].ll;
    L.marker(o,{icon:L.divIcon({className:'',iconSize:[26,26],iconAnchor:[13,26],html:'<div class="pin o"></div>'}),zIndexOffset:2000}).addTo(g);
    L.marker(d,{icon:L.divIcon({className:'',iconSize:[26,26],iconAnchor:[13,26],html:'<div class="pin d"></div>'}),zIndexOffset:2000}).addTo(g);
    map.fitBounds(L.latLngBounds([...all,o,d]),{padding:[34,34],maxZoom:14});
  },[plan]);
  return (<div className="mapbox" style={{height}}>
    <style>{`@keyframes moviLivePulse{0%{transform:scale(.85);opacity:.85;}70%{transform:scale(1.55);opacity:0;}100%{transform:scale(1.55);opacity:0;}}`}</style>
    <div ref={el} style={{position:'absolute',inset:0}}/>
    <div style={{position:'absolute',top:8,right:8,zIndex:800,display:'flex',flexWrap:'wrap',gap:6,justifyContent:'flex-end',maxWidth:'calc(100% - 104px)',pointerEvents:'none'}}>
      <span className={'chip '+(primaryLive?(primaryLive.stale?'soft-warn':'soft-ok'):'bg-card border border-line text-muted')} style={{pointerEvents:'auto',boxShadow:'0 2px 8px rgba(0,0,0,.15)',fontSize:11}}>
        <Ic n="Radio" s={12}/>
        {primaryLive
          ?`GPS en vivo: ${primaryLive.unit_id} ${primaryLive.stale?'sin señal reciente':'activa'} (hace ${Math.max(0,Math.round(primaryLive.age_sec||0))}s)`
          :'Esperando señal GPS de unidad…'}
      </span>
      {primaryLive&&<button type="button" onClick={centerOnLive} className="chip text-white" style={{pointerEvents:'auto',background:'#059669',boxShadow:'0 2px 8px rgba(0,0,0,.18)',fontSize:11,cursor:'pointer'}}>
        <Ic n="Crosshair" s={12}/>Centrar en unidad en vivo ({primaryLive.unit_id})
      </button>}
    </div>
  </div>);
}

// ---------------- Encabezado ----------------
const CLOCK_PRESETS=[['real','Hora actual'],[325,'05:25 · antes de abrir'],[405,'06:45 · pico mañana'],[750,'12:30 · valle'],[1080,'18:00 · pico tarde'],[1372,'22:52 · últimos trenes'],[1410,'23:30 · Metro cerrado']];
function ClockControl({compact}){const {clockV,setClock}=useApp();const m=modelNow();const open=metroOpenNow(m);
  return(<label className="chip bg-card2 border border-line text-ink num gap-1.5" title="Reloj de simulación (×30)" style={{paddingRight:4}}>
    <Ic n="Clock" s={13}/><b className="mono">{fmtClock(m)}</b>{!compact&&<span className={open?(inPeak(m)?'text-warnink':'text-okink'):'text-badink'}>{periodLabel(m)}</span>}
    <select aria-label="Cambiar la hora de la simulación" value="" onChange={e=>{const v=e.target.value;if(v)setClock(v==='real'?'real':+v);}} className="bg-transparent text-[11px] font-bold text-muted border-0 w-5" style={{appearance:'none'}}><option value="">▾</option>{CLOCK_PRESETS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
  </label>);}
function Header(){
  const {view,setView,online,toggleOnline,session,logout}=useApp();
  const opts=[['panel','Panel Web','Panel','LayoutDashboard'],['pasajero','Modo Pasajero','Pasajero','Smartphone'],['conductor','Modo Conductor / Kit Bus','Kit Bus','Bus'],['split','Vista Demo Simultánea','Split','Columns']];
  return(<header className="hdr"><div className="wrap py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 max-w-[1440px] mx-auto">
    <div className="flex items-center gap-2.5 mr-auto min-w-0"><Logo size={36}/><div className="leading-tight min-w-0"><div className="font-extrabold text-[16px] tracking-tight">RoutApp</div><div className="text-[11px] text-muted truncate">RoutApp Sistema · Movilidad urbana</div></div></div>
    {session&&<div role="tablist" aria-label="Rol" className="flex bg-card2 border border-line rounded-2xl p-1 gap-1 order-3 w-full md:w-auto md:order-none">
      {opts.map(([k,l,s,ic])=><button key={k} role="tab" aria-selected={view===k} onClick={()=>setView(k)} className={'flex-1 md:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-bold transition '+(view===k?'bg-card text-brand shadow-soft border border-line':'text-muted border border-transparent')}><Ic n={ic} s={15}/><span className="hidden lg:inline">{l}</span><span className="lg:hidden">{s}</span></button>)}
    </div>}
    <div className="flex items-center gap-2">
      <button onClick={toggleOnline} aria-pressed={!online} title="Alternar conexión" className={'chip border '+(online?'soft-ok border-transparent':'border-transparent')} style={online?{}:{background:'var(--orange-soft)',color:'var(--orange)'}}><Ic n={online?'Wifi':'WifiOff'} s={14}/>{online?'Online 4G':'Offline-First Edge'}</button>
      <ClockControl/>
      <ThemeToggle tour/><span className="chip bg-card2 border border-line text-ink num" title="Tasa BCV referencial"><Ic n="Landmark" s={13}/>BCV 877,90 Bs/USD</span>
      {session&&<button onClick={logout} className="chip bg-card2 border border-line text-muted" title="Cerrar sesión"><Ic n="LogOut" s={13}/><span className="hidden sm:inline">Salir</span></button>}
    </div>
  </div></header>);
}

// ---------------- Login / Registro ----------------
function DocUpload({label,value,onChange,id}){
  return(<div className="rounded-2xl border-2 border-dashed border-line p-3 bg-card2">
    <div className="text-[12px] font-bold mb-1.5 flex items-center gap-1.5"><Ic n="Upload" s={14}/>{label}</div>
    {value?<div className="flex items-center gap-2 text-[12.5px]"><span className="chip soft-ok"><Ic n="CheckCircle2" s={13}/>Cargado</span><span className="truncate min-w-0">{value}</span><button type="button" className="ml-auto text-muted text-[12px] underline" onClick={()=>onChange(null)}>Quitar</button></div>
    :<div className="flex flex-wrap gap-2"><label htmlFor={id} className="btn-ghost px-3 py-1.5 text-[12.5px] cursor-pointer">Subir archivo</label><input id={id} type="file" accept="image/*,.pdf" className="sr-only" onChange={e=>e.target.files[0]&&onChange(e.target.files[0].name)}/><button type="button" className="btn-ghost px-3 py-1.5 text-[12.5px]" onClick={()=>onChange('documento_simulado_'+Math.floor(Math.random()*9000+1000)+'.jpg')}>Simular carga</button></div>}
  </div>);
}


// ---------------- Acceso: Ingresar · Registrarse · Cuentas demo ----------------
const ACC_KEY='movi_accounts',REM_KEY='movi_remember';
const FIELD='px-3.5 py-2.5 rounded-xl border border-line bg-card2 font-medium text-[14px] w-full';
const fmtCed=v=>v.replace(/\D/g,'').slice(0,9).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
const loadAccounts=()=>{try{return JSON.parse(localStorage.getItem(ACC_KEY)||'[]');}catch(e){return[];}};
function Field({id,label,children}){return <label className="grid gap-1 text-[12.5px] font-semibold" htmlFor={id}>{label}{children}</label>;}

// ---- Acceso seguro: rostro (getUserMedia) + TOTP demo/integrable ----
function demoTotpCode(offset=0){
  try{
    const step=Math.floor(Date.now()/30000)+offset;
    let h=2166136261>>>0;const s='PIINNOVA-RUTAPP-'+step;
    for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}
    return String(100000+(h%900000));
  }catch(e){return '482913';}
}
function SecureAccess(){
  const {loginPassenger,toast}=useApp();
  const [mode,setMode]=useState(null);
  const [stream,setStream]=useState(null);
  const [phase,setPhase]=useState('idle');
  const [msg,setMsg]=useState('');
  const [code,setCode]=useState('');
  const [totp,setTotp]=useState(demoTotpCode());
  const [left,setLeft]=useState(30);
  const videoRef=useRef(null);
  useEffect(()=>{
    if(!stream)return;
    const v=videoRef.current;
    if(v){try{v.srcObject=stream;const p=v.play();if(p&&p.catch)p.catch(()=>{});}catch(e){}}
    return()=>{try{stream.getTracks().forEach(t=>t.stop());}catch(e){}};
  },[stream]);
  useEffect(()=>{if(mode!=='totp')return;const tick=()=>{setTotp(demoTotpCode());setLeft(Math.max(1,Math.ceil(30-(Date.now()%30000)/1000)));};tick();const id=setInterval(tick,1000);return()=>clearInterval(id);},[mode]);
  const stopCam=()=>setStream(s=>{if(s){try{s.getTracks().forEach(t=>t.stop());}catch(e){}}return null;});
  const finish=(user,label)=>{stopCam();setPhase('ok');setMsg(label);toast(label,'ok');setTimeout(()=>loginPassenger(user),450);};
  const startFace=async()=>{
    setMode('face');setPhase('starting');setMsg('');
    const md=typeof navigator!=='undefined'&&navigator.mediaDevices;
    if(!md||!md.getUserMedia){setPhase('fallback');setMsg('Este dispositivo no expone cámara. Usa el código TOTP para entrar.');return;}
    try{
      const s=await md.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
      setStream(s);setPhase('scanning');
      setTimeout(()=>finish(DEMO_PAX[0],'Rostro verificado · acceso como '+DEMO_PAX[0].name),2200);
    }catch(e){
      setPhase('fallback');
      setMsg(e&&e.name==='NotAllowedError'?'Permiso de cámara denegado. Puedes entrar con el código TOTP.':'No pudimos abrir la cámara. Usa el código TOTP de respaldo.');
    }
  };
  const goTotp=()=>{stopCam();setMode('totp');setPhase('idle');setMsg('');setCode('');};
  const close=()=>{stopCam();setMode(null);setPhase('idle');setMsg('');};
  const submitTotp=e=>{e.preventDefault();const clean=code.replace(/\D/g,'');if(!clean){setMsg('Escribe el código de 6 dígitos.');return;}if(clean!==totp&&clean!==demoTotpCode(-1)){setMsg('Código inválido o vencido. Revisa el código demo y vuelve a intentar.');return;}finish(DEMO_PAX[1],'TOTP verificado · acceso como '+DEMO_PAX[1].name);};
  return(<div className="secure-access">
    <div className="secure-head"><span className="secure-badge"><Ic n="ShieldCheck" s={13}/>Acceso seguro</span><span className="secure-note">PI-INNOVA</span></div>
    <div className="secure-modes">
      <button type="button" onClick={startFace} className={'secure-btn'+(mode==='face'?' primary':'')} aria-pressed={mode==='face'}><Ic n="Camera" s={16}/>Reconocimiento facial</button>
      <button type="button" onClick={goTotp} className={'secure-btn'+(mode==='totp'?' primary':'')} aria-pressed={mode==='totp'}><Ic n="KeyRound" s={16}/>Código TOTP</button>
    </div>
    {msg&&<p role="status" className={'text-[12px] font-semibold rounded-xl px-3 py-2 '+(phase==='fallback'?'soft-warn':'soft-ok')}>{msg}</p>}
    {mode==='face'&&<div className="face-wrap">
      <div className="face-view">
        <video ref={videoRef} muted playsInline autoPlay className="face-video"/>
        {!stream&&<div className="face-placeholder"><Ic n="Camera" s={26}/><span>{phase==='scanning'?'Iniciando cámara…':'Activa la cámara para verificar tu rostro'}</span></div>}
        <div className="face-frame" aria-hidden="true"><span/><span/><span/><span/></div>
        {phase==='scanning'&&<div className="face-scanline" aria-hidden="true"/>}
        {phase==='ok'&&<div className="face-ok"><Ic n="CheckCircle2" s={34}/></div>}
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-ghost flex-1 py-2 text-[12.5px]" onClick={startFace} disabled={phase==='scanning'}><Ic n="RefreshCw" s={14}/>{phase==='scanning'?'Escaneando…':'Reintentar'}</button>
        <button type="button" className="btn-ghost px-3 py-2 text-[12.5px]" onClick={goTotp}><Ic n="KeyRound" s={14}/>TOTP</button>
        <button type="button" className="w-9 h-9 rounded-xl bg-card2 border border-line grid place-items-center text-muted" onClick={close} aria-label="Cerrar acceso facial"><Ic n="X" s={16}/></button>
      </div>
      <p className="totp-hint">Flujo demo/integrable: la cámara usa <code>getUserMedia</code>; en producción el rostro se valida contra el backend de identidad. Si la cámara no está disponible, el acceso cae a TOTP.</p>
    </div>}
    {mode==='totp'&&<form onSubmit={submitTotp} className="grid gap-2">
      <div className="totp-box"><div><span className="lbl block">Código temporal demo</span><b className="mono">{totp.slice(0,3)} {totp.slice(3)}</b></div><span className="totp-left">renueva en {left}s</span></div>
      <Field id="totp-code" label="Código de 6 dígitos"><input id="totp-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="123 456" className={FIELD}/></Field>
      <div className="flex gap-2"><button className="btn-brand flex-1 py-2.5">Validar código</button><button type="button" className="btn-ghost px-3 py-2.5 text-[12.5px]" onClick={startFace}><Ic n="Camera" s={15}/>Rostro</button><button type="button" className="w-9 h-9 rounded-xl bg-card2 border border-line grid place-items-center text-muted" onClick={close} aria-label="Cerrar acceso TOTP"><Ic n="X" s={16}/></button></div>
      <p className="totp-hint">Demo: el código rota cada 30 s. En producción se valida el TOTP del autenticador o el backend de PI-INNOVA; nunca se muestra en la pantalla de acceso.</p>
    </form>}
  </div>);
}
function AuthCard(){
  const {loginPassenger,loginDriver,registerPassenger}=useApp();
  const [tab,setTab]=useState('login');
  const [role,setRole]=useState('pasajero');
  const [idf,setIdf]=useState(()=>{try{return localStorage.getItem(REM_KEY)||'';}catch(e){return'';}});
  const [pw,setPw]=useState('');const [rem,setRem]=useState(()=>{try{return !!localStorage.getItem(REM_KEY);}catch(e){return false;}});
  const [showPw,setShowPw]=useState(false);const [err,setErr]=useState('');const [step,setStep]=useState(0);
  const [f,setF]=useState({name:'',pref:'V',cedula:'',email:'',phone:'',password:'',sexo:'F',edad:'',profile:'general',doc:null});
  const up=(k,v)=>setF(x=>({...x,[k]:v}));
  const icons={p1:'User',p2:'GraduationCap',p3:'Heart',p4:'Accessibility'};
  const go=k=>{setTab(k);setErr('');};
  const submitLogin=e=>{e.preventDefault();setErr('');
    if(role==='conductor'){loginDriver();return;}
    const id=idf.trim();if(!id)return setErr('Escribe tu correo o tu cédula.');
    if(!pw)return setErr('Escribe tu contraseña.');
    try{if(rem)localStorage.setItem(REM_KEY,id);else localStorage.removeItem(REM_KEY);}catch(x){}
    const dg=id.replace(/\D/g,'');
    const acc=loadAccounts().find(a=>(a.email&&a.email.toLowerCase()===id.toLowerCase())||(dg&&a.cedula.replace(/\D/g,'')===dg));
    if(acc){loginPassenger(JSON.parse(JSON.stringify(acc.user)));return;}
    const d=DEMO_PAX.find(p=>dg&&p.cedula.replace(/\D/g,'')===dg);
    loginPassenger(d||{...DEMO_PAX[0],id:'guest',name:'Pasajero invitado',cedula:id.includes('@')?'V-00.000.000':id});
  };
  const check=n=>{
    if(n===0){if(f.name.trim().length<3)return 'Escribe tu nombre completo.';
      const dg=f.cedula.replace(/\D/g,'');if(dg.length<6||dg.length>9)return 'La cédula debe tener entre 6 y 9 dígitos.';
      const ed=parseInt(f.edad,10);if(!(ed>=10&&ed<=110))return 'Indica una edad válida.';}
    if(n===1){if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim()))return 'Escribe un correo válido.';
      const ph=f.phone.replace(/\D/g,'');if(ph.length!==11||ph[0]!=='0')return 'El teléfono debe tener 11 dígitos, por ejemplo 0414-555 2190.';
      if(f.password.length<6)return 'La contraseña debe tener al menos 6 caracteres.';}
    if(n===2){const ed=parseInt(f.edad,10);
      if(f.profile==='mayor'&&!((f.sexo==='F'&&ed>=55)||(f.sexo==='M'&&ed>=60)))return 'El perfil Adulto mayor aplica a mujeres desde 55 años y hombres desde 60. Con tu edad corresponde la tarifa General.';
      if(f.profile!=='general'&&!f.doc)return `Para el perfil ${PROFILES[f.profile].label} debes subir: ${PROFILES[f.profile].doc}.`;}
    return '';
  };
  const next=()=>{const m=check(step);if(m)return setErr(m);setErr('');setStep(step+1);};
  const submitReg=e=>{e.preventDefault();if(step<2)return next();
    for(const n of [0,1,2]){const m=check(n);if(m){setStep(n);return setErr(m);}}
    registerPassenger({...f,cedula:f.pref+'-'+f.cedula,edad:parseInt(f.edad,10)});
  };
  return(<section className="card login-card p-5 md:p-6 shadow-soft">
    <div role="tablist" aria-label="Acceso" className="pill-tabs">
      {[['login','Ingresar'],['reg','Registrarse'],['demo','Cuentas demo']].map(([k,l])=><button key={k} role="tab" aria-selected={tab===k} onClick={()=>go(k)}>{l}</button>)}
    </div>
    {tab==='login'&&<><form onSubmit={submitLogin} className="grid gap-3">
      <div className="flex gap-2">{[['pasajero','Pasajero','Smartphone'],['conductor','Conductor','Bus']].map(([k,l,i])=><button type="button" key={k} onClick={()=>setRole(k)} aria-pressed={role===k} className={'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-2xl border font-bold '+(role===k?'border-brand text-brand bg-soft':'border-line text-muted bg-card2')}><Ic n={i} s={16}/>{l}</button>)}</div>
      {role==='pasajero'?<>
        <Field id="l-id" label="Correo electrónico o cédula"><input id="l-id" value={idf} onChange={e=>setIdf(e.target.value)} autoComplete="username" placeholder="maria@correo.com o V-18.456.789" className={FIELD}/></Field>
        <Field id="l-pw" label="Contraseña"><div className="relative"><input id="l-pw" type={showPw?'text':'password'} value={pw} onChange={e=>setPw(e.target.value)} autoComplete="current-password" placeholder="••••••" className={FIELD+' pr-11'}/><button type="button" onClick={()=>setShowPw(v=>!v)} aria-label={showPw?'Ocultar contraseña':'Mostrar contraseña'} className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 grid place-items-center text-muted"><Ic n={showPw?'EyeOff':'Eye'} s={17}/></button></div></Field>
        <label className="flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" checked={rem} onChange={e=>setRem(e.target.checked)} className="w-4 h-4 accent-[var(--brand)]"/>Recordarme en este dispositivo</label>
        <p className="text-[12px] text-muted">Demo: la contraseña no se guarda ni se valida. Con la cédula V-29.874.112 entras como estudiante.</p>
      </>:<p className="text-[13px] text-muted">El conductor entra al Kit a bordo de la Unidad 07 con su turno activo.</p>}
      {err&&<p role="alert" className="text-[12.5px] font-semibold rounded-xl px-3 py-2 soft-bad">{err}</p>}
      <button className="btn-brand py-3">Ingresar</button>
      <button type="button" onClick={()=>go('demo')} className="text-[12.5px] font-bold text-brand py-1">¿Solo quieres mirar? Usa una cuenta demo</button>
    </form>{role==='pasajero'&&<SecureAccess/>}</>}
    {tab==='reg'&&<form onSubmit={submitReg} className="grid gap-3" noValidate>
      <div className="steps" aria-hidden="true">{[0,1,2].map(n=><span key={n} className={n<=step?'on':''}/>)}</div>
      <div className="text-[12px] font-bold text-muted">Paso {step+1} de 3 · {['Tus datos','Tu acceso','Tu tarifa'][step]}</div>
      {step===0&&<>
        <Field id="r-name" label="Nombre completo"><input id="r-name" value={f.name} onChange={e=>up('name',e.target.value)} autoComplete="name" className={FIELD}/></Field>
        <Field id="r-ced" label="Cédula"><div className="flex gap-2"><select aria-label="Nacionalidad" value={f.pref} onChange={e=>up('pref',e.target.value)} className={FIELD+' !w-[74px]'}><option>V</option><option>E</option></select><input id="r-ced" inputMode="numeric" value={f.cedula} onChange={e=>up('cedula',fmtCed(e.target.value))} placeholder="12.345.678" className={FIELD}/></div></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="r-sexo" label="Sexo"><select id="r-sexo" value={f.sexo} onChange={e=>up('sexo',e.target.value)} className={FIELD}><option value="F">Femenino</option><option value="M">Masculino</option></select></Field>
          <Field id="r-edad" label="Edad"><input id="r-edad" inputMode="numeric" value={f.edad} onChange={e=>up('edad',e.target.value.replace(/\D/g,'').slice(0,3))} className={FIELD}/></Field>
        </div>
      </>}
      {step===1&&<>
        <Field id="r-mail" label="Correo electrónico"><input id="r-mail" type="email" value={f.email} onChange={e=>up('email',e.target.value)} autoComplete="email" placeholder="tu@correo.com" className={FIELD}/></Field>
        <Field id="r-tel" label="Teléfono"><input id="r-tel" type="tel" inputMode="tel" value={f.phone} onChange={e=>up('phone',e.target.value)} autoComplete="tel" placeholder="0414-555 2190" className={FIELD}/></Field>
        <Field id="r-pw" label="Contraseña"><div className="relative"><input id="r-pw" type={showPw?'text':'password'} value={f.password} onChange={e=>up('password',e.target.value)} autoComplete="new-password" placeholder="Mínimo 6 caracteres" className={FIELD+' pr-11'}/><button type="button" onClick={()=>setShowPw(v=>!v)} aria-label={showPw?'Ocultar contraseña':'Mostrar contraseña'} className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 grid place-items-center text-muted"><Ic n={showPw?'EyeOff':'Eye'} s={17}/></button></div></Field>
      </>}
      {step===2&&<>
        <div className="grid grid-cols-2 gap-2">{Object.entries(PROFILES).map(([k,p])=><button type="button" key={k} onClick={()=>{up('profile',k);up('doc',null);setErr('');}} aria-pressed={f.profile===k} className={'text-left p-3 rounded-2xl border transition active:scale-[.97] '+(f.profile===k?'border-brand bg-soft':'border-line bg-card2')}>
          <span className="flex items-center gap-1.5 font-bold text-[13px]"><Ic n={p.icon} s={15}/>{p.label}</span><span className="block text-[11.5px] text-muted mt-0.5">{FARES.sup[k]===0?'Bs. 0,00 · exonerado':fmtBs(FARES.sup[k])+' superficie'}</span></button>)}</div>
        {f.profile!=='general'&&<DocUpload id="r-doc" label={PROFILES[f.profile].doc} value={f.doc} onChange={v=>up('doc',v)}/>}
        {f.profile==='mayor'&&<p className="text-[12px] text-muted">Al aprobarse podrás vincular una tarjeta física NFC para pagar sin teléfono.</p>}
      </>}
      {err&&<p role="alert" className="text-[12.5px] font-semibold rounded-xl px-3 py-2 soft-bad">{err}</p>}
      <div className="flex gap-2">{step>0&&<button type="button" className="btn-ghost py-3 px-4" onClick={()=>{setErr('');setStep(step-1);}}>Atrás</button>}
        <button className="btn-brand py-3 flex-1">{step<2?'Continuar':'Crear cuenta y enviar a verificación'}</button></div>
      <p className="text-[11.5px] text-muted">Cuenta local de demostración: se guarda solo en este dispositivo y sin la contraseña.</p>
    </form>}
    {tab==='demo'&&<div>
      <p className="text-muted text-[13px] mb-3">Entra con un clic. Cada cuenta tiene un perfil de tarifa ya verificado.</p>
      <div className="demo-grid">
        {DEMO_PAX.map(p=>{const fr=FARES.sup[p.profile];return(<button key={p.id} onClick={()=>loginPassenger(p)} className="demo-card">
          <span className="demo-ic"><Ic n={icons[p.id]} s={18}/></span>
          <span className="min-w-0"><span className="block font-bold text-[13.5px] truncate">{p.name}</span><span className="block text-[11.5px] text-muted truncate">{PROFILES[p.profile].label}{p.nfc.linked?' · NFC':''}</span></span>
          <span className="demo-fare num">{fr===0?'Gratis':fmtBs(fr)}</span></button>);})}
        <button onClick={loginDriver} className="demo-card demo-driver"><span className="demo-ic"><Ic n="Bus" s={18}/></span>
          <span className="min-w-0"><span className="block font-bold text-[13.5px] truncate">{DEMO_DRIVER.name} · Conductor</span><span className="block text-[11.5px] text-muted truncate">Unidad 07 · Línea T1 Propatria–Chacaíto</span></span><Ic n="ChevronRight" s={17} className="ml-auto text-muted"/></button>
      </div>
    </div>}
  </section>);
}

function Login({mobile=false}){
  return(<div className={mobile?'native-page login-native':'wrap py-6 md:py-10 max-w-[1180px] mx-auto'}>
    <div className={mobile?'grid':'grid lg:grid-cols-[1.05fr_1fr] gap-6 items-stretch'}>
      <section className="hero login-hero rounded-[28px] p-7 md:p-9 min-h-[300px] flex flex-col">
        <div className="flex items-center gap-3"><Logo size={52}/><div className="text-[26px] font-extrabold leading-none tracking-tight">RutApp</div></div>
        <h1 className="mt-7 text-[28px] md:text-[34px] font-extrabold leading-[1.1] max-w-[18ch]">Tu movilidad urbana en Caracas, más simple y conectada.</h1>
        <ul className="login-feats mt-6 grid sm:grid-cols-2 gap-3 max-w-[520px] relative z-[1]">
          {[['Navigation','Rutas offline con RAPTOR en el teléfono'],['QrCode','QR dinámico de 30 s, sin conexión'],['Camera','Ocupación en vivo con cámaras 3D'],['Mic','Habla y viaja: pide tu ruta por voz']].map(([i,t])=><li key={t} className="flex gap-2.5 items-center text-[13.5px] font-semibold"><span className="w-9 h-9 rounded-xl grid place-items-center flex-none" style={{background:'rgba(255,255,255,.14)'}}><Ic n={i} s={17}/></span>{t}</li>)}
        </ul>
        <div className="login-foot mt-auto pt-24 relative z-[1] text-[12px] opacity-85">Tarifas de Gaceta en bolívares · 0 % de recargo al pasajero · 5 municipios del Área Metropolitana</div>
        <Mountains className="mtn"/>
      </section>
      <AuthCard/>
    </div>
  </div>);
}

// ============ PWA del pasajero ============
function effProfile(u){return u.profile==='general'||u.verif==='ok'?u.profile:'general';}

function StatusBar(){const {online,clockV}=useApp();
  return <div className="statusbar"><span className="num">{fmtClock(modelNow())}</span><span className="flex items-center gap-1.5">{online?<><span className="text-[11px] font-extrabold">4G</span><Ic n="Wifi" s={14}/></>:<><span className="text-[11px] font-extrabold" style={{color:'var(--orange)'}}>Edge</span><Ic n="WifiOff" s={14}/></>}<span style={{width:22,height:11,border:'1.6px solid currentColor',borderRadius:4,display:'inline-block',position:'relative'}}><b style={{position:'absolute',inset:1.5,right:5,background:'currentColor',borderRadius:1.5}}/></span></span></div>;}

function PassengerApp({native=false}){
  const {tab,setTab,payOpen,voiceOpen,setVoiceOpen,rideOpen,eventsOpen,termId,reportOpen,sosOpen,setSosOpen,sos}=useApp();
  const anyOpen=payOpen||voiceOpen||rideOpen||eventsOpen||termId||reportOpen||sosOpen;
  const tabs=[['inicio','Inicio','Home'],['rutas','Rutas','Map'],['billetera','Billetera','Wallet'],['perfil','Perfil','User']];
  return(<div className={'phone'+(native?' native':'')+(tab==='inicio'?' on-home':'')} aria-label="PWA del pasajero">
    <div className="notch" aria-hidden="true"/>
    <StatusBar/>
    <div className="screen" id="pax-screen">
      {tab!=='inicio'&&<SectionHint k={tab}/>}
      {tab==='inicio'&&<HomeTab/>}
      {tab==='rutas'&&<RoutesTab/>}
      {tab==='billetera'&&<WalletTab/>}
      {tab==='perfil'&&<ProfileTab/>}
    </div>
    {!anyOpen&&<button data-tour="sos-fab" className={'sos-fab'+(sos&&sos.status==='active'?' live':'')} onClick={()=>setSosOpen(true)} aria-label="SOS: botón de emergencia">SOS</button>}
    {!anyOpen&&<button data-tour="voice-fab" className="fab" onClick={()=>setVoiceOpen(true)} aria-label="Habla y viaja: asistente de voz"><Ic n="Mic" s={26} sw={2.4}/></button>}
    <nav className="bnav" aria-label="Navegación">{tabs.map(([k,l,i])=><button key={k} data-tour={'tab-'+k} onClick={()=>setTab(k)} aria-current={tab===k?'page':undefined}><Ic n={i} s={21} sw={tab===k?2.4:2}/>{l}</button>)}</nav>
    {payOpen&&<PaySheet/>}
    {rideOpen&&<RideSheet/>}
    {eventsOpen&&<EventsSheet/>}
    {termId&&<TerminalSheet/>}
    {reportOpen&&<ReportSheet/>}
    {sosOpen&&<SosSheet/>}
    {voiceOpen&&<VoiceSheet/>}
  </div>);
}

function MetroAt({stop}){
  const {clockV}=useApp();const ls=routesAt(stop).filter(r=>r.metro);if(!ls.length)return null;const now=modelNow();
  return(<div className="mt-3.5 pt-3 border-t border-line grid gap-2">
    <div className="lbl flex items-center gap-1.5"><Ic n="Train" s={12}/>Metro en esta estación · {periodLabel(now)}</div>
    {ls.map(r=>{const i=r.stops.indexOf(stop);const a=metroNext(r,i,1,0),b=metroNext(r,i,-1,0);return(<div key={r.id} className="flex items-center gap-2.5 text-[12.5px]"><LineChip r={r} small/>
      <span className="flex-1 min-w-0 leading-tight">{!metroOpenNow(now)&&a.dep===Infinity&&b.dep===Infinity?<span className="text-muted">Cerrado · primer tren 05:30</span>:<>
        {a.bus&&<span className="block truncate">→ {r.P[r.P.length-1].n} <b className="num">{mins(a.dep)}</b></span>}{b.bus&&<span className="block truncate">→ {r.P[0].n} <b className="num">{mins(b.dep)}</b></span>}</>}</span>
      <span className="text-[11px] text-muted">cada {METRO_TT.hw[r.id][inPeak(now)?0:1]} min</span></div>);})}
  </div>);
}
function RideCard(){
  const {ride,buses,setRideOpen,endRide}=useApp();if(!ride)return null;const b=buses.find(x=>x.id===ride.busId);if(!b)return null;const r=RM[b.r];
  if(ride.status==='arrived')return(<div className="card p-4 soft-ok grid gap-2"><div className="font-extrabold flex items-center gap-1.5"><Ic n="CheckCircle2" s={18}/>Llegaste a {r.P[ride.at].n}</div><div className="text-[12.5px]">Bájate por la puerta trasera. ¡Buen viaje!</div><button className="btn-ghost py-2.5" onClick={endRide}>Terminar viaje</button></div>);
  const up=upcoming(b,r,1)[0];
  return(<button onClick={()=>setRideOpen(true)} className="card p-4 text-left shadow-soft" style={{borderColor:'var(--brand)',borderWidth:2}}>
    <div className="flex items-center gap-2"><span className="chip text-white" style={{background:'var(--brand)'}}><Ic n="Navigation" s={12}/>Viaje en curso</span><span className="text-[12px] text-muted">Unidad {b.unit} · {r.code}</span></div>
    <div className="mt-2 font-extrabold text-[15px] leading-snug">Próxima parada: {up?up.p.n:'terminal'}</div>
    <div className="text-[12px] text-muted">{up?mins(up.t)+' · ':''}{ride.req!=null?'Parada solicitada ✓':'Toca para ver tu ubicación y pedir la parada'}</div>
  </button>);
}
function RideSheet(){
  const {ride,buses,setRideOpen,requestStop,cancelStop,setRideDest,endRide,setSosOpen}=useApp();const openSOS=()=>setSosOpen(true);
  if(!ride)return null;const b=buses.find(x=>x.id===ride.busId);if(!b)return null;const r=RM[b.r];const pr=busProgress(b,r);const up=upcoming(b,r,16);const next=up[0];
  const prev=pr.prev!=null?r.P[pr.prev]:null;const at=pr.at!=null?r.P[pr.at]:null;const pos=posAt(r,pr.s);const toward=pr.dir>0?r.P[r.P.length-1].n:r.P[0].n;
  return(<div className="sheet-bg" onClick={e=>{if(e.target===e.currentTarget)setRideOpen(false);}}><div className="sheet" style={{maxHeight:'96%'}} role="dialog" aria-label="Viaje en tiempo real">
    <div className="grab"/>
    <div className="flex items-center justify-between mb-1"><h3 className="text-[18px] font-extrabold">Tu viaje en tiempo real</h3><button onClick={()=>setRideOpen(false)} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center" aria-label="Cerrar"><Ic n="X" s={17}/></button></div>
    <div className="text-[12px] text-muted mb-2.5 flex items-center gap-1.5 flex-wrap"><LineChip r={r} small/>Unidad {b.unit} · {r.name} · hacia {toward}</div>
    {ride.status==='arrived'?<div className="soft-ok rounded-2xl p-4 grid gap-2"><div className="font-extrabold text-[15px] flex items-center gap-1.5"><Ic n="CheckCircle2" s={18}/>Llegaste a {r.P[ride.at].n}</div><div className="text-[12.5px]">El chofer detuvo la unidad en tu parada. Bájate por la puerta trasera.</div></div>:<>
    {b.halted&&<div className="soft-bad rounded-2xl p-3 mb-2.5 text-[12.5px] font-semibold flex gap-2"><Ic n={INC_TYPES[b.halted].icon} s={18}/><span>{INC_TYPES[b.halted].label}: tu unidad está detenida. Puedes bajarte y tomar la siguiente unidad de la línea {r.code}; tu pasaje queda registrado.</span></div>}
    {routeIncidents(r).filter(x=>!INC_TYPES[x.type].bus).map(inc=><div key={inc.id} className="soft-warn rounded-2xl p-2.5 mb-2 text-[12px] font-semibold flex gap-2 items-center"><Ic n={INC_TYPES[inc.type].icon} s={16}/><span className="flex-1">{INC_TYPES[inc.type].label} · {inc.place} · {incImpact(inc,r)}</span></div>)}
    {!b.halted&&(b.delay||0)>=2&&<div className="text-[12px] font-semibold text-warnink mb-2">Retraso acumulado de la unidad: +{Math.round(b.delay)} min sobre el horario</div>}
    <MapView buses={buses} height={210} focusBus={b.id} meBus={b.id}/>
    <div className="rounded-2xl bg-card2 border border-line p-3 mt-3"><div className="lbl flex items-center gap-1.5"><Ic n="LocateFixed" s={12}/>Tu ubicación ahora · GPS de la unidad</div>
      <div className="font-bold text-[14px] mt-0.5 leading-snug">{at?`Detenido en ${at.n}`:prev&&next?`Entre ${prev.n} y ${next.p.n}`:next?`Saliendo hacia ${next.p.n}`:'Llegando a la terminal'}</div>
      <div className="text-[11.5px] text-muted mono mt-0.5">{next?`${Math.round(pr.distNext*1000)} m para ${next.p.n} · `:''}{pos[0].toFixed(5).replace('.',',')}, {pos[1].toFixed(5).replace('.',',')}</div></div>
    {ride.req!=null?<div className="soft-warn rounded-2xl p-3 mt-3 flex items-center gap-3"><Ic n="BellRing" s={20}/><div className="flex-1 min-w-0"><div className="font-extrabold text-[13.5px]">Parada solicitada: {r.P[ride.req].n}</div><div className="text-[12px]">El chofer fue notificado. Prepárate para bajar por la puerta trasera.</div></div><button className="text-[12px] font-bold underline" onClick={cancelStop}>Cancelar</button></div>
    :<button className="w-full mt-3 py-3.5 rounded-2xl font-extrabold text-white flex items-center justify-center gap-2" style={{background:'linear-gradient(135deg,var(--orange),#D9480F)'}} onClick={requestStop} disabled={!next}><Ic n="Bell" s={19}/>Pedir parada: {next?next.p.n:'—'}</button>}
    <label htmlFor="ride-dest" className="flex items-center gap-2 mt-3 text-[12.5px] font-semibold">Me bajo en
      <select id="ride-dest" value={ride.dest==null?'':ride.dest} onChange={e=>setRideDest(e.target.value===''?null:+e.target.value)} className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-line bg-card2 font-semibold"><option value="">Elegir parada…</option>{up.map(x=><option key={x.j} value={x.j}>{x.p.n} · {mins(x.t)}</option>)}</select></label>
    <p className="text-[11.5px] text-muted mt-1">{ride.dest!=null?`Pediremos la parada automáticamente al acercarnos a ${r.P[ride.dest].n} y te avisaremos por voz.`:'Elige tu parada y la app pedirá la parada por ti al acercarse.'}</p>
    <div className="lbl mt-3 mb-1.5">Próximas paradas</div>
    <ol className="grid">{prev&&<li className="flex gap-3 opacity-50"><span className="w-3.5 flex justify-center"><span className="w-2.5 h-2.5 rounded-full mt-1" style={{background:'var(--muted)'}}/></span><span className="text-[12.5px] pb-2">{prev.n} · pasada</span></li>}
      {up.map(({j,p:pp,t},ix)=><li key={j} className="flex gap-3"><div className="flex flex-col items-center w-3.5"><span className="w-3.5 h-3.5 rounded-full border-2 mt-0.5 flex-none" style={{borderColor:r.color,background:ix===0?r.color:'var(--card)'}}/>{ix<up.length-1&&<span className="w-0.5 flex-1" style={{background:r.color,opacity:.35}}/>}</div>
        <div className="pb-2.5 flex-1 min-w-0 flex items-start gap-2"><div className="flex-1 min-w-0"><div className={'text-[13px] leading-snug '+(ix===0?'font-extrabold':'font-semibold')}>{pp.n}</div>{pp.k&&<div className="flex gap-1 mt-0.5 flex-wrap">{routesAt(pp.k).filter(x=>x.id!==r.id).map(x=><LineChip key={x.id} r={x} small/>)}</div>}</div>
          {ride.req===j&&<Ic n="BellRing" s={14} className="text-orange"/>}{ride.dest===j&&<Ic n="Flag" s={14} className="text-brand"/>}<span className="mono text-[12px] text-muted">{mins(t)}</span></div></li>)}</ol></>}
    <div className="grid grid-cols-2 gap-2 mt-2"><button className="btn-ghost py-3" onClick={endRide}>Terminar viaje</button><button className="py-3 rounded-2xl font-extrabold text-white" style={{background:'#B91C1C'}} onClick={()=>{setRideOpen(false);openSOS();}}>SOS</button></div>
  </div></div>);
}
function IncidentRow({inc,rs,rel,onResolve,onVote,voted}){const T=INC_TYPES[inc.type];const age=Math.max(0,Math.round(simMin()-inc.start));const left=Math.max(1,Math.round(inc.end-simMin()));
  return(<li className="flex gap-2.5 items-start">
    <span className="w-8 h-8 rounded-xl grid place-items-center text-white flex-none" style={{background:T.color}}><Ic n={T.icon} s={16}/></span>
    <div className="flex-1 min-w-0"><div className="text-[13px] font-bold leading-snug">{T.label}{rel&&<span className="chip soft-warn ml-1.5" style={{padding:'0 6px'}}>tu zona</span>}</div>
      <div className="text-[11.5px] text-muted leading-snug">{inc.unit?`Unidad ${inc.unit} · `:''}{inc.place} · hace {age} min · ~{left} min restantes</div>
      {rs&&rs.length>0&&<div className="flex gap-1 mt-1 flex-wrap">{rs.slice(0,4).map(r=><span key={r.id} className="chip bg-card2 border border-line gap-1" style={{padding:'1px 7px 1px 2px'}}><LineChip r={r} small/>{incImpact(inc,r)}</span>)}</div>}
      {!T.wide&&!T.bus&&!T.metro&&inc.confirmed!==false&&incRoadNames(inc).length>0&&<div className="text-[11px] text-ink mt-0.5"><b>Vías afectadas:</b> {incRoadNames(inc).slice(0,3).join(' · ')}</div>}
      {inc.scheduled&&<div className="text-[11px] text-muted mt-0.5">Programado {fmtClock(inc.from)} – {fmtClock(inc.to)}</div>}
      <div className="text-[10.5px] text-muted mt-0.5">Fuente: {inc.by||T.src}{inc.crowd?` · ${inc.confirmed===false?'por confirmar':'confirmado'} · ${inc.up||1} ${(inc.up||1)===1?'reporte':'confirmaciones'}`:''}{inc.down?` · ${inc.down} dicen que ya no está`:''}</div>
      {onVote&&!T.bus&&!T.metro&&!inc.scheduled&&<div className="flex gap-1.5 mt-1.5">{voted?<span className="text-[11px] text-muted">Gracias por tu voto</span>:<><button onClick={()=>onVote(inc.id,true)} className="chip bg-card2 border border-line"><Ic n="ThumbsUp" s={12}/>Sigue ahí</button><button onClick={()=>onVote(inc.id,false)} className="chip bg-card2 border border-line"><Ic n="ThumbsDown" s={12}/>Ya no está</button></>}</div>}
    </div>
    {onResolve&&<button onClick={()=>onResolve(inc.id)} className="text-[11.5px] font-bold text-brand underline flex-none">Resolver</button>}
  </li>);}
function ServiceAlerts({compact}){
  const {here,setTab,incV}=useApp();const act=activeIncidents();const m=modelNow();const tc=todCong(m);
  const mine=new Set(routesAt(here).map(r=>r.id));
  const items=act.map(inc=>{const rs=ROUTES.filter(r=>routeIncidents(r).some(x=>x.id===inc.id));return{inc,rs,rel:rs.some(r=>mine.has(r.id))};}).sort((a,b)=>b.rel-a.rel);
  return(<div className="card p-4">
    <div className="flex items-center justify-between gap-2 mb-2"><div className="lbl flex items-center gap-1.5"><Ic n="AlertTriangle" s={12}/>Alertas de servicio{act.length?` · ${act.length}`:''}</div><span className="chip" style={{background:congColor(tc),color:'#fff',padding:'2px 8px'}}>Tráfico {congLabel(tc).toLowerCase()}</span></div>
    {items.length?<ul className="grid gap-2.5">{items.slice(0,compact?3:30).map(({inc,rs,rel})=><IncidentRow key={inc.id} inc={inc} rs={rs} rel={rel}/>)}</ul>:<p className="text-[12.5px] text-muted">Sin eventualidades reportadas. Los tiempos ya incluyen el tráfico de la hora.</p>}
    {compact&&items.length>3&&<button className="text-[12px] font-bold text-brand mt-2" onClick={()=>setTab('rutas')}>Ver {items.length-3} más en Rutas</button>}
  </div>);
}
// ---------- Clima del día ----------
function WxChip(){const x=wxNow();return <span className="chip bg-card2 border border-line text-ink"><Ic n={wxIcon(x)} s={13}/>{x.t}° · lluvia {x.pp} %</span>;}
function WeatherCard(){
  const {wxV,clockV}=useApp();const h=Math.floor(modelNow()/60);const H=WX.hours;const cur=H[h]||H[0];const lab=WX_INFO(cur.code)[0];
  const slots=[6,9,12,15,18,21].map(x=>H[x]);const curSlot=slots.findIndex(x=>h>=x.h&&h<x.h+3);
  const soon=H.slice(h+1,h+5).find(x=>x.pp>=60);const ts=H.map(x=>x.t);
  return(<div className="card p-4">
    <div className="flex items-center justify-between mb-2"><div className="lbl flex items-center gap-1.5"><Ic n="Thermometer" s={12}/>Clima en Caracas · hoy</div><span className="text-[11px] text-muted num">máx {Math.max(...ts)}° · mín {Math.min(...ts)}°</span></div>
    <div className="flex items-center gap-3"><Ic n={wxIcon(cur)} s={40} className="text-brand"/><div><div className="text-[28px] font-extrabold num leading-none">{cur.t}°C</div><div className="text-[12.5px] text-muted">{lab} · probabilidad de lluvia {cur.pp} %</div></div></div>
    <ol className="grid grid-cols-6 gap-1 mt-3">{slots.map((x,i)=><li key={i} className={'rounded-xl py-2 text-center '+(i===curSlot?'bg-soft':'bg-card2')} style={i===curSlot?{outline:'2px solid var(--brand)'}:(x.h+3<=h?{opacity:.55}:{})}><div className="text-[10px] font-bold text-muted num">{i===curSlot?'Ahora':String(x.h).padStart(2,'0')+':00'}</div><span className="flex justify-center my-1"><Ic n={wxIcon(x)} s={18}/></span><div className="text-[12.5px] font-extrabold num">{x.t}°</div><div className="text-[10px] num font-semibold" style={{color:'var(--blue)'}}>{x.pp} %</div></li>)}</ol>
    {soon&&<p className="text-[12px] font-semibold mt-2.5 soft-warn rounded-xl px-2.5 py-1.5">Lluvia probable hacia las {String(soon.h).padStart(2,'0')}:00 ({soon.pp} %): espera más tráfico y sal con tiempo.</p>}
    <p className="text-[10.5px] text-muted mt-2">Pronóstico general del día para el valle de Caracas (no por parada) · {WX.src==='open-meteo'?'Fuente: Open-Meteo, actualizado hoy':'Estimado con la climatología de la temporada (sin conexión al servicio de pronóstico)'}</p>
  </div>);
}
// ---------- Reportes ciudadanos ----------
const REPORT_TYPES=[['accidente','Accidente'],['tranca','Tranca'],['incendio','Incendio'],['protesta','Protesta'],['evento','Evento / actividad'],['lluvia','Vía anegada'],['obras','Obras / hueco'],['alcabala','Alcabala']];
function ReportSheet(){
  const {setReportOpen,submitReport,ride,buses,here}=useApp();const [type,setType]=useState('accidente');const [pin,setPin]=useState(null);const [note,setNote]=useState('');
  let auto={ll:NODES[here].ll,label:'Tu parada: '+NODES[here].n};
  if(ride&&ride.status==='onboard'){const b=buses.find(x=>x.id===ride.busId);if(b){const r=RM[b.r];auto={ll:posAt(r,sOf(b,r)),label:'Tu ubicación (GPS de la Unidad '+b.unit+')'};}}
  const ll=pin||auto.ll;
  return(<div className="sheet-bg" onClick={e=>{if(e.target===e.currentTarget)setReportOpen(false);}}><div className="sheet" style={{maxHeight:'96%'}} role="dialog" aria-label="Reportar un percance">
    <div className="grab"/>
    <div className="flex items-center justify-between mb-2"><h3 className="text-[18px] font-extrabold flex items-center gap-2"><Ic n="Megaphone" s={18} className="text-orange"/>Reportar un percance</h3><button onClick={()=>setReportOpen(false)} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center" aria-label="Cerrar"><Ic n="X" s={17}/></button></div>
    <div className="grid grid-cols-4 gap-1.5">{REPORT_TYPES.map(([k,l])=><button key={k} onClick={()=>setType(k)} aria-pressed={type===k} className={'rounded-xl border p-2 flex flex-col items-center gap-1 text-[11px] font-bold leading-tight text-center '+(type===k?'border-brand bg-soft':'border-line bg-card2')}><span className="w-7 h-7 rounded-lg grid place-items-center text-white" style={{background:INC_TYPES[k].color}}><Ic n={INC_TYPES[k].icon} s={15}/></span>{l}</button>)}</div>
    <div className="flex items-center justify-between mt-3 mb-1.5 gap-2"><div className="lbl">¿Dónde ocurre?</div>{pin?<button className="text-[12px] font-bold text-brand" onClick={()=>setPin(null)}>Usar mi ubicación</button>:<span className="text-[11.5px] text-muted">Toca el mapa para moverlo</span>}</div>
    <MapView buses={buses} height={190} center={ll} zoom={14} pin={ll} onMapClick={setPin}/>
    <div className="text-[12px] mt-1.5"><b>{pin?'Punto elegido':auto.label}</b> · cerca de {placeName(ll)}</div>
    <label htmlFor="rep-note" className="grid gap-1 mt-2.5 text-[12px] font-semibold">Detalle (opcional)<textarea id="rep-note" rows="2" value={note} onChange={e=>setNote(e.target.value)} placeholder="Ej.: choque en el canal derecho, hay humo…" className="px-3 py-2 rounded-xl border border-line bg-card2 font-medium"/></label>
    <p className="text-[11.5px] text-muted mt-2">Tu reporte aparece como “por confirmar” hasta que otras 2 personas o un chofer lo confirmen; recién entonces afecta los tiempos y las rutas. No incluyas datos personales.</p>
    <button className="btn-brand w-full py-3 mt-2.5 flex items-center justify-center gap-2" onClick={()=>{submitReport(type,ll,note);setReportOpen(false);}}><Ic n="Send" s={16}/>Enviar reporte</button>
  </div></div>);
}
// ---------- Mapa de eventos ----------
function EventsSheet(){
  const {setEventsOpen,setReportOpen,pubBuses,votes,vote,incV,clockV}=useApp();const [priv,setPriv]=useState(false);const [flt,setFlt]=useState('todos');
  const m=modelNow();const act=activeIncidents();
  const F={todos:()=>true,trancas:x=>['accidente','tranca','alcabala','obras','lluvia'].includes(x.type),cierres:x=>!!INC_TYPES[x.type].closure,incendios:x=>x.type==='incendio',eventos:x=>x.type==='evento',transporte:x=>!!(INC_TYPES[x.type].bus||INC_TYPES[x.type].metro)};
  const list=act.filter(F[flt]);const up=upcomingSched(m);
  return(<div className="sheet-bg" onClick={e=>{if(e.target===e.currentTarget)setEventsOpen(false);}}><div className="sheet" style={{maxHeight:'97%'}} role="dialog" aria-label="Eventos en la ciudad">
    <div className="grab"/>
    <div className="flex items-center justify-between mb-1"><h3 className="text-[18px] font-extrabold flex items-center gap-2"><Ic n="AlertTriangle" s={18} className="text-orange"/>Eventos en la ciudad</h3><button onClick={()=>setEventsOpen(false)} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center" aria-label="Cerrar"><Ic n="X" s={17}/></button></div>
    <p className="text-[12px] text-muted mb-2">Trancas, incendios, festivales y cierres en tiempo real · {fmtClock(m)}</p>
    <label className="flex items-center gap-2.5 rounded-xl bg-card2 border border-line px-3 py-2 mb-2.5 text-[12.5px] font-semibold"><Ic n="Car" s={16}/><span className="flex-1">Vista para vehículo particular<span className="block text-[11px] text-muted font-medium">Oculta buses y Metro; muestra tráfico, cierres y autopistas afectadas</span></span>
      <button role="switch" aria-checked={priv} onClick={()=>setPriv(!priv)} className="w-11 h-6 rounded-full relative flex-none transition" style={{background:priv?'var(--brand)':'var(--line)'}}><span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all" style={{left:priv?22:2}}/></button></label>
    <MapView buses={pubBuses} height={290} privateMode={priv}/>
    <div className="flex gap-1.5 flex-wrap my-2.5">{[['todos','Todos'],['trancas','Tráfico'],['cierres','Cierres'],['incendios','Incendios'],['eventos','Eventos'],['transporte','Transporte']].map(([k,l])=><button key={k} onClick={()=>setFlt(k)} aria-pressed={flt===k} className={'chip border '+(flt===k?'bg-soft text-brand border-transparent':'bg-card2 border-line text-muted')}>{l} · {act.filter(F[k]).length}</button>)}</div>
    {list.length?<ul className="grid gap-3">{list.map(inc=><IncidentRow key={inc.id} inc={inc} rs={ROUTES.filter(r=>routeIncidents(r).some(x=>x.id===inc.id))} onVote={vote} voted={votes.includes(inc.id)}/>)}</ul>:<p className="text-[12.5px] text-muted">Nada que reportar en esta categoría.</p>}
    {up.length>0&&<><div className="lbl mt-3.5 mb-1.5 flex items-center gap-1.5"><Ic n="Calendar" s={12}/>Más tarde hoy</div><ul className="grid gap-1.5">{up.map(e=><li key={e.sid} className="flex items-center gap-2.5 text-[12.5px] rounded-xl bg-card2 border border-line px-2.5 py-2"><span className="mono font-bold text-[11.5px] w-[92px] flex-none">{fmtClock(e.from)}–{fmtClock(e.to)}</span><span className="flex-1 min-w-0">{e.name}</span><Ic n={INC_TYPES[e.type].icon} s={15}/></li>)}</ul></>}
    <button className="btn-brand w-full py-3 mt-3 flex items-center justify-center gap-2" onClick={()=>{setEventsOpen(false);setReportOpen(true);}}><Ic n="Megaphone" s={16}/>Reportar un percance</button>
  </div></div>);
}
// ---------- Terminales ----------
function TerminalsTeaser(){const {setTermId,setEventsOpen}=useApp();
  return(<div className="grid gap-2 mt-1">
    <div className="flex items-center justify-between"><div className="lbl flex items-center gap-1.5"><Ic n="Building2" s={12}/>Terminales principales</div><button className="text-[12px] font-bold text-brand" onClick={()=>setTermId('list')}>Ver los {TERMINALS.length}</button></div>
    <div className="grid grid-cols-2 gap-2">{TERMINALS.slice(0,4).map(t=><button key={t.id} onClick={()=>setTermId(t.id)} className="card p-3 text-left"><div className="font-bold text-[12.5px] leading-snug">{t.name}</div><div className="text-[11px] text-muted mt-0.5">{routesAt(t.node).length+t.ext.length} rutas · {MUNI[t.muni].name}</div></button>)}</div>
    <button className="btn-ghost py-2.5 flex items-center justify-center gap-2 text-[13px]" onClick={()=>setEventsOpen(true)}><Ic n="AlertTriangle" s={15}/>Mapa de eventos y trancas</button>
  </div>);}
const KIND_LBL={metrobus:'Metrobús',suburbana:'Suburbana',privada:'Asociación / línea privada'};
function TerminalSheet(){
  const {termId,setTermId,pubBuses,clockV}=useApp();const t=TERMINALS.find(x=>x.id===termId);const m=modelNow();
  const close=()=>setTermId(null);
  const near=t?activeIncidents().filter(x=>!INC_TYPES[x.type].bus&&hav(x.ll,NODES[t.node].ll)<Math.max(0.9,x.radius)):[];
  return(<div className="sheet-bg" onClick={e=>{if(e.target===e.currentTarget)close();}}><div className="sheet" style={{maxHeight:'97%'}} role="dialog" aria-label="Terminales">
    <div className="grab"/>
    {!t?<>
      <div className="flex items-center justify-between mb-1"><h3 className="text-[18px] font-extrabold flex items-center gap-2"><Ic n="Building2" s={18} className="text-brand"/>Terminales de Caracas</h3><button onClick={close} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center" aria-label="Cerrar"><Ic n="X" s={17}/></button></div>
      <p className="text-[12px] text-muted mb-2.5">Rutas que salen de cada terminal, con datos en vivo cuando la línea está en RutApp.</p>
      <ul className="grid gap-2">{TERMINALS.map(x=>{const nb=activeIncidents().filter(i=>!INC_TYPES[i.type].bus&&hav(i.ll,NODES[x.node].ll)<Math.max(0.9,i.radius)).length;return(<li key={x.id}><button onClick={()=>setTermId(x.id)} className="card w-full p-3 text-left flex items-center gap-3"><span className="w-10 h-10 rounded-xl grid place-items-center bg-soft text-brand flex-none"><Ic n="Building2" s={19}/></span><span className="flex-1 min-w-0"><span className="block font-bold text-[13px] leading-snug">{x.name}</span><span className="block text-[11.5px] text-muted">{MUNI[x.muni].name} · {routesAt(x.node).length} en vivo · {x.ext.length} más</span></span>{nb>0&&<span className="chip soft-warn">{nb} alerta{nb>1?'s':''}</span>}<Ic n="ChevronRight" s={16} className="text-muted"/></button></li>);})}</ul>
    </>:<>
      <div className="flex items-center gap-2 mb-1"><button onClick={()=>setTermId('list')} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center flex-none" aria-label="Volver a la lista"><Ic n="ChevronRight" s={17} className="rotate-180"/></button><h3 className="text-[17px] font-extrabold leading-tight flex-1">{t.name}</h3><button onClick={close} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center flex-none" aria-label="Cerrar"><Ic n="X" s={17}/></button></div>
      <div className="flex gap-1.5 mb-2"><span className="chip bg-soft text-brand">{MUNI[t.muni].name}</span><span className="chip bg-card2 border border-line">{fmtClock(m)} · {periodLabel(m)}</span></div>
      <p className="text-[12.5px] text-muted mb-2.5 leading-snug">{t.note}</p>
      <MapView buses={pubBuses} height={180} center={NODES[t.node].ll} zoom={15}/>
      {near.length>0&&<div className="mt-2.5 grid gap-2">{near.map(inc=><div key={inc.id} className="soft-warn rounded-xl px-2.5 py-2 text-[12px] font-semibold flex items-center gap-2"><Ic n={INC_TYPES[inc.type].icon} s={15}/>{INC_TYPES[inc.type].label} · {inc.place}</div>)}</div>}
      <div className="lbl mt-3 mb-1.5">En RutApp · en vivo</div>
      <ul className="grid gap-1.5">{routesAt(t.node).map(r=>{const i=r.stops.indexOf(t.node);
        if(r.metro){const a=metroNext(r,i,1,0),b=metroNext(r,i,-1,0);return <li key={r.id} className="flex items-center gap-2.5 rounded-xl bg-card2 border border-line px-2.5 py-2 text-[12px]"><LineChip r={r} small/><span className="flex-1 min-w-0 leading-tight"><b className="block truncate">{r.name}</b>{a.bus?`→ ${r.P[r.P.length-1].n} ${mins(a.dep)}`:''}{a.bus&&b.bus?' · ':''}{b.bus?`→ ${r.P[0].n} ${mins(b.dep)}`:''}{!a.bus&&!b.bus?'Sin servicio ahora':''}</span></li>;}
        const nb=nextBusAt(pubBuses,r.id,t.node);const o=nb?occ(nb.b.pax,r.cap):null;return <li key={r.id} className="flex items-center gap-2.5 rounded-xl bg-card2 border border-line px-2.5 py-2 text-[12px]"><LineChip r={r} small/><span className="flex-1 min-w-0 leading-tight"><b className="block truncate">{r.name}</b>{nb?`Unidad ${nb.b.unit} · ${mins(nb.t)}${(nb.b.delay||0)>=2?` · +${Math.round(nb.b.delay)} min de retraso`:''}`:'Fuera de servicio'}</span>{o&&<OccPill o={o} compact/>}</li>;})}
        {routesAt(t.node).length===0&&<li className="text-[12px] text-muted">Ninguna línea de la demo pasa por este terminal todavía.</li>}</ul>
      <div className="lbl mt-3 mb-1.5">Otras rutas que salen del terminal</div>
      <ul className="grid gap-1.5">{t.ext.map((x,ix)=>{const d=extDeps(x,m);return <li key={x[0]} className="rounded-xl border border-line px-2.5 py-2 text-[12px]"><div className="flex items-center gap-2"><span className="line-chip" style={{background:x[3]==='metrobus'?'#1D4ED8':x[3]==='suburbana'?'#7C3AED':'#475569',height:20,minWidth:30,fontSize:10.5}}>{x[0]}</span><b className="flex-1 min-w-0 leading-snug">{x[2]}</b><span className="text-[10.5px] text-muted flex-none">Andén {ix+1}</span></div>
        <div className="text-[11px] text-muted mt-0.5">{x[1]} · {KIND_LBL[x[3]]} · cada ~{x[4]} min{x[5]?` · ${fmtClock(x[5][0])}–${fmtClock(x[5][1])}`:''}</div>
        <div className="flex gap-1.5 mt-1 flex-wrap">{d.length?d.map(v=><span key={v} className="chip bg-card2 border border-line num" style={{padding:'1px 7px'}}>{fmtClock(v)}</span>):<span className="text-[11px] text-muted">Sin salidas a esta hora</span>}{d.length>0&&<span className="text-[10.5px] text-muted self-center">estimadas</span>}</div></li>;})}</ul>
      <p className="text-[10.5px] text-muted mt-2.5">Fuente: Fases II y III (catastro de terminales y líneas) y catálogo de rutas. Las salidas de las rutas que aún no están en la plataforma se estiman por frecuencia típica; se reemplazarán con el levantamiento de la Fase 4.</p>
    </>}
  </div></div>);
}
// ---------- Botón SOS ----------
const SOS_TYPES=[['medica','Emergencia médica','HeartPulse'],['robo','Robo o asalto','ShieldAlert'],['acoso','Acoso','Hand'],['accidente','Accidente','Car'],['otro','Otra emergencia','Siren']];
function SosSheet(){
  const {sos,sendSOS,closeSOS,setSosOpen,user}=useApp();const [type,setType]=useState('medica');const [silent,setSilent]=useState(false);const [hold,setHold]=useState(0);const tm=useRef(null);
  const start=()=>{const t0=Date.now();clearInterval(tm.current);tm.current=setInterval(()=>{const pr=Math.min(1,(Date.now()-t0)/1500);setHold(pr);if(pr>=1){clearInterval(tm.current);setHold(0);sendSOS(type,silent);}},40);};
  const stop=()=>{clearInterval(tm.current);setHold(0);};useEffect(()=>()=>clearInterval(tm.current),[]);
  const active=sos&&sos.status==='active';const done=sos&&sos.status!=='active'&&Date.now()-sos.ts<10*60000;
  return(<div className="sheet-bg" onClick={e=>{if(e.target===e.currentTarget)setSosOpen(false);}}><div className="sheet" style={{maxHeight:'97%'}} role="dialog" aria-label="Emergencia SOS">
    <div className="grab"/>
    <div className="flex items-center justify-between mb-2"><h3 className="text-[18px] font-extrabold flex items-center gap-2" style={{color:'var(--bad-ink)'}}><Ic n="Siren" s={19}/>SOS · emergencia</h3><button onClick={()=>setSosOpen(false)} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center" aria-label="Cerrar"><Ic n="X" s={17}/></button></div>
    {active||done?<>
      <div className={'rounded-2xl p-3.5 '+(active?'sos-live':'soft-ok')}><div className="font-extrabold text-[15px]">{active?(sos.silent?'Alerta silenciosa activa':'Alerta SOS activa'):sos.status==='cancelled'?'Alerta cancelada':'Alerta cerrada'} · {sos.label}</div><div className="text-[12px] mt-0.5 opacity-90">{sos.place}</div><div className="mono text-[11px] mt-0.5 opacity-80">{sos.ll[0].toFixed(5)}, {sos.ll[1].toFixed(5)} · {hhmm(sos.ts)}</div></div>
      <ol className="grid gap-1.5 mt-3">{sos.steps.map((s,i)=><li key={i} className="flex gap-2 text-[12.5px]"><Ic n="CheckCircle2" s={15} className="text-okink flex-none mt-0.5"/><span className="flex-1">{s.t}</span><span className="mono text-[11px] text-muted">{hhmm(s.ts)}</span></li>)}</ol>
      {active&&<><div className="flex gap-2 flex-wrap mt-3"><span className="chip soft-ok"><Ic n="Radio" s={12}/>Compartiendo ubicación en vivo</span><span className="chip bg-card2 border border-line"><Ic n="UserCheck" s={12}/>Contacto: {user.trusted||'Familiar · 0414-555 0199'}</span></div>
        <a href="tel:911" className="mt-3 w-full py-3 rounded-2xl font-extrabold text-white flex items-center justify-center gap-2" style={{background:'#B91C1C'}}><Ic n="Phone" s={17}/>Llamar al 911 (VEN 911)</a>
        <div className="grid grid-cols-2 gap-2 mt-2"><button className="btn-ghost py-2.5 text-[12.5px]" onClick={()=>closeSOS('safe')}>Estoy a salvo</button><button className="btn-ghost py-2.5 text-[12.5px]" onClick={()=>closeSOS('cancel')}>Cancelar (fue un error)</button></div></>}
    </>:<>
      <div className="lbl mb-1.5">¿Qué está pasando?</div>
      <div className="grid grid-cols-2 gap-1.5">{SOS_TYPES.map(([k,l,ic])=><button key={k} onClick={()=>{setType(k);if(k==='robo')setSilent(true);}} aria-pressed={type===k} className={'rounded-xl border px-2.5 py-2 flex items-center gap-2 text-[12.5px] font-bold text-left '+(type===k?'border-transparent soft-bad':'border-line bg-card2')}><Ic n={ic} s={16}/>{l}</button>)}</div>
      <label className="flex items-center gap-2.5 rounded-xl bg-card2 border border-line px-3 py-2 mt-2.5 text-[12.5px] font-semibold"><span className="flex-1">Alerta silenciosa<span className="block text-[11px] text-muted font-medium">El teléfono no suena; el chofer recibe un aviso discreto</span></span>
        <button role="switch" aria-checked={silent} onClick={()=>setSilent(!silent)} className="w-11 h-6 rounded-full relative flex-none transition" style={{background:silent?'#B91C1C':'var(--line)'}}><span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all" style={{left:silent?22:2}}/></button></label>
      <div className="flex flex-col items-center my-4">
        <button className="sos-hold" style={{'--p':hold*360+'deg'}} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onKeyDown={e=>{if((e.key==='Enter'||e.key===' ')&&!e.repeat){e.preventDefault();start();}}} onKeyUp={stop} aria-label="Mantén presionado para enviar la alerta SOS"><span>SOS</span></button>
        <div className="text-[12.5px] font-bold mt-2">Mantén presionado 1,5 s para enviar</div>
      </div>
      <p className="text-[11.5px] text-muted leading-snug">Se envía tu ubicación GPS{' '}(o la de la unidad si vas a bordo), la línea y la unidad, tu nombre y perfil al centro de control de RutApp, al chofer y a tu contacto de confianza. Demostración: no se contacta a ningún servicio real.</p>
    </>}
  </div></div>);
}
function NextBusCard(){
  const {here,setHere,online,liveUnits,consolidatedMeta,setTab}=useApp();
  const primaryLive=(liveUnits||[]).find(u=>u.unit_id==='U-01')||(liveUnits||[])[0]||null;
  const routesHere=routesAt(here);
  return(<div className="card p-4 shadow-soft">
    <div className="flex items-center justify-between gap-2 mb-3"><label htmlFor="my-stop" className="lbl flex items-center gap-1.5 min-w-0">Tu parada
      <select id="my-stop" value={here} onChange={e=>setHere(e.target.value)} className="normal-case tracking-normal text-[12px] font-bold text-ink bg-card2 border border-line rounded-lg px-1.5 py-1 min-w-0">{NODE_KEYS.map(k=><option key={k} value={k}>{NODES[k].n}{NODES[k].metro?' · Metro':''}</option>)}</select></label>
      {online?<span className="chip soft-ok"><Ic n="Radio" s={12}/>En línea</span>:<span className="chip" style={{background:'var(--orange-soft)',color:'var(--orange)'}}><Ic n="Database" s={12}/>Offline</span>}</div>
    <div className="flex items-center gap-3">
      <div className="w-12 h-12 rounded-2xl grid place-items-center text-white flex-none" style={{background:primaryLive&&!primaryLive.stale?'#059669':'var(--brand)'}}><Ic n="Radio" s={22}/></div>
      <div className="min-w-0 flex-1">
        <div className="font-extrabold text-[15px] leading-tight">{primaryLive?`Unidad GPS real ${primaryLive.unit_id}`:'Solo unidades GPS reales'}</div>
        <div className="text-[12px] text-muted truncate">{primaryLive?`${Math.round(Number(primaryLive.speed_kmh||0))} km/h · hace ${Math.max(0,Math.round(primaryLive.age_sec||0))}s`:`${consolidatedMeta.total_rutas||280} rutas consolidadas · ${consolidatedMeta.total_paradas||2619} paradas`}</div>
      </div>
    </div>
    <MetroAt stop={here}/>
    {routesHere.length>0&&<div className="mt-3 pt-3 border-t border-line grid gap-1.5">
      <div className="lbl">Corredores que pasan por {NODES[here].n}</div>
      {routesHere.map(r=>(<button key={r.id} onClick={()=>setTab('rutas')} className="flex items-center gap-2.5 text-left"><LineChip r={r} small/><span className="flex-1 min-w-0 text-[12.5px] font-semibold truncate">{r.name}</span><span className="text-[11px] text-muted">{r.P.length} paradas</span></button>))}
    </div>}
  </div>);
}

function PriorityStopCard(){
  const {user,prio,requestPriority,cancelPriority,here,buses,kitId}=useApp();
  if(!SOCIAL.includes(user.profile))return null;
  const kit=buses.find(b=>b.id===kitId);
  if(!kit){
    return(<div className="card p-4 grid gap-2">
      <div className="font-extrabold text-[14px] flex items-center gap-2"><Ic n="Accessibility" s={17} className="text-brand"/>Parada prioritaria</div>
      <p className="text-[12px] text-muted">Se activa automáticamente cuando una unidad equipada con GPS real esté operando en tu ruta.</p>
    </div>);
  }
  const ok=user.verif==='ok';const r=RM[kit.r];const i=r.stops.indexOf(here);
  const mine=prio&&prio.uid===user.id?prio:null;
  if(mine&&mine.status==='pending'){const eta=etaAny(kit,r,r.stops.indexOf(mine.stop));return(<div className="card p-4 grid gap-2" style={{borderColor:'var(--orange)',borderWidth:2}} aria-live="polite">
    <div className="flex items-center gap-2 font-extrabold"><Ic n="BellRing" s={18} className="text-orange animate-pulse"/>Parada prioritaria solicitada</div>
    <p className="text-[12.5px] text-muted">El chofer de la Unidad {kit.unit} recibió tu aviso en {NODES[mine.stop].n}. Llega en <b className="text-ink">{mins(eta)}</b>. La detención queda registrada por GPS.</p>
    <button className="btn-ghost py-2 text-[12.5px]" onClick={cancelPriority}>Cancelar solicitud</button></div>);}
  return(<div className="card p-4 grid gap-2.5">
    {mine&&mine.status==='fulfilled'&&<div className="soft-ok rounded-xl px-3 py-2 text-[12.5px] font-semibold flex gap-1.5"><Ic n="CheckCircle2" s={16}/>La Unidad {kit.unit} cumplió tu parada prioritaria en {NODES[mine.stop].n}.</div>}
    {mine&&mine.status==='omitted'&&<div className="soft-bad rounded-xl px-3 py-2 text-[12.5px] font-semibold flex gap-1.5"><Ic n="ShieldAlert" s={16}/>La unidad omitió tu parada. Se envió un reporte de infracción a INTT / Alcaldía ({mine.ticket}).</div>}
    <button className="py-3.5 rounded-2xl font-extrabold text-white flex items-center justify-center gap-2" style={{background:'linear-gradient(135deg,var(--orange),#D9480F)'}} onClick={requestPriority} disabled={!ok||i<0}><Ic n="Bell" s={19}/>Solicitar Parada Prioritaria Aquí</button>
    <p className="text-[11.5px] text-muted">{!ok?'Disponible cuando tu perfil esté verificado.':i<0?'Elige una parada de la línea de la Unidad '+kit.unit+'.':`Avisa al chofer de la Unidad ${kit.unit} que esperas en ${NODES[here].n} como pasajero ${PROFILES[user.profile].label.toLowerCase()}. Negar el servicio genera una alerta de infracción.`}</p>
  </div>);
}

function SubHeader({title,sub,onBack,right}){
  return(<div className="sub-top">
    <button onClick={onBack} className="sub-back" aria-label="Volver"><Ic n="ArrowLeft" s={18}/></button>
    <div className="min-w-0 flex-1"><h2 className="text-[18px] font-extrabold leading-tight truncate">{title}</h2>{sub&&<div className="text-[12px] text-muted truncate">{sub}</div>}</div>
    {right}
  </div>);
}

function normSearch(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();}
function nearestNodeKey(lat,lng){let best='chacao',bestD=Infinity;for(const [k,n] of Object.entries(NODES)){const d=hav([lat,lng],n.ll);if(d<bestD){bestD=d;best=k;}}return best;}

function parseCoordsInput(q){
  const m=String(q||'').trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if(!m)return null;
  const lat=Number(m[1]),lng=Number(m[2]);
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;
  if(lat<10.25||lat>10.65||lng<-67.25||lng>-66.6)return null;
  return {lat,lng};
}

function GlobalSearchBar({className='card shadow-soft flex items-center gap-2 p-2 pl-2.5',placeholder='Buscar cualquier lugar de Caracas o cualquiera de las 280 rutas…'}){
  const {setTab,setVoiceOpen,here,setTrip,setRouteFilter,postgisRoutes,consolidatedRoutes,consolidatedMeta,setExtraGeoRoute,openConsolidatedRoute,locateAndGuide,setTermId,toast}=useApp();
  const [query,setQuery]=useState('');
  const [open,setOpen]=useState(false);
  const [geoPlaces,setGeoPlaces]=useState([]);
  const [geoLoading,setGeoLoading]=useState(false);
  const boxRef=useRef(null);

  useEffect(()=>{
    const onDoc=e=>{if(boxRef.current&&!boxRef.current.contains(e.target))setOpen(false);};
    document.addEventListener('mousedown',onDoc);
    return()=>document.removeEventListener('mousedown',onDoc);
  },[]);

  useEffect(()=>{
    const q=query.trim();
    if(q.length<2){setGeoPlaces([]);setGeoLoading(false);return;}
    if(parseCoordsInput(q)){setGeoPlaces([]);setGeoLoading(false);return;}
    const ctrl=new AbortController();
    setGeoLoading(true);
    const t=setTimeout(()=>{
      fetch(`/api/geocode?q=${encodeURIComponent(q)}`,{credentials:'include',signal:ctrl.signal})
        .then(r=>r.ok?r.json():null)
        .then(d=>{if(d&&Array.isArray(d.results))setGeoPlaces(d.results);setGeoLoading(false);})
        .catch(()=>{setGeoLoading(false);});
    },220);
    return()=>{clearTimeout(t);ctrl.abort();};
  },[query]);

  const results=useMemo(()=>{
    const q=normSearch(query);
    const tokens=q?q.split(/\s+/).filter(Boolean):[];
    const coords=parseCoordsInput(query);

    // 1. Todas las rutas consolidadas (280 de rutas_caracas_consolidado.geojson) + Metro/base
    const allRoutesMap=new Map();
    (consolidatedRoutes||[]).forEach(cr=>{
      const rc=cr.route_code;
      const stopsTxt=Array.isArray(cr.paradas_texto)?cr.paradas_texto.join(' '):'';
      allRoutesMap.set(rc,{
        kind:'consolidated_route',
        id:rc,
        code:cr.ref||rc,
        name:cr.name,
        color:cr.color||'#2563EB',
        sub:`${cr.operadora||'Transporte urbano'}${cr.parroquia?' · '+cr.parroquia:''} · ${cr.stop_count||0} paradas`,
        hay:normSearch(`${rc} ${cr.ref||''} ${cr.name} ${cr.operadora||''} ${cr.parroquia||''} ${cr.sentido||''} ${cr.modo||''} ${stopsTxt}`),
        routeCode:rc
      });
    });
    ROUTES.forEach(r=>{
      if(allRoutesMap.has(r.id))return;
      allRoutesMap.set(r.id,{
        kind:'route',id:r.id,code:r.code,name:r.name,color:r.color,
        sub:`${MODE_LABEL[r.mode]||r.mode} · ${r.P.length} paradas · ${r.op}`,
        hay:normSearch(`${r.id} ${r.code} ${r.name} ${r.tag} ${r.op} ${r.mode} ${r.P.map(p=>p.n).join(' ')}`),
        localRoute:r,geoRoute:null
      });
    });
    (postgisRoutes||[]).forEach(gr=>{
      const rc=gr.route_code||(gr.metadata&&gr.metadata.id)||gr.id;
      if(allRoutesMap.has(rc))return;
      const meta=gr.metadata||{};
      const stopsTxt=Array.isArray(meta.stops)?meta.stops.join(' '):'';
      allRoutesMap.set(rc,{
        kind:'route',id:rc,code:meta.code||rc,name:gr.name,color:meta.color||'#2563EB',
        sub:`${meta.operator||meta.mode||'GeoJSON'} · ${meta.stop_count||(meta.stops?meta.stops.length:0)} paradas`,
        hay:normSearch(`${rc} ${meta.code||''} ${gr.name} ${meta.operator||''} ${meta.parroquia||''} ${meta.mode||''} ${stopsTxt}`),
        localRoute:null,geoRoute:gr
      });
    });
    const allRoutes=[...allRoutesMap.values()];
    const matchedRoutes=tokens.length
      ? allRoutes.filter(r=>tokens.every(tok=>r.hay.includes(tok))).slice(0,8)
      : allRoutes.slice(0,6);

    // 2. Coordenada directa en Caracas si el usuario escribió lat, lng
    const matchedCoords=coords
      ? [{kind:'place',id:`coord-${coords.lat}-${coords.lng}`,name:`Ubicación (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,sub:'Buscar ruta más cercana y tramo a pie en Caracas',lat:coords.lat,lng:coords.lng,source:'coordenadas'}]
      : [];

    // 3. Ubicaciones geocodificadas en Caracas (/api/geocode: POIs + 2,619 paradas + Nominatim)
    const matchedPlaces=[
      ...matchedCoords,
      ...(q.length>=2?geoPlaces.map(pl=>({
        kind:'place',
        id:pl.id||`${pl.name}-${pl.lat}`,
        name:pl.name,
        sub:`${pl.address||'Caracas'}${pl.source==='osm-nominatim'?' · Dirección OSM':pl.source==='rutas-consolidadas'?' · Parada registrada':''}`,
        lat:pl.lat,
        lng:pl.lng,
        source:pl.source
      })):[])
    ];

    // 4. Nodos y estaciones Metro locales
    const matchedNodes=[];
    if(q){
      for(const [k,n] of Object.entries(NODES)){
        const mName=MUNI[n.m]?MUNI[n.m].name:'';
        const hay=normSearch(`${n.n} ${mName} ${(n.al||[]).join(' ')}`);
        if(tokens.every(tok=>hay.includes(tok))){
          matchedNodes.push({kind:'node',id:k,name:n.n,lat:n.ll[0],lng:n.ll[1],sub:`${mName||'Caracas'}${k.startsWith('m_')?' · Estación Metro':''} · Ruta más cercana`});
        }
        if(matchedNodes.length>=5)break;
      }
    }

    // 5. Terminales
    const matchedTerms=q?TERMINALS.filter(t=>tokens.every(tok=>normSearch(`${t.name} ${t.note||''}`).includes(tok))).slice(0,3).map(t=>({kind:'terminal',id:t.id,name:t.name,sub:t.note||'Terminal terrestre'})):[];

    return {routes:matchedRoutes,places:matchedPlaces,nodes:matchedNodes,terms:matchedTerms,totalCatalog:allRoutes.length};
  },[query,consolidatedRoutes,postgisRoutes,geoPlaces]);

  const selectItem=item=>{
    setOpen(false);
    if(item.kind==='consolidated_route'){
      openConsolidatedRoute(item.routeCode);
      setQuery(item.name);
      return;
    }
    if(item.kind==='route'){
      setTrip(null);
      if(item.localRoute){
        setExtraGeoRoute(null);
        setRouteFilter(item.localRoute.id);
      }else if(item.geoRoute){
        setRouteFilter(null);
        setExtraGeoRoute(item.geoRoute);
      }
      setTab('rutas');
      toast(`Ruta seleccionada: ${item.code} · ${item.name}`);
      return;
    }
    if(item.kind==='place'||item.kind==='node'){
      setQuery(item.name);
      locateAndGuide(item.lat,item.lng,item.name);
      return;
    }
    if(item.kind==='terminal'){
      setTermId(item.id);
    }
  };

  const firstItem=results.places[0]||results.routes[0]||results.nodes[0]||results.terms[0]||null;
  const totalCount=results.routes.length+results.places.length+results.nodes.length+results.terms.length;

  return(<div ref={boxRef} data-tour="search" className="relative flex-1 min-w-0">
    <div className={className}>
      <span className="w-9 h-9 rounded-full grid place-items-center text-white flex-none" style={{background:'var(--brand)'}}><Ic n="Search" s={17}/></span>
      <input
        type="search"
        value={query}
        onFocus={()=>setOpen(true)}
        onChange={e=>{setQuery(e.target.value);setOpen(true);}}
        onKeyDown={e=>{if(e.key==='Escape')setOpen(false);if(e.key==='Enter'&&firstItem){e.preventDefault();selectItem(firstItem);}}}
        placeholder={placeholder}
        aria-label="Buscar cualquier dirección, parada o ruta de Caracas"
        className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[14px] font-semibold text-ink placeholder:text-muted"
      />
      {query&&<button type="button" onClick={()=>{setQuery('');setOpen(true);}} className="w-8 h-8 rounded-full grid place-items-center text-muted hover:text-ink" aria-label="Limpiar búsqueda"><Ic n="X" s={16}/></button>}
      <button type="button" onClick={()=>setVoiceOpen(true)} className="w-10 h-10 rounded-full grid place-items-center text-ink flex-none" aria-label="Buscar por voz"><Ic n="Mic" s={20}/></button>
    </div>
    {open&&<div className="absolute left-0 right-0 top-full mt-2 z-[900] card shadow-soft p-2 max-h-[420px] overflow-y-auto grid gap-1.5" style={{background:'var(--card)',border:'1px solid var(--line)'}}>
      {geoLoading&&<div className="px-2 py-1.5 text-[12px] text-brand font-semibold flex items-center gap-2"><Ic n="Navigation" s={13}/>Buscando ubicaciones y direcciones en Caracas…</div>}
      {!totalCount&&!geoLoading&&<div className="p-3 text-[13px] text-muted text-center">No se encontraron coincidencias para “{query}”. También puedes hacer clic directo en cualquier punto del mapa.</div>}
      {results.places.length>0&&<>
        <div className="px-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-muted">Ubicaciones en Caracas (busca ruta más cercana + tramo a pie)</div>
        {results.places.map(item=><button key={item.id} type="button" onClick={()=>selectItem(item)} className="w-full flex items-center gap-2.5 p-2 rounded-xl text-left hover:bg-[var(--card2)] transition">
          <span className="w-7 h-7 rounded-lg grid place-items-center bg-[var(--brand-soft)] text-brand flex-none"><Ic n="MapPin" s={14}/></span>
          <span className="flex-1 min-w-0"><span className="block text-[13px] font-bold truncate">{item.name}</span><span className="block text-[11px] text-muted truncate">{item.sub}</span></span>
          <span className="text-[11px] font-bold text-brand flex-none">Guiar</span>
        </button>)}
      </>}
      {results.routes.length>0&&<>
        <div className="px-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-muted">{query?'Rutas registradas encontradas':`Rutas consolidadas de Caracas (${consolidatedMeta.total_rutas||results.totalCatalog})`}</div>
        {results.routes.map(item=><button key={item.id} type="button" onClick={()=>selectItem(item)} className="w-full flex items-center gap-2.5 p-2 rounded-xl text-left hover:bg-[var(--card2)] transition">
          <span className="px-2 py-0.5 rounded-lg text-[11px] font-extrabold text-white flex-none" style={{background:item.color}}>{item.code}</span>
          <span className="flex-1 min-w-0"><span className="block text-[13px] font-bold truncate">{item.name}</span><span className="block text-[11px] text-muted truncate">{item.sub}</span></span>
          <Ic n="ChevronRight" s={15} className="text-muted flex-none"/>
        </button>)}
      </>}
      {results.nodes.length>0&&<>
        <div className="px-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-muted">Estaciones y nodos</div>
        {results.nodes.map(item=><button key={item.id} type="button" onClick={()=>selectItem(item)} className="w-full flex items-center gap-2.5 p-2 rounded-xl text-left hover:bg-[var(--card2)] transition">
          <span className="w-7 h-7 rounded-lg grid place-items-center bg-[var(--card2)] text-brand flex-none"><Ic n="Navigation" s={14}/></span>
          <span className="flex-1 min-w-0"><span className="block text-[13px] font-bold truncate">{item.name}</span><span className="block text-[11px] text-muted truncate">{item.sub}</span></span>
          <span className="text-[11px] font-bold text-brand flex-none">Ruta cercana</span>
        </button>)}
      </>}
      {results.terms.length>0&&<>
        <div className="px-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-muted">Terminales</div>
        {results.terms.map(item=><button key={item.id} type="button" onClick={()=>selectItem(item)} className="w-full flex items-center gap-2.5 p-2 rounded-xl text-left hover:bg-[var(--card2)] transition">
          <span className="w-7 h-7 rounded-lg grid place-items-center bg-[var(--card2)] text-ink flex-none"><Ic n="Building2" s={14}/></span>
          <span className="flex-1 min-w-0"><span className="block text-[13px] font-bold truncate">{item.name}</span><span className="block text-[11px] text-muted truncate">{item.sub}</span></span>
        </button>)}
      </>}
    </div>}
  </div>);
}

function HomeTab(){
  const {user,setTab,setPayOpen,setVoiceOpen,setWalletFocus,online,setEventsOpen,setTermId,setReportOpen,pubBuses,here,kitId,liveUnits,focusLiveUnit}=useApp();
  const [sub,setSub]=useState(null);
  const primaryLive=(liveUnits||[]).find(u=>u.unit_id==='U-01')||(liveUnits||[])[0]||null;
  const ep=effProfile(user);
  const kit=pubBuses.find(b=>b.id===kitId);
  const kr=kit?RM[kit.r]:null;
  const at=kr?kr.stops.indexOf(here):-1;
  const eta=kit&&kr&&at>-1?etaAny(kit,kr,at):null;
  const o=kit&&kr?occ(kit.pax,kr.cap):{k:'ok',label:'—',msg:''};
  const free=kit&&kr?Math.max(0,kr.cap-kit.pax):0;
  const actInc=activeIncidents().length;
  const h=Math.floor(modelNow()/60);const curW=WX.hours[h]||WX.hours[0];

  if(sub==='parada')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Tu parada y aforo" sub={NODES[here].n} onBack={()=>setSub(null)}/>
    <NextBusCard/>
  </div>);

  if(sub==='clima')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Clima y estado de vías" sub="Caracas · hoy" onBack={()=>setSub(null)}/>
    <WeatherCard/>
    <ServiceAlerts/>
  </div>);

  if(sub==='prioridad')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Atención prioritaria" sub={PROFILES[ep].label} onBack={()=>setSub(null)}/>
    <PriorityStopCard/>
  </div>);

  const tiles=[
    ['QrCode','Pagar pasaje',()=>setPayOpen(true),'pay'],
    ['Map','Planificar ruta',()=>setTab('rutas'),'rutas'],
    ['AlertTriangle','Eventos',()=>setEventsOpen(true),'eventos'],
    ['Building2','Terminales',()=>setTermId('list'),'terminales'],
    ['Wallet','Recargar',()=>{setWalletFocus('recarga');setTab('billetera');},'recarga'],
    ['Megaphone','Reportar',()=>setReportOpen(true),'reportar']
  ];

  return(<div>
    <div className="hero home-hero px-5 pt-4 pb-24 mx-3 rounded-[26px]">
      <div className="flex items-center justify-between relative z-[1]">
        <div className="flex items-center gap-2"><Logo size={34}/><span className="font-extrabold text-[17px] leading-[1.05]">RutApp</span></div>
        <span className="flex items-center gap-2">
          <button onClick={()=>window.dispatchEvent(new Event('movi:tour'))} className="theme-btn" title="Ver guía rápida" aria-label="Ver guía rápida"><Ic n="HelpCircle" s={17}/></button>
          <ThemeToggle tour/>
          <span className="chip" style={{background:'rgba(255,255,255,.16)',color:'#fff'}}><Ic n={online?'Wifi':'WifiOff'} s={12}/>{online?'En línea':'Offline'}</span>
        </span>
      </div>
      <h2 className="mt-6 text-[25px] font-extrabold leading-tight relative z-[1]">¡Hola, {user.name.split(' ')[0]}!</h2>
      <p className="opacity-85 text-[14px] relative z-[1]">¿A dónde te movemos hoy?</p>
      <Mountains className="mtn"/>
    </div>

    <div className="px-4 -mt-20 relative z-[2] grid gap-3.5">
      <GlobalSearchBar placeholder="¿A dónde vamos? Busca rutas, paradas o Metro…"/>

      <RideCard/>

      <section className="card p-3.5 flex flex-wrap items-center justify-between gap-2.5" style={primaryLive&&!primaryLive.stale?{borderColor:'#059669'}:undefined}>
        <div className="min-w-0 flex-1">
          <div className="lbl flex items-center gap-1.5">
            <Ic n="Radio" s={12} className={primaryLive&&!primaryLive.stale?'text-ok':'text-muted'}/>
            {primaryLive
              ?`GPS en vivo: ${primaryLive.unit_id} ${primaryLive.stale?'sin señal reciente':'activa'} (hace ${Math.max(0,Math.round(primaryLive.age_sec||0))}s)`
              :'Esperando señal GPS de unidad…'}
          </div>
          <div className="text-[12px] text-muted truncate mt-0.5">
            {primaryLive
              ?`${Math.round(Number(primaryLive.speed_kmh||0))} km/h · aforo ${primaryLive.occupancy_aboard!=null?primaryLive.occupancy_aboard:'—'}/${primaryLive.occupancy_capacity||32} · ${primaryLive.src==='ble_bus_gps'?'BUS_GPS BLE':'GPS real'}`
              :'Cuando la unidad U-01 transmita por BUS_GPS BLE aparecerá aquí en vivo.'}
          </div>
        </div>
        <button
          type="button"
          onClick={()=>{setTab('rutas');if(focusLiveUnit)focusLiveUnit(primaryLive?primaryLive.unit_id:'U-01');}}
          className="chip text-white flex-none"
          style={{background:primaryLive?'#059669':'var(--brand)',cursor:'pointer'}}
        >
          <Ic n="Crosshair" s={13}/>Centrar en unidad en vivo ({primaryLive?primaryLive.unit_id:'U-01'})
        </button>
      </section>

      <section data-tour="wallet" className="card glow p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="lbl">Saldo disponible</div>
          <div className="hn text-[30px] mt-1">{fmtBs(user.balance)}</div>
          <div className="text-[12px] text-muted num mt-0.5">{PROFILES[ep].label} · {FARES.sup[ep]===0?'Pasaje gratis':fmtBs(FARES.sup[ep])}</div>
        </div>
        <button className="pill-btn main flex-none" onClick={()=>{setWalletFocus('recarga');setTab('billetera');}}><Ic n="Plus" s={15}/>Recargar</button>
      </section>

      <div className="grid grid-cols-3 gap-2.5">
        {tiles.map(([i,l,fn,dt])=><button key={l} data-tour={dt} onClick={fn} className="card tile py-3.5 flex flex-col items-center gap-1.5 hover:border-brand transition">
          <Ic n={i} s={24} className="text-brand"/><span className="text-[12px] font-bold">{l}</span>
        </button>)}
      </div>

      <div className="lbl mt-1">Explorar por sección</div>
      <div className="menu-list">
        <button data-tour="aforo" onClick={()=>setSub('parada')} className="menu-row">
          <span className="menu-ic"><Ic n="Bus" s={20}/></span>
          <span className="flex-1 min-w-0">
            <span className="block font-extrabold text-[14px] truncate">Tu parada · {NODES[here].n}</span>
            <span className="block text-[12px] text-muted truncate">Ver corredores, Metro y GPS real</span>
          </span>
          <Ic n="ChevronRight" s={18} className="text-muted flex-none"/>
        </button>

        <button onClick={()=>setSub('clima')} className="menu-row">
          <span className="menu-ic"><Ic n={wxIcon(curW)} s={20}/></span>
          <span className="flex-1 min-w-0">
            <span className="block font-extrabold text-[14px] truncate">Clima y alertas viales</span>
            <span className="block text-[12px] text-muted truncate">{curW.t}°C en Caracas · {actInc?`${actInc} incidencias activas`:'Vías despejadas'}</span>
          </span>
          <Ic n="ChevronRight" s={18} className="text-muted flex-none"/>
        </button>

        {SOCIAL.includes(user.profile)&&<button onClick={()=>setSub('prioridad')} className="menu-row">
          <span className="menu-ic"><Ic n="Accessibility" s={20}/></span>
          <span className="flex-1 min-w-0">
            <span className="block font-extrabold text-[14px] truncate">Atención prioritaria</span>
            <span className="block text-[12px] text-muted truncate">Solicitar parada accesible al conductor</span>
          </span>
          <Ic n="ChevronRight" s={18} className="text-muted flex-none"/>
        </button>}
      </div>

      {!online&&<p className="text-[12px] text-muted px-1 flex gap-1.5"><Ic n="Info" s={14}/>Modo sin conexión: el ruteo y el QR siguen funcionando.</p>}
    </div>
  </div>);
}

// ----- Planificador -----
function PlaceSelect({id,value,onChange,label,icon}){
  return(<label htmlFor={id} className="flex items-center gap-2.5 py-2"><Ic n={icon} s={17} className="text-brand flex-none"/><span className="sr-only">{label}</span>
    <select id={id} value={value} onChange={e=>onChange(e.target.value)} className="flex-1 min-w-0 bg-transparent font-semibold text-[14px] py-0.5 rounded-lg">
      {Object.entries(MUNI).map(([mk,m])=><optgroup key={mk} label={m.name}>{NODE_KEYS.filter(k=>NODES[k].m===mk).map(k=><option key={k} value={k}>{NODES[k].n}</option>)}</optgroup>)}
    </select></label>);
}
function JourneyCard({j,active,onClick,profile,buses,best}){
  const fr=fareOf(j,profile);const first=j.rides[0];const b=buses.find(x=>x.id===first.bus);const r1=RM[first.route];const o=b?occ(b.pax,r1.cap):null;
  return(<button onClick={onClick} className={'w-full text-left rounded-2xl p-3.5 border transition '+(active?'border-brand bg-soft':'border-line bg-card')}>
    <div className="flex items-center gap-1.5 flex-wrap">{j.legs[0].type!=='ride'&&<><span className="chip bg-card2 border border-line text-muted"><Ic n="Footprints" s={12}/>{Math.round(j.legs[0].min)}′</span><Ic n="ChevronRight" s={14} className="text-muted"/></>}
      {j.rides.map((l,ix)=><React.Fragment key={ix}>{ix>0&&<Ic n="ArrowRightLeft" s={13} className="text-muted"/>}<LineChip r={RM[l.route]}/></React.Fragment>)}
      {best&&<span className="chip ml-auto text-white" style={{background:'var(--brand)'}}>Recomendada</span>}</div>
    {(()=>{const ii=[...new Set(j.rides.flatMap(l=>routeIncidents(RM[l.route]).map(x=>x.type)))];return ii.length?<div className="text-[11.5px] font-semibold mt-1.5 flex items-center gap-1" style={{color:'var(--warn-ink)'}}><Ic n="AlertTriangle" s={13}/>{ii.map(t=>INC_TYPES[t].label).join(' · ')} en la ruta</div>:null;})()}
    <div className="flex items-end justify-between mt-2"><div><div className="text-[22px] font-extrabold num leading-none">≈ {Math.round(j.total)} min</div><div className="text-[12px] text-muted mt-1">{j.transfers===0?'Directo':j.transfers===1?'1 transbordo':j.transfers+' transbordos'} · sale en {mins(first.wait)}</div></div>
      <div className="text-right"><div className="font-extrabold num">{fr===0?'Gratis':fmtBs(fr)}</div>{o&&<OccPill o={o} compact/>}</div></div>
  </button>);
}
function LegList({j,buses}){
  return(<ol className="grid gap-0 mt-1">{j.legs.map((l,ix)=>{
    const isRide=l.type==='ride';const r=isRide?RM[l.route]:null;const b=isRide?buses.find(x=>x.id===l.bus):null;
    return(<li key={ix} className="flex gap-3">
      <div className="flex flex-col items-center"><span className="w-7 h-7 rounded-full grid place-items-center text-white flex-none" style={{background:isRide?r.color:'var(--muted)'}}><Ic n={isRide?'Bus':l.type==='feeder'?'Navigation':'Footprints'} s={14}/></span>{ix<j.legs.length-1&&<span className="w-0.5 flex-1 my-1" style={{background:isRide?r.color:'var(--line)'}}/>}</div>
      <div className="pb-3 min-w-0 flex-1">
        {isRide?<><div className="font-bold text-[13.5px]">{r.metro?'Metro ':''}{r.code} · {r.metro?stName(r,l.i):NODES[l.from].n} → {r.metro?stName(r,l.j):NODES[l.to].n}</div><div className="text-[12px] text-muted">{r.name} · {nParBetween(r,r.S[l.i],r.S[l.j])+1} {r.metro?'estaciones':'paradas'} · {Math.round(l.ride)} min a bordo</div>
          {r.metro&&<div className="flex items-center gap-2 mt-1.5 flex-wrap"><span className="chip bg-card2 border border-line num">Tren de las {fmtClock(modelNow()+l.wait)}</span><span className="chip bg-card2 border border-line">dir. {l.dir>0?r.P[r.P.length-1].n:r.P[0].n}</span><span className="chip bg-card2 border border-line">cada {METRO_TT.hw[r.id][inPeak(modelNow())?0:1]} min</span></div>}
          {b&&<div className="flex items-center gap-2 mt-1.5 flex-wrap"><span className="chip bg-card2 border border-line">Unidad {b.unit}</span><span className="chip bg-card2 border border-line num">ETA {mins(l.wait)}</span><OccPill o={occ(b.pax,r.cap)}/></div>}</>
        :<><div className="font-bold text-[13.5px]">{l.type==='feeder'?'Alimentador':'Camina'} hasta {NODES[l.to].n}</div><div className="text-[12px] text-muted">{(l.km).toFixed(1).replace('.',',')} km · {Math.round(l.min)} min{l.type==='feeder'?' · rústico/jeep, fuera de la plataforma':''}</div></>}
      </div></li>);})}</ol>);
}
function MetroLines(){
  const {routeFilter,setRouteFilter,setTrip,clockV}=useApp();const now=modelNow();const open=metroOpenNow(now);
  return(<div className="grid gap-2 mt-1">
    <div className="flex items-center justify-between"><div className="lbl flex items-center gap-1.5"><Ic n="Train" s={12}/>Metro de Caracas · horario 05:30 – 23:00</div><span className={'chip '+(open?(inPeak(now)?'soft-warn':'soft-ok'):'soft-bad')}>{periodLabel(now)}</span></div>
    {metroRoutes().map(r=>{const tr=metroTrains(r);const hw=METRO_TT.hw[r.id][inPeak(now)?0:1];return(<button key={r.id} onClick={()=>{setTrip(null);setRouteFilter(routeFilter===r.id?null:r.id);}} className={'card p-3 text-left '+(routeFilter===r.id?'border-brand':'')}>
      <div className="flex items-center gap-2.5"><LineChip r={r}/><div className="flex-1 min-w-0"><div className="font-bold text-[13px] truncate">{r.name}</div><div className="text-[11.5px] text-muted">{r.P.length} estaciones · {r.L.toFixed(1).replace('.',',')} km · Bs. 160</div></div></div>
      <div className="flex gap-2 mt-2 flex-wrap text-[11.5px]">{open?<span className="chip soft-ok"><Ic n="Train" s={12}/>Frecuencia cada {hw} min</span>:<span className="chip soft-bad">Cerrado · primer tren 05:30</span>}<span className="text-muted self-center">Horario 05:30 – 23:00</span></div>
      {routeIncidents(r).map(inc=><span key={inc.id} className="flex items-center gap-1.5 text-[11.5px] font-semibold mt-1.5" style={{color:INC_TYPES[inc.type].color}}><Ic n={INC_TYPES[inc.type].icon} s={13}/>{INC_TYPES[inc.type].label} · {incImpact(inc,r)}</span>)}
      {routeFilter===r.id&&<span className="block mt-2 pt-2 border-t border-line">{r.P.map((pp,ix)=>{const a=metroNext(r,ix,1,0),b=metroNext(r,ix,-1,0);return <span key={ix} className="flex items-center gap-2 text-[12px] py-0.5"><span className="w-2.5 h-2.5 rounded-full flex-none" style={{background:'#fff',border:`2.5px solid ${r.color}`}}/><span className="flex-1 min-w-0 font-semibold truncate">{pp.n}</span><span className="mono text-muted text-[11px]">{a.bus?'→'+mins(a.dep):''}{a.bus&&b.bus?' · ':''}{b.bus?'←'+mins(b.dep):''}</span></span>;})}</span>}
    </button>);})}
  </div>);
}
function RoutesTab(){
  const {user,pubBuses,here,trip,setTrip,runPlan,setVoiceOpen,routeFilter,setRouteFilter,postgisRoutes,consolidatedRoutes,consolidatedMeta,extraGeoRoute,setExtraGeoRoute,openConsolidatedRoute,pickedLocation,nearestState,locateAndGuide,clearNearest,selectNearestMatch,toast,setTermId}=useApp();
  const ep=effProfile(user);
  const [sec,setSec]=useState('plan');
  const [o,setO]=useState(trip?.o||here);const [d,setD]=useState(trip?.d||'mercedes');
  const [lineFilter,setLineFilter]=useState('');
  const [lineLimit,setLineLimit]=useState(35);
  useEffect(()=>{if(trip){setO(trip.o);setD(trip.d);setSec('plan');}},[trip?.o,trip?.d]);
  useEffect(()=>{if(pickedLocation||extraGeoRoute)setSec('plan');},[pickedLocation,extraGeoRoute]);
  const js=trip?.journeys||[];const sel=js[trip?.sel||0];
  const matches=(nearestState&&nearestState.data&&nearestState.data.matches)||[];
  const activeNearest=matches[nearestState?.selectedIdx||0]||null;

  const filteredConsolidated=useMemo(()=>{
    const q=normSearch(lineFilter);
    const list=consolidatedRoutes||[];
    if(!q)return list;
    const toks=q.split(/\s+/).filter(Boolean);
    return list.filter(r=>{
      const hay=normSearch(`${r.route_code} ${r.ref||''} ${r.name} ${r.operadora||''} ${r.parroquia||''} ${r.sentido||''} ${(r.paradas_texto||[]).join(' ')}`);
      return toks.every(t=>hay.includes(t));
    });
  },[consolidatedRoutes,lineFilter]);

  return(<div className="px-4 pt-2 grid gap-3.5">
    <div className="flex items-center justify-between">
      <h2 className="text-[19px] font-extrabold">Rutas y Transporte</h2>
      <button onClick={()=>setVoiceOpen(true)} className="chip text-white" style={{background:'var(--brand)'}}><Ic n="Mic" s={13}/>Habla y viaja</button>
    </div>

    <div role="tablist" aria-label="Subsección de rutas" className="pill-tabs mb-0">
      <button role="tab" aria-selected={sec==='plan'} onClick={()=>setSec('plan')}>Planificar y Mapa</button>
      <button role="tab" aria-selected={sec==='lineas'} onClick={()=>setSec('lineas')}>Líneas ({consolidatedRoutes.length||busRoutes().length})</button>
      <button role="tab" aria-selected={sec==='metro'} onClick={()=>setSec('metro')}>Metro</button>
    </div>

    {sec==='plan'&&<>
      <div className="card px-3.5 py-1.5 flex items-center gap-2">
        <div className="flex-1 min-w-0 divide-y divide-[var(--line)]"><PlaceSelect id="pl-o" value={o} onChange={setO} label="Origen" icon="LocateFixed"/><PlaceSelect id="pl-d" value={d} onChange={setD} label="Destino" icon="MapPin"/></div>
        <button onClick={()=>{setO(d);setD(o);}} className="w-10 h-10 rounded-full border border-line grid place-items-center" aria-label="Intercambiar origen y destino"><Ic n="ArrowUpDown" s={17}/></button>
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        <button className="btn-brand py-2.5 flex items-center justify-center gap-2 text-[13px]" onClick={()=>{if(o===d){toast('El origen y el destino son el mismo punto.','bad');return;}clearNearest();setRouteFilter(null);setExtraGeoRoute(null);runPlan(o,d);}}><Ic n="Navigation" s={16}/>Calcular entre nodos</button>
        <button className="btn-ghost py-2.5 flex items-center justify-center gap-2 text-[13px]" onClick={()=>{const nd=NODES[d];if(nd)locateAndGuide(nd.ll[0],nd.ll[1],nd.n);}}><Ic n="MapPin" s={16}/>Rutas cercanas a {NODES[d]?.n?.split(' / ')[0]||'destino'}</button>
      </div>

      <div className="rounded-xl bg-soft px-3 py-2 text-[12px] font-semibold text-brand flex items-center gap-2">
        <Ic n="MapPin" s={15} className="flex-none"/>
        <span>Haz clic en <b>cualquier punto del mapa</b> o busca cualquier dirección de Caracas arriba para ver la ruta registrada más cercana, la parada más próxima y el tramo a pie.</span>
      </div>

      <MapView
        buses={pubBuses}
        plan={sel||null}
        height={340}
        routeFilter={routeFilter}
        extraGeoRoute={extraGeoRoute}
        nearestMatch={activeNearest}
        pickedLocation={pickedLocation}
        pin={pickedLocation?[pickedLocation.lat,pickedLocation.lng]:null}
        onMapClick={([lat,lng])=>locateAndGuide(lat,lng,`Punto en Caracas (${lat.toFixed(4)}, ${lng.toFixed(4)})`)}
        onPick={k=>{setD(k);const nd=NODES[k];if(nd)locateAndGuide(nd.ll[0],nd.ll[1],nd.n);}}
      />

      {pickedLocation&&<div className="card p-4 grid gap-3" style={{borderColor:'var(--brand)',borderWidth:2}}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="lbl flex items-center gap-1.5 text-brand"><Ic n="MapPin" s={12}/>Ubicación seleccionada en Caracas</div>
            <div className="font-extrabold text-[15px] leading-snug">{pickedLocation.label}</div>
            <div className="mono text-[11px] text-muted">{pickedLocation.lat.toFixed(5)}, {pickedLocation.lng.toFixed(5)} · {consolidatedMeta.total_rutas||280} rutas evaluadas</div>
          </div>
          <button type="button" onClick={clearNearest} className="chip bg-card2 border border-line text-muted flex-none">Limpiar</button>
        </div>

        {nearestState?.loading&&<div className="rounded-xl bg-card2 p-3 text-[13px] font-semibold text-brand flex items-center gap-2"><Ic n="Navigation" s={15}/>Calculando ruta registrada más cercana y tramo a pie…</div>}
        {nearestState?.error&&<div className="rounded-xl soft-bad p-3 text-[12.5px] font-semibold">{nearestState.error}</div>}

        {!nearestState?.loading&&activeNearest&&<>
          <div className="rounded-2xl bg-card2 border border-line p-3 grid gap-2">
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold text-white flex-none" style={{background:activeNearest.color||'#2563EB'}}>{activeNearest.ref||activeNearest.route_code}</span>
              <div className="min-w-0 flex-1">
                <div className="font-extrabold text-[14px] leading-tight">{activeNearest.name}</div>
                <div className="text-[11.5px] text-muted truncate">{activeNearest.operadora||'Transporte urbano'}{activeNearest.parroquia?` · ${activeNearest.parroquia}`:''}{activeNearest.sentido?` · ${activeNearest.sentido}`:''}</div>
              </div>
              <span className="chip bg-soft text-brand flex-none">{activeNearest.stop_count||0} paradas</span>
            </div>

            <div className="grid sm:grid-cols-2 gap-2 pt-1">
              <div className="rounded-xl bg-card border border-line p-2.5">
                <div className="lbl flex items-center gap-1"><Ic n="Bus" s={11}/>Parada más cercana</div>
                <div className="font-bold text-[13px] mt-0.5 leading-snug">{activeNearest.nearest_stop?.nombre||'Parada sugerida sobre la ruta'}</div>
                <div className="text-[11px] text-muted mt-0.5">{activeNearest.nearest_stop?.is_registered_stop?'Parada registrada en GeoJSON':'Punto más próximo del trazado'}</div>
              </div>

              <div className="rounded-xl p-2.5 border" style={activeNearest.walk_leg?.needed?{background:'rgba(234,88,12,.08)',borderColor:'rgba(234,88,12,.35)'}:{background:'var(--ok-soft)',borderColor:'transparent'}}>
                <div className="lbl flex items-center gap-1" style={{color:activeNearest.walk_leg?.needed?'#C2410C':'var(--ok-ink)'}}><Ic n="Footprints" s={12}/>Tramo a pie hasta el destino</div>
                {activeNearest.walk_leg?.needed?<>
                  <div className="font-extrabold text-[15px] mt-0.5" style={{color:'#C2410C'}}>{fmtWalkDist(activeNearest.walk_leg.distance_m)} · ~{activeNearest.walk_leg.duration_min} min a pie</div>
                  <div className="text-[11px] text-muted mt-0.5">
                    {activeNearest.walk_leg.calles&&activeNearest.walk_leg.calles.length>0
                      ? `Por: ${activeNearest.walk_leg.calles.slice(0,3).join(' → ')}`
                      : (activeNearest.walk_leg.source==='osm-walk'?'Ruta peatonal real OSM':'Recorrido peatonal estimado desde la parada')}
                  </div>
                </>:<>
                  <div className="font-extrabold text-[13.5px] mt-0.5 text-okink">Acceso directo (≤ 25 m)</div>
                  <div className="text-[11px] text-muted mt-0.5">La ruta pasa justo por tu destino</div>
                </>}
              </div>
            </div>

            {activeNearest.boarding&&activeNearest.boarding.stop&&<div className="rounded-xl bg-card border border-line px-3 py-2 text-[12px] flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted">Desde <b>{NODES[here]?.n}</b> aborda en: <b className="text-ink">{activeNearest.boarding.stop.nombre}</b></span>
              <span className="chip bg-card2 border border-line"><Ic n="Footprints" s={11}/>{activeNearest.boarding.walk_leg?.needed?`${fmtWalkDist(activeNearest.boarding.walk_leg.distance_m)} (~${activeNearest.boarding.walk_leg.duration_min} min)`:'En la parada'}</span>
            </div>}
          </div>

          {matches.length>1&&<div className="grid gap-1.5">
            <div className="lbl">Otras rutas cercanas / similares registradas ({matches.length})</div>
            <div className="grid gap-1.5">
              {matches.map((m,idx)=>{
                const isSel=(nearestState?.selectedIdx||0)===idx;
                return(<button key={m.route_code} type="button" onClick={()=>selectNearestMatch(idx)} className={'w-full text-left rounded-xl border px-3 py-2 flex items-center gap-2.5 transition '+(isSel?'border-brand bg-soft':'border-line bg-card2 hover:border-brand')}>
                  <span className="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold text-white flex-none" style={{background:m.color||'#2563EB'}}>{m.ref||m.route_code}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[12.5px] font-bold truncate">{m.name}</span>
                    <span className="block text-[11px] text-muted truncate">Parada: {m.nearest_stop?.nombre||'—'}</span>
                  </span>
                  <span className="chip flex-none" style={m.walk_leg?.needed?{background:'rgba(234,88,12,.12)',color:'#C2410C'}:{background:'var(--ok-soft)',color:'var(--ok-ink)'}}>
                    {m.walk_leg?.needed?`${fmtWalkDist(m.walk_leg.distance_m)} · ${m.walk_leg.duration_min} min`:'Directo'}
                  </span>
                </button>);
              })}
            </div>
          </div>}
        </>}

        {!nearestState?.loading&&!nearestState?.error&&!activeNearest&&<p className="text-[12.5px] text-muted">No se encontraron rutas registradas en un radio de 10 km de ese punto.</p>}
      </div>}

      {extraGeoRoute&&!pickedLocation&&<div className="card p-3.5 border-brand grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-lg text-[11px] font-extrabold text-white flex-none" style={{background:extraGeoRoute.color||(extraGeoRoute.metadata&&extraGeoRoute.metadata.color)||'#2563EB'}}>{extraGeoRoute.ref||extraGeoRoute.route_code}</span>
            <span className="font-bold text-[13.5px] truncate">{extraGeoRoute.name}</span>
          </div>
          <button type="button" onClick={()=>setExtraGeoRoute(null)} className="text-[12px] font-bold text-brand flex-none">Cerrar</button>
        </div>
        <div className="text-[11.5px] text-muted flex flex-wrap gap-2">
          {extraGeoRoute.operadora&&<span>{extraGeoRoute.operadora}</span>}
          {extraGeoRoute.parroquia&&<span>· {extraGeoRoute.parroquia}</span>}
          {extraGeoRoute.sentido&&<span>· {extraGeoRoute.sentido}</span>}
          <span>· {(extraGeoRoute.stops&&extraGeoRoute.stops.length)||(extraGeoRoute.paradas_texto&&extraGeoRoute.paradas_texto.length)||0} paradas</span>
        </div>
        {((extraGeoRoute.paradas_texto&&extraGeoRoute.paradas_texto.length>0)||(extraGeoRoute.metadata&&Array.isArray(extraGeoRoute.metadata.stops)&&extraGeoRoute.metadata.stops.length>0))&&(
          <div className="text-[12px] text-muted leading-snug">{(extraGeoRoute.paradas_texto||extraGeoRoute.metadata.stops).slice(0,20).join(' → ')}</div>
        )}
      </div>}

      {trip&&!js.length&&<p className="card p-3 text-[13px]">No hay una combinación de líneas entre esos dos nodos. Usa el buscador arriba o haz clic en el mapa para encontrar la ruta consolidada más cercana.</p>}
      {sel&&<>
        <div className="lbl -mb-1.5">Ruta recomendada</div>
        <JourneyCard j={js[0]} active={(trip.sel||0)===0} onClick={()=>setTrip({...trip,sel:0})} profile={ep} buses={pubBuses} best/>
        {js.length>1&&<><div className="lbl -mb-1.5">Alternativas</div>{js.slice(1).map((j,ix)=><JourneyCard key={ix} j={j} active={trip.sel===ix+1} onClick={()=>setTrip({...trip,sel:ix+1})} profile={ep} buses={pubBuses}/>)}</>}
        <div className="card p-4"><div className="lbl mb-2.5">Paso a paso</div><LegList j={sel} buses={pubBuses}/></div>
        <button className="btn-brand py-3.5 flex items-center justify-center gap-2" onClick={()=>{speak(fullSpeech(sel,pubBuses,trip.d,ep));toast('Guía de viaje activada.');}}>Iniciar guía <Ic n="ChevronRight" s={18}/></button>
      </>}
    </>}

    {sec==='lineas'&&<div className="grid gap-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="lbl">Rutas consolidadas de Caracas ({consolidatedRoutes.length} rutas · {consolidatedMeta.total_paradas||2619} paradas)</div>
        {(routeFilter||extraGeoRoute)&&<button className="text-[12px] font-bold text-brand" onClick={()=>{setRouteFilter(null);setExtraGeoRoute(null);}}>Limpiar selección</button>}
      </div>
      <div className="card px-3 py-2 flex items-center gap-2">
        <Ic n="Search" s={15} className="text-muted flex-none"/>
        <input
          type="search"
          value={lineFilter}
          onChange={e=>{setLineFilter(e.target.value);setLineLimit(35);}}
          placeholder="Filtrar por ruta, operadora, parroquia o parada (ej. Petare, Caricuao, Baruta)…"
          className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13px] font-semibold text-ink placeholder:text-muted"
        />
        {lineFilter&&<button type="button" onClick={()=>setLineFilter('')} className="text-muted"><Ic n="X" s={14}/></button>}
      </div>
      <div className="text-[11.5px] text-muted">Mostrando {Math.min(lineLimit,filteredConsolidated.length)} de {filteredConsolidated.length} rutas registradas de <span className="mono">rutas_caracas_consolidado.geojson</span>. Toca cualquiera para ver su trazado y paradas en el mapa.</div>
      {filteredConsolidated.slice(0,lineLimit).map(cr=>{
        const isOpen=extraGeoRoute&&extraGeoRoute.route_code===cr.route_code;
        return(<button key={cr.route_code} type="button" onClick={()=>openConsolidatedRoute(cr.route_code)} className={'card p-3 text-left transition '+(isOpen?'border-brand bg-soft':'hover:border-brand')}>
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded-lg text-[11px] font-extrabold text-white flex-none" style={{background:cr.color||'#2563EB'}}>{cr.ref||cr.route_code}</span>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-[13px] truncate">{cr.name}</div>
              <div className="text-[11px] text-muted truncate">{cr.operadora||'Transporte urbano'}{cr.parroquia?` · ${cr.parroquia}`:''}{cr.sentido?` · ${cr.sentido}`:''} · {cr.stop_count||0} paradas</div>
            </div>
            <Ic n="Map" s={16} className="text-brand flex-none"/>
          </div>
        </button>);
      })}
      {filteredConsolidated.length>lineLimit&&(
        <button type="button" onClick={()=>setLineLimit(n=>n+50)} className="btn-ghost py-2.5 text-[13px]">Ver más rutas ({filteredConsolidated.length-lineLimit} restantes)</button>
      )}
    </div>}

    {sec==='metro'&&<div className="grid gap-3">
      <MetroLines/>
      <button onClick={()=>setTermId('list')} className="menu-row">
        <span className="menu-ic"><Ic n="Building2" s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Terminales terrestres</span><span className="block text-[12px] text-muted">Ver salidas y rutas interurbanas ({TERMINALS.length})</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>
    </div>}
  </div>);
}

// ----- QR de pago -----
function QRImage({data}){const html=useMemo(()=>{try{const q=qrcode(0,'M');q.addData(data);q.make();return q.createSvgTag({cellSize:4,margin:1,scalable:true});}catch(e){return '';}},[data]);return <div style={{width:'100%',height:'100%'}} dangerouslySetInnerHTML={{__html:html}}/>;}
function Countdown({exp,total=30}){const [now,setNow]=useState(Date.now());useEffect(()=>{const i=setInterval(()=>setNow(Date.now()),200);return()=>clearInterval(i);},[]);
  const left=Math.max(0,(exp-now)/1000);const f=left/total;const R=26,C=2*Math.PI*R;const col=left>10?'var(--brand)':left>5?'var(--warn)':'var(--bad)';
  return(<div className="flex items-center gap-3 justify-center"><svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r={R} fill="none" stroke="var(--line)" strokeWidth="6"/><circle cx="32" cy="32" r={R} fill="none" stroke={col} strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C*(1-f)} transform="rotate(-90 32 32)" style={{transition:'stroke-dashoffset .2s linear'}}/><text x="32" y="37" textAnchor="middle" fontSize="16" fontWeight="800" fill="var(--ink)" fontFamily="var(--f-mono)">{Math.ceil(left)}s</text></svg>
    <div className="text-left"><div className="font-bold text-[13.5px]">El código vence en {Math.ceil(left)} s</div><div className="text-[11.5px] text-muted">Un solo uso · firmado sin conexión</div></div></div>);}

function PaySheet(){
  const {user,token,genToken,setPayOpen,buses,kitId,lastReceipt,online,toast}=useApp();
  const [copied,setCopied]=useState(false);
  const kit=buses.find(b=>b.id===kitId);const r=(kit&&RM[kit.r])||RM.R1;const ep=effProfile(user);const fare=FARES[r.mode][ep];
  const rc=token&&token.status==='used'?lastReceipt:null;
  const copyMunc2=async()=>{
    if(!token||!token.data)return;
    try{
      if(navigator.clipboard&&navigator.clipboard.writeText)await navigator.clipboard.writeText(token.data);
      setCopied(true);
      if(toast)toast('Token MUNC2 copiado al portapapeles','ok');
      setTimeout(()=>setCopied(false),2200);
    }catch(_){
      if(toast)toast('No se pudo copiar automáticamente','bad');
    }
  };
  return(<div className="sheet-bg" onClick={e=>{if(e.target===e.currentTarget)setPayOpen(false);}}><div className="sheet" role="dialog" aria-label="Pagar pasaje">
    <div className="grab"/>
    <div className="flex items-center justify-between mb-3"><h3 className="text-[18px] font-extrabold">{rc?'Comprobante de pasaje':'Pagar pasaje'}</h3><button onClick={()=>setPayOpen(false)} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center" aria-label="Cerrar"><Ic n="X" s={17}/></button></div>
    {!rc&&<div className="rounded-2xl bg-card2 border border-line p-3 flex items-center gap-3 mb-4"><LineChip r={r}/><div className="flex-1 min-w-0"><div className="text-[12.5px] font-bold truncate">{kit?`Unidad ${kit.unit} · `:''}{r.name}</div><div className="text-[11.5px] text-muted">{MODE_LABEL[r.mode]} · perfil {PROFILES[ep].label}</div></div><div className="text-right"><div className="font-extrabold num">{fare===0?'Bs. 0,00':fmtBs(fare)}</div><div className="text-[10.5px] text-muted">0 % recargo</div></div></div>}
    {user.locked&&!rc?<div className="soft-bad rounded-2xl p-4 text-[13px] font-semibold">Tu billetera está bloqueada. Desbloquéala en Perfil para generar códigos.</div>
    :!token||token.status==='expired'&&!rc?<div className="text-center grid gap-3">
      {token&&token.status==='expired'?<div className="qrbox"><div style={{filter:'blur(2px)',opacity:.5,width:'100%',height:'100%'}}><QRImage data={token.data}/></div><div className="qr-stamp" style={{color:'#B91C1C'}}><span>EXPIRADO</span></div></div>
      :<div className="qrbox grid place-items-center" style={{background:'var(--card2)'}}><Ic n="QrCode" s={90} className="text-muted"/></div>}
      {token&&token.status==='expired'&&<p className="text-[13px] font-semibold" style={{color:'var(--bad)'}}>El código superó los 30 s sin ser leído. Genera uno nuevo.</p>}
      {user.balance<fare&&<p className="text-[13px] font-semibold" style={{color:'var(--bad)'}}>Saldo insuficiente ({fmtBs(user.balance)}). Recarga por Pago Móvil.</p>}
      <button className="btn-brand py-3.5 flex items-center justify-center gap-2" onClick={genToken} disabled={user.balance<fare}><Ic n="QrCode" s={18}/>{token?'Generar nuevo código':'Generar código QR'}</button>
      <p className="text-[11.5px] text-muted">{online?'':'Sin conexión: '}El token MUNC2 se firma con HMAC-SHA256 en el teléfono y el lector físico HID lo verifica sin internet.</p>
    </div>
    :token.status==='active'?<div className="text-center grid gap-3">
      <div className="qrbox"><QRImage data={token.data}/></div>
      <Countdown exp={token.exp}/>
      <div className="rounded-xl bg-card2 border border-line px-3 py-2 text-left grid gap-1">
        <div className="flex items-center justify-between gap-2">
          <div className="lbl">Credencial {token.format==='MUNC2'?'MUNC2 · HMAC-SHA256':'Token offline'}</div>
          {token.format==='MUNC2'&&<span className="chip soft-ok" style={{padding:'1px 7px',fontSize:10.5}}>Compatible lector HID</span>}
        </div>
        <div className="mono text-[11.5px] font-bold break-all">{token.credentialId||token.id}</div>
        <div className="mono text-[10.5px] text-muted break-all">ctr {token.ctr} · firma {String(token.sig||'').slice(0,16)}</div>
      </div>
      <button type="button" onClick={copyMunc2} className="btn-ghost py-2.5 px-3 flex items-center justify-center gap-2 text-[12.5px] font-bold">
        <Ic n={copied?'CheckCircle2':'Copy'} s={15}/>
        {copied?'Token MUNC2 copiado':'Copiar token MUNC2 (prueba)'}
      </button>
      <p className="text-[12px] text-muted">Muestra este QR al lector físico HID de la unidad (o pulsa “Escanear QR activo” en Kit Bus).</p>
    </div>
    :<Receipt rc={rc} token={token}/>}
  </div></div>);
}
function Receipt({rc,token}){const {setPayOpen,genToken,setRideOpen}=useApp();if(!rc)return null;const r=RM[rc.route];
  return(<div className="grid gap-3">
    <div className="flex items-center gap-3"><div className="qrbox" style={{width:96,height:96,padding:6,margin:0,borderRadius:16}}><div style={{opacity:.35,width:'100%',height:'100%'}}><QRImage data={token.data}/></div><div className="qr-stamp" style={{color:'#0073FF',borderRadius:16}}><span style={{fontSize:11,padding:'2px 5px',border:'2.5px solid currentColor'}}>USADO</span></div></div>
      <div><div className="flex items-center gap-1.5 font-extrabold text-[17px]" style={{color:'var(--ok-ink)'}}><Ic n="CheckCircle2" s={20}/>Pasaje validado</div><div className="text-[12.5px] text-muted">Token invalidado y bloqueado en la lista anti-doble gasto del validador.</div></div></div>
    <dl className="rounded-2xl border border-line divide-y divide-[var(--line)] text-[13px]">
      {[['Unidad',`${rc.unit} · ${r.vehicle}`],['Línea',`${r.code} · ${r.name}`],['Perfil',PROFILES[rc.profile].label],['Tarifa Gaceta',fmtBs(FARES[r.mode].general)],['Descuento',rc.profile==='general'?'—':rc.profile==='estudiante'?'50 %':'100 % exonerado'],['Pagado',fmtBs(rc.fare)],['Saldo restante',fmtBs(rc.balance)],['Hora',hhmm(rc.ts)],['Transacción',rc.id]].map(([k,v])=><div key={k} className="flex justify-between gap-3 px-3.5 py-2"><dt className="text-muted">{k}</dt><dd className={'font-semibold text-right '+(k==='Transacción'?'mono text-[11.5px]':'num')}>{v}</dd></div>)}
    </dl>
    <div className="grid grid-cols-2 gap-2"><button className="btn-ghost py-3" onClick={()=>{setPayOpen(false);setRideOpen(true);}}>Ver mi viaje en vivo</button><button className="btn-brand py-3" onClick={genToken}>Nuevo pasaje</button></div>
  </div>);}

// ----- Asistente de voz -----
const QUICK=['Quiero ir de Catia a Las Mercedes','Llévame a El Hatillo','Voy hacia Petare','De Coche a Altamira','Quiero ir a La Trinidad desde San Bernardino'];
function VoiceSheet(){
  const {setVoiceOpen,voiceQuery,voiceResult,setTab,speakOn,setSpeakOn,here}=useApp();
  const [listening,setListening]=useState(false);const [interim,setInterim]=useState('');const [msg,setMsg]=useState('');const [txt,setTxt]=useState('');
  const [ai,setAi]=useState(null);
  const recRef=useRef(null);
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  const assistantStub=q=>{
    const t=norm(q);
    if(/pago|pagar|qr|billetera|saldo|recarga/.test(t))return 'Puedes pagar tu pasaje desde Billetera con el QR dinámico de 30 segundos, Pago Móvil C2B o tarjeta NFC. El QR funciona incluso sin conexión y se valida en el kit del autobús.';
    if(/tarifa|precio|cuanto|cuesta|pasaje/.test(t))return `La tarifa general de superficie es ${fmtBs(FARES.sup.general)} y la de BRT/Metro ${fmtBs(FARES.brt.general)}. Estudiantes pagan 50 % y adultos mayores o personas con discapacidad están exonerados con verificación.`;
    if(/rostro|facial|codigo|totp|acceso|seguridad/.test(t))return 'Puedes entrar con reconocimiento facial desde la cámara del dispositivo o con un código TOTP de 6 dígitos. Si la cámara no está disponible, usa el código de respaldo.';
    if(/hola|buenas|hey|laura/.test(t))return 'Hola, soy Laura, la asistente de RutApp. Dime a dónde quieres ir y te calculo la ruta por superficie y Metro.';
    return 'Soy Laura, la asistente de RutApp. Puedo planificar tu viaje, explicarte tarifas, el pago QR/NFC y el acceso seguro. Prueba: “Llévame de Catia a Las Mercedes”.';
  };
  const ask=async q=>{
    const p=parseTrip(q,here);
    if(p){setAi(null);voiceQuery(q);return;}
    const endpoint=window.RUTAPP_ASSISTANT_URL||'/api/ai/assist';
    setAi({q,a:'Consultando a Laura…'});
    try{
      const res=await fetch(endpoint,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:q,prompt:q,context:'RoutApp · Caracas'})});
      const data=await res.json().catch(()=>({}));
      const a=(data.status==='success'&&data.answer)||data.reply||data.response||data.text||data.message||assistantStub(q);
      setAi({q,a});if(speakOn)speak(a);return;
    }catch(e){}
    const a=assistantStub(q);setAi({q,a});if(speakOn)speak(a);
  };
  const start=()=>{setMsg('');if(!SR){setMsg('Este navegador no ofrece reconocimiento de voz. Usa una frase rápida o escribe tu destino.');return;}
    try{const rec=new SR();rec.lang='es-VE';rec.interimResults=true;rec.maxAlternatives=1;
      rec.onresult=e=>{let fin='',inter='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)fin+=t;else inter+=t;}setInterim(inter||fin);if(fin){ask(fin);}};
      rec.onerror=e=>{setListening(false);setMsg(e.error==='not-allowed'||e.error==='service-not-allowed'?'El micrófono está bloqueado en este entorno. Usa una frase rápida o escribe tu destino.':e.error==='no-speech'?'No escuché nada. Intenta de nuevo o usa una frase rápida.':'No se pudo usar el micrófono ('+e.error+'). Usa una frase rápida.');};
      rec.onend=()=>setListening(false);
      recRef.current=rec;rec.start();setListening(true);setInterim('');}
    catch(e){setListening(false);setMsg('No se pudo iniciar el micrófono. Usa una frase rápida o escribe tu destino.');}};
  const stop=()=>{try{recRef.current&&recRef.current.stop();}catch(e){}setListening(false);};
  useEffect(()=>()=>{try{recRef.current&&recRef.current.abort();}catch(e){}},[]);
  const vr=voiceResult;
  return(<div className="sheet-bg" onClick={e=>{if(e.target===e.currentTarget)setVoiceOpen(false);}}><div className="sheet" role="dialog" aria-label="Laura · asistente de voz">
    <div className="grab"/>
    <div className="flex items-center justify-between"><h3 className="text-[18px] font-extrabold flex items-center gap-2"><Ic n="Sparkles" s={18} className="text-brand"/>Laura · Asistente de voz</h3>
      <div className="flex gap-1.5"><button onClick={()=>setSpeakOn(!speakOn)} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center" aria-label={speakOn?'Silenciar respuesta':'Activar respuesta hablada'}><Ic n={speakOn?'Volume2':'VolumeX'} s={17}/></button><button onClick={()=>setVoiceOpen(false)} className="w-9 h-9 rounded-full bg-card2 border border-line grid place-items-center" aria-label="Cerrar"><Ic n="X" s={17}/></button></div></div>
    <div className="flex flex-col items-center py-3 gap-2">
      <button onClick={listening?stop:start} className="w-20 h-20 rounded-[26px] grid place-items-center text-white" style={{background:listening?'var(--bad)':'linear-gradient(135deg,var(--brand),var(--brand-deep))',boxShadow:'0 14px 30px -12px rgba(0,115,255,.8)'}} aria-label={listening?'Detener':'Hablar'}><Ic n={listening?'Square':'Mic'} s={32}/></button>
      <div className={'waves '+(listening?'':'idle')} aria-hidden="true">{[0,1,2,3,4,5,6].map(i=><i key={i}/>)}</div>
      <div className="text-[13px] text-muted text-center min-h-[20px]">{listening?(interim||'Te escucho… di por ejemplo “Quiero ir de Catia a Las Mercedes”'):'Toca el micrófono y di a dónde vas'}</div>
      {msg&&<p className="text-[12.5px] font-semibold soft-warn rounded-xl px-3 py-2 text-center">{msg}</p>}
    </div>
    <div className="lbl mb-2">Frases rápidas de prueba</div>
    <div className="flex flex-wrap gap-2 mb-3">{QUICK.map(q=><button key={q} onClick={()=>ask(q)} className="chip bg-card2 border border-line text-ink text-[12px] py-1.5">“{q}”</button>)}</div>
    <form className="flex gap-2 mb-3" onSubmit={e=>{e.preventDefault();if(txt.trim()){ask(txt);setTxt('');}}}><label htmlFor="v-txt" className="sr-only">Escribe tu viaje</label><input id="v-txt" value={txt} onChange={e=>setTxt(e.target.value)} placeholder="o escribe: de Propatria a Chuao" className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-line bg-card2 text-[13.5px]"/><button className="btn-brand px-3.5" aria-label="Enviar"><Ic n="Send" s={17}/></button></form>
    {ai&&<div className="rounded-2xl border border-line p-3.5 grid gap-2" aria-live="polite">
      <div className="flex items-center gap-2 flex-wrap text-[12px] text-muted"><span className="chip" style={{background:'var(--brand-soft)',color:'var(--brand)'}}><Ic n="Sparkles" s={12}/>Laura</span>Escuché: <b className="text-ink">“{ai.q}”</b></div>
      <p className="text-[13px] leading-relaxed">{ai.a}</p>
      <p className="text-[11px] text-muted">Respuesta local demo. Para respuestas generativas, conecta Ollama o tu backend en <code className="mono text-[11px]">window.RUTAPP_ASSISTANT_URL</code>.</p>
    </div>}
    {vr&&<div className="rounded-2xl border border-line p-3.5 grid gap-2" aria-live="polite">
      <div className="text-[12px] text-muted">Escuché: <b className="text-ink">“{vr.q}”</b></div>
      {vr.err?<p className="text-[13px] font-semibold" style={{color:'var(--bad)'}}>{vr.err}</p>:<>
        <div className="flex items-center gap-1.5 flex-wrap font-bold text-[13px]"><Ic n="LocateFixed" s={14} className="text-brand"/>{NODES[vr.o].n}<Ic n="ChevronRight" s={14} className="text-muted"/><Ic n="MapPin" s={14} className="text-orange"/>{NODES[vr.d].n}</div>
        {vr.j&&<><div className="flex items-center gap-1.5 flex-wrap">{vr.j.rides.map((l,ix)=><React.Fragment key={ix}>{ix>0&&<span className="text-[11px] font-bold text-muted px-1">transbordo en {NODES[l.from].n.split(' / ')[0]}</span>}<LineChip r={RM[l.route]}/></React.Fragment>)}<span className="ml-auto font-extrabold num">≈ {Math.round(vr.j.total)} min</span></div>
        {vr.warn&&<div role="alert" className="rounded-xl p-2.5 soft-bad text-[12.5px] font-semibold leading-snug"><div className="font-extrabold flex items-center gap-1.5 mb-0.5"><Ic n="AlertTriangle" s={15}/>Atención prioritaria</div>{vr.warn}</div>}
        <p className="text-[13px] leading-relaxed">{vr.say}</p>
        <button className="btn-brand py-2.5 flex items-center justify-center gap-2" onClick={()=>{setVoiceOpen(false);setTab('rutas');}}><Ic n="Map" s={16}/>Ver ruta en el mapa</button></>}
      </>}
    </div>}
  </div></div>);
}

// ----- Billetera -----
const BANKS=['Banesco','Mercantil','Banco de Venezuela','BBVA Provincial','BNC'];
function WalletTab(){
  const {user,setUser,online,setPayOpen,toast,walletFocus,setWalletFocus}=useApp();
  const ep=effProfile(user);
  const [sub,setSub]=useState(null);
  const [bank,setBank]=useState(BANKS[0]);const [amt,setAmt]=useState(1000);const [busy,setBusy]=useState(false);const [linking,setLinking]=useState(false);

  useEffect(()=>{
    if(walletFocus==='recarga'||walletFocus==='nfc')setSub(walletFocus);
    if(walletFocus)setWalletFocus(null);
  },[walletFocus]);

  const recharge=()=>{if(!online){toast('La recarga por Pago Móvil necesita conexión 4G.','bad');return;}setBusy(true);setTimeout(()=>{const ref=String(Math.floor(Math.random()*9e7+1e7));setUser(u=>({...u,balance:u.balance+amt,history:[{ts:Date.now(),amount:amt,desc:`Recarga Pago Móvil C2B · ${bank} · Ref. ${ref}`,kind:'in'},...u.history]}));setBusy(false);toast(`Recarga acreditada: ${fmtBs(amt)} · Ref. ${ref}`,'ok');setSub(null);},1400);};
  const link=()=>{setLinking(true);setTimeout(()=>{const id=Array.from({length:6},()=>Math.floor(Math.random()*256).toString(16).padStart(2,'0').toUpperCase()).join(':');setUser(u=>({...u,nfc:{linked:true,uid:id},history:[{ts:Date.now(),amount:0,desc:`Tarjeta NFC vinculada · ${id}`,kind:'info'},...u.history]}));setLinking(false);toast('Tarjeta NFC vinculada a tu billetera','ok');},1500);};

  if(sub==='recarga')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Recargar saldo" sub="Pago Móvil C2B instantáneo" onBack={()=>setSub(null)}/>
    <section className="card p-4 grid gap-3">
      <div className="flex items-center gap-2"><Ic n="Smartphone" s={18} className="text-brand"/><h3 className="font-extrabold">Datos de la recarga</h3>{!online&&<span className="chip ml-auto" style={{background:'var(--orange-soft)',color:'var(--orange)'}}>Requiere 4G</span>}</div>
      <label htmlFor="w-bank" className="grid gap-1 text-[12px] font-semibold">Banco emisor<select id="w-bank" value={bank} onChange={e=>setBank(e.target.value)} className="px-3 py-2.5 rounded-xl border border-line bg-card2 text-[14px] font-medium">{BANKS.map(b=><option key={b}>{b}</option>)}</select></label>
      <div className="grid gap-1 text-[12px] font-semibold">Monto en bolívares<div className="grid grid-cols-4 gap-2">{[500,1000,2300,5000].map(v=><button key={v} onClick={()=>setAmt(v)} aria-pressed={amt===v} className={'py-2 rounded-xl border text-[13px] font-bold num '+(amt===v?'border-brand bg-soft text-brand':'border-line bg-card2')}>{nf0.format(v)}</button>)}</div></div>
      <div className="text-[12px] text-muted num">Pagas {fmtBs(amt)} (≈ {fmtUsd(amt/BCV)}) a RutApp · 0102 · J-50123456-7 · tel. 0414-000 0000</div>
      <button className="btn-brand py-3 flex items-center justify-center gap-2" onClick={recharge} disabled={busy||!online}>{busy?<><Ic n="RefreshCw" s={16} className="animate-spin"/>Confirmando con el banco…</>:<>Confirmar recarga</>}</button>
    </section>
  </div>);

  if(sub==='nfc')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Tarjeta física NFC" sub={user.nfc.linked?'Vinculada':'Sin vincular'} onBack={()=>setSub(null)}/>
    <section className="card p-4 grid gap-3">
      <div className="rounded-2xl p-4 text-white relative overflow-hidden" style={{background:'linear-gradient(135deg,#0A2A4A,#1D6FE8)',aspectRatio:'1.7',maxWidth:'100%'}}>
        <div className="flex justify-between"><span className="font-extrabold">RutApp</span><Ic n="Nfc" s={22}/></div>
        <div className="absolute left-4 bottom-4 right-4"><div className="mono text-[13px] tracking-wider">{user.nfc.linked?user.nfc.uid:'••:••:••:••:••:••'}</div><div className="flex justify-between text-[11px] opacity-85 mt-1"><span>{user.name}</span><span>{PROFILES[ep].label}</span></div></div>
        <div className="absolute w-9 h-7 rounded-md left-4 top-12" style={{background:'linear-gradient(135deg,#F6D98A,#C9A04A)'}}/>
      </div>
      <p className="text-[12.5px] text-muted">{user.nfc.linked?'La tarjeta paga con el mismo saldo y perfil de tu billetera. En el Kit Bus usa “Acercar tarjeta NFC”.':'Pensada para adultos mayores o personas sin smartphone: paga acercándola al validador.'}</p>
      {user.nfc.linked?<button className="btn-ghost py-2.5" onClick={()=>{setUser(u=>({...u,nfc:{linked:false,uid:null}}));toast('Tarjeta desvinculada');}}>Desvincular tarjeta</button>
      :<button className="btn-brand py-3 flex items-center justify-center gap-2" onClick={link} disabled={linking}>{linking?<><Ic n="Radio" s={16} className="animate-pulse"/>Acerca la tarjeta al teléfono…</>:<>Vincular tarjeta NFC</>}</button>}
    </section>
  </div>);

  if(sub==='tarifas')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Tarifas de Gaceta" sub="0 % de recargo al pasajero" onBack={()=>setSub(null)}/>
    <section className="card p-4">
      <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Perfil</th><th>Superficie</th><th>Metro / BRT</th></tr></thead><tbody>{Object.entries(PROFILES).map(([k,p])=><tr key={k} style={k===ep?{background:'var(--brand-soft)'}:{}}><td className="font-semibold">{p.label}</td><td className="num">{fmtBs(FARES.sup[k])}</td><td className="num">{fmtBs(FARES.brt[k])}</td></tr>)}</tbody></table></div>
      <p className="text-[11.5px] text-muted mt-3">Moneda base VES · 0 % de recargo al pasajero. La línea paga una comisión del 2 % en la liquidación diaria.</p>
    </section>
  </div>);

  if(sub==='movimientos')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Movimientos" sub={`${user.history.length} registros`} onBack={()=>setSub(null)}/>
    <section className="card p-4">
      <ul className="divide-y divide-[var(--line)]">{user.history.map((h,i)=><li key={i} className="flex items-center gap-3 py-2.5"><span className={'w-8 h-8 rounded-xl grid place-items-center flex-none '+(h.kind==='in'?'soft-ok':h.kind==='out'?'bg-card2':'bg-soft text-brand')}><Ic n={h.kind==='in'?'Plus':h.kind==='out'?'Bus':'Info'} s={15}/></span><span className="flex-1 min-w-0"><span className="block text-[13px] font-semibold truncate">{h.desc}</span><span className="block text-[11px] text-muted">{new Date(h.ts).toLocaleString('es-VE',{dateStyle:'short',timeStyle:'short'})}</span></span>{h.kind!=='info'&&<span className={'num font-bold text-[13px] '+(h.kind==='in'?'text-okink':'')}>{h.amount>0?'+':h.amount<0?'−':''}{fmtBs(Math.abs(h.amount))}</span>}</li>)}</ul>
    </section>
  </div>);

  return(<div className="px-4 pt-2 grid gap-4">
    <h2 className="text-[19px] font-extrabold">Billetera</h2>
    <div className="hero rounded-[24px] p-5 pb-6">
      <div className="flex justify-between items-start relative z-[1]"><div><div className="text-[11px] font-bold tracking-[.08em] uppercase opacity-80">Saldo disponible</div><div className="text-[32px] font-extrabold num leading-tight mt-1">{fmtBs(user.balance)}</div><div className="text-[12.5px] opacity-85 num">≈ {fmtUsd(user.balance/BCV)} · tasa BCV 877,90</div></div><span className="chip" style={{background:'rgba(255,255,255,.16)',color:'#fff'}}><Ic n={PROFILES[ep].icon} s={13}/>{PROFILES[ep].label}</span></div>
      <div className="mono text-[11px] opacity-75 mt-3 relative z-[1]">{user.wallet} · {user.cedula}</div>
    </div>

    <div className="grid grid-cols-2 gap-2.5">
      <button onClick={()=>setPayOpen(true)} className="btn-brand py-3.5 flex items-center justify-center gap-2"><Ic n="QrCode" s={18}/>Pagar pasaje</button>
      <button onClick={()=>setSub('recarga')} className="btn-ghost py-3.5 flex items-center justify-center gap-2"><Ic n="Plus" s={18}/>Recargar saldo</button>
    </div>

    <div className="lbl">Opciones de billetera</div>
    <div className="menu-list">
      <button onClick={()=>setSub('recarga')} className="menu-row">
        <span className="menu-ic"><Ic n="Smartphone" s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Recarga por Pago Móvil C2B</span><span className="block text-[12px] text-muted truncate">Acreditación inmediata en bolívares</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>
      <button onClick={()=>setSub('nfc')} className="menu-row">
        <span className="menu-ic"><Ic n="Nfc" s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Tarjeta física NFC</span><span className="block text-[12px] text-muted truncate">{user.nfc.linked?`Vinculada · ${user.nfc.uid}`:'Vincular tarjeta para pagar sin teléfono'}</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>
      <button onClick={()=>setSub('tarifas')} className="menu-row">
        <span className="menu-ic"><Ic n="Receipt" s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Tarifas de Gaceta vigentes</span><span className="block text-[12px] text-muted truncate">Tu tarifa: {FARES.sup[ep]===0?'Gratis':fmtBs(FARES.sup[ep])} · 0 % recargo</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>
      <button onClick={()=>setSub('movimientos')} className="menu-row">
        <span className="menu-ic"><Ic n="History" s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Historial de movimientos</span><span className="block text-[12px] text-muted truncate">{user.history[0]?user.history[0].desc:'Sin movimientos recientes'}</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>
    </div>
  </div>);
}

// ----- Perfil -----
function ProfileTab(){
  const {user,setUser,toast,logout,mobile,online,toggleOnline,setView}=useApp();
  const [sub,setSub]=useState(null);
  const [want,setWant]=useState(user.profile);const [doc,setDoc]=useState(null);const [err,setErr]=useState('');
  const vchip={ok:['soft-ok','Verificado','BadgeCheck'],review:['soft-warn','En revisión','Clock'],none:['soft-bad','Sin documento','Info'],rejected:['soft-bad','Rechazado','XCircle']}[user.verif]||['soft-ok','Verificado','BadgeCheck'];
  const submit=()=>{setErr('');
    if(want==='mayor'&&!((user.sexo==='F'&&user.edad>=55)||(user.sexo==='M'&&user.edad>=60))){setErr(`Con ${user.edad} años (${user.sexo==='F'?'mujer':'hombre'}) no aplica la exoneración: mujeres desde 55 y hombres desde 60.`);return;}
    if(want!=='general'&&!doc){setErr('Sube el documento requerido para enviar la solicitud.');return;}
    if(want==='general'){setUser(u=>({...u,profile:'general',verif:'ok',doc:null}));toast('Perfil cambiado a General');setSub(null);return;}
    setUser(u=>({...u,profile:want,verif:'review',doc}));toast('Documento enviado. Verificando…');setSub(null);
    setTimeout(()=>{setUser(u=>u.profile===want?{...u,verif:'ok'}:u);toast(`Perfil ${PROFILES[want].label} verificado. Nueva tarifa activa.`,'ok');},3000);
  };

  if(sub==='tarifa')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Perfil de tarifa" sub="Verificación de descuento o exoneración" onBack={()=>setSub(null)}/>
    <section className="card p-4 grid gap-3">
      <div className="grid grid-cols-2 gap-2">{Object.entries(PROFILES).map(([k,p])=><button key={k} onClick={()=>{setWant(k);setDoc(null);setErr('');}} aria-pressed={want===k} className={'text-left p-2.5 rounded-2xl border '+(want===k?'border-brand bg-soft':'border-line bg-card2')}><span className="flex items-center gap-1.5 font-bold text-[12.5px]"><Ic n={p.icon} s={14}/>{p.label}</span><span className="block text-[11px] text-muted mt-0.5">{p.rule}</span></button>)}</div>
      {want!=='general'&&want!==user.profile&&<DocUpload id="p-doc" label={PROFILES[want].doc} value={doc} onChange={setDoc}/>}
      {want==='mayor'&&<p className="text-[12px] text-muted">Se valida la cédula contra la fecha de nacimiento. Al aprobarse se habilita la vinculación con tarjeta física NFC.</p>}
      {err&&<p role="alert" className="text-[12.5px] font-semibold soft-bad rounded-xl px-3 py-2">{err}</p>}
      <button className="btn-brand py-3" onClick={submit} disabled={want===user.profile}>{want===user.profile?'Perfil actual':'Enviar a verificación'}</button>
    </section>
  </div>);

  if(sub==='seguridad')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Seguridad de cuenta" sub={user.wallet} onBack={()=>setSub(null)}/>
    <section className="card p-4 grid gap-3">
      <div className="flex items-center gap-3"><div className="flex-1"><div className="font-semibold text-[13.5px]">Bloquear billetera</div><div className="text-[12px] text-muted">Si pierdes el teléfono, nadie podrá generar códigos con tu saldo.</div></div>
        <button role="switch" aria-checked={user.locked} onClick={()=>{setUser(u=>({...u,locked:!u.locked}));toast(user.locked?'Billetera desbloqueada':'Billetera bloqueada');}} className="w-12 h-7 rounded-full relative flex-none transition" style={{background:user.locked?'var(--bad)':'var(--line)'}}><span className="absolute top-1 w-5 h-5 rounded-full bg-white transition-all" style={{left:user.locked?26:4}}/></button></div>
      <div className="text-[12px] text-muted pt-2 border-t border-line">Teléfono asociado: {user.phone} · Billetera {user.wallet}</div>
    </section>
  </div>);

  if(sub==='ajustes')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Apariencia y guía" sub="Personaliza la aplicación" onBack={()=>setSub(null)}/>
    <section className="card p-4 grid gap-3">
      <ThemeToggle variant="switch"/>
      <TourReplay/>
    </section>
  </div>);

  if(sub==='demo')return(<div className="px-4 pt-2 grid gap-4">
    <SubHeader title="Opciones de demostración" sub="Simulación y Modo Conductor" onBack={()=>setSub(null)}/>
    <section className="card p-4 grid gap-3">
      <div className="flex items-center gap-3"><div className="flex-1"><div className="font-semibold text-[13.5px]">Simular sin conexión</div><div className="text-[12px] text-muted">Offline-First Edge: QR, ruteo y validación siguen funcionando.</div></div>
        <button role="switch" aria-checked={!online} aria-label="Simular sin conexión" onClick={toggleOnline} className="w-12 h-7 rounded-full relative flex-none transition" style={{background:!online?'var(--orange)':'var(--line)'}}><span className="absolute top-1 w-5 h-5 rounded-full bg-white transition-all" style={{left:!online?26:4}}/></button></div>
      <div className="flex items-center justify-between text-[13px]"><span className="text-muted">Tasa BCV referencial</span><span className="font-bold num">877,90 Bs/USD</span></div>
      <div className="flex items-center justify-between text-[13px] gap-2"><span className="text-muted">Hora de la simulación (×30)</span><ClockControl compact/></div>
      <button className="btn-brand py-3 flex items-center justify-center gap-2" onClick={()=>setView('conductor')}><Ic n="Bus" s={16}/>Abrir Modo Conductor / Kit Bus</button>
    </section>
  </div>);

  return(<div className="px-4 pt-2 grid gap-4">
    <h2 className="text-[19px] font-extrabold">Perfil</h2>
    <div className="card p-4 flex items-center gap-3.5"><span className="w-14 h-14 rounded-2xl grid place-items-center text-white text-[20px] font-extrabold flex-none" style={{background:'linear-gradient(135deg,var(--brand),var(--brand-deep))'}}>{user.name.split(' ').map(s=>s[0]).slice(0,2).join('')}</span>
      <div className="min-w-0 flex-1"><div className="font-extrabold text-[16px] truncate">{user.name}</div><div className="text-[12.5px] text-muted">{user.cedula} · {user.sexo==='F'?'Mujer':'Hombre'}, {user.edad} años</div><div className="flex gap-1.5 mt-1.5 flex-wrap"><span className="chip bg-soft text-brand"><Ic n={PROFILES[user.profile].icon} s={12}/>{PROFILES[user.profile].label}</span><span className={'chip '+vchip[0]}><Ic n={vchip[2]} s={12}/>{vchip[1]}</span></div></div></div>

    <div className="lbl">Configuración de cuenta</div>
    <div className="menu-list">
      <button onClick={()=>setSub('tarifa')} className="menu-row">
        <span className="menu-ic"><Ic n={PROFILES[user.profile].icon} s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Verificación de perfil de tarifa</span><span className="block text-[12px] text-muted truncate">{PROFILES[user.profile].label} · {vchip[1]}</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>
      <button onClick={()=>setSub('seguridad')} className="menu-row">
        <span className="menu-ic"><Ic n="ShieldCheck" s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Seguridad y bloqueo</span><span className="block text-[12px] text-muted truncate">{user.locked?'Billetera bloqueada':'Billetera activa'} · {user.phone}</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>
      <button onClick={()=>setSub('ajustes')} className="menu-row">
        <span className="menu-ic"><Ic n="Sliders" s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Tema claro/oscuro y guía</span><span className="block text-[12px] text-muted truncate">Cambiar apariencia o repetir tutorial</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>
      {mobile&&<button onClick={()=>setSub('demo')} className="menu-row">
        <span className="menu-ic"><Ic n="Bus" s={20}/></span>
        <span className="flex-1 min-w-0"><span className="block font-extrabold text-[14px]">Modo Conductor y simulación</span><span className="block text-[12px] text-muted truncate">Cambiar a Kit Bus o probar modo offline</span></span>
        <Ic n="ChevronRight" s={18} className="text-muted"/>
      </button>}
    </div>

    <button className="btn-ghost py-3 mb-2 flex items-center justify-center gap-2" onClick={logout}><Ic n="LogOut" s={16}/>Cerrar sesión</button>
  </div>);
}

// ============ Kit hardware a bordo ============
// ---------- Cámaras 3D: mapa de profundidad, vista cenital y lecturas ----------
const TURBO=[[0,[3,24,68]],[.12,[0,73,179]],[.25,[0,115,255]],[.38,[59,158,255]],[.5,[56,189,248]],[.62,[125,211,252]],[.74,[255,214,90]],[.86,[249,115,22]],[1,[185,28,28]]];
function cmap(t){t=Math.max(0,Math.min(1,t));for(let i=1;i<TURBO.length;i++){if(t<=TURBO[i][0]){const [a,ca]=TURBO[i-1],[b,cb]=TURBO[i];const f=(t-a)/(b-a);return `rgb(${ca.map((v,k)=>Math.round(v+(cb[k]-v)*f)).join(',')})`;}}return 'rgb(160,17,1)';}
const hT=h=>h/2.05;
function camReading(b,r,log){const counted=(log||[]).filter(e=>e.counted).slice(0,20);const acc=counted.length?counted.reduce((s,e)=>s+e.conf,0)/counted.length:98.9;
  const din=b.din||[],dout=b.dout||[];return{est:b.pax,unc:Math.round(b.unc||0),acc,in:din.reduce((s,x)=>s+x,0),out:dout.reduce((s,x)=>s+x,0),din,dout};}
const LIGHT={dia:{l:'Día',lux:'32.000 lux',nir:false},noche:{l:'Noche',lux:'0,3 lux',nir:true},tunel:{l:'Túnel',lux:'8 lux',nir:true}};

function DepthView({door,label,events,light,inN,outN}){
  const cv=useRef(null),ev=useRef(events),lt=useRef(light);ev.current=events;lt.current=light;
  useEffect(()=>{const c=cv.current;if(!c)return;const g=c.getContext('2d');const W=240,H=170;const dpr=Math.min(2,window.devicePixelRatio||1);c.width=W*dpr;c.height=H*dpr;g.scale(dpr,dpr);
    // textura del piso y marco de la puerta (profundidad estática)
    const fl=document.createElement('canvas');fl.width=W;fl.height=H;const f=fl.getContext('2d');const im=f.createImageData(W,H);
    const N=[];for(let y=0;y<=H/10+1;y++){N.push([]);for(let x=0;x<=W/10+1;x++)N[y].push(Math.random());}
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const gx=x/10,gy=y/10,x0=Math.floor(gx),y0=Math.floor(gy),fx=gx-x0,fy=gy-y0;
      const n=N[y0][x0]*(1-fx)*(1-fy)+N[y0][x0+1]*fx*(1-fy)+N[y0+1][x0]*(1-fx)*fy+N[y0+1][x0+1]*fx*fy;
      let t=0.03+n*0.05;if(x<14||x>W-14)t=0.42+n*0.04;if(y>H-26)t=0.0+n*0.03;if(y>H-30&&y<=H-26)t=0.16;
      const m=cmap(t).match(/\d+/g);const o=(y*W+x)*4;im.data[o]=+m[0];im.data[o+1]=+m[1];im.data[o+2]=+m[2];im.data[o+3]=255;}
    f.putImageData(im,0,0);
    let raf;const blob=(x,y,e,a)=>{const h=e.h;
      if(e.kind==='adulto'||e.kind==='nino'){const s=e.kind==='nino'?0.72:1;
        let gr=g.createRadialGradient(x,y,2,x,y,24*s);gr.addColorStop(0,cmap(hT(h-0.26)));gr.addColorStop(1,cmap(hT(h-0.5)));g.fillStyle=gr;g.beginPath();g.ellipse(x,y,24*s,14*s,0,0,7);g.fill();
        gr=g.createRadialGradient(x,y-1,1,x,y,11*s);gr.addColorStop(0,cmap(hT(h)));gr.addColorStop(1,cmap(hT(h-0.14)));g.fillStyle=gr;g.beginPath();g.arc(x,y,11*s,0,7);g.fill();}
      else if(e.kind==='coche'){g.fillStyle=cmap(hT(h));g.beginPath();g.roundRect?g.roundRect(x-15,y-22,30,44,8):g.rect(x-15,y-22,30,44);g.fill();g.fillStyle=cmap(hT(h-0.3));g.fillRect(x-11,y+6,22,12);}
      else if(e.kind==='maleta'){g.fillStyle=cmap(hT(h));g.fillRect(x-12,y-16,24,32);g.fillStyle=cmap(hT(h+0.1));g.fillRect(x-4,y-19,8,4);}
      else {g.fillStyle=cmap(hT(h));g.beginPath();g.ellipse(x,y,16,7,0,0,7);g.fill();g.beginPath();g.arc(x+15,y-2,5,0,7);g.fill();}
      const ok=e.counted;g.strokeStyle=ok?'rgba(255,255,255,.9)':'rgba(255,90,90,.95)';g.lineWidth=1.2;if(!ok)g.setLineDash([3,3]);
      const bw=e.kind==='coche'?40:e.kind==='adulto'?54:40,bh=e.kind==='coche'?52:38;g.strokeRect(x-bw/2,y-bh/2,bw,bh);g.setLineDash([]);
      const txt=ok?(e.group?`${e.h.toFixed(2).replace('.',',')} m`:`${e.h.toFixed(2).replace('.',',')} m · ${e.conf.toFixed(1).replace('.',',')}%`):e.kind==='nino'?`niño ${e.h.toFixed(2).replace('.',',')} m · filtrado`:`${CAM_KIND[e.kind].toLowerCase()} · no contado`;
      g.font='600 9.5px "JetBrains Mono",monospace';const tw=g.measureText(txt).width;g.fillStyle='rgba(0,0,0,.6)';g.fillRect(x-tw/2-3,y-bh/2-13,tw+6,12);g.fillStyle=ok?'#fff':'#ffb4b4';g.fillText(txt,x-tw/2,y-bh/2-4);};
    const draw=()=>{g.drawImage(fl,0,0,W,H);const now=Date.now();const L=H*0.5;let flash=null;
      ev.current.forEach(e=>{const a=(now-e.ts)/1700;if(a<0||a>1)return;const y=e.dir==='IN'?H*(1.08-a*1.16):H*(-0.08+a*1.16);if(Math.abs(y-L)<6&&e.counted)flash=e.dir;blob(W/2+e.dx,y,e,a);});
      g.strokeStyle=flash==='IN'?'#38BDF8':flash==='OUT'?'#fb923c':'rgba(255,255,255,.55)';g.lineWidth=flash?2.5:1;g.setLineDash([6,5]);g.beginPath();g.moveTo(16,L);g.lineTo(W-16,L);g.stroke();g.setLineDash([]);
      g.font='700 8.5px "Plus Jakarta Sans",sans-serif';g.fillStyle='rgba(255,255,255,.75)';g.fillText('INTERIOR',18,13);g.fillText('EXTERIOR',18,H-8);g.fillText('LÍNEA DE CONTEO',W-92,L-5);
      const li=LIGHT[lt.current];g.textAlign='right';g.fillText((li.nir?'NIR 850 nm · ':'ToF · ')+li.lux,W-18,13);g.textAlign='left';
      };
    draw();raf=setInterval(draw,40);return()=>clearInterval(raf);},[]);
  return(<figure className="depth"><canvas ref={cv} style={{width:'100%',aspectRatio:'240 / 170',display:'block'}} role="img" aria-label={`Mapa de profundidad de la ${label}`}/>
    <figcaption className="flex items-center justify-between gap-2 px-2.5 py-1.5"><span className="font-bold text-[11.5px]">{label}</span><span className="mono text-[11px]"><span style={{color:'#38BDF8'}}>↑{inN}</span> · <span style={{color:'#fb923c'}}>↓{outN}</span></span></figcaption></figure>);
}

function BusTopView({b,r,log}){
  const s=seating(b,r);const rows=Math.ceil(r.seats/4);const pitch=268/rows;const nd=r.doors||2;
  const doorX=nd===3?[318,216,112]:[318,140];const now=Date.now();
  const seatFill=k=>{if(k<r.pref){if(k<s.prefPrio)return 'var(--blue)';if(k<s.prefOcc)return 'var(--orange)';return 'none';}const reg=s.seated-s.prefOcc;return (k-r.pref)<reg?'var(--brand)':'none';};
  const seats=[];for(let k=0;k<r.seats;k++){const row=Math.floor(k/4),col=k%4;const x=300-row*pitch-pitch*0.82;const y=[24,42,80,98][col];seats.push(<rect key={k} x={x} y={y} width={Math.min(20,pitch-4)} height={14} rx="4" fill={seatFill(k)} stroke={k<r.pref?'var(--blue)':'var(--muted)'} strokeOpacity={k<r.pref?1:.45} strokeWidth={k<r.pref?1.6:1}/>);}
  const stand=[];for(let i=0;i<s.standing;i++)stand.push(<circle key={i} cx={290-i*(250/Math.max(1,s.standing))} cy={66+(i%2?4:-4)} r="4" fill="var(--warn)"/>);
  return(<svg viewBox="0 0 380 152" width="100%" role="img" aria-label={`Vista cenital: ${b.pax} pasajeros, ${nd} puertas con cámaras 3D`}>
    <rect x="12" y="12" width="352" height="108" rx="20" fill="var(--card2)" stroke={r.color} strokeWidth="3"/>
    <path d="M352 22 Q366 66 352 110" fill="none" stroke={r.color} strokeWidth="5" strokeLinecap="round"/>
    <text x="344" y="70" fontSize="9" fontWeight="800" fill="var(--muted)" textAnchor="middle" transform="rotate(90 344 66)">FRENTE</text>
    <rect x="322" y="24" width="18" height="16" rx="4" fill="var(--muted)" opacity=".5"/>
    {seats}{stand}
    {doorX.slice(0,nd).map((x,d)=>{const cam=d===0;const hot=cam&&log.some(e=>e.door===0&&!e.est&&now-e.ts>=0&&now-e.ts<1700);return(<g key={d}>
      <rect x={x-15} y="114" width="30" height="10" fill="var(--bg)"/>
      {cam?<><circle cx={x} cy="104" r={hot?24:20} fill="var(--brand)" fillOpacity={hot?.28:.12} stroke="var(--brand)" strokeDasharray="3 3"/>
      <rect x={x-6} y="98" width="12" height="9" rx="2.5" fill="var(--ink)"/><circle cx={x} cy="102.5" r="2.4" fill={hot?'#38BDF8':'var(--brand)'}/></>
      :<text x={x} y="109" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="var(--muted)">sin cámara</text>}
      <text x={x} y="140" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--ink)">{cam?'P1 · cámara + NFC':`P${d+1} · solo salida`}</text>
      <text x={x} y="151" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--muted)" fontFamily="var(--f-mono)">{cam?`↑${(b.din||[])[0]||0} ↓${(b.dout||[])[0]||0}`:`↓${(b.dout||[])[d]||0} est.`}</text></g>);})}
  </svg>);
}

function Spark({data,cap}){const W=300,H=56;if(data.length<2)return <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"/>;
  const max=cap*1.08;const x=i=>i/(Math.max(59,data.length-1))*W;const y=v=>H-4-(v/max)*(H-10);
  const p=data.map((v,i)=>`${i?'L':'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');const last=data[data.length-1];
  return(<svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label="Historial de ocupación por conteo 3D">
    {[0.6,0.88].map(t=><line key={t} x1="0" x2={W} y1={y(cap*t)} y2={y(cap*t)} stroke="var(--line)" strokeDasharray="3 4"/>)}
    <path d={p+` L${x(data.length-1)} ${H} L0 ${H}Z`} fill="var(--brand-soft)"/>
    <path d={p} fill="none" stroke="var(--brand)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    <circle cx={x(data.length-1)} cy={y(last)} r="3.5" fill="var(--brand)"/>
  </svg>);}

function SeatBar({label,v,max}){return <div className="rounded-xl bg-card2 border border-line p-2.5"><div className="flex justify-between text-[12px]"><span className="text-muted font-semibold">{label}</span><span className="mono font-bold">{v} / {max}</span></div><div className="meter mt-1.5"><b style={{width:Math.min(100,v/max*100)+'%',background:'var(--brand)'}}/></div></div>;}
function CapacityMatrix({b,r,w}){
  const s=seating(b,r);const c=b.comp||emptyComp();
  const rows=[['general','User','Regulares',FARES[r.mode].general],['estudiante','GraduationCap','Estudiantes',FARES[r.mode].estudiante],['mayor','Heart','Adultos mayores',0],['disc','Accessibility','Discapacidad',0]];
  return(<div className="grid gap-2.5">
    <div className="lbl -mb-1">Matriz de capacidad en vivo · {r.vehicle} ({r.cap} plazas: {r.seats} sentados / {r.cap-r.seats} de pie)</div>
    <div className="rounded-2xl bg-card2 border border-line p-3 flex flex-wrap items-end justify-between gap-2">
      <div><div className="text-[11.5px] text-muted font-semibold">Ocupación estimada · cámara 3D delantera + modelo de salidas traseras</div><div className="mono text-[24px] font-bold leading-tight">{w.est} <span className="text-[14px] text-muted">/ {r.cap} pax</span></div></div>
      <div className="text-[11px] text-muted text-right num leading-snug"><span style={{color:'var(--ok-ink)'}}>↑ {w.in} entradas (cámara)</span><br/><span style={{color:'var(--orange)'}}>↓ {w.dout[0]||0} delantera (cámara) + {w.out-(w.dout[0]||0)} trasera (estimado)</span><br/>incertidumbre ±{w.unc} pax · recalibra en terminal</div>
    </div>
    <div className="grid grid-cols-2 gap-2"><SeatBar label="Sentados" v={s.seated} max={r.seats}/><SeatBar label="De pie" v={s.standing} max={r.cap-r.seats}/></div>
    <div className="rounded-2xl border border-line p-3" style={s.prefFree?{}:{borderColor:'var(--bad)'}}>
      <div className="flex justify-between items-center gap-2"><div className="text-[12.5px] font-bold flex items-center gap-1.5"><Ic n="Accessibility" s={15} className="text-blue"/>Asientos preferenciales de ley</div><span className={'chip num '+(s.prefFree?'soft-ok':'soft-bad')}>{s.prefOcc} / {r.pref} ocupados</span></div>
      <div className="flex items-center gap-3 mt-2 flex-wrap"><PrefDots r={r} s={s} size={22}/><div className="text-[11.5px] text-muted flex-1 min-w-[140px]">{s.prefPrio} por 3ra edad / discapacidad{s.prefOthers?` · ${s.prefOthers} por otros pasajeros (deben cederlo)`:''} · {s.prefFree} libre{s.prefFree===1?'':'s'}</div></div>
    </div>
    <div className="grid grid-cols-2 gap-2">{rows.map(([kk,ic,l,f])=><div key={kk} className="rounded-xl bg-card2 border border-line p-2.5 flex items-center gap-2.5 min-w-0"><span className="w-9 h-9 rounded-xl grid place-items-center bg-soft text-brand flex-none"><Ic n={ic} s={17}/></span><div className="min-w-0"><div className="font-extrabold text-[18px] leading-none num">{c[kk]||0} <span className="text-[11px] text-muted font-semibold">a bordo</span></div><div className="text-[11px] text-muted leading-tight">{l} · {f===0?'Bs. 0 exonerado':fmtBs(f)}</div></div></div>)}</div>
    {c.noval>0&&<div className="text-[11.5px] soft-warn rounded-xl px-3 py-1.5 font-semibold">{c.noval} pasajero{c.noval>1?'s':''} detectado{c.noval>1?'s':''} por las cámaras 3D sin validar QR/NFC (efectivo o evasión)</div>}
  </div>);}

function PriorityBanner(){
  const {prio,resolvePriority,dismissPriority,buses}=useApp();
  if(!prio)return null;
  const b=buses.find(x=>x.id===prio.busId)||buses[0];if(!b)return null;const r=RM[b.r];const i=r.stops.indexOf(prio.stop);const eta=i>-1?etaAny(b,r,i):null;
  const lab=PROFILES[prio.profile].label;
  if(prio.status==='pending')return(<section className="prio-banner rounded-[20px] p-4 flex flex-wrap items-center gap-4" role="alert">
    <span className="w-12 h-12 rounded-2xl grid place-items-center flex-none" style={{background:'rgba(255,255,255,.18)'}}><Ic n="BellRing" s={26}/></span>
    <div className="flex-1 min-w-[220px]"><div className="font-extrabold text-[15.5px] leading-snug">PRÓXIMA PARADA ({NODES[prio.stop].n}): 1 Pasajero Prioritario [{lab}] esperando abordaje.</div>
      <div className="text-[12.5px] opacity-90 mt-0.5">Detención obligatoria supervisada por GPS · Unidad {b.unit} llega en {eta!=null?mins(eta):'—'} · aviso {hhmm(prio.ts)}</div></div>
    <div role="group" aria-label="Respuesta del conductor" className="flex flex-wrap gap-2 rounded-2xl p-1" style={{background:'rgba(0,0,0,.18)'}}>
      <button onClick={()=>resolvePriority(true)} className="rounded-xl px-3.5 py-2 text-left bg-white" style={{color:'#0369A1'}}><span className="flex items-center gap-1.5 font-extrabold text-[13px]"><Ic n="CheckCircle2" s={16}/>Cumplir Parada Prioritaria</span><span className="block text-[11px] font-semibold opacity-80">Valida y suma puntos de cumplimiento</span></button>
      <button onClick={()=>resolvePriority(false)} className="rounded-xl px-3.5 py-2 text-left text-white" style={{background:'rgba(0,0,0,.3)'}}><span className="flex items-center gap-1.5 font-extrabold text-[13px]"><Ic n="XCircle" s={16}/>Omitir Parada</span><span className="block text-[11px] font-semibold opacity-85">Genera alerta de infracción INTT / Alcaldía</span></button>
    </div>
  </section>);
  return(<div className={'rounded-2xl px-4 py-3 flex items-center gap-3 '+(prio.status==='fulfilled'?'soft-ok':'soft-bad')}>
    <Ic n={prio.status==='fulfilled'?'Award':'ShieldAlert'} s={20}/>
    <div className="flex-1 text-[13px] font-semibold">{prio.status==='fulfilled'?`Parada prioritaria cumplida en ${NODES[prio.stop].n} (${lab}) · verificada por GPS · +10 puntos de cumplimiento`:`Parada omitida en ${NODES[prio.stop].n}: alerta de infracción ${prio.ticket} enviada a INTT / Alcaldía por negar servicio (−25 puntos)`}</div>
    <button onClick={dismissPriority} className="w-8 h-8 rounded-full grid place-items-center" aria-label="Cerrar aviso"><Ic n="X" s={16}/></button></div>);
}

function SocialPanel(){
  const {batch,compliance,buses,kitId}=useApp();
  const full=t=>FARES[RM[t.route].mode].general;
  const real=batch.reduce((s,t)=>s+t.fare,0);
  const per=k=>batch.filter(t=>t.profile===k);
  const aporte=batch.reduce((s,t)=>s+(SOCIAL.includes(t.profile)?full(t)-t.fare:0),0);
  const social=batch.filter(t=>SOCIAL.includes(t.profile)).length;
  const A=Math.min(1,social/15),Bc=(compliance.fulfilled+1)/(compliance.fulfilled+compliance.omitted+1),C=Math.max(0,1-0.25*compliance.omitted);
  const pct=Math.round(100*(0.5*A+0.3*Bc+0.2*C));
  const rows=[['estudiante','GraduationCap','Estudiantes'],['mayor','Heart','Adultos mayores'],['disc','Accessibility','Discapacidad']];
  return(<section data-tour="drv-social" className="card p-4 md:p-5 grid gap-3.5">
    <div><div className="lbl">Conciliación social del turno</div><h3 className="font-extrabold text-[17px] flex items-center gap-2"><Ic n="Landmark" s={18} className="text-brand"/>Sacrificio fiscal auditado</h3></div>
    <div className="grid grid-cols-2 gap-2.5">
      <div className="rounded-2xl bg-card2 border border-line p-3 min-w-0"><div className="lbl">Recaudo real</div><div className="font-extrabold num text-[17px] truncate">{fmtBs(real)}</div><div className="text-[11px] text-muted num">{fmtUsd(real/BCV)} · {batch.length} abordajes</div></div>
      <div className="rounded-2xl p-3 min-w-0" style={{background:'var(--blue-soft)'}}><div className="lbl">Aporte social exonerado</div><div className="font-extrabold num text-[17px] truncate" style={{color:'var(--blue)'}}>+{fmtBs(aporte)}</div><div className="text-[11px] text-muted num">{fmtUsd(aporte/BCV)} · auditado cámaras 3D + QR/NFC</div></div>
    </div>
    <ul className="grid gap-1.5 text-[12.5px]">{rows.map(([kk,ic,l])=>{const xs=per(kk);const v=xs.reduce((s,t)=>s+full(t)-t.fare,0);return <li key={kk} className="flex items-center gap-2"><Ic n={ic} s={15} className="text-brand"/><span className="flex-1">{l} <span className="text-muted">× {xs.length}</span></span><span className="num font-bold">+{fmtBs(v)}</span></li>;})}</ul>
    <div className="rounded-2xl border border-line p-3">
      <div className="flex items-start gap-2"><Ic n="Fuel" s={18} className="text-orange flex-none mt-0.5"/><div className="flex-1 text-[12.5px] font-bold leading-snug">Cuota de combustible / insumos subsidiados desbloqueada por cumplimiento social <span className="text-muted font-semibold">(FONTUR / MPPT)</span></div><span className="mono font-bold text-[18px]">{pct}%</span></div>
      <div className="meter mt-2"><b style={{width:pct+'%',background:'linear-gradient(90deg,var(--orange),var(--ok))'}}/></div>
      <div className="grid grid-cols-3 gap-1.5 mt-2 text-[10.5px] text-muted"><span>Abordajes sociales {social}/15 · 50 %</span><span>Paradas cumplidas {compliance.fulfilled}/{compliance.fulfilled+compliance.omitted} · 30 %</span><span>Infracciones {compliance.omitted} · 20 %</span></div>
    </div>
    <div className="flex items-center gap-2 text-[12.5px]"><Ic n="Award" s={16} className="text-brand"/><span className="flex-1">Puntos de cumplimiento del chofer</span><span className="mono font-bold">{compliance.points}</span></div>
    {compliance.log.length>0&&<ul className="grid gap-1 text-[11.5px]">{compliance.log.slice(0,3).map(e=><li key={e.id} className={'rounded-lg px-2.5 py-1.5 '+(e.ok?'soft-ok':'soft-bad')}>{hhmm(e.ts)} · {e.ok?'Parada cumplida':'Infracción '+e.ticket} · {NODES[e.stop].n} · {PROFILES[e.profile].label}</li>)}</ul>}
    <p className="text-[11px] text-muted">El aporte exonerado es la tarifa general que la unidad deja de cobrar por cumplir la ley (Bs. {FARES.sup.general} superficie). Cada abordaje queda respaldado por el token QR/NFC y la entrada contada por la cámara 3D de la puerta.</p>
  </section>);
}

function StopRequestBanner(){
  const {ride,buses,kitId,user}=useApp();
  if(!ride||ride.status!=='onboard'||ride.req==null||ride.busId!==kitId)return null;
  const b=buses.find(x=>x.id===ride.busId);if(!b)return null;const r=RM[b.r];const p=r.P[ride.req];const pr=busProgress(b,r);const dist=Math.round(Math.abs(p.s-pr.s)*1000);
  return(<section className="stopreq rounded-[20px] p-3.5 flex items-center gap-3" role="status">
    <span className="w-11 h-11 rounded-2xl grid place-items-center flex-none" style={{background:'rgba(0,0,0,.12)'}}><Ic n="Bell" s={22}/></span>
    <div className="flex-1 min-w-0"><div className="font-extrabold text-[15px] leading-snug">PARADA SOLICITADA: {p.n}</div><div className="text-[12.5px] font-semibold opacity-85">Pasajero a bordo ({PROFILES[effProfile(user)].label}) · a {dist} m · baja por la puerta trasera</div></div>
  </section>);
}
function RouteStrip(){
  const {buses,kitId,ride,prio}=useApp();
  const b=buses.find(x=>x.id===kitId);if(!b)return null;const r=RM[b.r];const pr=busProgress(b,r);const up=upcoming(b,r,8);const at=pr.at!=null?r.P[pr.at]:null;
  const toward=pr.dir>0?r.P[r.P.length-1].n:r.P[0].n;
  return(<section className="card p-3.5 min-w-0">
    <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap"><div className="lbl">Recorrido en vivo · hacia {toward}</div><span className="text-[11.5px] text-muted">{r.P.length} paradas en la línea {r.code}</span></div>
    <div className="text-[13.5px] font-bold mb-2">{at?<>Detenido en <span className="text-brand">{at.n}</span></>:up[0]?<>En marcha hacia <span className="text-brand">{up[0].p.n}</span> · {Math.round(pr.distNext*1000)} m</>:'Llegando a terminal'}</div>
    <ol className="flex gap-2 overflow-x-auto pb-1">{up.map(({j,p,t})=>{const reqd=ride&&ride.status==='onboard'&&ride.busId===b.id&&ride.req===j;const pri=prio&&prio.status==='pending'&&prio.busId===b.id&&p.k===prio.stop;
      return <li key={j} className={'flex-none rounded-xl border px-2.5 py-2 w-[150px] '+(reqd?'soft-warn border-transparent':pri?'soft-bad border-transparent':'bg-card2 border-line')}>
        <div className="flex items-center gap-1 text-[11px] text-muted"><span className="mono font-bold">{mins(t)}</span>{p.k&&<span className="chip bg-soft text-brand" style={{padding:'0 6px'}}>transbordo</span>}{reqd&&<Ic n="Bell" s={12}/>}{pri&&<Ic n="BellRing" s={12}/>}</div>
        <div className="text-[12px] font-bold leading-tight mt-0.5">{p.n}</div></li>;})}</ol>
  </section>);
}
function TrafficPanel(){
  const {buses,kitId,reportIncident,resolveInc,autoInc,setAutoInc,toggleRain,simulateMetroInc,incV}=useApp();
  const b=buses.find(x=>x.id===kitId);if(!b)return null;const r=RM[b.r];const s=sOf(b,r);const cg=congAt(r,s);const v=b.halted?0:(b.v||r.speed);const d=b.delay||0;
  const act=activeIncidents();const pr=busProgress(b,r);const rain=act.some(x=>INC_TYPES[x.type].wide);
  const ahead=routeIncidents(r).filter(x=>!INC_TYPES[x.type].bus).map(x=>{let best=Infinity;r.samp.forEach(p=>{if(hav(p.ll,x.ll)<x.radius){const ds=(p.s-s)*pr.dir;if(ds>-0.1&&ds<best)best=ds;}});return{x,dist:best};}).filter(o=>o.dist<Infinity).sort((a,c)=>a.dist-c.dist);
  const rep=[['accidente','Accidente'],['tranca','Tranca'],['incendio','Incendio'],['protesta','Vía cerrada'],['alcabala','Alcabala'],['obras','Obras / hueco'],['falla','Falla mecánica'],['combustible','Cola combustible'],['evento','Evento']];
  return(<section className="card p-4 md:p-5 grid gap-3.5 min-w-0">
    <div className="flex items-center justify-between gap-2 flex-wrap"><div><div className="lbl">Tráfico, retrasos y eventualidades</div><h3 className="font-extrabold text-[17px] flex items-center gap-2"><Ic n="Gauge" s={18} className="text-brand"/>Estado de la vía</h3></div><WxChip/>
      <label className="flex items-center gap-2 text-[12px] font-semibold text-muted">Eventualidades aleatorias<button role="switch" aria-checked={autoInc} onClick={()=>setAutoInc(!autoInc)} className="w-11 h-6 rounded-full relative transition" style={{background:autoInc?'var(--brand)':'var(--line)'}}><span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all" style={{left:autoInc?22:2}}/></button></label></div>
    <div className="grid grid-cols-3 gap-2">
      <div className="rounded-2xl p-3 text-white min-w-0" style={{background:congColor(cg)}}><div className="text-[10.5px] font-bold uppercase tracking-wider opacity-90">Tramo actual</div><div className="font-extrabold text-[16px] leading-tight">{congLabel(cg)}</div><div className="text-[11px] opacity-90 num">congestión {Math.round(cg*100)} %</div></div>
      <div className="rounded-2xl bg-card2 border border-line p-3 min-w-0"><div className="lbl">Velocidad</div><div className="mono font-bold text-[20px] leading-tight">{Math.round(v)} <span className="text-[12px] text-muted">km/h</span></div><div className="text-[11px] text-muted">libre {Math.round(r.vfree)} km/h</div></div>
      <div className={'rounded-2xl p-3 min-w-0 '+(b.halted?'soft-bad':d>=5?'soft-bad':d>=2?'soft-warn':'soft-ok')}><div className="lbl" style={{color:'inherit'}}>Horario</div><div className="font-extrabold text-[18px] leading-tight num">{b.halted?'Detenida':d>=1?`+${Math.round(d)} min`:d<=-1?`${Math.round(d)} min`:'A tiempo'}</div><div className="text-[11px]">{d>=1?'retraso acumulado':d<=-1?'adelantada':'según lo previsto'}</div></div>
    </div>
    <div className="flex gap-2 flex-wrap text-[10.5px] text-muted items-center">Mapa:{[['Fluido',0.2],['Moderado',0.5],['Lento',0.7],['Congestionado',0.9]].map(([l,cc])=><span key={l} className="flex items-center gap-1"><i style={{width:14,height:4,borderRadius:2,background:congColor(cc),display:'inline-block'}}/>{l}</span>)}</div>
    {b.halted&&<div className="soft-bad rounded-2xl p-3 flex items-center gap-2 text-[12.5px] font-semibold"><Ic n={INC_TYPES[b.halted].icon} s={18}/><span className="flex-1">Unidad detenida: {INC_TYPES[b.halted].label}. Los pasajeros fueron avisados.</span><button className="btn-ghost px-3 py-1.5 text-[12px]" onClick={()=>{const i=activeIncidents().find(x=>x.busId===b.id);i&&resolveInc(i.id);}}>Reanudar</button></div>}
    <div><div className="lbl mb-1.5">Adelante en tu ruta</div>
      {ahead.length?<ul className="grid gap-1.5">{ahead.map(({x,dist})=><li key={x.id} className="flex items-center gap-2 text-[12.5px] rounded-xl bg-card2 border border-line px-2.5 py-2"><Ic n={INC_TYPES[x.type].icon} s={15} className="flex-none" /><span className="flex-1 min-w-0"><b>{INC_TYPES[x.type].label}</b> · {x.place}</span><span className="mono text-muted">{dist<1?Math.round(Math.max(0,dist)*1000)+' m':dist.toFixed(1).replace('.',',')+' km'}</span><span className="chip soft-warn" style={{padding:'1px 7px'}}>{incImpact(x,r)}</span></li>)}</ul>:<p className="text-[12px] text-muted">Sin eventualidades adelante en la línea {r.code}.</p>}</div>
    <div><div className="lbl mb-1.5">Reportar desde la unidad</div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{rep.map(([t,l])=><button key={t} onClick={()=>reportIncident(t)} className="btn-ghost py-2 px-2 text-[12px] flex items-center justify-center gap-1.5" disabled={INC_TYPES[t].bus&&!!b.halted}><Ic n={INC_TYPES[t].icon} s={14} className="flex-none" style={{color:INC_TYPES[t].color}}/>{l}</button>)}</div></div>
    <div><div className="lbl mb-1.5">Simular eventos de la ciudad</div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button onClick={toggleRain} className="py-2 px-2 rounded-2xl text-[12px] font-bold flex items-center justify-center gap-1.5 text-white" style={{background:rain?'#1D4ED8':'#3B82F6'}}><Ic n="CloudRain" s={14}/>{rain?'Detener lluvia':'Lluvia fuerte'}</button>
        <button onClick={()=>simulateMetroInc('L1','metro_falla')} className="py-2 px-2 rounded-2xl text-[12px] font-bold flex items-center justify-center gap-1.5 text-white" style={{background:'#991B1B'}}><Ic n="ZapOff" s={14}/>Falla eléctrica L1</button>
        <button onClick={()=>simulateMetroInc('L3','metro_retraso')} className="py-2 px-2 rounded-2xl text-[12px] font-bold flex items-center justify-center gap-1.5 text-white" style={{background:'#B45309'}}><Ic n="Clock" s={14}/>Retrasos L3</button>
      </div></div>
    <div><div className="lbl mb-1.5">Eventualidades activas · {act.length}</div>
      {act.length?<ul className="grid gap-2.5">{act.map(inc=><IncidentRow key={inc.id} inc={inc} rs={ROUTES.filter(rr=>routeIncidents(rr).some(x=>x.id===inc.id))} onResolve={resolveInc}/>)}</ul>:<p className="text-[12px] text-muted">Ninguna por ahora.</p>}</div>
  </section>);
}
const SOS_PROTOCOL={medica:'Protocolo: detén la unidad en un lugar seguro, enciende las luces de emergencia, abre las puertas y espera instrucciones del centro de control.',robo:'Protocolo: no confrontes ni detengas la unidad bruscamente. Sigue la ruta con normalidad; el centro de control rastrea la unidad por GPS y coordina con la policía.',acoso:'Protocolo: verifica la situación, ofrece al pasajero un asiento cerca de la cabina y detente en la próxima parada con presencia policial si hace falta.',accidente:'Protocolo: detén la unidad, señaliza la vía, verifica si hay heridos y reporta al centro de control.',otro:'Protocolo: verifica la situación con seguridad y sigue las instrucciones del centro de control.'};
function SOSBanner(){
  const {sos,kitId,ackSOS,sosHelp,closeSOS}=useApp();
  if(!sos||sos.status!=='active'||sos.busId!==kitId)return null;
  return(<section className={'sos-banner rounded-[20px] p-4 grid gap-3'+(sos.silent?' silent':'')} role="alert">
    <div className="flex items-start gap-3"><span className="w-12 h-12 rounded-2xl grid place-items-center flex-none" style={{background:'rgba(255,255,255,.16)'}}><Ic n="Siren" s={26}/></span>
      <div className="flex-1 min-w-0"><div className="font-extrabold text-[16px] leading-snug">{sos.silent?'ALERTA SILENCIOSA A BORDO':'SOS A BORDO'} · {sos.label}</div>
        <div className="text-[12.5px] opacity-90">Pasajero: {sos.user} ({sos.profile}) · {hhmm(sos.ts)} · {sos.place}</div>
        <div className="text-[12.5px] font-semibold mt-1 leading-snug">{SOS_PROTOCOL[sos.type]}</div></div></div>
    <div className="flex flex-wrap gap-2">{!sos.driverAck&&<button onClick={ackSOS} className="rounded-xl px-3.5 py-2 bg-white font-extrabold text-[13px]" style={{color:'#7F1D1D'}}>Recibido</button>}
      <button onClick={()=>sosHelp(sos.type==='medica'?'una ambulancia':'apoyo policial')} className="rounded-xl px-3.5 py-2 font-bold text-[13px] text-white" style={{background:'rgba(0,0,0,.28)'}}>{sos.type==='medica'?'Pedir ambulancia':'Pedir policía'}</button>
      <button onClick={()=>closeSOS('driver')} className="rounded-xl px-3.5 py-2 font-bold text-[13px] text-white" style={{background:'rgba(0,0,0,.28)'}}>Caso atendido</button></div>
  </section>);
}
function UnitBar(){
  const {buses,kitId,setKitId,driver,online,batch,liveUnits}=useApp();
  const b=buses.find(x=>x.id===kitId);const pend=batch.filter(t=>!t.synced).length;
  if(!b){
    const primaryLive=(liveUnits||[]).find(u=>u.unit_id==='U-01')||(liveUnits||[])[0]||null;
    return(<div data-tour="drv-unit" className="card p-4 flex flex-wrap items-center gap-x-5 gap-y-3">
      <div className="flex items-center gap-3 min-w-0 flex-1"><span className="w-12 h-12 rounded-2xl grid place-items-center text-white flex-none" style={{background:primaryLive?'#059669':'var(--brand)'}}><Ic n="Bus" s={24}/></span>
        <div className="min-w-0"><div className="font-extrabold text-[16px] leading-tight">Unidad real {primaryLive?primaryLive.unit_id:'U-01'} <span className="text-muted font-semibold text-[13px]">{primaryLive?'· GPS conectado':'· Esperando BUS_GPS BLE'}</span></div><div className="text-[12.5px] text-muted truncate">Chofer {driver.name} · {driver.turno} · Sin simulación de buses</div></div></div>
      <div className="flex gap-2 flex-wrap"><span className={'chip '+(online?'soft-ok':'')} style={online?{}:{background:'var(--orange-soft)',color:'var(--orange)'}}><Ic n={online?'Wifi':'WifiOff'} s={13}/>{online?'4G · sincroniza':'Sin señal · guarda local'}</span><span className="chip soft-warn num"><Ic n="Database" s={13}/>{pend} en lote</span></div>
    </div>);
  }
  const r=RM[b.r];
  return(<div data-tour="drv-unit" className="card p-4 flex flex-wrap items-center gap-x-5 gap-y-3">
    <div className="flex items-center gap-3 min-w-0 flex-1"><span className="w-12 h-12 rounded-2xl grid place-items-center text-white flex-none" style={{background:r.color}}><Ic n="Bus" s={24}/></span>
      <div className="min-w-0"><div className="font-extrabold text-[16px] leading-tight">Unidad {b.unit} · {r.vehicle} <span className="text-muted font-semibold text-[13px]">cap. {r.cap} pax</span></div><div className="text-[12.5px] text-muted truncate">{r.code} · {r.name} · Chofer {driver.name} · {driver.turno}</div></div></div>
    <label htmlFor="kit-sel" className="flex items-center gap-2 text-[12px] font-semibold text-muted">Unidad del kit
      <select id="kit-sel" value={kitId} onChange={e=>setKitId(e.target.value)} className="px-2.5 py-2 rounded-xl border border-line bg-card2 text-ink font-semibold text-[13px]">{busRoutes().map(rr=><optgroup key={rr.id} label={rr.code+' · '+rr.name}>{buses.filter(x=>x.r===rr.id).map(x=><option key={x.id} value={x.id}>{rr.code} · Unidad {x.unit}</option>)}</optgroup>)}</select></label>
    <div className="flex gap-2 flex-wrap"><button onClick={()=>window.dispatchEvent(new Event('movi:tour'))} className="chip bg-soft text-brand border border-line hover:border-brand" title="Ver guía del conductor"><Ic n="HelpCircle" s={13}/>Guía conductor</button><span className="chip bg-card2 border border-line"><Ic n="Cpu" s={13}/>Validador + cámara 3D · puerta delantera</span><span className={'chip '+(online?'soft-ok':'')} style={online?{}:{background:'var(--orange-soft)',color:'var(--orange)'}}><Ic n={online?'Wifi':'WifiOff'} s={13}/>{online?'4G · sincroniza':'Sin señal · guarda local'}</span><span className="chip soft-warn num"><Ic n="Database" s={13}/>{pend} en lote</span></div>
  </div>);
}

function CamPanel(){
  const {buses,kitId,adjustPax,peak,setPeakMode,wimHist,simulateBoard,camLog,light,setLight,simulateObject,simulateGroup}=useApp();
  const b=buses.find(x=>x.id===kitId);
  if(!b)return(<section className="card p-5 grid gap-2"><div className="lbl">Conteo 3D de pasajeros</div><h3 className="font-extrabold text-[16px]">Sin unidades simuladas</h3><p className="text-[13px] text-muted">Conecta una unidad real con sensor de conteo y localizador BUS_GPS BLE para visualizar aforo en vivo.</p></section>);
  const r=RM[b.r];const w=camReading(b,r,camLog);const o=occ(w.est,r.cap);
  const now=Date.now();const recent=camLog.filter(e=>e.ts<=now).slice(0,7);const nd=r.doors||2;
  return(<section data-tour="drv-cam" className="card p-4 md:p-5 grid gap-4 min-w-0">
    <div className="flex items-center justify-between gap-2 flex-wrap"><div><div className="lbl">Conteo automático de pasajeros</div><h3 className="font-extrabold text-[17px] flex items-center gap-2"><Ic n="Camera" s={18} className="text-brand"/>Cámara 3D cenital · puerta delantera</h3></div><span className="chip soft-ok num">Entradas {w.acc.toFixed(1).replace('.',',')} % · ±{w.unc} pax</span></div>
    <BusTopView b={b} r={r} log={camLog}/>
    <div className="grid sm:grid-cols-[1.15fr_1fr] gap-3 items-start">
      <DepthView key={b.id+'0'} door={0} label="Puerta 1 · delantera · cámara 3D + validador" events={camLog.filter(e=>e.door===0&&!e.est)} light={light} inN={w.din[0]||0} outN={w.dout[0]||0}/>
      <div className="grid gap-2 text-[12px]">
        <div className="rounded-xl bg-card2 border border-line p-2.5"><div className="font-bold flex items-center gap-1.5"><Ic n="Camera" s={14} className="text-brand"/>Puerta delantera</div><div className="text-muted leading-snug">Cámara 3D + validador QR/NFC. Todos suben por aquí: las entradas se cuentan una por una.</div></div>
        <div className="rounded-xl border border-dashed border-line p-2.5"><div className="font-bold flex items-center gap-1.5"><Ic n="DoorOpen" s={14}/>Puerta{nd>2?'s':''} trasera{nd>2?'s':''} · sin cámara</div><div className="text-muted leading-snug">Solo salida. Se estima con el patrón de descenso por parada y las solicitudes de parada de la app; se recalibra a 0 en cada terminal.</div></div>
        <div className="rounded-xl soft-warn px-2.5 py-2 font-semibold">Incertidumbre actual: ±{w.unc} pax · ahorro: 1 cámara y 1 validador por unidad</div>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label="Iluminación ambiente" className="flex bg-card2 border border-line rounded-xl p-0.5">{Object.entries(LIGHT).map(([kk,v])=><button key={kk} role="radio" aria-checked={light===kk} onClick={()=>setLight(kk)} className={'px-2.5 py-1 rounded-lg text-[12px] font-bold '+(light===kk?'bg-card text-brand shadow-soft':'text-muted')}>{v.l}</button>)}</div>
      <span className="chip soft-ok"><Ic n={LIGHT[light].nir?'Moon':'Sun'} s={12}/>{LIGHT[light].nir?'NIR activo · eficacia 100 %':'Eficacia 100 %'}</span>
      <span className="chip bg-card2 border border-line"><Ic n="ShieldCheck" s={12}/>Sin rostros: procesamiento en el sensor</span>
      <span className="chip bg-card2 border border-line"><Ic n="Lock" s={12}/>Techo a 2,15 m · antivandálico</span>
    </div>
    <CapacityMatrix b={b} r={r} w={w}/>
    <div className="flex items-center gap-3 rounded-2xl p-3 border border-line"><Semaforo k={o.k}/><div className="flex-1 min-w-0"><div className={'font-extrabold text-[15px] c-'+o.k} style={{color:`var(--${o.k}-ink)`}}>{o.color} · {o.label}</div><div className="text-[12px] text-muted">“{o.msg}” · publicado a la app del pasajero</div></div></div>
    <OccMeter pax={w.est} cap={r.cap}/>
    <div className="flex justify-between text-[10.5px] text-muted -mt-2.5 num"><span>0</span><span style={{marginLeft:'50%'}}>60 %</span><span>88 %</span><span>{r.cap}</span></div>
    <div className="rounded-2xl border border-line overflow-hidden"><div className="lbl px-3 pt-2.5 pb-1.5">Eventos de conteo en vivo</div>
      <ul className="text-[12px] divide-y divide-[var(--line)]">{recent.length?recent.map(e=><li key={e.id} className="flex items-center gap-2 px-3 py-1.5 flex-wrap">
        <span className="mono text-muted">{hhmm(e.ts)}</span><span className="chip bg-card2 border border-line" style={{padding:'1px 7px'}}>P{e.door+1}</span>
        <span className="font-bold mono" style={{color:e.dir==='IN'?'var(--ok-ink)':'var(--orange)'}}>{e.dir==='IN'?'↑ IN':'↓ OUT'}</span>
        <span className="flex-1 min-w-0">{e.est?`≈ ${e.n} por puerta trasera`:CAM_KIND[e.kind]} {e.est?null:<span className="mono text-muted">{e.h.toFixed(2).replace('.',',')} m</span>}{e.group?<span className="text-muted"> · grupo, cabezas separadas</span>:null}</span>
        {e.est?<span className="chip soft-warn" style={{padding:'1px 7px'}}>estimado</span>:e.counted?(e.sinval?<span className="chip soft-warn" style={{padding:'1px 7px'}}>sin validar</span>:<span className="mono text-muted">{e.conf.toFixed(1).replace('.',',')} %</span>):<span className="chip soft-bad" style={{padding:'1px 7px'}}>{e.kind==='nino'?'filtrado por altura':'no contado'}</span>}
      </li>):<li className="px-3 py-3 text-muted">Esperando movimiento en las puertas…</li>}</ul></div>
    <div><div className="flex justify-between text-[11.5px] text-muted mb-1"><span>Ocupación · últimos 60 s</span><span className="mono">{w.est} pax</span></div><Spark data={wimHist} cap={r.cap}/></div>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <button className="btn-brand py-2.5 flex items-center justify-center gap-1.5 text-[13px]" onClick={()=>adjustPax(1)}><Ic n="Plus" s={16}/>Subir pasajero</button>
      <button className="btn-ghost py-2.5 flex items-center justify-center gap-1.5 text-[13px]" onClick={()=>adjustPax(-1)} disabled={b.pax<=0}><Ic n="Minus" s={16}/>Bajar pasajero</button>
      <button className="py-2.5 rounded-2xl font-bold flex items-center justify-center gap-1.5 text-[13px] text-white" style={{background:peak?'var(--bad)':'var(--orange)'}} onClick={()=>setPeakMode(!peak)} aria-pressed={peak}><Ic n="Flame" s={16}/>{peak?'Hora pico activa':'Simular hora pico'}</button>
      <button className="btn-ghost py-2.5 flex items-center justify-center gap-1.5 text-[13px]" onClick={()=>setPeakMode(false,true)}><Ic n="Users" s={16}/>Vaciar a valle</button>
    </div>
    <div className="grid gap-2"><div className="lbl">Probar la precisión del conteo 3D</div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button className="btn-ghost py-2.5 px-2 text-[12.5px] flex items-center justify-center gap-1.5" onClick={simulateGroup}><Ic n="Users" s={15} className="text-brand"/>Grupo apretado (3)</button>
        <button className="btn-ghost py-2.5 px-2 text-[12.5px] flex items-center justify-center gap-1.5" onClick={()=>simulateObject('nino')}><Ic n="Baby" s={15} className="text-brand"/>Niño (filtro de altura)</button>
        <button className="btn-ghost py-2.5 px-2 text-[12.5px] flex items-center justify-center gap-1.5" onClick={()=>simulateObject('coche')}><Ic n="ShoppingCart" s={15} className="text-brand"/>Coche de bebé</button>
        <button className="btn-ghost py-2.5 px-2 text-[12.5px] flex items-center justify-center gap-1.5" onClick={()=>simulateObject(Math.random()<.5?'maleta':'mascota')}><Ic n="Briefcase" s={15} className="text-brand"/>Maleta / mascota</button>
      </div></div>
    <div className="grid gap-2"><div className="lbl">Simular abordaje con perfil · validador + cámara 3D</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{[['estudiante','QR','GraduationCap','Simular Abordaje Estudiante QR'],['mayor','NFC','Heart','Simular Abordaje Adulto Mayor NFC'],['disc','QR','Accessibility','Simular Abordaje Discapacidad QR'],['general','QR','User','Simular Pasajero Regular QR']].map(([pp,m,ic,l])=><button key={pp} onClick={()=>simulateBoard(pp,m)} className="btn-ghost py-2.5 px-2 text-[12.5px] flex items-center justify-center gap-1.5"><Ic n="Plus" s={14}/><Ic n={ic} s={15} className="text-brand"/>{l}</button>)}</div></div>
  </section>);
}

function ValidatorPanel(){
  const {valid,validate,usedTokens,token,user,buses,kitId}=useApp();
  const b=buses.find(x=>x.id===kitId)||{unit:'U-01',r:'R1'};const r=RM[b.r]||RM.R1;
  const st=valid.state;
  return(<section data-tour="drv-val" className="card p-4 md:p-5 grid gap-4 content-start">
    <div><div className="lbl">Validador local</div><h3 className="font-extrabold text-[17px] flex items-center gap-2"><Ic n="ScanLine" s={18} className="text-brand"/>Lector QR / NFC · &lt; 1 s</h3></div>
    <div className="device">
      <div className={'dscreen '+st} aria-live="assertive">
        {st==='idle'&&<><span className="scanline"/><Ic n="QrCode" s={46}/><div className="mt-3 font-extrabold text-[17px] tracking-wide">LISTO</div><div className="text-[13px] opacity-80">Acerque el código QR o la tarjeta NFC</div><div className="mono text-[11px] opacity-60 mt-2">{r.code} · U-{b.unit} · {MODE_LABEL[r.mode]}</div></>}
        {st==='busy'&&<><Ic n={valid.method==='nfc'?'Nfc':'ScanLine'} s={46} className="animate-pulse"/><div className="mt-3 font-extrabold text-[17px]">LEYENDO…</div><div className="text-[12px] opacity-80">Verificando firma y lista local</div></>}
        {st==='ok'&&<><Ic n="CheckCircle2" s={54}/><div className="mt-2 font-extrabold text-[24px] tracking-wide">{valid.title}</div><div className="font-bold text-[16px]">{valid.sub}</div><div className="mono text-[11.5px] opacity-85 mt-2">{valid.detail}</div></>}
        {st==='bad'&&<><Ic n="XCircle" s={54}/><div className="mt-2 font-extrabold text-[20px] tracking-wide">{valid.title}</div><div className="text-[13px] font-semibold opacity-95 max-w-[30ch]">{valid.sub}</div></>}
      </div>
      <div className="flex items-center justify-between px-2 pt-3 text-[11px] font-bold" style={{color:'var(--device-ink)'}}><span className="flex items-center gap-1.5"><span className={'led '+(st==='ok'?'on-ok':'')}/><span className={'led '+(st==='bad'?'on-bad':'')}/> LED</span><span className="mono opacity-75">{valid.ms?`${(valid.ms/1000).toFixed(2).replace('.',',')} s`:'—'}</span><span className="flex items-center gap-1 opacity-80"><Ic n="Nfc" s={14}/>NFC · QR</span></div>
    </div>
    <div className="grid sm:grid-cols-2 gap-2">
      <button className="btn-brand py-3 flex items-center justify-center gap-2" onClick={()=>validate('qr')} disabled={st==='busy'}><Ic n="QrCode" s={17}/>Escanear QR activo del pasajero</button>
      <button className="py-3 rounded-2xl font-bold flex items-center justify-center gap-2 text-white" style={{background:'var(--blue)'}} onClick={()=>validate('nfc')} disabled={st==='busy'}><Ic n="Nfc" s={17}/>Acercar tarjeta NFC</button>
    </div>
    <dl className="grid grid-cols-2 gap-2 text-[12px]">
      <div className="rounded-xl bg-card2 border border-line p-2.5"><dt className="text-muted">QR en el teléfono</dt><dd className="font-bold">{!token?'Sin generar':token.status==='active'?<span style={{color:'var(--ok-ink)'}}>Activo · {Math.max(0,Math.ceil((token.exp-Date.now())/1000))} s</span>:token.status==='used'?'Usado':'Expirado'}</dd></div>
      <div className="rounded-xl bg-card2 border border-line p-2.5"><dt className="text-muted">Tarjeta NFC</dt><dd className="font-bold">{user.nfc.linked?<span className="mono">{user.nfc.uid.slice(0,8)}…</span>:'No vinculada'}</dd></div>
      <div className="rounded-xl bg-card2 border border-line p-2.5"><dt className="text-muted">Lista anti-doble gasto</dt><dd className="font-bold num">{usedTokens.length} token{usedTokens.length===1?'':'s'} bloqueado{usedTokens.length===1?'':'s'}</dd></div>
      <div className="rounded-xl bg-card2 border border-line p-2.5"><dt className="text-muted">Pasajero frente al lector</dt><dd className="font-bold truncate">{user.name.split(' ')[0]} · {PROFILES[effProfile(user)].label}</dd></div>
    </dl>
    <p className="text-[11.5px] text-muted">Prueba el doble gasto: tras un abordaje aprobado, vuelve a pulsar “Escanear QR” con el mismo código.</p>
  </section>);
}

function BatchPanel(){
  const {batch,online,syncBatch,syncing,settled}=useApp();
  const pend=batch.filter(t=>!t.synced);
  const gross=pend.reduce((s,t)=>s+t.fare,0);const comm=gross*0.02;const net=gross-comm;
  const by=k=>pend.filter(t=>t.profile===k).length;
  const dayGross=batch.reduce((s,t)=>s+t.fare,0);
  return(<section data-tour="drv-batch" className="card p-4 md:p-5 grid gap-4 min-w-0">
    <div className="flex flex-wrap items-center gap-2 justify-between"><div><div className="lbl">Batch Sync · liquidación B2B diaria</div><h3 className="font-extrabold text-[17px] flex items-center gap-2"><Ic n="Database" s={18} className="text-brand"/>Lote local del validador</h3></div>
      <button className="btn-brand px-4 py-2.5 flex items-center gap-2 text-[13px]" onClick={syncBatch} disabled={!online||!pend.length||syncing}><Ic n="RefreshCw" s={15} className={syncing?'animate-spin':''}/>{syncing?'Sincronizando…':online?'Sincronizar lote':'Sin señal: en cola'}</button></div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
      {[['Recaudado bruto',fmtBs(gross),pend.length+' transacciones'],['Comisión línea 2 %','− '+fmtBs(comm),'paga la línea, no el pasajero'],['Neto a liquidar',fmtBs(net),'a la cuenta de la línea'],['Equivalente USD',fmtUsd(net/BCV),'tasa BCV 877,90']].map(([k,v,s])=><div key={k} className="rounded-2xl bg-card2 border border-line p-3 min-w-0"><div className="lbl">{k}</div><div className="font-extrabold num text-[16px] truncate">{v}</div><div className="text-[11px] text-muted truncate">{s}</div></div>)}
    </div>
    <div className="flex flex-wrap gap-2 text-[12px]"><span className="chip bg-card2 border border-line">General {by('general')}</span><span className="chip bg-card2 border border-line">Estudiante {by('estudiante')}</span><span className="chip bg-card2 border border-line">Adulto mayor {by('mayor')}</span><span className="chip bg-card2 border border-line">CONAPDIS {by('disc')}</span><span className="chip bg-soft text-brand num">Hoy: {fmtBs(dayGross)}</span></div>
    <div className="overflow-x-auto rounded-2xl border border-line" style={{maxHeight:270,overflowY:'auto'}}>
      <table className="tbl"><thead style={{position:'sticky',top:0,background:'var(--card)'}}><tr><th>Hora</th><th>Medio</th><th>Perfil</th><th className="text-right">Monto</th><th>Token / UID</th><th>Estado</th></tr></thead>
      <tbody>{batch.slice(0,40).map(t=><tr key={t.id} className={t.me&&Date.now()-t.ts<3000?'flash':''}><td className="mono">{hhmm(t.ts)}</td><td><span className="chip bg-card2 border border-line" style={{padding:'2px 8px'}}><Ic n={t.method==='NFC'?'Nfc':'QrCode'} s={12}/>{t.method}</span></td><td className={t.me?'font-bold':''}>{PROFILES[t.profile].label}{t.me?' · '+t.who.split(' ')[0]:''}</td><td className="text-right num font-semibold">{fmtBs(t.fare)}</td><td className="mono text-muted">{String(t.token).slice(0,10)}</td><td>{t.synced?<span className="chip soft-ok" style={{padding:'2px 8px'}}>Sincronizado</span>:<span className="chip soft-warn" style={{padding:'2px 8px'}}>Pendiente</span>}</td></tr>)}
      {!batch.length&&<tr><td colSpan="6" className="text-center text-muted py-6">Aún no hay validaciones. Escanea un QR o acerca una tarjeta.</td></tr>}</tbody></table>
    </div>
    {settled.length>0&&<div className="grid gap-1.5"><div className="lbl">Lotes enviados a Supabase hoy</div>{settled.slice(0,4).map(s=><div key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] rounded-xl bg-card2 border border-line px-3 py-2"><Ic n="CheckCircle2" s={15} className="text-ok"/><span className="mono">{s.id}</span><span className="text-muted">{hhmm(s.ts)}</span><span className="num">{s.count} tx</span><span className="num ml-auto font-bold">neto {fmtBs(s.net)}</span></div>)}</div>}
  </section>);
}

function BusKit(){
  const {buses,kitId,batch,prio,refreshLiveGps,toast}=useApp();
  const [sec,setSec]=useState('mapa');
  useEffect(()=>{const h=e=>{if(e&&e.detail)setSec(e.detail);};window.addEventListener('movi:drv-tab',h);return()=>window.removeEventListener('movi:drv-tab',h);},[]);
  const b=buses.find(x=>x.id===kitId)||buses[0];
  const currentRoute=(b&&b.r)||'R1';
  const pend=batch.filter(t=>!t.synced).length;
  const handleQrHidValidated=useCallback((res)=>{
    if(res&&res.ok){
      const who=(res.payload&&res.payload.n)||'Pasajero';
      if(toast)toast(`QR HID aprobado: ${who}${res.offline?' (offline)':''}`,'ok');
      if(refreshLiveGps)refreshLiveGps();
    }else if(res&&res.status==='duplicate'){
      if(toast)toast('PASE YA VALIDADO RECIENTEMENTE','bad');
    }
  },[refreshLiveGps,toast]);
  const tabs=[
    ['mapa','Ruta y GPS (BLE)','Navigation'],
    ['val','Validador QR HID / NFC','ScanLine'],
    ['wim','Conteo 3D (Aforo)','Camera'],
    ['lote','Lote y Liquidación','Database']
  ];
  return(<div className="kit grid gap-4">
    <UnitBar/>
    <SOSBanner/>
    <PriorityBanner/>
    <StopRequestBanner/>
    <div role="tablist" aria-label="Módulos del kit" className="drv-tabs">
      {tabs.map(([k,l,ic])=><button key={k} data-tour={'drv-tab-'+k} role="tab" aria-selected={sec===k} onClick={()=>setSec(k)} className="relative">
        <Ic n={ic} s={16}/><span>{l}</span>
        {k==='lote'&&pend>0&&<span className="chip text-white ml-1" style={{background:'var(--orange)',padding:'1px 7px',fontSize:10.5}}>{pend}</span>}
        {k==='val'&&prio&&prio.status==='pending'&&<span className="w-2.5 h-2.5 rounded-full" style={{background:'var(--bad)'}}/>}
      </button>)}
    </div>
    {sec!=='mapa'&&<div className="card p-3 flex flex-wrap items-center justify-between gap-2" style={{borderColor:'var(--brand)'}}>
      <div className="text-[12.5px] font-bold flex items-center gap-2"><Ic n="Bluetooth" s={16} className="text-brand"/>Hardware en unidad U-01: conecta el localizador BLE <span className="mono">BUS_GPS</span></div>
      <button type="button" onClick={()=>setSec('mapa')} className="btn-brand px-3 py-1.5 text-[12px] flex items-center gap-1.5"><Ic n="Navigation" s={14}/>Abrir GPS BLE</button>
    </div>}
    <SectionHint k={'drv_'+sec}/>
    {sec==='wim'&&<CamPanel/>}
    {sec==='val'&&<div className="grid gap-4">
      <QrHidValidator unitId="U-01" routeId={currentRoute} onValidated={handleQrHidValidated}/>
      <div className="kit-grid two"><ValidatorPanel/><SocialPanel/></div>
    </div>}
    {sec==='lote'&&<BatchPanel/>}
    {sec==='mapa'&&<div className="grid gap-4">
      <GpsBlePanel unitId="U-01" routeName={currentRoute} onLiveFix={refreshLiveGps}/>
      <section data-tour="drv-map" className="card p-4 md:p-5 grid gap-3 content-start min-w-0"><div><div className="lbl">Telemetría GPS en vivo</div><h3 className="font-extrabold text-[17px] flex items-center gap-2"><Ic n="Navigation" s={18} className="text-brand"/>Posición real y flota</h3></div>
        <MapView buses={buses} height={360} focusBus={kitId} kitId={kitId}/>
        <p className="text-[11.5px] text-muted">El marcador EN VIVO · U-01 muestra las coordenadas reales recibidas del localizador BUS_GPS BLE.</p></section>
      <RouteStrip/><TrafficPanel/>
    </div>}
  </div>);
}


// ============ Conductor / Kit Bus en móvil (aspecto de app nativa) ============
function MobileKit(){
  const {buses,kitId,setKitId,setView,online,toggleOnline,prio,batch,driver,refreshLiveGps,toast}=useApp();
  const [sec,setSec]=useState('mapa');
  useEffect(()=>{const h=e=>{if(e&&e.detail)setSec(e.detail);};window.addEventListener('movi:drv-tab',h);return()=>window.removeEventListener('movi:drv-tab',h);},[]);
  const b=buses.find(x=>x.id===kitId)||buses[0]||{unit:'U-01',r:'R1'};const r=RM[b.r]||RM.R1;const currentRoute=b.r||'R1';const pend=batch.filter(t=>!t.synced).length;
  const handleQrHidValidated=useCallback((res)=>{
    if(res&&res.ok){
      const who=(res.payload&&res.payload.n)||'Pasajero';
      if(toast)toast(`QR HID aprobado: ${who}${res.offline?' (offline)':''}`,'ok');
      if(refreshLiveGps)refreshLiveGps();
    }else if(res&&res.status==='duplicate'){
      if(toast)toast('PASE YA VALIDADO RECIENTEMENTE','bad');
    }
  },[refreshLiveGps,toast]);
  const tabs=[['mapa','GPS BLE','Navigation'],['val','Validador','ScanLine'],['wim','Conteo 3D','Camera'],['lote','Lote','Database']];
  return(<div className="native-app">
    <header data-tour="drv-unit" className="native-top">
      <span className="w-10 h-10 rounded-xl grid place-items-center text-white flex-none" style={{background:r.color}}><Ic n="Bus" s={20}/></span>
      <div className="min-w-0 flex-1"><div className="font-extrabold text-[15px] leading-tight truncate">Unidad {b.unit} · {r.code}</div><div className="text-[11.5px] text-muted truncate">{r.vehicle} · {driver.name}</div></div>
      <button onClick={()=>window.dispatchEvent(new Event('movi:tour'))} className="w-9 h-9 rounded-xl grid place-items-center bg-soft text-brand" title="Ver guía del conductor" aria-label="Ver guía del conductor"><Ic n="HelpCircle" s={17}/></button>
      <button onClick={toggleOnline} className={'chip '+(online?'soft-ok':'')} style={online?{}:{background:'var(--orange-soft)',color:'var(--orange)'}} aria-label="Alternar conexión"><Ic n={online?'Wifi':'WifiOff'} s={13}/>{online?'4G':'Edge'}</button>
      <button onClick={()=>setView('pasajero')} className="w-10 h-10 rounded-xl grid place-items-center bg-card2 border border-line" aria-label="Volver a la app del pasajero"><Ic n="Smartphone" s={18}/></button>
    </header>
    <div className="native-scroll kit grid gap-3 content-start">
      <SectionHint k={'drv_'+sec}/>
      <SOSBanner/>
      <PriorityBanner/>
      <StopRequestBanner/>
      {sec!=='mapa'&&<div className="card p-2.5 flex items-center justify-between gap-2" style={{borderColor:'var(--brand)'}}>
        <span className="text-[12px] font-bold flex items-center gap-1.5"><Ic n="Bluetooth" s={14} className="text-brand"/>Conectar GPS BLE (BUS_GPS)</span>
        <button type="button" onClick={()=>setSec('mapa')} className="btn-brand px-2.5 py-1 text-[11.5px]">Ir a GPS</button>
      </div>}
      {sec==='wim'&&<CamPanel/>}
      {sec==='val'&&<><QrHidValidator unitId="U-01" routeId={currentRoute} onValidated={handleQrHidValidated}/><ValidatorPanel/><SocialPanel/></>}
      {sec==='lote'&&<BatchPanel/>}
      {sec==='mapa'&&<div data-tour="drv-map" className="grid gap-3">
        <GpsBlePanel unitId="U-01" routeName={currentRoute} onLiveFix={refreshLiveGps}/>
        <MapView buses={buses} height="320px" focusBus={kitId} kitId={kitId}/>
        <RouteStrip/><TrafficPanel/>
        <label htmlFor="kit-sel-m" className="card p-3 flex items-center gap-2 text-[12.5px] font-semibold text-muted">Unidad del kit
          <select id="kit-sel-m" value={kitId} onChange={e=>setKitId(e.target.value)} className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-line bg-card2 text-ink font-semibold">{busRoutes().map(rr=><optgroup key={rr.id} label={rr.code+' · '+rr.name}>{buses.filter(x=>x.r===rr.id).map(x=><option key={x.id} value={x.id}>{rr.code} · Unidad {x.unit}</option>)}</optgroup>)}</select></label>
      </div>}
    </div>
    <nav className="bnav native-nav" aria-label="Secciones del kit">{tabs.map(([kk,l,i])=><button key={kk} data-tour={'drv-tab-'+kk} onClick={()=>setSec(kk)} aria-current={sec===kk?'page':undefined} className="relative"><Ic n={i} s={21} sw={sec===kk?2.4:2}/>{l}{kk==='lote'&&pend>0&&<span className="absolute top-0.5 right-[22%] min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold grid place-items-center text-white" style={{background:'var(--orange)'}}>{pend>99?'99+':pend}</span>}{kk==='val'&&prio&&prio.status==='pending'&&<span className="absolute top-1 right-[28%] w-2.5 h-2.5 rounded-full" style={{background:'var(--bad)'}}/>}</button>)}</nav>
  </div>);
}

// ============ Raíz de la aplicación ============
function Toasts({items}){return <div className="toast-wrap" aria-live="polite">{items.map(t=><div key={t.id} className="toast"><Ic n={t.kind==='ok'?'CheckCircle2':t.kind==='bad'?'XCircle':'Info'} s={16}/>{t.msg}</div>)}</div>;}

function DemoSteps(){const {setView}=useApp();return(
  <ol className="grid sm:grid-cols-3 gap-2.5 mb-4">
    {[['Smartphone','Genera el QR','En el teléfono: Inicio → Pagar pasaje. Vence en 30 s.'],['ScanLine','Escanéalo en el bus','“Escanear QR activo” valida sin internet en menos de 1 s.'],['Scale','Mira el efecto','La cámara 3D de la puerta cuenta +1 IN, cambia el semáforo y el mapa; el lote registra el cobro.']].map(([i,t,d],ix)=>
      <li key={t} className="card p-3 flex gap-3 items-start"><span className="w-9 h-9 rounded-xl grid place-items-center bg-soft text-brand flex-none font-extrabold">{ix+1}</span><div className="min-w-0"><div className="font-bold text-[13.5px] flex items-center gap-1.5"><Ic n={i} s={15}/>{t}</div><div className="text-[12px] text-muted">{d}</div></div></li>)}
  </ol>);}

function useMedia(q){const [m,setM]=useState(()=>!!(window.matchMedia&&matchMedia(q).matches));useEffect(()=>{if(!window.matchMedia)return;const mq=matchMedia(q);const f=()=>setM(mq.matches);f();mq.addEventListener?mq.addEventListener('change',f):mq.addListener(f);return()=>{mq.removeEventListener?mq.removeEventListener('change',f):mq.removeListener(f);};},[q]);return m;}

// ============ Rediseño: tema, guía de primer uso, avisos y bento ============
const THEME_KEY='movi_theme',TOUR_KEY='movi_tour_done';
const getTheme=()=>document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light';
function applyTheme(t){
  document.documentElement.setAttribute('data-theme',t);
  try{localStorage.setItem(THEME_KEY,t);}catch(e){}
  document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{if(m.media)m.remove();});
  let m=document.querySelector('meta[name="theme-color"]');
  if(!m){m=document.createElement('meta');m.name='theme-color';document.head.appendChild(m);}
  m.content='#031844';
}
function useTheme(){
  const [t,setT]=useState(getTheme);
  useEffect(()=>{const mo=new MutationObserver(()=>setT(getTheme()));mo.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return()=>mo.disconnect();},[]);
  return [t,v=>{applyTheme(v);setT(v);}];
}
function ThemeToggle({variant='icon',tour=false}){
  const [t,set]=useTheme();const dark=t==='dark';const nxt=dark?'light':'dark';
  if(variant==='switch')return(<div className="flex items-center gap-3"><div className="flex-1"><div className="font-semibold text-[13.5px]">Modo oscuro</div><div className="text-[12px] text-muted">Se recuerda en este dispositivo.</div></div>
    <button role="switch" aria-checked={dark} aria-label="Modo oscuro" onClick={()=>set(nxt)} className="w-12 h-7 rounded-full relative flex-none transition" style={{background:dark?'var(--brand)':'var(--line)'}}><span className="absolute top-0.5 w-6 h-6 rounded-full bg-white transition-all" style={{left:dark?'22px':'2px'}}/></button></div>);
  return(<button data-tour={tour?'theme':undefined} onClick={()=>set(nxt)} aria-label={dark?'Cambiar a modo claro':'Cambiar a modo oscuro'} title={dark?'Modo claro':'Modo oscuro'} className="theme-btn"><Ic n={dark?'Sun':'Moon'} s={17}/></button>);
}

const TOUR_PAX_KEY='movi_tour_pax_v2',TOUR_DRV_KEY='movi_tour_drv_v2';
const TOUR_PAX=[
  {sel:['[data-tour="search"]'],ic:'Search',title:'Buscador inteligente y voz',text:'Escribe tu destino o toca el micrófono para planificar tu ruta por Caracas (superficie + Metro), incluso sin conexión.'},
  {sel:['[data-tour="pay"]'],ic:'QrCode',title:'Pagar pasaje con QR',text:'Genera tu código QR cifrado aquí para validar tu pasaje en menos de 1 segundo, sin necesitar internet.'},
  {sel:['[data-tour="eventos"]'],ic:'AlertTriangle',title:'Eventos y alertas viales',text:'Consulta en vivo alertas de tráfico, lluvia, desvíos y el estado de las líneas del Metro.'},
  {sel:['[data-tour="reportar"]','[data-tour="terminales"]'],ic:'Megaphone',title:'Reportes y terminales',text:'Reporta incidencias en la vía o consulta salidas desde los terminales de la ciudad.'},
  {sel:['[data-tour="aforo"]'],ic:'Users',title:'Aforo en vivo (Cámara 3D)',text:'Mira cuántos asientos libres y preferenciales trae la próxima unidad antes de que llegue a tu parada.'},
  {sel:['[data-tour="voice-fab"]'],ic:'Mic',title:'Habla y viaja',text:'Toca este botón azul para pedir tu ruta hablando de forma rápida y accesible.'},
  {sel:['[data-tour="sos-fab"]'],ic:'ShieldAlert',title:'Botón SOS de seguridad',text:'En caso de emergencia a bordo, mantén presionado SOS para enviar una alerta inmediata al conductor.'},
  {sel:['[data-tour="tab-billetera"]','[data-tour="wallet"]'],ic:'Wallet',title:'Billetera, recargas y NFC',text:'Revisa tu saldo en bolívares/USD, recarga con Pago Móvil C2B o vincula tu tarjeta física NFC.'},
  {sel:['[data-tour="tab-perfil"]','[data-tour="theme"]'],ic:'User',title:'Tu perfil y modo claro/oscuro',text:'Aquí ves tu usuario, tu tarifa de Gaceta verificada, cambias entre modo claro/oscuro y puedes repetir esta guía.'}
];
const TOUR_DRV=[
  {sel:['[data-tour="drv-unit"]'],drvTab:'wim',ic:'Bus',title:'Panel de tu unidad',text:'Aquí ves tu unidad asignada, la línea activa y si el kit está sincronizando en 4G o guardando en modo Edge sin internet.'},
  {sel:['[data-tour="drv-cam"]','[data-tour="drv-tab-wim"]'],drvTab:'wim',ic:'Camera',title:'Conteo 3D y aforo en vivo',text:'La cámara 3D cenital cuenta automáticamente subidas y bajadas y actualiza el semáforo de ocupación para los pasajeros.'},
  {sel:['[data-tour="drv-val"]','[data-tour="drv-tab-val"]'],drvTab:'val',ic:'ScanLine',title:'Validador QR y NFC offline',text:'Escanea códigos QR o tarjetas NFC de pasajeros en menos de 1 segundo, incluso sin señal celular.'},
  {sel:['[data-tour="drv-social"]','[data-tour="drv-tab-val"]'],drvTab:'val',ic:'Heart',title:'Inclusión y tarifas de Gaceta',text:'Registra automáticamente pasajes estudiantiles y exonerados (adultos mayores y CONAPDIS) con tu puntaje de cumplimiento.'},
  {sel:['[data-tour="drv-batch"]','[data-tour="drv-tab-lote"]'],drvTab:'lote',ic:'Database',title:'Lote offline y liquidación',text:'Todos los pasajes cobrados se guardan cifrados en el kit y se sincronizan para la liquidación bancaria diaria.'},
  {sel:['[data-tour="drv-map"]','[data-tour="drv-tab-mapa"]'],drvTab:'mapa',ic:'Navigation',title:'Telemetría GPS y ruta',text:'Visualiza tu posición en tiempo real, las paradas pendientes y las alertas de tráfico o solicitudes de parada.'}
];
const findTour=sels=>{for(const q of sels){const l=[...document.querySelectorAll(q)].filter(e=>e.getClientRects().length);if(l.length)return l[0];}return null;};
function OnboardingTour(){
  const {session,view,setTab}=useApp();
  const [i,setI]=useState(-1);const [rect,setRect]=useState(null);
  const mode=!session?null:(view==='conductor'||session.role==='conductor')?'drv':'pax';
  const steps=mode==='drv'?TOUR_DRV:TOUR_PAX;
  const key=mode==='drv'?TOUR_DRV_KEY:TOUR_PAX_KEY;
  useEffect(()=>{if(!mode){setI(-1);return;}let done=false;try{done=localStorage.getItem(key)==='1';}catch(e){}
    if(done){setI(-1);return;}
    const t=setTimeout(()=>{if(mode==='pax')setTab('inicio');else window.dispatchEvent(new CustomEvent('movi:drv-tab',{detail:'wim'}));setI(0);},800);
    return()=>clearTimeout(t);},[mode,key]);
  useEffect(()=>{const h=()=>{if(!mode)return;if(mode==='pax')setTab('inicio');else window.dispatchEvent(new CustomEvent('movi:drv-tab',{detail:'wim'}));setTimeout(()=>setI(0),220);};
    window.addEventListener('movi:tour',h);return()=>window.removeEventListener('movi:tour',h);},[mode]);
  const step=i>=0&&i<steps.length?steps[i]:null;
  const finish=()=>{if(key){try{localStorage.setItem(key,'1');}catch(e){}}setI(-1);};
  useEffect(()=>{if(!step)return;
    if(mode==='drv'&&step.drvTab)window.dispatchEvent(new CustomEvent('movi:drv-tab',{detail:step.drvTab}));
    let skipped=false;
    const locate=()=>{
      const e=findTour(step.sel);
      if(e){if(e.scrollIntoView)e.scrollIntoView({block:'center',behavior:'smooth'});setRect(e.getBoundingClientRect());}
      else setRect(null);
    };
    const t0=setTimeout(locate,120),t1=setTimeout(()=>{
      const e=findTour(step.sel);
      if(!e&&!skipped&&i<steps.length-1){skipped=true;setI(x=>x+1);}
      else if(e)setRect(e.getBoundingClientRect());
    },360),iv=setInterval(()=>{const e=findTour(step.sel);if(e)setRect(e.getBoundingClientRect());},450);
    const kfn=ev=>{if(ev.key==='Escape')finish();};
    window.addEventListener('resize',locate);window.addEventListener('scroll',locate,true);window.addEventListener('keydown',kfn);
    return()=>{clearTimeout(t0);clearTimeout(t1);clearInterval(iv);window.removeEventListener('resize',locate);window.removeEventListener('scroll',locate,true);window.removeEventListener('keydown',kfn);};},[i,mode]);
  if(!step)return null;
  const vw=window.innerWidth,vh=window.innerHeight,W=Math.min(320,vw-24),last=i===steps.length-1;
  let pos={left:(vw-W)/2,top:Math.max(24,vh/2-100),width:W},cls='',hole=null,ax=24;
  if(rect){const pad=7;hole={top:rect.top-pad,left:rect.left-pad,width:rect.width+pad*2,height:rect.height+pad*2};
    const below=hole.top+hole.height+220<vh;const left=Math.max(12,Math.min(vw-W-12,hole.left+hole.width/2-W/2));
    ax=Math.max(18,Math.min(W-32,hole.left+hole.width/2-left-7));cls=below?'below':'above';
    pos=below?{left,width:W,top:hole.top+hole.height+14}:{left,width:W,bottom:Math.max(16,vh-hole.top+14)};}
  return(<>
    <div className="tour-veil" aria-hidden="true" onClick={finish}/>
    {hole&&<div className="tour-hole" style={hole}/>}
    <div className={'tour-pop '+cls} style={{...pos,'--ax':ax+'px'}} role="dialog" aria-modal="true" aria-label={'Guía '+(i+1)+' de '+steps.length}>
      <div className="tour-badge"><Ic n="Sparkles" s={12}/>{mode==='drv'?'Guía del Conductor':'Guía del Pasajero'} · {i+1}/{steps.length}</div>
      <div className="tour-head"><span className="tour-ic"><Ic n={step.ic||'Info'} s={17}/></span><h4>{step.title}</h4></div>
      <p>{step.text}</p>
      <div className="tour-dots" aria-hidden="true">{steps.map((_,ix)=><i key={ix} className={ix<=i?'on':''}/>)}</div>
      <div className="tour-foot"><button className="tour-skip" onClick={finish}>Omitir</button>
        <div className="flex items-center gap-2 ml-auto">
          {i>0&&<button className="pill-btn" onClick={()=>setI(i-1)}>Atrás</button>}
          <button autoFocus className="pill-btn main" onClick={()=>last?finish():setI(i+1)}>{last?'¡Entendido!':'Siguiente'}</button>
        </div>
      </div>
    </div></>);
}
function TourReplay(){
  const {setTab}=useApp();
  return(<button className="btn-ghost py-2.5 flex items-center justify-center gap-2" onClick={()=>{try{[TOUR_KEY,TOUR_PAX_KEY,TOUR_DRV_KEY].forEach(k=>localStorage.removeItem(k));['inicio','rutas','billetera','perfil','conductor','drv_wim','drv_val','drv_lote','drv_mapa'].forEach(k=>localStorage.removeItem('movi_hint_'+k));}catch(e){}setTab('inicio');setTimeout(()=>window.dispatchEvent(new Event('movi:tour')),300);}}><Ic n="RotateCcw" s={16}/>Volver a ver la guía completa</button>);
}

const HINTS={
  inicio:['Sparkles','Bienvenido a RutApp','Consulta tu saldo, el aforo en vivo y paga tu pasaje con QR desde aquí.'],
  rutas:['Map','Planifica tu viaje','Elige origen y destino o usa tu voz para calcular la mejor ruta combinando superficie y Metro, incluso sin conexión.'],
  billetera:['Wallet','Tu billetera digital','Consulta tu saldo en bolívares/USD, recarga al instante por Pago Móvil C2B y vincula tu tarjeta física NFC.'],
  perfil:['User','Tu perfil y ajustes','Verifica tu perfil de tarifa de Gaceta, bloquea tu billetera, cambia el tema claro/oscuro o repite la guía.'],
  conductor:['Bus','Modo Conductor · Kit a bordo','Controla el aforo con cámara 3D, valida pasajes QR/NFC sin internet y revisa tu liquidación diaria.'],
  drv_wim:['Camera','Conteo 3D automático','Esta pantalla muestra los pasajeros a bordo en vivo y el semáforo de ocupación que ven los usuarios.'],
  drv_val:['ScanLine','Validador QR / NFC offline','Escanea códigos QR o tarjetas NFC en menos de 1 segundo y lleva el control de tarifas exoneradas.'],
  drv_lote:['Database','Lote local y liquidación','Aquí se acumulan los cobros cifrados sin señal y puedes sincronizar tu liquidación diaria con el banco.'],
  drv_mapa:['Navigation','Telemetría GPS en vivo','Revisa tu ubicación en ruta, incidencias de tráfico y avisos de parada solicitados por los pasajeros.']
};
function SectionHint({k,fixed=false}){
  const [open,setOpen]=useState(false);
  useEffect(()=>{let seen=true;try{seen=localStorage.getItem('movi_hint_'+k)==='1';}catch(e){}setOpen(!seen&&!!HINTS[k]);},[k]);
  if(!open||!HINTS[k])return null;
  const [ic,t,x]=HINTS[k];
  const close=()=>{try{localStorage.setItem('movi_hint_'+k,'1');}catch(e){}setOpen(false);};
  return(<div role="status" className={'hint'+(fixed?' hint-fixed':'')}><span className="text-brand flex-none mt-0.5"><Ic n={ic} s={18}/></span><div className="min-w-0"><b>{t}</b><span>{x}</span></div><button onClick={close} aria-label="Cerrar aviso"><Ic n="X" s={15}/></button></div>);
}

function SegMeter({pax,cap}){const o=occ(pax,cap),n=14,on=Math.min(n,Math.round(pax/cap*n));
  return(<div className="seg-meter" role="img" aria-label={pax+' de '+cap+' pasajeros'}>{Array.from({length:n},(_,j)=><i key={j} className={j<on?'bg-'+o.k:''}/>)}</div>);}
function HomeBento(){
  const {user,setTab,setWalletFocus,liveUnits,consolidatedMeta,focusLiveUnit}=useApp();
  const primaryLive=(liveUnits||[]).find(u=>u.unit_id==='U-01')||(liveUnits||[])[0]||null;
  const usd=(user.balance/BCV).toFixed(2).replace('.',',');
  return(<div className="bento">
    <section data-tour="wallet" className="card glow bento-bal">
      <div className="lbl">Saldo disponible</div>
      <div className="hn bal">{fmtBs(user.balance)}</div>
      <div className="text-[12.5px] text-muted num">≈ US$ {usd} · BCV {nf2.format(BCV)}</div>
      <div className="mt-2"><button className="pill-btn main" onClick={()=>{setWalletFocus('recarga');setTab('billetera');}}><Ic n="Plus" s={15}/>Recargar</button></div>
    </section>
    <section className="card">
      <div className="lbl">Red Caracas</div>
      <div className="hn big">{consolidatedMeta.total_rutas||280}<small>rutas</small></div>
      <div className="text-[12px] text-muted truncate">{(consolidatedMeta.total_paradas||2619).toLocaleString('es-VE')} paradas GeoJSON</div>
    </section>
    <section data-tour="aforo" className="card glow">
      <div className="lbl">GPS real en vivo</div>
      <div className="hn big">{(liveUnits||[]).length}<span className="of">activas</span></div>
      <div className="text-[12px] text-muted leading-snug mt-1">
        {primaryLive
          ? `Unidad ${primaryLive.unit_id} · ${Math.round(Number(primaryLive.speed_kmh||0))} km/h`
          : 'Sin buses simulados. Solo unidades con GPS BLE real.'}
      </div>
      {primaryLive&&<div className="mt-2"><button type="button" className="chip text-white" style={{background:'#059669'}} onClick={()=>{setTab('rutas');focusLiveUnit(primaryLive.unit_id);}}><Ic n="Crosshair" s={12}/>Ver en mapa</button></div>}
    </section>
  </div>);
}

function DesktopDash(){
  const {tab,setTab,user,setPayOpen,setVoiceOpen,setEventsOpen,setTermId,setWalletFocus}=useApp();
  const cur=tab==='billetera'||tab==='perfil'?tab:'rutas';
  const panes=[['rutas','Planificador'],['billetera','Billetera'],['perfil','Perfil']];
  const quick=[['QrCode','Pagar pasaje',()=>setPayOpen(true),'pay',true],['Map','Rutas',()=>setTab('rutas')],['Wallet','Recargas',()=>{setWalletFocus('recarga');setTab('billetera');}],['Nfc','Tarjeta NFC',()=>{setWalletFocus('nfc');setTab('billetera');}],['User','Mi perfil',()=>setTab('perfil')],['AlertTriangle','Eventos',()=>setEventsOpen(true),'eventos'],['Building2','Terminales',()=>setTermId('list'),'terminales']];
  return(<div className="dash">
    <section className="card glow dash-top">
      <div className="min-w-0"><h2 className="text-[22px] font-extrabold leading-tight">¡Hola, {user.name.split(' ')[0]}!</h2><p className="text-muted text-[13.5px]">¿A dónde te movemos hoy?</p></div>
      <GlobalSearchBar className="dash-search" placeholder="Busca cualquier lugar de Caracas o una de las 280 rutas registradas…"/>
      <div className="dash-quick">{quick.map(([i,l,fn,t,m])=><button key={l} data-tour={t} onClick={fn} className={'pill-btn'+(m?' main':'')}><Ic n={i} s={16}/>{l}</button>)}</div>
    </section>
    <div className="dash-grid">
      <section className="card dash-pane">
        <div role="tablist" aria-label="Sección" className="pill-tabs">{panes.map(([k,l])=><button key={k} role="tab" aria-selected={cur===k} onClick={()=>setTab(k)}>{l}</button>)}</div>
        <SectionHint k={cur}/>
        {cur==='rutas'&&<RoutesTab/>}{cur==='billetera'&&<WalletTab/>}{cur==='perfil'&&<ProfileTab/>}
      </section>
      <aside className="dash-side">
        <HomeBento/>
        <RideCard/>
      </aside>
    </div>
  </div>);
}
function SheetHost(){
  const {payOpen,voiceOpen,rideOpen,eventsOpen,termId,reportOpen,sosOpen}=useApp();
  if(!(payOpen||voiceOpen||rideOpen||eventsOpen||termId||reportOpen||sosOpen))return null;
  return(<div className="sheet-host"><div className="sheet-frame">{payOpen&&<PaySheet/>}{rideOpen&&<RideSheet/>}{eventsOpen&&<EventsSheet/>}{termId&&<TerminalSheet/>}{reportOpen&&<ReportSheet/>}{sosOpen&&<SosSheet/>}{voiceOpen&&<VoiceSheet/>}</div></div>);
}
function AssistantFab(){
  const {setVoiceOpen}=useApp();
  return(<button type="button" className="assistant-fab" onClick={()=>setVoiceOpen(true)} aria-label="Abrir a Laura, asistente de voz">
    <span className="assistant-orb"><Ic n="Mic" s={19} sw={2.3}/></span>
    <span className="assistant-label">Laura<small>Asistente de voz</small></span>
  </button>);
}

function resolveUnifiedAuth(authUser,isMobile){
  if(!authUser)return null;
  const fullName=[authUser.nombres,authUser.apellidos].filter(Boolean).join(' ').trim()||authUser.correo||'Usuario RoutApp';
  const rol=String(authUser.rol||'pasajero').toLowerCase();
  const isDriver=rol==='conductor'||rol==='driver';
  const profile=rol==='estudiante'?'estudiante':'general';
  return{
    session:{role:isDriver?'conductor':rol==='admin'?'admin':'pasajero',correo:authUser.correo},
    view:isDriver?'conductor':(isMobile?'pasajero':'panel'),
    user:{...DEMO_PAX[0],id:authUser.id||'auth',name:fullName,nombres:authUser.nombres||'',apellidos:authUser.apellidos||'',rol,cedula:authUser.cedula?'V-'+authUser.cedula:DEMO_PAX[0].cedula,email:authUser.correo,profile,verif:'ok'},
    driver:{name:fullName,cedula:authUser.cedula?'V-'+authUser.cedula:DEMO_DRIVER.cedula,turno:DEMO_DRIVER.turno}
  };
}

export default function SistemaApp({authUser=null,onUnifiedLogout}={}){
  const mobile=useMedia('(max-width: 640px)');
  const initialAuth=useMemo(()=>resolveUnifiedAuth(authUser,mobile),[authUser,mobile]);
  const { liveUnits, lastSyncAt: gpsLastSyncAt, error: gpsError, refresh: refreshLiveGps } = useLiveGps({ enabled: true, intervalMs: 2500 });
  const [onlyLiveGps,setOnlyLiveGps]=useState(false);
  const [liveCenterReq,setLiveCenterReq]=useState(null);
  const focusLiveUnit=useCallback((unitId='U-01')=>{setLiveCenterReq({unitId,ts:Date.now()});},[]);
  const [session,setSession]=useState(()=>initialAuth?initialAuth.session:null);
  const [view,setView]=useState(()=>initialAuth?initialAuth.view:'split');
  const [online,setOnline]=useState(true);
  const [user,setUserS]=useState(()=>initialAuth?initialAuth.user:DEMO_PAX[0]);
  const [driver,setDriverS]=useState(()=>initialAuth?initialAuth.driver:DEMO_DRIVER);
  const [tab,setTab]=useState('inicio');
  const [payOpen,setPayOpen]=useState(false);
  const [voiceOpen,setVoiceOpen]=useState(false);
  const [walletFocus,setWalletFocus]=useState(null);
  const [here,setHere]=useState('pzvzla');
  const [trip,setTrip]=useState(null);
  const [routeFilter,setRouteFilter]=useState(null);
  const [postgisRoutes,setPostgisRoutes]=useState([]);
  const [consolidatedRoutes,setConsolidatedRoutes]=useState([]);
  const [consolidatedMeta,setConsolidatedMeta]=useState({total_rutas:0,total_paradas:0});
  const [extraGeoRoute,setExtraGeoRoute]=useState(null);
  const [pickedLocation,setPickedLocation]=useState(null);
  const [nearestState,setNearestState]=useState({loading:false,error:null,data:null,selectedIdx:0});
  const nearestReqRef=useRef(0);
  useEffect(()=>{
    let alive=true;
    fetch('/api/routes/consolidated?compact=1&limit=300',{credentials:'include'})
      .then(r=>r.ok?r.json():null)
      .then(d=>{
        if(alive&&d&&Array.isArray(d.routes)){
          setConsolidatedRoutes(d.routes);
          setConsolidatedMeta({total_rutas:d.total_dataset||d.routes.length,total_paradas:d.total_paradas||0});
        }
      })
      .catch(()=>{});
    fetch('/api/routes',{credentials:'include'})
      .then(r=>r.ok?r.json():null)
      .then(d=>{if(alive&&d&&Array.isArray(d.routes))setPostgisRoutes(d.routes);})
      .catch(()=>{});
    return()=>{alive=false;};
  },[]);
  const [voiceResult,setVoiceResult]=useState(null);
  const [speakOn,setSpeakOn]=useState(true);
  const [token,setTokenS]=useState(null);
  const [usedTokens,setUsed]=useState([]);
  const [lastReceipt,setLastReceipt]=useState(null);
  const [buses,setBuses]=useState(()=>initBuses());
  const [pubBuses,setPub]=useState(buses);
  const [pubTs,setPubTs]=useState(Date.now());
  const [kitId,setKitIdS]=useState(KIT_DEFAULT);
  const [batch,setBatch]=useState([]);
  const [settled,setSettled]=useState([]);
  const [syncing,setSyncing]=useState(false);
  const [peak,setPeak]=useState(false);
  const [valid,setValid]=useState({state:'idle'});
  const [wimHist,setWimHist]=useState([]);
  const [camLog,setCamLog]=useState([]);
  const [ride,setRide]=useState(null);
  const [rideOpen,setRideOpen]=useState(false);
  const [clockV,setClockV]=useState(0);
  const [autoInc,setAutoInc]=useState(true);
  const [incV,setIncV]=useState(0);
  const [light,setLight]=useState('dia');
  const pushCam=evs=>{if(evs.length)setCamLog(l=>[...evs.slice().sort((x,y)=>y.ts-x.ts),...l].sort((x,y)=>y.ts-x.ts).slice(0,60));};
  const [toasts,setToasts]=useState([]);
  const [prio,setPrio]=useState(null);
  const [compliance,setCompliance]=useState({points:120,fulfilled:0,omitted:0,log:[]});

  const R=useRef({});R.current={user,online,peak,kitId,token,usedTokens,buses,batch,ride,here,trip,autoInc};
  const busesRef=useRef(buses),tokenRef=useRef(null),validTimer=useRef(null),ctrRef=useRef(0);
  const toast=useCallback((msg,kind)=>{const id=Math.random();setToasts(t=>[...t.slice(-2),{id,msg,kind}]);setTimeout(()=>setToasts(t=>t.filter(x=>x.id!==id)),3600);},[]);
  const setUser=useCallback(fn=>setUserS(u=>typeof fn==='function'?fn(u):fn),[]);
  const setToken=t=>{tokenRef.current=t;setTokenS(t);};
  const commitBuses=(next)=>{busesRef.current=next;setBuses(next);if(R.current.online){setPub(next);setPubTs(Date.now());}};

  // temporizador ligero sin simulación de buses (solo expiración de QR y agenda)
  useEffect(()=>{const id=setInterval(()=>{
    const tk=tokenRef.current;if(tk&&tk.status==='active'&&Date.now()>tk.exp){setToken({...tk,status:'expired'});}
  },1000);return()=>clearInterval(id);},[]);

  const clearNearest=useCallback(()=>{
    nearestReqRef.current+=1;
    setPickedLocation(null);
    setNearestState({loading:false,error:null,data:null,selectedIdx:0});
  },[]);

  const selectNearestMatch=useCallback(idx=>{
    setNearestState(prev=>({...prev,selectedIdx:idx}));
  },[]);

  const locateAndGuide=useCallback(async(lat,lng,label)=>{
    const nLat=Number(lat),nLng=Number(lng);
    if(!Number.isFinite(nLat)||!Number.isFinite(nLng))return;
    const reqId=++nearestReqRef.current;
    setTrip(null);
    setRouteFilter(null);
    setExtraGeoRoute(null);
    setPickedLocation({lat:nLat,lng:nLng,label:label||`Punto (${nLat.toFixed(4)}, ${nLng.toFixed(4)})`});
    setNearestState({loading:true,error:null,data:null,selectedIdx:0});
    setTab('rutas');
    try{
      const originNode=NODES[R.current.here];
      const oq=originNode?`&originLat=${originNode.ll[0]}&originLng=${originNode.ll[1]}`:'';
      const res=await fetch(`/api/routes/nearest?lat=${encodeURIComponent(nLat)}&lng=${encodeURIComponent(nLng)}${oq}&limit=6`,{credentials:'include'});
      const data=await res.json();
      if(reqId!==nearestReqRef.current)return;
      if(!res.ok){
        setNearestState({loading:false,error:data?.error||'No se pudo calcular la ruta más cercana.',data:null,selectedIdx:0});
        return;
      }
      setNearestState({loading:false,error:null,data,selectedIdx:0});
      const top=data?.matches?.[0];
      if(top){
        const walkTxt=top.walk_leg?.needed?` · ${fmtWalkDist(top.walk_leg.distance_m)} a pie desde ${top.nearest_stop?.nombre}`:' · acceso directo';
        toast(`Ruta más cercana: ${top.name}${walkTxt}`,'ok');
      }else{
        toast('No se encontraron rutas registradas cerca de esa ubicación.','bad');
      }
    }catch(e){
      if(reqId!==nearestReqRef.current)return;
      setNearestState({loading:false,error:'Error de conexión consultando rutas cercanas.',data:null,selectedIdx:0});
    }
  },[toast]);

  const openConsolidatedRoute=useCallback(async(routeCode)=>{
    if(!routeCode)return;
    clearNearest();
    setTrip(null);
    setRouteFilter(null);
    setTab('rutas');
    try{
      const res=await fetch(`/api/routes/consolidated/${encodeURIComponent(routeCode)}`,{credentials:'include'});
      if(!res.ok){toast('No se pudo cargar el detalle de la ruta.','bad');return;}
      const data=await res.json();
      if(data&&data.route){
        setExtraGeoRoute(data.route);
        toast(`Ruta cargada: ${data.route.ref||data.route.route_code} · ${data.route.name}`,'ok');
      }
    }catch{
      toast('Error cargando la ruta consolidada.','bad');
    }
  },[clearNearest,toast]);

  const setKitId=id=>{setKitIdS(id);setWimHist([]);setCamLog([]);};
  const adjustPax=d=>{const next=busesRef.current.map(b=>{if(b.id!==R.current.kitId)return b;const r=RM[b.r];const nb={...b};if(d>0){if(nb.pax>=Math.round(r.cap*1.1))return b;nb.pax++;nb.load+=rnd(66,74);nb.comp={...nb.comp,noval:(nb.comp.noval||0)+1};const dd=doorIn(r);nb.din=nb.din.slice();nb.din[dd]++;pushCam([camEv(dd,'IN','adulto',{sinval:true})]);}else{const before=(nb.dout||[]).slice();alightN(nb,1);const dd=Math.max(0,nb.dout.findIndex((v,i)=>v!==before[i]));pushCam([camEv(dd,'OUT','adulto')]);}return nb;});commitBuses(next);};
  const setPeakMode=(on,drain)=>{setPeak(on);const next=busesRef.current.map(b=>{if(b.id!==R.current.kitId)return b;const r=RM[b.r];if(on){const target=Math.round(r.cap*0.95);return{...b,surge:Math.max(0,target-b.pax),drain:0};}if(drain){return{...b,surge:0,drain:Math.max(0,b.pax-Math.round(r.cap*0.3))};}return{...b,surge:0};});commitBuses(next);if(on)toast('Hora pico: suben pasajeros en cada parada');};

  const toggleOnline=()=>{const v=!online;setOnline(v);if(v){setPub(busesRef.current);setPubTs(Date.now());toast('Conexión 4G restablecida. Publicando ocupación y sincronizando lote…','ok');setTimeout(()=>syncRef.current(true),1200);}else toast('Modo Offline-First Edge: QR, ruteo y validación siguen funcionando');};

  const genToken=()=>{const u=R.current.user;if(u.locked){toast('Billetera bloqueada','bad');return;}ctrRef.current+=1;const t=makeToken(u,ctrRef.current);setToken(t);setLastReceipt(null);setPayOpen(true);};

  const validate=(method)=>{
    if(valid.state==='busy')return;clearTimeout(validTimer.current);
    setValid({state:'busy',method});
    const ms=170+Math.random()*450;
    setTimeout(()=>{
      const u=R.current.user;const b=busesRef.current.find(x=>x.id===R.current.kitId)||{id:'U-01',unit:'U-01',r:'R1'};const r=RM[b.r]||RM.R1;const ep=effProfile(u);
      const reject=(title,sub)=>{setValid({state:'bad',title,sub,ms,method});beep(false);validTimer.current=setTimeout(()=>setValid({state:'idle'}),4200);};
      let tk=null;
      if(method==='qr'){
        tk=tokenRef.current;
        if(!tk)return reject('SIN CÓDIGO','El pasajero no tiene un QR activo. Debe tocar “Pagar pasaje”.');
        if(tk.status==='used'||R.current.usedTokens.includes(tk.id))return reject('TOKEN YA USADO','Anti-doble gasto: el código figura en la lista local de tokens usados.');
        if(tk.status==='expired'||Date.now()>tk.exp){if(tk.status!=='expired')setToken({...tk,status:'expired'});return reject('QR VENCIDO','El código superó los 30 s. El pasajero debe generar uno nuevo.');}
        if(!verifyToken(tk))return reject('FIRMA INVÁLIDA','El token no fue firmado por una billetera RutApp.');
      } else {
        if(!u.nfc.linked)return reject('TARJETA NO VINCULADA','Vincula una tarjeta física NFC en Billetera.');
      }
      if(u.locked)return reject('BILLETERA BLOQUEADA','El titular bloqueó esta billetera.');
      const fare=FARES[r.mode][ep];
      if(u.balance<fare)return reject('SALDO INSUFICIENTE',`Saldo ${fmtBs(u.balance)} · tarifa ${fmtBs(fare)}.`);
      const ts=Date.now();const txId=uid('TX-');const nb=u.balance-fare;
      const tx={id:txId,ts,method:method==='qr'?'QR':'NFC',profile:ep,fare,unit:b.unit,route:r.id,token:method==='qr'?tk.id:u.nfc.uid,who:u.name,synced:false,me:true};
      setUser(x=>({...x,balance:x.balance-fare,history:[{ts,amount:-fare,desc:`Pasaje ${r.code} · Unidad ${b.unit} · ${tx.method}`,kind:'out'},...x.history]}));
      const rc={...tx,balance:nb};setLastReceipt(rc);
      if(method==='qr'){setToken({...tk,status:'used',usedAt:ts});setUsed(us=>[tk.id,...us]);}
      setRide({busId:b.id,req:null,dest:null,start:ts,status:'onboard'});
      const next=busesRef.current.map(x=>x.id===b.id?{...x,pax:x.pax+1,load:x.load+rnd(66,74),comp:{...x.comp,[ep]:(x.comp[ep]||0)+1},din:x.din.map((v,i)=>i===0?v+1:v)}:x);commitBuses(next);pushCam([camEv(0,'IN','adulto',{delay:250,profile:ep})]);
      setBatch(bt=>[tx,...bt]);
      const label=ep==='mayor'||ep==='disc'?PROFILES[ep].short:`${PROFILES[ep].short} ${fmtBs(fare)}`;
      setValid({state:'ok',title:ep==='mayor'||ep==='disc'?'EXONERADO':'APROBADO',sub:ep==='mayor'||ep==='disc'?`${PROFILES[ep].label.toUpperCase()} · ${fmtBs(0)}`:`${PROFILES[ep].short} · ${fmtBs(fare)}`,detail:`${tx.method} ${String(tx.token).slice(0,10)} · +1 IN cámara 3D · lote local`,ms,method});
      beep(true);
      if(method==='nfc')toast(`Tarjeta NFC: ${label} · saldo ${fmtBs(nb)}`,'ok');
      validTimer.current=setTimeout(()=>setValid({state:'idle'}),4200);
    },ms);
  };

  // Abordajes simulados con perfil (otros pasajeros frente al validador)
  const simulateBoard=(p,method)=>{
    const b=busesRef.current.find(x=>x.id===R.current.kitId);if(!b){toast('Sin buses simulados. Usa el validador QR HID real.');return;}const r=RM[b.r];
    if(b.pax>=Math.round(r.cap*1.1)){toast('La unidad está al límite físico de carga.','bad');return;}
    const fare=FARES[r.mode][p];const ts=Date.now();const tk=method==='NFC'?Array.from({length:4},()=>Math.floor(Math.random()*256).toString(16).padStart(2,'0').toUpperCase()).join(':'):'TK'+uid();
    commitBuses(busesRef.current.map(x=>x.id===b.id?{...x,pax:x.pax+1,load:x.load+rnd(66,74),comp:{...x.comp,[p]:(x.comp[p]||0)+1},din:x.din.map((v,i)=>i===0?v+1:v)}:x));pushCam([camEv(0,'IN','adulto',{delay:250,profile:p})]);
    setBatch(bt=>[{id:uid('TX-'),ts,method,profile:p,fare,unit:b.unit,route:r.id,token:tk,who:'Simulación',synced:false},...bt]);
    if(method==='QR')setUsed(us=>[tk,...us]);
    clearTimeout(validTimer.current);
    setValid({state:'ok',title:PRIO.includes(p)?'EXONERADO':'APROBADO',sub:PRIO.includes(p)?`${PROFILES[p].label.toUpperCase()} · ${fmtBs(0)}`:`${PROFILES[p].short} · ${fmtBs(fare)}`,detail:`${method} ${tk.slice(0,11)} · EXPIRADO · +1 IN cámara 3D`,ms:180+Math.random()*400,method:method.toLowerCase()});
    beep(true);validTimer.current=setTimeout(()=>setValid({state:'idle'}),4200);
  };
  // Pruebas de precisión de las cámaras 3D
  const simulateObject=kind=>{pushCam([camEv(0,'IN',kind)]);toast(kind==='nino'?'Cámara 3D: niño filtrado por altura (no paga, no se cuenta)':`Cámara 3D: ${CAM_KIND[kind].toLowerCase()} detectado, no se cuenta como pasajero`);};
  const simulateGroup=()=>{const b=busesRef.current.find(x=>x.id===R.current.kitId);if(!b)return;const r=RM[b.r];const gid=uid('G');const evs=[],txs=[];
    const nb={...b,comp:{...b.comp},din:b.din.slice()};for(let i=0;i<3;i++){const p=pickProfile();nb.pax++;nb.load+=rnd(66,74);nb.comp[p]=(nb.comp[p]||0)+1;nb.din[0]++;evs.push(camEv(0,'IN','adulto',{group:gid,dx:(i-1)*46,profile:p}));txs.push(crowdTx(nb,r,p));}
    commitBuses(busesRef.current.map(x=>x.id===b.id?nb:x));pushCam(evs);setBatch(bt=>[...txs,...bt]);toast('Cámara 3D: 3 personas apretadas en la puerta 1, contadas por separado');};
  // Tráfico y eventualidades
  // Clima, reportes ciudadanos, eventos, terminales y SOS
  const [wxV,setWxV]=useState(0);
  useEffect(()=>{loadRealForecast().then(ok=>{if(ok)setWxV(v=>v+1);});},[]);
  const [eventsOpen,setEventsOpen]=useState(false);const [termId,setTermId]=useState(null);const [reportOpen,setReportOpen]=useState(false);
  const [votes,setVotes]=useState([]);const [sosOpen,setSosOpen]=useState(false);const [sos,setSos]=useState(null);const sosTimers=useRef([]);
  const submitReport=(type,ll,note)=>{const u=R.current.user;const inc=addIncident(type,{ll,radius:type==='lluvia'?0.5:type==='evento'?0.6:undefined,by:'Reporte de pasajero ('+u.name.split(' ')[0]+')',crowd:true,confirmed:false,up:1,down:0,note});setVotes(v=>[inc.id,...v]);setIncV(x=>x+1);toast('Reporte enviado. Aparece “por confirmar” hasta que otras personas o un chofer lo confirmen.','ok');};
  const vote=(id,good)=>{const r=voteIncident(id,good);setVotes(v=>[id,...v]);updateTraffic();setIncV(x=>x+1);if(r){if(good&&r.confirmed&&r.crowd)toast('Gracias: el reporte quedó confirmado','ok');else if(!good&&r.resolved)toast('Gracias: el evento se retiró del mapa','ok');else toast('Gracias por tu voto');}};
  const sendSOS=(type,silent)=>{const u=R.current.user;const rd=R.current.ride;let ll=null,place='',busId=null,unit=null,route=null;
    if(rd&&rd.status==='onboard'){const b=busesRef.current.find(x=>x.id===rd.busId);if(b){const r=RM[b.r];ll=posAt(r,sOf(b,r));busId=b.id;unit=b.unit;route=r.code;place=`A bordo de la Unidad ${b.unit} (${r.code}) · cerca de ${placeName(ll)}`;}}
    if(!ll){ll=NODES[R.current.here].ll;place=`En la parada ${NODES[R.current.here].n}`;}
    const ts=Date.now();const lab=SOS_TYPES.find(x=>x[0]===type)[1];
    const s={id:uid('SOS-'),type,label:lab,silent,ts,ll,place,busId,unit,route,user:u.name,profile:PROFILES[effProfile(u)].label,status:'active',steps:[{ts,t:'Alerta enviada con tu ubicación GPS'+(busId?', la unidad y la línea':'')}]};
    setSos(s);sosTimers.current.forEach(clearTimeout);sosTimers.current=[];
    const add=(ms,t)=>sosTimers.current.push(setTimeout(()=>setSos(x=>x&&x.id===s.id&&x.status==='active'?{...x,steps:[...x.steps,{ts:Date.now(),t}]}:x),ms));
    add(1500,'El centro de control RutApp recibió la alerta');if(busId)add(2600,`El chofer de la Unidad ${unit} fue notificado en su tablero`);
    add(4000,`Contacto de confianza avisado por SMS: ${u.trusted||'Familiar · 0414-555 0199'} (simulado)`);
    add(5500,type==='medica'?'Caso escalado a VEN 911 · ambulancia solicitada (simulado)':'Caso escalado a VEN 911 · patrulla más cercana alertada (simulado)');
    if(!silent)beep(false);toast(silent?'Alerta silenciosa enviada':'Alerta SOS enviada','bad');};
  const ackSOS=()=>setSos(x=>x&&{...x,driverAck:true,steps:[...x.steps,{ts:Date.now(),t:'El chofer confirmó que recibió la alerta'}]});
  const sosHelp=kind=>setSos(x=>x&&{...x,steps:[...x.steps,{ts:Date.now(),t:`El chofer solicitó ${kind}`}]});
  const closeSOS=reason=>{sosTimers.current.forEach(clearTimeout);setSos(x=>x&&{...x,status:reason==='cancel'?'cancelled':'resolved',steps:[...x.steps,{ts:Date.now(),t:reason==='cancel'?'Alerta cancelada por el pasajero (falsa alarma)':reason==='driver'?'Caso marcado como atendido por el chofer y el centro de control':'El pasajero indicó que está a salvo'}]});toast(reason==='cancel'?'Alerta SOS cancelada':'Alerta SOS cerrada','ok');};
  useEffect(()=>{if(!sos||sos.status!=='active'||sos.silent)return;let n=0;alertChime();const id=setInterval(()=>{if(++n>=3){clearInterval(id);return;}alertChime();},2200);return()=>clearInterval(id);},[sos&&sos.id,sos&&sos.status]);
  const notifyRef=useRef(()=>{});
  const notifyInc=(inc,force)=>{const T=INC_TYPES[inc.type];const rd=R.current.ride;const rideBus=rd&&busesRef.current.find(x=>x.id===rd.busId);
    const watch=new Set([...routesAt(R.current.here).map(r=>r.id)]);if(rideBus)watch.add(rideBus.r);const kb=busesRef.current.find(x=>x.id===R.current.kitId);if(kb)watch.add(kb.r);
    const tp=R.current.trip;if(tp&&tp.journeys&&tp.journeys[tp.sel||0])tp.journeys[tp.sel||0].rides.forEach(l=>watch.add(l.route));
    const affected=ROUTES.filter(r=>routeIncidents(r).some(x=>x.id===inc.id));const hit=affected.find(r=>watch.has(r.id));
    if(!hit&&!force)return;const r=hit||affected[0];
    toast(`${T.label} · ${inc.place}${r?` · ${r.code} ${incImpact(inc,r)}`:''}`,'bad');
    if(rideBus&&r&&r.id===rideBus.r&&speakOnRef.current)speak(`Aviso de servicio: ${T.label} cerca de ${inc.place}. ${incImpact(inc,r).replace(/\+(\d+) min/,'Retraso estimado de $1 minutos')}.`);};
  notifyRef.current=notifyInc;
  const reportIncident=type=>{const kb=busesRef.current.find(x=>x.id===R.current.kitId);const r=kb?RM[kb.r]:RM.R1;const ll=kb?posAt(r,sOf(kb,r)):NODES[R.current.here].ll;const T=INC_TYPES[type];
    const inc=kb&&T.bus?addIncident(type,{busId:kb.id,route:r.id,ll,unit:kb.unit,by:'Chofer '+DEMO_DRIVER.name+' · Unidad '+kb.unit}):addIncident(type,{ll,by:'Reporte del chofer'});
    updateTraffic();setIncV(v=>v+1);notifyInc(inc,true);};
  const simulateMetroInc=(line,type)=>{const r=RM[line];if(!r)return;const i0=rint(1,Math.max(1,r.P.length-4)),i1=Math.min(r.P.length-1,i0+2);
    const inc=addIncident(type,{route:r.id,i0,i1,ll:posAt(r,(r.S[i0]+r.S[i1])/2),place:`${r.P[i0].n} – ${r.P[i1].n}`,by:INC_TYPES[type].src});setIncV(v=>v+1);notifyInc(inc,true);};
  const toggleRain=()=>{const w=activeIncidents().find(x=>INC_TYPES[x.type].wide);if(w){resolveIncident(w.id);toast('La lluvia cesó: el tráfico se normaliza');}else{const inc=addIncident('lluvia',{ll:[10.488,-66.885],radius:7,place:'Área Metropolitana de Caracas',dur:90});notifyInc(inc,true);}updateTraffic();setIncV(v=>v+1);};
  const resolveInc=id=>{resolveIncident(id);updateTraffic();setIncV(v=>v+1);toast('Eventualidad resuelta · servicio normalizado','ok');};
  // Viaje en vivo: pedir parada
  const speakOnRef=useRef(true);speakOnRef.current=speakOn;
  const requestStop=()=>{const rd=R.current.ride;if(!rd)return;const b=busesRef.current.find(x=>x.id===rd.busId);if(!b)return;const r=RM[b.r];const pr=busProgress(b,r);if(pr.next<0)return;setRide(x=>({...x,req:pr.next}));alertChime();toast(`Parada solicitada: ${r.P[pr.next].n}. El chofer fue notificado.`,'ok');};
  const cancelStop=()=>{setRide(x=>x&&{...x,req:null});toast('Solicitud de parada cancelada');};
  const setRideDest=j=>setRide(x=>x&&{...x,dest:j,req:x.req!=null&&x.req!==j?x.req:x.req});
  const endRide=()=>{setRide(null);setRideOpen(false);};
  const setClock=v=>{if(v==='real'){const d=new Date();setModelTime(d.getHours()*60+d.getMinutes());}else setModelTime(v);setClockV(x=>x+1);toast(`Reloj de simulación: ${fmtClock(modelNow())} · ${periodLabel(modelNow())}`);};
  // Parada prioritaria
  const requestPriority=()=>{const u=R.current.user;const kb=busesRef.current.find(x=>x.id===R.current.kitId);if(!kb){toast('Sin unidades GPS asignadas en este momento.','bad');return;}const r=RM[kb.r];if(r.stops.indexOf(here)<0){toast('Tu parada no está en la línea de la unidad.','bad');return;}
    setPrio({id:uid('PP-'),uid:u.id,stop:here,profile:u.profile,name:u.name,ts:Date.now(),busId:kb.id,status:'pending'});toast(`Aviso enviado a la Unidad ${kb.unit}: parada prioritaria en ${NODES[here].n}`,'ok');};
  const cancelPriority=()=>{setPrio(null);toast('Solicitud cancelada');};
  const dismissPriority=()=>setPrio(p=>p&&p.status!=='pending'?{...p,dismissed:true}:p);
  const resolvePriority=(ok)=>{setPrio(p=>{if(!p||p.status!=='pending')return p;const ticket=ok?null:'INF-'+uid();
      setCompliance(c=>({points:c.points+(ok?10:-25),fulfilled:c.fulfilled+(ok?1:0),omitted:c.omitted+(ok?0:1),log:[{id:p.id,ts:Date.now(),ok,stop:p.stop,profile:p.profile,ticket},...c.log]}));
      setTimeout(()=>toast(ok?`Parada prioritaria cumplida en ${NODES[p.stop].n} · +10 puntos`:`Infracción ${ticket}: parada omitida en ${NODES[p.stop].n}. Alerta enviada a INTT / Alcaldía`,ok?'ok':'bad'),0);
      return{...p,status:ok?'fulfilled':'omitted',ticket,resolvedAt:Date.now()};});beep(ok);};
  useEffect(()=>{if(!prio||prio.status!=='pending')return;let n=0;alertChime();const id=setInterval(()=>{if(++n>=6){clearInterval(id);return;}alertChime();},2600);return()=>clearInterval(id);},[prio&&prio.id,prio&&prio.status]);

  const syncRef=useRef(()=>{});
  const syncBatch=(auto)=>{if(!R.current.online){toast('Sin señal: el lote queda guardado en el validador.','bad');return;}
    const pend=R.current.batch.filter(t=>!t.synced);if(!pend.length){if(!auto)toast('No hay transacciones pendientes.');return;}
    const ids=new Set(pend.map(t=>t.id));const gross=pend.reduce((s,t)=>s+t.fare,0);
    setSyncing(true);setTimeout(()=>{
      setBatch(bt=>bt.map(t=>ids.has(t.id)?{...t,synced:true}:t));
      setSettled(s=>[{id:'LOTE-'+uid(),ts:Date.now(),count:pend.length,gross,net:gross*0.98},...s]);
      setSyncing(false);toast(`Lote sincronizado con Supabase: ${pend.length} transacciones · neto ${fmtBs(gross*0.98)}`,'ok');},1100);};
  syncRef.current=syncBatch;

  const runPlan=(o,d,silent)=>{const js=raptor(o,d,busesRef.current);setTrip({o,d,journeys:js,sel:0});setRouteFilter(null);return js;};
  const voiceQuery=(q)=>{
    const p=parseTrip(q,here);
    if(!p){setVoiceResult({q,err:'No reconocí un lugar de los 5 municipios. Prueba: “Llévame a El Hatillo”.'});if(speakOn)speak('No reconocí el destino. Intenta, por ejemplo, llévame a El Hatillo.');return;}
    if(p.o===p.d){setVoiceResult({q,err:`Ya estás en ${NODES[p.d].n}.`});return;}
    const js=runPlan(p.o,p.d);const j=js[0];
    if(!j){setVoiceResult({q,o:p.o,d:p.d,err:'No encontré una combinación de líneas para ese viaje.'});return;}
    const ep=effProfile(R.current.user);const say=planSpeech(j,busesRef.current,p.d,ep);
    const warn=PRIO.includes(ep)?prefWarnText(prefAdvice(busesRef.current,j.rides[0].route,j.rides[0].from,j.rides[0].bus)):'';
    setVoiceResult({q,o:p.o,d:p.d,j,say,warn});if(speakOn)speak((warn?'Atención prioritaria. '+warn+' ':'')+say);
  };

  const loginPassenger=(p)=>{setUserS(JSON.parse(JSON.stringify(p)));setSession({role:'pasajero'});setView(window.innerWidth>=1080?'panel':'pasajero');setTab('inicio');setToken(null);setLastReceipt(null);toast(`Bienvenida/o, ${p.name.split(' ')[0]}`);};
  const loginDriver=()=>{setSession({role:'conductor'});setView('conductor');toast(`Kit de la Unidad 07 en línea · ${DEMO_DRIVER.name}`);};
  const registerPassenger=(f)=>{const ced=f.cedula.toUpperCase().startsWith('V')||f.cedula.toUpperCase().startsWith('E')?f.cedula.toUpperCase():'V-'+f.cedula;
    const u={id:'new',name:f.name.trim(),cedula:ced,sexo:f.sexo,edad:f.edad,profile:f.profile,verif:f.profile==='general'?'ok':'review',doc:f.doc,balance:500,wallet:'W-'+ced.replace(/\D/g,''),nfc:{linked:false,uid:null},history:[{ts:Date.now(),amount:500,desc:'Saldo de bienvenida (demo)',kind:'in'}],locked:false,phone:f.phone||'—',email:f.email||''};
    try{const ac=JSON.parse(localStorage.getItem('movi_accounts')||'[]').filter(x=>x.cedula!==ced);ac.push({email:f.email||'',cedula:ced,user:u});localStorage.setItem('movi_accounts',JSON.stringify(ac));}catch(e){}
    loginPassenger(u);
    if(f.profile!=='general'){setTimeout(()=>toast('Documento recibido. Verificando perfil…'),900);setTimeout(()=>{setUser(x=>x.id==='new'&&x.profile===f.profile?{...x,verif:'ok'}:x);toast(`Perfil ${PROFILES[f.profile].label} verificado`,'ok');},4200);}
  };
  useEffect(()=>{
    const resolved=resolveUnifiedAuth(authUser,mobile);
    if(resolved){
      setSession(resolved.session);
      setView(resolved.view);
      setUserS(resolved.user);
      setDriverS(resolved.driver);
    }
  },[authUser]);
  const logout=async()=>{setEventsOpen(false);setTermId(null);setReportOpen(false);setSosOpen(false);setRide(null);setRideOpen(false);setSession(null);setPayOpen(false);setVoiceOpen(false);setTrip(null);setVoiceResult(null);if(onUnifiedLogout)await onUnifiedLogout();};

  useEffect(()=>{document.documentElement.classList.toggle('is-native',mobile);return()=>{document.documentElement.classList.remove('is-native');};},[mobile]);
  useEffect(()=>{if(mobile&&(view==='split'||view==='panel'))setView('pasajero');},[mobile,view]);
  const ctx={wxV,eventsOpen,setEventsOpen,termId,setTermId,reportOpen,setReportOpen,submitReport,votes,vote,sosOpen,setSosOpen,sos,sendSOS,ackSOS,sosHelp,closeSOS,incV,autoInc,setAutoInc,reportIncident,simulateMetroInc,toggleRain,resolveInc,ride,rideOpen,setRideOpen,requestStop,cancelStop,setRideDest,endRide,clockV,setClock,camLog,light,setLight,simulateObject,simulateGroup,mobile,prio:prio&&!prio.dismissed?prio:null,requestPriority,cancelPriority,resolvePriority,dismissPriority,compliance,simulateBoard,session,view,setView,online,toggleOnline,user,setUser,driver,tab,setTab,payOpen,setPayOpen,voiceOpen,setVoiceOpen,walletFocus,setWalletFocus,here,setHere,trip,setTrip,runPlan,routeFilter,setRouteFilter,postgisRoutes,consolidatedRoutes,consolidatedMeta,extraGeoRoute,setExtraGeoRoute,openConsolidatedRoute,pickedLocation,nearestState,locateAndGuide,clearNearest,selectNearestMatch,voiceResult,voiceQuery,speakOn,setSpeakOn,token,genToken,usedTokens,lastReceipt,buses,pubBuses,pubTs,kitId,setKitId,adjustPax,peak,setPeakMode,valid,validate,batch,syncBatch:()=>syncBatch(false),syncing,settled,wimHist,toast,loginPassenger,loginDriver,registerPassenger,logout,liveUnits,gpsLastSyncAt,gpsError,refreshLiveGps,onlyLiveGps,setOnlyLiveGps,liveCenterReq,focusLiveUnit};

  if(mobile)return(<AppCtx.Provider value={ctx}>
    {!session?<Login mobile/>:view==='conductor'?<MobileKit/>:<PassengerApp native/>}
    {session&&view==='conductor'&&<><AssistantFab/><SheetHost/></>}
    <Toasts items={toasts}/>
    <OnboardingTour/>
  </AppCtx.Provider>);
  return(<AppCtx.Provider value={ctx}>
    <Header/>
    {!session?<Login/>:
    <main className="wrap py-5 max-w-[1440px] mx-auto">
      {view==='pasajero'&&<div className="grid lg:grid-cols-[400px_minmax(0,340px)] gap-6 justify-center items-start"><PassengerApp/><aside className="hidden lg:grid gap-3 content-start pt-6"><div className="card p-4"><div className="lbl mb-1">Modo pasajero</div><p className="text-[13px] text-muted">Esta es la PWA instalable. Para ver cómo el pago y el peso actualizan el autobús en vivo, abre la vista demo simultánea.</p><button className="btn-brand w-full mt-3 py-2.5 flex items-center justify-center gap-2" onClick={()=>setView('split')}><Ic n="Columns" s={16}/>Vista demo simultánea</button></div><div className="card p-4 text-[12.5px] text-muted grid gap-1.5"><div className="lbl">Prueba rápida</div><p>Botón azul del micrófono → “Quiero ir de Catia a Las Mercedes”.</p><p>Billetera → Pago Móvil C2B o Tarjeta NFC.</p><p>Perfil → cambia a Estudiante y sube el carnet.</p></div></aside></div>}
      {view==='panel'&&<DesktopDash/>}
      {view==='conductor'&&<div className="max-w-[1240px] mx-auto"><SectionHint k="conductor"/><BusKit/></div>}
      {view==='split'&&<><DemoSteps/><div className="split"><div className="phone-col"><PassengerApp/></div><div className="min-w-0"><BusKit/></div></div></>}
    </main>}
    <AssistantFab/>
    <SheetHost/>
    <Toasts items={toasts}/>
    <OnboardingTour/>
  </AppCtx.Provider>);
}
applyTheme(getTheme());

