import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {coordinates, straightLineMeters} from './city-navigation.js';

// Compact directed road network with no visitor data or external requests.
// Two searches price the detour via any number of stops without billing per stop.
let network;
function graph() {
  if (network) return network;
  const {asOf, points, edges} = JSON.parse(gunzipSync(readFileSync(new URL('../../data/pirenopolis/roads.json.gz', import.meta.url))));
  const forward = Array.from(points, () => []), reverse = Array.from(points, () => []);
  const link = (a,b,meters,seconds) => {forward[a].push(b,meters,seconds);reverse[b].push(a,meters,seconds);};
  for (const [a,b,d,speed,one] of edges) {
    const seconds = 3.6 * d / speed;
    link(a,b,d,seconds);
    if (!one) link(b,a,d,seconds);
  }
  const cells = new Map();
  for (let i=0;i<points.length;i++) {
    const [lat,lon]=points[i], key=Math.floor(lat/1000)*10000+Math.floor(lon/1000);
    if (!cells.has(key)) cells.set(key,[]);
    cells.get(key).push(i);
  }
  function snap(point) {
    if (!coordinates(point)) return null;
    const key=Math.floor(point.latitude*100)*10000+Math.floor(point.longitude*100);
    let best=null, min=point.city?900:240;
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      for(const id of cells.get(key+i*10000+j)||[]) {
        const [lat,lon]=points[id];
        const d=straightLineMeters(point,{latitude:lat/1e5,longitude:lon/1e5});
        if(d<min){best=id;min=d;}
      }
    }
    return best;
  }
  return network={asOf,forward,reverse,snap};
}
function search(edges, start, target) {
  const cost=new Float64Array(edges.length).fill(Infinity), meters=new Float64Array(edges.length);
  const heap=[start], index=new Int32Array(edges.length).fill(-1);
  cost[start]=0;
  while(heap.length) {
    const u=heap[0], last=heap.pop();
    if(u===target) break;
    if(heap.length){
      let i=0;
      while(2*i+1<heap.length) {
        let k=2*i+1;
        if(k+1<heap.length&&cost[heap[k+1]]<cost[heap[k]])k++;
        if(cost[last]<=cost[heap[k]])break;
        heap[i]=heap[k];index[heap[i]]=i;i=k;
      }
      heap[i]=last;index[last]=i;
    }
    const links=edges[u];
    for(let n=0;n<links.length;n+=3) {
      const v=links[n], time=cost[u]+links[n+2];
      if(time>=cost[v])continue;
      cost[v]=time; meters[v]=meters[u]+links[n+1];
      let i=index[v]<0?heap.length:index[v];
      while(i>0) {
        const k=(i-1)>>1;
        if(cost[heap[k]]<=time) break;
        heap[i]=heap[k];index[heap[i]]=i;i=k;
      }
      heap[i]=v;index[v]=i;
    }
  }
  return {cost,meters};
}

export function roadTrip(origin,destination,options=[]) {
  if (!coordinates(origin)||!coordinates(destination)) return null;
  const {asOf,forward,reverse,snap}=graph();
  const a=snap(origin), b=snap(destination);
  if (a===null||b===null||a===b)return null;
  const candidates=options.slice(0,100).map(place=>({place,id:snap(place)})).filter(r=>r.id!==null);
  const from=search(forward,a,candidates.length?-1:b);
  const distanceMeters=from.meters[b], durationSeconds=from.cost[b];
  const plausible=(p,q,d)=>d>0&&d<=straightLineMeters(p,q)*2.3+1000;
  if(!Number.isFinite(durationSeconds)||!plausible(origin,destination,distanceMeters))return null;
  const result={distanceMeters,durationSeconds,mode:'driving',provider:'osm_local',asOf,stops:[]};
  if(!candidates.length)return result;
  const to=search(reverse,b,-1);
  const margin=Math.min(distanceMeters*.11,4500);
  for(const {place,id} of candidates){
    const before=from.meters[id], after=to.meters[id], extra=from.cost[id]+to.cost[id]-durationSeconds;
    if(!Number.isFinite(extra)||extra>Math.min(1200,durationSeconds*.25)||before<margin||after<margin)continue;
    if(!plausible(origin,place,before)||!plausible(place,destination,after))continue;
    if(Math.min(straightLineMeters(origin,place),straightLineMeters(destination,place))<margin)continue;
    result.stops.push({place,before,extra:Math.max(0,Math.round(extra)),via:before+after});
  }
  result.stops.sort((x,y)=>Number(!!y.place.partner)-Number(!!x.place.partner)||x.extra-y.extra);
  return result;
}
