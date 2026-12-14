import {openRouterCatalog,openRouterRun} from './openrouter.ts';
import {enqueueVideo,cachedVideo,backgroundTick} from './background.ts';
import {issueVideo,readVideo,pollVideo} from './video.ts';
import {gatewayCatalog,gatewayRun} from './gateway.ts';
// Deploy only with a dedicated free-only OpenRouter credential. No paid fallback.
const headers={'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
Deno.serve(async req=>{if(req.method==='OPTIONS')return new Response(null,{headers});if(req.method==='GET'){try{return reply({data:await gatewayCatalog()});}catch{return reply({message:'Gateway unavailable'},503);}}if(req.method!=='POST')return reply({message:'Method not allowed'},405);
try{
const base=Deno.env.get('SUPABASE_URL')!, anon=Deno.env.get('SUPABASE_ANON_KEY')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, key=Deno.env.get('OPENROUTER_FREE_KEY');
const notificationInput=await req.clone().json().catch(()=>null);if(notificationInput?.action==='video-notification'){try{const token=notificationInput.token;if(typeof token!=='string'||token.length>1500)return reply({message:'Invalid token'},410);const owner=JSON.parse(atob(token.split('.')[0]))[0];const id=await readVideo(token,owner,service);const role=await fetch(base+'/rest/v1/user_roles?user_id=eq.'+encodeURIComponent(owner)+'&select=role,suspended',{headers:{apikey:service,Authorization:'Bearer '+service}});if(!role.ok)return reply({message:'Unavailable'},503);if(!(await role.json()).some((x:any)=>!x.suspended&&['owner','user'].includes(x.role)))return reply({message:'Revoked'},410);const r=await cachedVideo(owner,id);if(!r)return reply({message:'Unavailable'},503);return reply({pending:r.pending,failed:!!r.failed,status:r.status,progress:r.progress??null});}catch{return reply({message:'Invalid or expired token'},410);}}const auth=req.headers.get('authorization')||'';if(req.headers.get('x-go-video-cron')){const secret=Deno.env.get('GO_VIDEO_CRON_SECRET');if(!secret||secret.length<32||req.headers.get('x-go-video-cron')!==secret)return reply({message:'Unauthorized'},401);return reply(await backgroundTick());}const userResponse=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,Authorization:auth}});if(!userResponse.ok)return reply({message:'Unauthorized'},401);const user=await userResponse.json();
const raw=await req.text();if(raw.length>6000000)return reply({message:'Payload too large'},413);const input=JSON.parse(raw);if(input.action==='video-status'){const id=await readVideo(input.token,user.id,service);const role=await fetch(base+'/rest/v1/user_roles?user_id=eq.'+encodeURIComponent(user.id)+'&select=role,suspended',{headers:{apikey:service,Authorization:'Bearer '+service}});if(!role.ok||!(await role.json()).some((x:any)=>!x.suspended&&['owner','user'].includes(x.role)))return reply({message:'Account approval denied'},403);const cached=await cachedVideo(user.id,id);if(cached)return reply(cached);await enqueueVideo(user.id,id);return reply(await pollVideo(id));}const {model,prompt,parts=[],provider="OpenRouter"}=input;if(typeof model!=='string'||typeof prompt!=='string'||!prompt.trim()||prompt.length>100000||!Array.isArray(parts)||parts.length>10)return reply({message:'Invalid request'},400);
const authorization={apikey:anon,Authorization:auth,'Content-Type':'application/json'};
const enrollment=await fetch(base+'/rest/v1/rpc/go_admission_enabled',{method:'POST',headers:authorization,body:'{}'});
if(enrollment.ok&&await enrollment.json()===true){
  const device=await fetch(base+'/rest/v1/rpc/go_device_authorized',{method:'POST',headers:authorization,body:JSON.stringify({p_device:input.device})});
  if(!device.ok||await device.json()!==true)return reply({message:'Approved device required'},403);
}
const verified=await fetch(base+'/rest/v1/rpc/go_verified_models',{method:'POST',headers:authorization,body:'{}'});
if(!verified.ok||!(await verified.json()).some((m:any)=>m.provider===provider&&m.model_id===model))return reply({message:'Verified free model required'},403);
const registry=await fetch(base+'/rest/v1/rpc/go_control_catalog',{method:'POST',headers:authorization,body:'{}'});
if(!registry.ok)return reply({message:'Model registry unavailable'},503);
if(!(await registry.json()).some((m:any)=>String(m.provider).toLowerCase()===String(provider).toLowerCase()&&m.model_id===model&&m.enabled===true&&m.free_verified===true))
  return reply({message:'Model disabled by the owner'},403);

if(provider==='FreeLLMAPI'){
if(parts.length)return reply({message:'Gateway attachments unsupported'},400);
if(!(await gatewayCatalog()).some((m:any)=>m.id===model))return reply({message:'Model not approved'},403);
const reserve=await fetch(base+'/rest/v1/rpc/office_reserve',{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify({p_user:user.id})});if(!reserve.ok)return reply({message:'Quota or account approval denied'},403);
const result=await gatewayRun(model,prompt,parts);if(result.pending&&result.jobId){const token=await issueVideo(user.id,result.jobId,service);try{await enqueueVideo(user.id,result.jobId);}catch{return reply({...result,token,backgroundQueued:false});}return reply({...result,token,backgroundQueued:true});}return reply(result);}
if(provider!=='OpenRouter'||!key||!model.endsWith(':free'))return reply({message:'Free gateway not configured or model invalid'},403);
const m=(await openRouterCatalog()).find(x=>x.id===model);if(!m)return reply({message:'Free pricing not verified'},403);
for(const p of parts){if(p.type==='text'&&typeof p.text==='string')continue;if(p.type==='image_url'&&m.architecture?.input_modalities?.includes('image')&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.image_url?.url||''))continue;return reply({message:'Unsupported attachment'},400);}
const reserve=await fetch(base+'/rest/v1/rpc/office_reserve',{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify({p_user:user.id})});if(!reserve.ok)return reply({message:'Quota or account approval denied'},403);
return reply(await openRouterRun(m,prompt,parts));
}catch{return reply({message:'Execution failed'},502);}});
