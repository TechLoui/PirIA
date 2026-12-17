"""Build the offline car-distance reference network. Requires osmium 4.x.
Input: https://download.geofabrik.de/south-america/brazil/centro-oeste.html
Run from repo root. Only public roads, town and public landmark candidates.
"""
import datetime, gzip, json, math, osmium, sys
from collections import Counter

path = sys.argv[1]
roads = {'motorway':91,'trunk':80,'primary':68,'secondary':55,'tertiary':42,
         'unclassified':30,'residential':24,'living_street':15}
nodes, ways, names = {}, [], []
uses = Counter()
def in_piri(x,y):
    return -49.10<x<-48.81 and -15.96<y<-15.73
def local(x,y):
    return in_piri(x,y) or any(abs(y-a)<.04 and abs(x-b)<.04 for a,b in [
        (-16.68,-49.25),(-16.33,-48.95),(-15.79,-47.89),(-15.92,-48.81),
        (-15.79,-48.77),(-15.95,-49.26),(-16.02,-49.40),(-15.74,-48.28)])
def add_name(obj,x,y):
    name=obj.tags.get('name','')
    if name and (obj.tags.get('place') in ('city','town','village') or
       local(x,y) and obj.tags.get('leisure',obj.tags.get('amenity',obj.tags.get('place',obj.tags.get('tourism')))) in
       ('park','square','place_of_worship','museum','attraction','bus_station','viewpoint')):
        names.append([name,round(y,6),round(x,6)])
for n in osmium.FileProcessor(path,osmium.osm.NODE):
    x,y=n.location.lon,n.location.lat
    if not (-49.55<x<-47.7 and -16.85<y<-15.55): continue
    nodes[n.id]=(x,y)
    if 'name' in n.tags: add_name(n,x,y)
for w in osmium.FileProcessor(path,osmium.osm.WAY):
    h=w.tags.get('highway','')
    if not h and 'name' not in w.tags: continue
    if not w.nodes or w.nodes[0].ref not in nodes: continue
    x,y=nodes[w.nodes[0].ref]
    if not h:
        add_name(w,x,y)
        continue
    base=h.removesuffix('_link')
    if base not in roads or w.tags.get('area')=='yes': continue
    if base in ('unclassified','residential','living_street') and not local(x,y): continue
    if w.tags.get('surface') in ('dirt','sand','earth','unpaved','ground','mud','gravel','grass') and not in_piri(x,y): continue
    access=next((w.tags[k] for k in ['motorcar','motor_vehicle','vehicle','access'] if k in w.tags),'yes')
    if access not in ('yes','permissive','designated','public'): continue
    ids=[n.ref for n in w.nodes]
    if len(ids)<2 or any(i not in nodes for i in ids): continue
    speed=roads[base] if base==h else 37
    if w.tags.get('maxspeed','').isdigit(): speed=min(speed,max(5,int(w.tags['maxspeed'])))
    one=w.tags.get('oneway','yes' if base=='motorway' or w.tags.get('junction')=='roundabout' else 'no')
    if one=='-1': ids.reverse()
    ways.append((ids,speed,one in ('yes','1','true','-1')))
    uses.update(ids)
    uses.update((ids[0],ids[-1]))
points,edges,idx=[],[],{}
def index(i):
    if i not in idx:
        idx[i]=len(points)
        x,y=nodes[i]
        points.append([round(y*1e5),round(x*1e5)])
    return idx[i]
for ids,speed,one in ways:
    start=ids[0]
    dist=0
    for a,b in zip(ids,ids[1:]):
        x,y=nodes[a]
        u,v=nodes[b]
        dist+=math.hypot((u-x)*106900,(v-y)*111195)
        if uses[b]>1 or dist>600:
            if start!=b and dist>0:
                edges.append([index(start),index(b),max(1,round(dist)),speed,int(one)])
            start,dist=b,0
with open('.nagabot/road-pois.json','w',encoding='utf8') as out: json.dump(names,out,ensure_ascii=False)
stamp=osmium.io.Reader(path).header().get('osmosis_replication_timestamp')[:10]
network={'asOf':stamp or str(datetime.date.today()),'source':'© OpenStreetMap contributors, ODbL 1.0, Geofabrik','points':points,'edges':edges}
with gzip.GzipFile('data/pirenopolis/roads.json.gz','wb',mtime=0) as f: f.write(json.dumps(network,separators=(',',':')).encode())
print(stamp,len(points),len(edges),len(names))
