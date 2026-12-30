/* Supabase Realtime Phoenix channel, with visibility-aware fallback polling.
 * Tokens are held only in memory and never placed in the WebSocket URL. */
window.GoControlSync=function({url,key,getSession,onChange,interval=30000}){
 let socket,heartbeat,timer,retry,ref=0,connected=false,identity='',stopped=false,debounce;
 const notify=()=>{clearTimeout(debounce);debounce=setTimeout(()=>Promise.resolve(onChange()).catch(()=>{}),250);};
 const close=()=>{clearInterval(heartbeat);clearTimeout(retry);const old=socket;socket=null;connected=false;if(old){old.onclose=null;old.close();}};
 function start(){
  if(stopped)return;const session=getSession(), token=session?.access_token;
  if(!token){close();identity='';return;}
  if(identity===token&&socket&&(socket.readyState===0||socket.readyState===1))return;
  close();identity=token;
  const endpoint=url.replace(/^http/,'ws')+'/realtime/v1/websocket?apikey='+encodeURIComponent(key)+'&vsn=1.0.0';
  const ws=new WebSocket(endpoint);socket=ws;const topic='realtime:gofree-control-'+crypto.randomUUID();
  const send=(topic,event,payload)=>{if(ws.readyState===1)ws.send(JSON.stringify({topic,event,payload,ref:String(++ref)}));};
  ws.onopen=()=>{send(topic,'phx_join',{config:{broadcast:{self:false},presence:{key:''},postgres_changes:[{event:'*',schema:'public',table:'go_control_events'}]},access_token:token});heartbeat=setInterval(()=>send('phoenix','heartbeat',{}),25000);};
  ws.onmessage=e=>{try{const msg=JSON.parse(e.data);if(msg.event==='phx_reply'&&msg.topic===topic){connected=msg.payload?.status==='ok';if(connected)notify();}if(msg.event==='postgres_changes')notify();}catch{}};
  ws.onclose=()=>{if(socket!==ws)return;close();retry=setTimeout(start,5000);};
  ws.onerror=()=>ws.close();
 }
 function tick(){if(stopped||document.hidden)return;start();notify();}
 document.addEventListener('visibilitychange',tick);
 timer=setInterval(tick,interval);start();
 return {start,stop(){stopped=true;close();clearInterval(timer);clearTimeout(debounce);document.removeEventListener('visibilitychange',tick);},connected:()=>connected};
};
