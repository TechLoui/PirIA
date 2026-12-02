import { createHash } from 'node:crypto';

const canonical = value => JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
const hash = value => createHash('sha256').update(canonical(value)).digest('hex');
// Fingerprints of the shipped Jardim seed, independent of Firestore key order.
// Integration flags, operator edits and immutable booking snapshots are untouched.
const previousJardim = {
 description:'26a87c03a3959f17ad1d0dc5f1ed16abaabc4f875c3812f8b838ac58c2559420',
 city:'b513bc8df8d2b5e153a4bd61b46d442ef4d3dfd69d6d68f78480226854f0122d',
 address:'6bd00c2d61387265110e1155810229e42ed6f7f39413bbb69830ecd1762e36bc',
 capacity:'19581e27de7ced00ff1ce50b2047e7a567c76b1cbaebabe5ef03f7c3017bb5b7',
 brief:'f9dd885c82fe66ec0e296ff7e5c1c7ffc175035e3d8338d2f1b24ccee67a98df',
 photos:'312db8ce635098ecd62c4de251dd4bfcac32d28071ac701faf0375d7dd80e828',
 policies:'2e064c509b9ea2f6fe0a790228b97579d590dbb91fbe843366cf5284d7ce7c9f',
 sources:'461792a4f16d521c6a579d0eb6389577be6adc7149a322b20741bc7a98196b59',
 verifiedAt:'c4dde6d36c4240062de46ed1b1870778ff50ba81a0b916aad38928645f3534ea',
};

export function refreshDefaultKnowledge(property,updatedDefault){
 if(property?.id!=='casa-jardim-piri'||updatedDefault?.id!==property.id)return false;
 let changed=false;
 for(const [field,expected] of Object.entries(previousJardim)){
  if(property[field]===undefined||updatedDefault[field]===undefined||hash(property[field])!==expected||canonical(property[field])===canonical(updatedDefault[field]))continue;
  property[field]=structuredClone(updatedDefault[field]);changed=true;
 }
 if(changed)property.updatedAt=new Date().toISOString();
 return changed;
}
