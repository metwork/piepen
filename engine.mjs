export const iso=d=>d.toISOString().slice(0,10)
export const day=(date,n)=>iso(new Date(Date.parse(date)+86400000*n))
export function month(date,n,dom=Number(date.slice(-2))){
 const t=new Date(date)
 t.setUTCDate(1)
 t.setUTCMonth(t.getUTCMonth()+n)
 const last=new Date(t)
 last.setUTCMonth(last.getUTCMonth()+1,0)
 t.setUTCDate(Math.min(dom,last.getUTCDate()))
 return iso(t)
}
export const rules={
 Wohnen:/\bmiete\b|monatsmiete|kaltmiete|warmmiete|wohnungsmiete|mietzahlung|immobil|hausverwaltung|wohnungs/i,
 Lebensmittel:/\b(rewe|aldi|lidl|edeka|kaufland|netto|penny|norma|tegut|denns|globus|supermarkt)\b|bäcker/i,
 Mobilität:/bahn|tankstelle|\b(aral|shell|uber|bvg|mvv|esso|jet|flixbus|nextbike|parkhaus|carsharing)\b|mobilität|deutschlandticket|mietwagen/i,
 Freizeit:/spotify|netflix|disney|kino|fitness|fitx|mcfit|gym|audible|prime video/i,
 'Essen & Trinken':/café|cafe|restaurant|pizza|sushi|lieferando|burger|coffee|uber eats|mcdonald|wolt/i,
 Reisen:/hotel|airbnb|booking\.com|ferienwohnung/i,
 Shopping:/amazon|amzn|zalando|ikea|h&m|apple store|media\s?markt|otto\.de/i,
 Haushalt:/stadtwerke|strom|energie|rossmann|dm drogerie|vattenfall/i,
 Kommunikation:/vodafone|telekom|o2 |telefonica|1&1/i,
 Versicherungen:/versicherung|allianz|huk|axa /i,
 Gesundheit:/apotheke|arzt|praxis|klinik/i,
 Gehalt:/gehalt|lohn|salary/i,
 Umbuchung:/$^/,Einnahmen:/$^/,Sonstiges:/$^/
}
export const key=r=>r.name.trim().toLowerCase().replace(/\s+/g,' ')
export function category(r,s){
 if(r.transfer)return 'Umbuchung'
 const chosen=r.cat||s.tags[merchant(r)]||s.tags[key(r)]
 if(chosen)return chosen
 const text=r.name+' '+(r.note||'')
 if(r.amount>0&&rules.Gehalt.test(text))return 'Gehalt'
 if(/uber\s*\*?\s*eats/i.test(text))return 'Essen & Trinken'
 return Object.keys(rules).find(c=>c!=='Gehalt'&&rules[c].test(text))||(r.amount>0?'Einnahmen':'Sonstiges')
}
export const sum=rows=>rows.reduce((n,r)=>n+r.amount,0)
export const merchant=r=>key(r).replace(/\s+(?:filiale\s*)?#?\d{3,}.*$/i,'').trim()||key(r)
export const cycleKey=r=>(r.account&&r.account!=='main'?r.account+':':'')+merchant(r)+'|'+Math.sign(r.amount)
export function learn(s,r,cat){
 if(cat&&cat!=='Umbuchung')s.tags[merchant(r)]=cat
 else if(!cat)delete s.tags[merchant(r)]
}
export function prepare(s){
 s.accounts??=[{id:'main',name:'Girokonto',kind:'Girokonto',balance:s.balance}]
 s.balance=s.accounts.reduce((v,a)=>v+a.balance,0)
 Object.setPrototypeOf(s.tags,null)
 const pos=new Map()
 for(const r of s.rows){
  r.account??='main'
  r.transfer=r.cat==='Umbuchung'
  if(r.amount>0&&!r.noTransfer){
   if(!pos.has(r.amount))pos.set(r.amount,[])
   pos.get(r.amount).push(r)
  }
 }
 const pairs=[],seen=new Set()
 for(const r of s.rows){
  if(r.amount>=0||r.noTransfer)continue
  for(const p of pos.get(-r.amount)||[]){
   if(p.account===r.account)continue
   const gap=Math.abs(Date.parse(p.date)-Date.parse(r.date))/86400000
   if(gap>4)continue
   const linked=(r.peer&&r.peer===p.own)||(p.peer&&p.peer===r.own)
   const hint=/umbuchung|übertrag|eigenüberweisung|kreditkartenabrechnung|kartenabrechnung|visa abrechnung|internal transfer/i.test([r.name,r.note,p.name,p.note].join(' '))
   if(linked||hint||r.transfer||p.transfer||key(r)===key(p)&&gap===0)pairs.push({r,p,score:(linked?20:hint?10:5)-gap})
  }
 }
 for(const {r,p} of pairs.sort((a,b)=>b.score-a.score)){
  if(seen.has(p)||seen.has(r))continue
  p.transfer=r.transfer=true
  seen.add(p);seen.add(r)
 }
 return s
}
export function contracts(s,today){
 const groups=new Map()
 for(const r of s.rows){
 if(r.transfer||r.date>today)continue
  const k=cycleKey(r)
  if(!groups.has(k))groups.set(k,[])
  groups.get(k).push(r)
 }
 const list=[]
 for(const [id,rows] of groups){
  rows.sort((a,b)=>b.date.localeCompare(a.date))
  const [last,prev]=rows
  const manual=s.cycles[id]
  if(manual===0)continue
  let interval=manual
  if(!interval){
   if(!prev)continue
   interval=[1,3,12].find(n=>Math.abs(Date.parse(month(prev.date,n))-Date.parse(last.date))<=4*86400000)
   if(!interval)continue
   const older=rows[2]
   const stable=older&&Math.abs(Date.parse(month(older.date,interval))-Date.parse(prev.date))<=4*86400000&&Math.abs(older.amount-prev.amount)<=Math.abs(prev.amount)*.15
   if(!stable&&Math.abs(last.amount-prev.amount)>Math.abs(prev.amount)*.15)continue
   if(!stable&&last.amount<0&&['Lebensmittel','Shopping','Essen & Trinken','Mobilität'].includes(category(last,s))&&!/abo|subscription|deutschlandticket/i.test(last.name+' '+(last.note||'')))continue
  }
  const dates=rows.slice(0,2).map(r=>+r.date.slice(-2))
  const dom=Math.abs(dates[0]-dates[1])>20?dates[0]:Math.max(...dates)
  let next=month(last.date,interval,dom)
  if(!manual&&day(next,5)<today)continue
  while(next<=today)next=month(next,interval,dom)
  const increase=prev&&last.amount<prev.amount&&last.amount<0?prev.amount-last.amount:0
  list.push({...last,increase,id,rows,next,interval,dom,manual:!!manual})
 }
 return list.sort((a,b)=>a.next.localeCompare(b.next))
}
export function forecast(s,today,n){
 const active=contracts(s,today),fixed=new Set(active.flatMap(c=>c.rows))
 const start=day(today,-89)
 const recent=s.rows.filter(r=>!r.transfer&&r.date>=start&&r.date<=today)
 const first=recent.reduce((a,r)=>r.date<a?r.date:a,today)
 const days=Math.max(1,1+(Date.parse(today)-Date.parse(first))/86400000)
 const weeks=Array(Math.ceil(days/7)).fill(0)
 for(const r of recent)if(r.amount<0&&!fixed.has(r)){
  weeks[Math.floor((Date.parse(today)-Date.parse(r.date))/604800000)]-=r.amount
 }
 const sorted=weeks.slice(0,Math.floor(days/7)).sort((a,b)=>a-b)
 const median=sorted[Math.floor(sorted.length/2)]
 const cap=sorted.length>=4&&median>0?median*2:Infinity
 const daily=-Math.round(weeks.reduce((v,w)=>v+Math.min(w,cap),0)/days)
 let balance=s.balance
 const points=[]
 for(let i=1;i<=n;i++){
  const date=day(today,i),due=active.filter(c=>c.next===date),events=due.map(c=>({...c}))
  balance+=daily+sum(events)
  points.push({date,balance,events})
  for(const c of due)c.next=month(date,c.interval,c.dom)
 }
 return {points,daily,days}
}
export function available(s,today){
 const {points,daily,days}=forecast(s,today,370)
 const payday=points.find(p=>p.events.some(c=>c.amount>0&&category(c,s)==='Gehalt'))
 if(!payday)return null
 const before=points.slice(0,points.indexOf(payday))
 const fixed=-sum(before.flatMap(p=>p.events).filter(r=>r.amount<0))
 const variable=-daily*before.length
 return {date:payday.date,days,fixed,variable,free:s.balance-fixed-variable}
}
export function review(s,today){
 const cutoff=day(today,-30)
 const recent=s.rows.filter(r=>r.date>cutoff&&r.date<=today)
 const spending=recent.filter(r=>!r.transfer&&r.amount<0)
 const open=spending.filter(r=>category(r,s)==='Sonstiges')
 const result={count:spending.length,open,comparison:null}
 const history=s.rows.filter(r=>r.date<=cutoff).map(r=>({...r}))
 if(!history.some(r=>r.date<=day(cutoff,-29)))return result
 const past=prepare({...s,rows:history})
 past.balance=s.balance-sum(recent)
 const {points,days}=forecast(past,cutoff,30)
 if(days<30)return result
 const due=points.slice(0,-4).flatMap(p=>p.events.map(c=>({...c,date:p.date})))
 const matched=new Set()
 for(const event of due){
  const hit=recent.find(r=>!matched.has(r)&&!r.transfer&&cycleKey(r)===event.id&&Math.abs(Date.parse(event.date)-Date.parse(r.date))<=4*86400000)
  if(hit)matched.add(hit)
 }
 result.comparison={estimate:points.at(-1).balance,due:due.length,hits:matched.size,days}
 return result
}
export function applyBank(s,accounts){
 for(const a of accounts){
  const old=s.accounts.find(x=>x.id===a.id)
  if(old?.updated===a.updated&&old)continue
  const prior=new Map(s.rows.filter(r=>r.account===a.id).map(r=>[r.bankId,r]))
  const {rows,...meta}=a
  if(old)Object.assign(old,meta,{name:old.name,kind:old.kind})
  else s.accounts.push(meta)
  s.rows=s.rows.filter(r=>r.account!==a.id)
  for(const r of rows){
   const prev=prior.get(r.bankId)
   s.rows.push({...r,account:a.id,cat:prev?.cat,noTransfer:prev?.noTransfer})
  }
 }
 return prepare(s)
}
export function cents(v){
 let a=String(v).replace(/[\s€]/g,'').replace(/EUR/gi,'')
 if(a.includes(','))a=a.replace(/\./g,'').replace(',','.')
 if(!/^[+-]?\d+(\.\d{1,2})?$/.test(a)||Math.abs(+a)>1e10)throw Error('Ungültiger Betrag')
 return Math.round(+a*100)
}
export function parseCSV(raw,today){
 const lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim())
 const start=lines.findIndex(l=>/datum|buchungstag|date/i.test(l)&&/betrag|amount|umsatz/i.test(l))
 if(start<0)throw Error('Spalten für Datum und Betrag fehlen.')
 const sep=lines[start].includes(';')?';':lines[start].includes('\t')?'\t':','
 function split(l){
  const cells=['']
  let q=false
  for(let i=0;i<l.length;i++){
   if(l[i]==='"'){
    if(q&&l[i+1]==='"'){cells[cells.length-1]+='"';i++}
    else q=!q
   }else if(!q&&l[i]===sep)cells.push('')
   else cells[cells.length-1]+=l[i]
  }
  if(q)throw Error('Mehrzeilige Felder werden nicht unterstützt.')
  return cells.map(v=>v.trim())
 }
 const h=split(lines[start]),idx=re=>h.findIndex(x=>re.test(x))
 const d=idx(/buchungsdatum|buchungstag|^datum$|^date$/i),a=idx(/^(betrag|amount|umsatz)/i),p=idx(/empfänger|auftraggeber|zahlungspflicht|partner|begünstig|^name$|payee|beteiligter/i),z=idx(/zweck|description|buchungstext|notiz/i)
 if(d<0||a<0||Math.max(p,z)<0)throw Error('Erwartet werden Datum, Name und Betrag.')
 const rows=lines.slice(start+1).map((l,i)=>{
  try{
   const f=split(l),note=f[z]||'',name=f[p]||note
   const date=f[d].replace(/^(\d\d)\.(\d\d)\.(\d{2}|\d{4})$/,(_,t,m,y)=>(y.length===2?'20':'')+y+'-'+m+'-'+t)
   if(!name||!/^\d{4}-\d\d-\d\d$/.test(date)||iso(new Date(date))!==date||date>today)throw Error()
   return {date,name,note,amount:cents(f[a])}
  }catch{throw Error('Bitte prüfe CSV-Zeile '+(start+i+2)+' (Datum, Name, Betrag).')}
 })
 if(!rows.length)throw Error('Keine Buchungen gefunden.')
 return rows
}
export function merge(old,rows){
 const counts=new Map(),id=r=>JSON.stringify([r.account||"main",r.date,key(r),r.amount,r.note||''])
 for(const r of old)counts.set(id(r),(counts.get(id(r))||0)+1)
 return old.concat(rows.filter(r=>{
  if(!counts.get(id(r)))return true
  counts.set(id(r),counts.get(id(r))-1)
  return false
 }))
}
