import {sign,createHash,randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {readFile,writeFile,rename} from 'node:fs/promises'
import {day,iso,cents} from './engine.mjs'

const digest=v=>createHash('sha256').update(v).digest('hex')
const pack=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
const iban=v=>v?digest(v.replaceAll(' ','').toUpperCase()):undefined
export function client(appId,key,transport=fetch){
 return async(path,body,method=body?'POST':'GET')=>{
  const iat=Math.floor(Date.now()/1000)
  const data=pack({typ:'JWT',alg:'RS256',kid:appId})+'.'+pack({iss:'enablebanking.com',aud:'api.enablebanking.com',iat,exp:iat+300})
  const jwt=data+'.'+sign('RSA-SHA256',Buffer.from(data),key).toString('base64url')
  const res=await transport('https://api.enablebanking.com'+path,{
   method,redirect:'error',signal:AbortSignal.timeout(30000),
   headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},
   body:body?JSON.stringify(body):undefined
  })
  if(!res.ok)throw Error('Enable Banking HTTP '+res.status)
  return res.status===204?{}:res.json()
 }
}
export async function vault(file,secret){
 const key=Buffer.from(secret,'hex')
 if(key.length!==32)throw Error('FM_KEY muss 64 Hexzeichen enthalten.')
 let data={links:[],accounts:[]}
 try{
  const raw=await readFile(file)
  const dec=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12))
  dec.setAuthTag(raw.subarray(12,28))
  data=JSON.parse(Buffer.concat([dec.update(raw.subarray(28)),dec.final()]))
 }catch(e){if(e.code!=='ENOENT')throw e}
 return {data,async save(){
  const iv=randomBytes(12),enc=createCipheriv('aes-256-gcm',key,iv)
  const bytes=Buffer.concat([enc.update(JSON.stringify(data)),enc.final()])
  await writeFile(file+'.tmp',Buffer.concat([iv,enc.getAuthTag(),bytes]),{mode:0o600})
  await rename(file+'.tmp',file)
 }}
}
function euro(v){
 if(v?.currency!=='EUR')throw Error('Keine EUR-Daten')
 return cents(v.amount)
}
export async function download(api,a,old,today){
 const url='/accounts/'+encodeURIComponent(a.uid)
 const {balances}=await api(url+'/balances')
 const bal=['ITBD','CLBD','XPCD','ITAV','CLAV'].map(k=>balances.find(b=>b.balance_type===k)).find(Boolean)
 if(!bal)throw Error('Kein gebuchter Saldo')
 const balance=euro(bal.balance_amount)
 const from=old?day(old.updated.slice(0,10),-14):day(today,-365)
 const rows=new Map((old?.rows||[]).map(r=>[r.bankId,r]))
 const occurrences=new Map(),seen=new Set()
 let cursor
 do{
  const q=new URLSearchParams({date_from:from,date_to:today,transaction_status:'BOOK'})
  if(cursor)q.set('continuation_key',cursor)
  const page=await api(url+'/transactions?'+q)
  for(const t of page.transactions){
   if(t.status&&t.status!=='BOOK')continue
   const date=t.booking_date||t.value_date
   if(!date||!['CRDT','DBIT'].includes(t.credit_debit_indicator))throw Error('Unvollständige Buchung')
   const debit=t.credit_debit_indicator==='DBIT'
   const amount=Math.abs(euro(t.transaction_amount))*(debit?-1:1)
   const note=[t.remittance_information||''].flat().join(' ').trim()
   const name=(debit?t.creditor:t.debtor)?.name?.trim()||note||'Bankbuchung'
   const peer=iban((debit?t.creditor_account:t.debtor_account)?.iban)
   const ref=t.entry_reference||t.transaction_id
   const fp=digest(JSON.stringify([date,amount,name,note]))
   const idx=occurrences.get(fp)||0
   occurrences.set(fp,idx+1)
   const bankId=ref?digest(String(ref)):fp+'-'+idx
   rows.set(bankId,{bankId,date,amount,name,note,peer,own:a.own})
  }
  cursor=page.continuation_key
  if(cursor&&seen.has(cursor))throw Error('Wiederholte Seite')
  seen.add(cursor)
 }while(cursor)
 return {id:a.id,name:a.name,kind:a.kind,bank:true,balance,balanceType:bal.balance_type,rows:[...rows.values()],updated:new Date().toISOString()}
}
export function banking(api,store,redirect){
 const {data}=store
 let busy=false,banks=[]
 const pending=new Map()
 async function exclusive(fn){
  if(busy)throw Error('Beschäftigt')
  busy=true
  try{return await fn()}finally{busy=false}
 }
 async function refresh(force){
  for(const link of data.links){
   if(!force&&Date.now()-link.attempt<8*3600000)continue
   link.attempt=Date.now()
   link.error=''
   if(Date.parse(link.until)<=Date.now())link.error='Zustimmung abgelaufen. Bitte erneut verbinden.'
   else for(const a of link.accounts){
    const i=data.accounts.findIndex(x=>x.id===a.id)
    try{
     const fresh=await download(api,a,data.accounts[i],iso(new Date()))
     if(i<0)data.accounts.push(fresh)
     else data.accounts[i]=fresh
    }catch(e){
     link.error=(/^(Enable Banking HTTP \d+|Kein gebuchter Saldo|Keine EUR-Daten)$/.test(e.message)?e.message:'Abruf fehlgeschlagen')+' · '+a.name
    }
   }
   await store.save()
  }
 }
 return {
  sync:(force=false)=>exclusive(()=>refresh(force)),
  snapshot:()=>({accounts:data.accounts,links:data.links.map(({id,name,until,error,skipped})=>({id,name,until,error,skipped})),busy}),
  async list(country){
   if(!/^[A-Z]{2}$/.test(country))throw Error()
   banks=(await api('/aspsps?country='+country+'&service=AIS&psu_type=personal')).aspsps
   return banks.map(b=>b.name).sort()
  },
  async start(name,country){
   const b=banks.find(x=>x.name===name&&x.country===country)
   if(!b)throw Error()
   const state=randomUUID(),nonce=randomUUID()
   const until=new Date(Date.now()+1000*(b.maximum_consent_validity||86400)*.98).toISOString()
   const res=await api('/auth',{aspsp:{name,country},state,redirect_url:redirect,access:{valid_until:until},psu_type:'personal',language:'de'})
   if(new URL(res.url).protocol!=='https:')throw Error()
   for(const [key,p] of pending)if(p.exp<Date.now())pending.delete(key)
   pending.set(state,{nonce,name,country,until,exp:Date.now()+900000})
   return {url:res.url,nonce}
  },
  finish:(state,nonce,code)=>exclusive(async()=>{
   const p=pending.get(state)
   if(!p||p.exp<Date.now()||nonce!==p.nonce||!code)throw Error()
   pending.delete(state)
   const res=await api('/sessions',{code})
   const accounts=res.accounts.filter(a=>a.uid&&(!a.currency||a.currency==='EUR')).map(a=>{
    const own=iban(a.account_id?.iban)
    const id=digest([p.country,p.name,a.identification_hash||own||a.uid,a.currency].join('|'))
    const kind=/CARD|credit card|kreditkarte|visa|mastercard/i.test([a.cash_account_type,a.product,a.name].join(' '))?'Kreditkarte':a.cash_account_type==='SVGS'?'Tagesgeld':'Girokonto'
    return {id,uid:a.uid,own,name:(a.name||a.product||p.name)+' · '+(a.account_id?.iban?.slice(-4)||id.slice(0,4)),kind}
   })
   for(const link of data.links)link.accounts=link.accounts.filter(a=>!accounts.some(x=>x.id===a.id))
   data.links=data.links.filter(l=>l.accounts.length)
   data.links.push({id:randomUUID(),session:res.session_id,name:p.name,accounts,until:res.access?.valid_until||p.until,skipped:res.accounts.length-accounts.length})
   await store.save()
  }),
  disconnect:id=>exclusive(async()=>{
   const link=data.links.find(l=>l.id===id)
   if(!link)throw Error()
   try{await api('/sessions/'+encodeURIComponent(link.session),null,'DELETE')}
   catch(e){if(!['Enable Banking HTTP 404','Enable Banking HTTP 410'].includes(e.message))throw e}
   data.links=data.links.filter(l=>l!==link)
   data.accounts=data.accounts.filter(a=>!link.accounts.some(x=>x.id===a.id))
   await store.save()
  })
 }
}
