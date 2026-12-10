import {normalizeBusiness} from './catalogue.js';

export const channelFields = Object.freeze(['website', 'instagram', 'phone', 'whatsapp']);
export function instagramProfile(value) {
  try {
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||!['instagram.com','www.instagram.com'].includes(url.hostname))return '';
    const match=url.pathname.match(/^\/([A-Za-z0-9_.]{1,30})\/?$/);
    if(!match||['p','reel','reels','stories','explore','accounts','direct','about','developer','share'].includes(match[1].toLowerCase()))return '';
    return 'https://www.instagram.com/'+match[1].toLowerCase()+'/';
  }catch{return '';}
}
export function brazilianPhone(value) {
  let digits=String(value||'').replace(/\D/g,'');
  if([10,11].includes(digits.length))digits='55'+digits;
  return /^55[1-9][0-9](?:[2-5][0-9]{7}|9[0-9]{8})$/.test(digits)?'+'+digits:'';
}
export function whatsappContact(value) {
  try {
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password)return '';
    if(url.hostname==='wa.me'&&/^\/\d{10,13}\/?$/.test(url.pathname))return brazilianPhone(url.pathname);
    if(['api.whatsapp.com','web.whatsapp.com','www.whatsapp.com','whatsapp.com'].includes(url.hostname)&&url.pathname.replace(/\/$/,'')==='/send')return brazilianPhone(url.searchParams.get('phone'));
  }catch{}
  return '';
}
const noAudit = raw => {const {createdAt,updatedAt,updatedBy,profileVersion,...fields}=raw;return fields;};
const publicSource = value => {
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!/x-amz-(?:signature|credential)|token=|key=/i.test(url.search);}catch{return false;}
};
const directorySite = value => {try{return ['piri.com.br','www.piri.com.br'].includes(new URL(value).hostname);}catch{return false;}};

/** User-authorized public-contact enrichment only. No partnership, integration,
 * identity, publication, description or verification field can be changed here. */
export function planPublicChannels(current, proposal) {
  if(!current||current.publicationStatus!=='published'||current.tenantId||current.partner||current.bookingBenefit)return {action:'preserve',reason:'managed_or_unpublished_record'};
  if(proposal?.id!==current.id||proposal.name!==current.name)throw Error('channel_identity_mismatch');
  if(Object.keys(proposal).some(key=>!['id','name','channels','sources','replaceDirectoryWebsite','evidence'].includes(key))
    || !proposal.channels||Object.keys(proposal.channels).some(key=>!channelFields.includes(key)))throw Error('invalid_channel_fields');
  if(!Array.isArray(proposal.sources)||!proposal.sources.length||proposal.sources.some(source=>!publicSource(source.url)||source.checkedAt!=='2026-12-10'))throw Error('public_channel_source_required');
  const base=normalizeBusiness(noAudit(current),current.id), next={...base}, conflicts=[],filled=[];
  for(const field of channelFields){
    let value=proposal.channels[field];if(!value)continue;
    if(field==='instagram'){value=instagramProfile(value);if(!value)throw Error('invalid_instagram_profile');}
    if(['phone','whatsapp'].includes(field)){value=brazilianPhone(value);if(!value)throw Error('invalid_public_phone');}
    const valid=normalizeBusiness({...base,[field]:value},base.id)[field];
    if(base[field]===valid)continue;
    if(base[field]&&!(field==='website'&&proposal.replaceDirectoryWebsite===true&&directorySite(base.website))){conflicts.push(field);continue;}
    next[field]=valid;filled.push(field);
  }
  if(!filled.length)return {action:'unchanged',conflicts,filled};
  const sources=new Map(base.sources.map(source=>[source.url,source]));
  for(const source of proposal.sources){
    const valid=normalizeBusiness({...base,sources:[source]},base.id).sources[0];
    const previous=sources.get(valid.url);
    sources.set(valid.url,previous?{...previous,checkedAt:valid.checkedAt}:valid);
  }
  if(sources.size>12)return {action:'preserve',reason:'source_limit_requires_review',conflicts,filled:[]};
  next.sources=[...sources.values()];
  return {action:'update',record:normalizeBusiness(next,base.id),filled,conflicts};
}
