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
 for(const [name,note,amount,expected] of [['Uber *Eats','',-900,'Essen & Trinken'],['Lidl','Gehalt',200000,'Gehalt'],['Mietwagen','',-5000,'Mobilität']]){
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
