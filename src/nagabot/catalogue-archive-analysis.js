import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {inspectArchivedCatalogueSource,qualifyCatalogueEvidence} from './catalogue-evidence.js';
import {createCatalogueConflictIndex,CATALOGUE_EVIDENCE_MAX_AGE_DAYS} from './catalogue-approval.js';
import {assessCatalogueTriageRecord,buildCatalogueTriageUpdate,catalogueSourceCandidates} from './catalogue-triage.js';
import {catalogueTriageFingerprint} from './catalogue-triage-records.js';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const key=url=>{try{const value=new URL(url);value.hash='';if(value.pathname!=='/')value.pathname=value.pathname.replace(/\/+$/,'');return value.href;}catch{return '';}};
const usable=evidence=>evidence?.identityConfirmed===true&&evidence?.localityConfirmed===true&&!evidence.errorCode;
const transient=new Set(['SOURCE_TOO_LARGE','SOURCE_TIMEOUT','SOURCE_FETCH_FAILED']);
function choose(first,second){
  if(!first)return second;if(!second)return first;
  const date=value=>Number.isFinite(Date.parse(value))?Date.parse(value):-Infinity;
  const newer=date(first.checkedAt)>=date(second.checkedAt)?first:second,older=newer===first?second:first;
  return transient.has(newer.errorCode)&&usable(older)?older:newer;
}

/** Reads prior research only. This function has no transport and never writes. */
export async function analyzeCatalogueArchives({records,entries=[],cachedEvidence=[],possibleBranches=[],websiteHints=new Map(),archiveRoot,now=Date.now(),onProgress=()=>{}}){
  if(!Array.isArray(records)||records.length>10000||!Array.isArray(entries)||entries.length>10000)throw Error('Volume de análise inválido.');
  const allowedRoot=await realpath(resolve(archiveRoot));
  const timestamp=typeof now==='function'?Number(now()):Number(now);
  const sources=new Map(),bodyCache=new Map(),liveByRecord=new Map(),issues=[];
  const totals={records:records.length,archiveEntries:entries.length,htmlFilesRead:0,archiveInspections:0,reusedLiveEvidence:0,archiveErrors:0,externalRequests:0};
  for(const entry of entries){const url=key(entry.url);if(url)sources.set(url,[...(sources.get(url)||[]),entry]);}
  for(const item of cachedEvidence){if(item?.recordId&&item?.evidence)liveByRecord.set(item.recordId,[...(liveByRecord.get(item.recordId)||[]),item]);}
  async function body(entry){
    const resolved=await realpath(resolve(entry.file));
    if(resolved!==allowedRoot&&!resolved.toLowerCase().startsWith((allowedRoot+sep).toLowerCase()))throw Error('archive_outside_root');
    if(bodyCache.has(resolved)){const cached=bodyCache.get(resolved);if(entry.sha256&&cached.sha256!==entry.sha256.toLowerCase())throw Error('archive_hash_mismatch');return cached.html;}
    const information=await stat(resolved);if(information.size>8*1024*1024)throw Error('archive_file_too_large');
    const bytes=await readFile(resolved);
    if(entry.sha256&&digest(bytes)!==entry.sha256.toLowerCase())throw Error('archive_hash_mismatch');
    let html;
    if(entry.bodyField==='html'){
      const wrapper=JSON.parse(bytes.toString('utf8'));
      if(typeof wrapper.html!=='string'||wrapper.url&&key(wrapper.url)!==key(entry.requestedUrl||entry.url))throw Error('archive_url_mismatch');
      html=wrapper.html;
    }else if(entry.bodyFormat==='html')html=bytes.toString('utf8');
    else return null;
    totals.htmlFilesRead++;bodyCache.set(resolved,{html,sha256:digest(bytes)});return html;
  }
  const conflicts=createCatalogueConflictIndex(records,{possibleBranches}),rows=[],evidenceWrites=[],updates=[];
  for(const record of records){
    const fingerprint=catalogueTriageFingerprint(record),selected=new Map();
    for(const saved of liveByRecord.get(record.id)||[]){
      if(saved.recordFingerprint!==fingerprint)continue;
      const checkedAt=Date.parse(saved.evidence?.checkedAt);
      if(!Number.isFinite(timestamp)||!Number.isFinite(checkedAt)||checkedAt>timestamp+300000||timestamp-checkedAt>CATALOGUE_EVIDENCE_MAX_AGE_DAYS*86400000)continue;
      const evidence=qualifyCatalogueEvidence(saved.evidence),url=key(evidence?.url);if(!url)continue;
      selected.set(url,choose(selected.get(url),evidence));totals.reusedLiveEvidence++;
    }
    const urls=[...new Set([record.website,...(record.sources||[]).map(source=>source.url),record.instagram].filter(Boolean))];
    for(const url of urls){
      for(const entry of sources.get(key(url))||[]){
        try{
          const html=await body(entry);if(html===null)continue;
          const evidence=inspectArchivedCatalogueSource(record,{url:entry.url,html,checkedAt:entry.checkedAt,status:entry.status,successfulFetch:entry.successfulFetch},{now:timestamp});
          totals.archiveInspections++;
          if(!evidence.url){totals.archiveErrors++;issues.push({id:record.id,sourceUrl:url,code:evidence.errorCode||'archive_invalid_url'});continue;}
          const previous=selected.get(key(evidence.url)),preferred=choose(previous,evidence);
          selected.set(key(evidence.url),preferred);
          if(preferred===evidence&&Number.isFinite(Date.parse(evidence.checkedAt))&&!String(evidence.errorCode||'').startsWith('SOURCE_ARCHIVE_'))evidenceWrites.push({key:digest(record.id+'\n'+url),value:{recordId:record.id,recordFingerprint:fingerprint,checkedAt:evidence.checkedAt,evidence}});
        }catch(error){totals.archiveErrors++;issues.push({id:record.id,sourceUrl:url,code:String(error.code||error.message).slice(0,80)});}
      }
    }
    const evidence=[...selected.values()],assessment=assessCatalogueTriageRecord(record,{evidence,conflicts:conflicts.get(record.id)||[],now:timestamp});
    const next=buildCatalogueTriageUpdate(record,assessment,evidence),hintCount=(websiteHints.get(record.id)||[]).length;
    rows.push({id:record.id,name:record.name,category:record.category,previousPublication:record.publicationStatus,status:assessment.decision.status,reasons:assessment.decision.reasons,missingFields:assessment.decision.missingFields,evidenceCount:evidence.length,confirmedEvidence:evidence.filter(usable).length,knownSourceCandidates:catalogueSourceCandidates(record).length,websiteHints:hintCount,needsSourceDiscovery:record.publicationStatus==='draft'&&!catalogueSourceCandidates(record).length&&!hintCount});
    updates.push({id:record.id,expectedFingerprint:fingerprint,next,result:{status:assessment.decision.status,reasons:assessment.decision.reasons,missingFields:assessment.decision.missingFields,sourceUrls:assessment.decision.sourceUrls,sourceChecksComplete:false,analysisMode:'all-records-archives'}});
    if(rows.length%100===0)onProgress({analyzed:rows.length,total:records.length,archiveInspections:totals.archiveInspections});
  }
  const summary={ready:0,incomplete:0,review:0,published:0,archived:0,total:rows.length};for(const row of rows)summary[row.status]++;
  return{summary,totals,rows,evidenceWrites,updates,issues};
}
