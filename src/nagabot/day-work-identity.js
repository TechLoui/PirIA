import {createHash, randomBytes} from 'node:crypto';
import {documentOf} from './client-registration.js';
import {failure} from './policy.js';

const context=id=>({tenantId:'platform',kind:'payments',provider:'day-work-proof',environment:'production',version:id});
const hash=value=>createHash('sha256').update('day-work-proof:'+value).digest('hex');
const expired=()=>failure('Confirmação inválida ou expirada. Envie NOVO LINK à PirIA.','DAY_WORK_EXPIRED',410);

// The original verified WhatsApp sender must return the one-use code. Only keep
// the type and time of self-confirmation. This does not certify legal ownership.
export function dayWorkPageCheck(fetchImpl=fetch,now=Date.now) {
  let expires=0,ready=false,request=null;
  return async()=>{
    if(now()<expires)return ready;
    if(request)return request;
    // Never include a ticket, phone or document in this public deployment check.
    request=(async()=>{
      try{
        const response=await fetchImpl('https://piritur.com.br/diarias/',{
          method:'HEAD',redirect:'error',signal:AbortSignal.timeout(4500),
        });
        ready=response.ok&&response.headers.get('x-piritur-diarias')==='interview-v1';
      }catch{ready=false;}
      expires=now()+(ready?300000:30000);
      return ready;
    })();
    try{return await request;}finally{request=null;}
  };
}

export function dayWorkIdentity({repository,vault,now}) {
  const seal=(id,value,expiresAt)=>({id,expiresAt,sealed:vault.seal(value,context(id))});
  const read=(row,id)=>{
    if(!row||!(Date.parse(row.expiresAt)>now()))throw expired();
    return vault.open(row.sealed,context(id));
  };
  return {
    async issue(workerId) {
      const token=randomBytes(32).toString('base64url'),id=hash(token);
      const expiresAt=new Date(now()+15*60000).toISOString();
      await repository.dayWorkTransaction({workerId:id},()=>({session:seal(id,{workerId},expiresAt),result:true}));
      return {id,token};
    },
    async confirm(raw) {
      if(!raw||raw.confirmed!==true||typeof raw.token!=='string'||!/^[\w-]{43}$/.test(raw.token)||
        !['pf','pj'].includes(raw.personType)||Object.keys(raw).some(k=>!['confirmed','token','document','personType'].includes(k)))
        throw failure('Confira o documento e confirme os dados.','DAY_WORK_DOCUMENT',422);
      documentOf(raw.document,raw.personType);
      const id=hash(raw.token),code=randomBytes(10).toString('hex');
      return repository.dayWorkTransaction({workerId:id},({session})=>{
        const proof=read(session,id);
        if(!proof.workerId||proof.codeHash)throw expired();
        return {session:seal(id,{...proof,codeHash:hash(code),type:raw.personType},session.expiresAt),result:{code}};
      });
    },
    async redeem(workerId,id,code) {
      if(!id||!/^[a-f0-9]{20}$/.test(code))throw expired();
      return repository.dayWorkTransaction({workerId:id},({session})=>{
        const proof=read(session,id);
        if(proof.workerId!==workerId||proof.codeHash!==hash(code))throw expired();
        const confirmedAt=new Date(now()).toISOString();
        return {session:seal(id,{used:true},confirmedAt),result:{type:proof.type,confirmedAt}};
      });
    },
  };
}
