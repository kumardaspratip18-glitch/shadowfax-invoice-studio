import { getUser } from '@netlify/identity';
import { getStore } from '@netlify/blobs';
const MAX=4*1024*1024;
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const headers={'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>Response.json(data,{status,headers});
const shape=s=>isObject(s)&&s.version===1&&isObject(s.draft)&&Array.isArray(s.profiles)&&s.profiles.length<=1000&&isObject(s.records)&&isObject(s.counters)&&isObject(s.logos);
const lastSerial=s=>Object.entries(s?.counters??{}).reduce((max,[key,val])=>(key==='global'||/^\d{2}\/\d{2}$/.test(key))&&Number.isSafeInteger(val)&&val>0?Math.max(max,val):max,0);
async function body(req){
 const reader=req.body?.getReader();
 if(!reader)return null;
 let bytes=0;const parts=[];const decoder=new TextDecoder();
 try{
  for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX){await reader.cancel();return undefined;}parts.push(decoder.decode(value,{stream:true}));}
  parts.push(decoder.decode());return JSON.parse(parts.join(''));
 }catch{return null;}finally{reader.releaseLock();}
}
function workspaceHandler({getUser,store}){
 return async req=>{
  if(!['GET','PUT'].includes(req.method))return json({error:'Method not allowed.'},405);
  try{
   const user=await getUser(req);
   if(!user?.id||!user.email)return json({error:'Sign in to open your workspace.'},401);
   const db=store(req);
   // Client-supplied IDs never choose the account or the storage key.
   const key='member/'+user.id;
   if(req.method==='GET'){
    const row=await db.getWithMetadata(key,{type:'json'});
    return json({owner:user.id,email:user.email,state:row?.data??null,revision:row?.etag??null});
   }
   if(req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('x-workspace-owner')!==user.id)
    return json({error:'Your session changed. Sign in again.'},403);
   if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'Expected a JSON workspace.'},415);
   if(Number(req.headers.get('content-length'))>MAX)return json({error:'Workspace is too large to sync. Export a backup.'},413);
   const incoming=await body(req);
   if(incoming===undefined)return json({error:'Workspace is too large to sync. Export a backup.'},413);
   if(!isObject(incoming)||!shape(incoming.state)||!(incoming.revision===null||(typeof incoming.revision==='string'&&incoming.revision.length<=200)))
    return json({error:'Invalid workspace.'},400);
   const previous=await db.getWithMetadata(key,{type:'json'});
   if((previous?.etag??null)!==incoming.revision)return json({error:'This workspace changed in another tab or device.'},409);
   if(lastSerial(incoming.state)<lastSerial(previous?.data))return json({error:'The invoice counter cannot go backwards.'},409);
   const result=await db.setJSON(key,incoming.state,previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
   return result.modified?json({revision:result.etag}):json({error:'This workspace changed in another tab or device.'},409);
  }catch{return json({error:'The workspace service is temporarily unavailable.'},503);}
 };
}


export const config = { path: '/api/workspace' };
export default workspaceHandler({
  getUser: () => getUser(),
  store: req => getStore({ name: new URL(req.url).hostname === 'invoice-studio-file.netlify.app' ? 'invoice-studio-workspaces-v1' : 'invoice-studio-preview-v1', consistency: 'strong' }),
});
