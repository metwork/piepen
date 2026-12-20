import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server'
import {randomBytes,timingSafeEqual} from 'node:crypto'
import {generateVAPIDKeys,sendNotification} from 'web-push'
const random=()=>randomBytes(32).toString('base64url')
export function access(db,origin,code){
 const rpID=new URL(origin).hostname
 const challenges=new Map(),sessions=new Map()
 const cookie=origin.startsWith('https:')?'__Host-fm_session':'fm_session'
 const attrs='; Path=/; HttpOnly; SameSite=Lax'+(origin.startsWith('https:')?'; Secure':'')
 function session(req){
  const id=req.headers.cookie?.split('; ').find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)
  if(sessions.get(id)>Date.now())return id
 }
 function login(res){
  const id=random()
  sessions.set(id,Date.now()+12*3600000)
  res.setHeader('Set-Cookie',cookie+'='+id+attrs+'; Max-Age=43200')
  return {ok:true}
 }
 const clean=setInterval(()=>{
  for(const [id,t] of sessions)if(t<Date.now())sessions.delete(id)
  for(const [id,c] of challenges)if(c.until<Date.now())challenges.delete(id)
 },60000)
 clean.unref()
 const keys=()=>db.read('passkeys',[])
 async function route(action,args,req,res){
  const sid=session(req)
  if(action==='session')return {managed:true,authenticated:!!sid,passkeys:keys().length}
  if(action==='login'){
   const given=Buffer.from(String(args.code))
   if(given.length!==Buffer.byteLength(code)||!timingSafeEqual(given,Buffer.from(code)))throw Error()
   return login(res)
  }
  if(action==='logout'){
   sessions.delete(sid)
   res.setHeader('Set-Cookie',cookie+'='+attrs+'; Max-Age=0')
   return {ok:true}
  }
  if(action==='passkeys'||action==='remove-passkey'||action==='logout-all'){
   if(!sid)throw Error()
   if(action==='passkeys')return {passkeys:keys().map(({id,name,created,lastUsed})=>({id,name,created,lastUsed}))}
   if(action==='remove-passkey'){
    if(!keys().some(k=>k.id===args.id))throw Error()
    db.put('passkeys',keys().filter(k=>k.id!==args.id))
    // The removed device may still be signed in.
    for(const id of sessions.keys())if(id!==sid)sessions.delete(id)
    return {ok:true}
   }
   sessions.clear()
   res.setHeader('Set-Cookie',cookie+'='+attrs+'; Max-Age=0')
   return {ok:true}
  }
  const register=action.startsWith('register')
  if(register&&!sid)throw Error()
  if(action.endsWith('-options')){
   const credentials=keys().map(({id,transports})=>({id,transports}))
   if(challenges.size>=500||!register&&!credentials.length)throw Error()
   const options=register?await generateRegistrationOptions({
    rpID,rpName:'Piepen',userName:'Piepen',userID:Buffer.from('owner'),
    excludeCredentials:credentials,authenticatorSelection:{residentKey:'required',userVerification:'required'}
   }):await generateAuthenticationOptions({rpID,userVerification:'required',allowCredentials:credentials})
   const id=random()
   challenges.set(id,{challenge:options.challenge,until:Date.now()+120000,register,sid})
   return {id,options}
  }
  const c=challenges.get(args.id)
  challenges.delete(args.id)
  if(!c||c.register!==register||c.until<Date.now()||register&&c.sid!==sid)throw Error()
  const check={expectedOrigin:origin,expectedRPID:rpID,expectedChallenge:c.challenge,requireUserVerification:true,response:args.response}
  if(register){
   const result=await verifyRegistrationResponse(check)
   // The session may have been revoked while the response was being verified.
   if(!result.verified||!session(req))throw Error()
   const key=result.registrationInfo.credential
   if(keys().some(x=>x.id===key.id))throw Error()
   const name=String(args.name||'').trim().slice(0,60)
   db.put('passkeys',[...keys(),{...key,name,created:new Date().toISOString(),publicKey:Buffer.from(key.publicKey).toString('base64url')}])
   return {ok:true}
  }
  const saved=keys().find(k=>k.id===args.response.id)
  if(!saved)throw Error()
  const result=await verifyAuthenticationResponse({...check,credential:{...saved,publicKey:Buffer.from(saved.publicKey,'base64url')}})
  // The passkey may have been removed while the response was being verified.
  if(!result.verified||!keys().some(k=>k.id===saved.id))throw Error()
  db.put('passkeys',keys().map(k=>k.id===saved.id?{...k,lastUsed:new Date().toISOString(),counter:Math.max(k.counter,result.authenticationInfo.newCounter)}:k))
  return login(res)
 }
 return {session,route}
}
export function pushService(db,subject,send=sendNotification){
 let pair=db.read('vapid')
 if(!pair){pair=generateVAPIDKeys();db.put('vapid',pair)}
 const subscriptions=()=>db.read('subscriptions',[])
 function subscribe(sub){
  const url=new URL(sub.endpoint)
  const domains=['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com','notify.windows.com']
  if(url.protocol!=='https:'||url.port||url.username||url.password||!domains.some(d=>url.hostname===d||url.hostname.endsWith('.'+d))||!sub.keys?.auth||!sub.keys?.p256dh)throw Error()
  db.put('subscriptions',[...subscriptions().filter(s=>s.endpoint!==sub.endpoint),sub])
 }
 function remove(endpoint){db.put('subscriptions',subscriptions().filter(s=>s.endpoint!==endpoint))}
 async function notify(alerts,endpoint){
  const devices=subscriptions().filter(s=>!endpoint||s.endpoint===endpoint)
  if(endpoint&&!devices.length)throw Error()
  await Promise.all(devices.map(async sub=>{
   try{
    await send(sub,JSON.stringify({alerts}),{vapidDetails:{subject,...pair},TTL:86400,timeout:15000})
   }catch(e){
    if([404,410].includes(e.statusCode)){remove(sub.endpoint);if(!endpoint)return}
    if(endpoint)throw e
    console.warn('Push-Zustellung fehlgeschlagen.')
   }
  }))
 }
 return {subscribe,remove,notify,publicKey:pair.publicKey}
}
