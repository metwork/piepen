import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCSV,merge,contracts,forecast,category,month,cents} from './engine.mjs'
const today='2026-03-01'
const csv='Datum;Name;Betrag;Verwendungszweck\n31.01.2026;Spotify;-12,99;"A;B"\n28.02.2026;Spotify;-12,99;B\n01.03.2026;REWE;-30,00;C'
const rows=parseCSV(csv,today)
const s={rows,tags:{},cycles:{},balance:100000}
test('CSV und Centbeträge',()=>{
 assert.equal(rows[0].note,'A;B')
 assert.equal(cents('1.234,56 €'),123456)
 assert.throws(()=>parseCSV(csv.replace('31.01','31.02'),today))
 assert.equal(merge(rows,rows).length,3)
 assert.equal(merge(rows,[...rows,rows[0]]).length,4)
})
test('Kategorien und eigene Regeln',()=>{
 assert.equal(category(rows[2],s),'Lebensmittel')
 assert.equal(category(rows[2],{tags:{rewe:'Haushalt'}}),'Haushalt')
})
test('Monatsende und Schaltjahr',()=>{
 assert.equal(month('2024-01-31',1),'2024-02-29')
 assert.equal(contracts(s,today)[0].next,'2026-03-31')
})
test('Prognose zählt Verträge nur einmal',()=>{
 const f=forecast(s,today,30)
 assert.equal(f.daily,-100)
 assert.equal(f.points.at(-1).balance,95701)
 assert.equal(contracts({...s,cycles:{'spotify|-1':0}},today).length,0)
})
test('Quartals- und Jahreszahlungen',()=>{
 for(const interval of [3,12]){
 const pair=[rows[1],{...rows[1],date:month(rows[1].date,-interval)}]
 assert.equal(contracts({...s,rows:pair},today)[0].interval,interval)
 }
})
import {review} from './engine.mjs'
test('Kartenumsatz, Gehalt und Lieferdienst unterscheiden',()=>{
 for(const [name,note,amount,expected] of [['Uber *Eats','',-900,'Lieferdienste'],['Lidl','Gehalt',200000,'Gehalt'],['Mietwagen','',-5000,'Mobilität']]){
  assert.equal(category({name,note,amount},s),expected)
 }
})
test('Zwei Supermarkteinkäufe sind kein Vertrag',()=>{
 const rows=['2026-01-03','2026-02-03'].map(date=>({date,name:'REWE',amount:-6000}))
 assert.equal(contracts({...s,rows},today).length,0)
 assert.equal(contracts({...s,rows,cycles:{'rewe|-1':1}},today).length,1)
})
test('Rückblick trennt historische Prognose und tatsächliche Zahlungen',()=>{
 const rows=['2026-01-12','2026-02-12','2026-03-14'].map(date=>({date,name:'Spotify',amount:-1200,account:'main'}))
 const data={...s,rows,accounts:[{id:'main',balance:s.balance}]}
 const base=review(data,'2026-03-31')
 assert.equal(base.comparison.hits,1)
 assert.equal(base.comparison.estimate,s.balance)
 const extra={date:'2026-03-28',name:'Beispiel',amount:-900,account:'main'}
 const result=review({...data,rows:[...rows,extra],balance:s.balance-900},'2026-03-31')
 assert.equal(result.comparison.estimate,base.comparison.estimate)
 assert.deepEqual(result.open,[extra])
 assert.equal(review({...data,rows:[extra]},'2026-03-31').comparison,null)
})

import {prepare,changeLabel,learn,parentOf,projected,coverage,irregular} from './engine.mjs'
test('Händlerregeln gelten rückwirkend und behalten manuelle Ausnahmen',()=>{
 const state=prepare({...s,tags:{},rows:[{name:'Hetzner',amount:-100},{name:'Hetzner',amount:-200,cat:'Haushalt'}]})
 const [r,other]=state.rows
 assert.equal(category(r,state),'Hosting & Server')
 changeLabel(state,'','Hobby',{parent:''})
 changeLabel(state,'','Server',{parent:'Hobby'})
 learn(state,r,'Server')
 changeLabel(state,'Server','Cloud',{parent:'Hobby'})
 assert.equal(parentOf(state,category(r,state)),'Hobby')
 assert.equal(category(r,state),'Cloud')
 assert.equal(category(other,state),'Haushalt')
})
test('Variable Serie und Cent-Erhöhung bleiben vom Planbetrag unabhängig',()=>{
 const state=prepare({...s,rows:[-300,-800,-801].map((amount,i)=>({name:'Testdienst',date:month('2025-12-10',i),amount}))})
 const [c]=contracts(state,today)
 assert.ok(c.variable)
 state.plans[c.id]={amount:1200,dom:15}
 const [plan]=contracts(state,today)
 assert.equal(plan.increase,1)
 assert.equal(plan.rows[0].amount,-801)
 assert.equal(plan.next,'2026-03-15')
 assert.equal(forecast(state,today,15).points.at(-1).balance,98800)
 state.rows[2].date='2026-02-20'
 assert.equal(contracts(state,today).length,0)
 assert.equal(irregular(state,today,[]).length,1)
})
test('Kontodeckung und mögliche Umbuchungen sind getrennt auswertbar',()=>{
 const accounts=[{id:'a',balance:10,kind:'Tagesgeld'},{id:'b',balance:500,kind:'Kreditkarte'}]
 const state=prepare({...s,accounts,rows:[{account:'a',amount:-20,date:today,name:'X'},{account:'b',amount:20,date:today,name:'Y'}]})
 assert.deepEqual(accounts.map(a=>a.kind),['Sparkonto','Girokonto'])
 assert.equal(state.possible.length,1)
 assert.equal(JSON.parse(JSON.stringify(state)).possible,undefined)
 const a=projected(state,'a')
 assert.equal(coverage(a.balance,forecast(a,today,1).points).first.balance,-10)
 assert.equal(coverage(state.balance,forecast(state,today,1).points).first,undefined)
 for(const r of state.rows)r.cat='Umbuchung'
 prepare(state)
 assert.equal(state.possible.length,0)
 assert.equal(forecast(state,today,1).points[0].balance,state.balance)
})
