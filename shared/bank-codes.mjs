// Tells the bank of an account by its number. Every German one contains the code of the bank, and the
// Bundesbank publishes all codes. Earlier entries win. The fourth digit stands for a group of banks, so
// most savings banks and cooperative banks share one name here.
const banks = [
  ['N26', /^10011001/],
  ['Revolut', /^10010178/],
  ['Trade Republic', /^10012345/],
  ['bunq', /^37019000/],
  ['C24', /^50024024/],
  ['ING', /^500(?:10517|21000)/],
  ['DKB', /^120300/],
  ['comdirect', /^200411/],
  ['norisbank', /^(?:10077777|76026000)/],
  ['Consorsbank', /^76030080/],
  ['Targobank', /^30020900/],
  // It is called Openbank today.
  ['Santander', /^(?:31010833|\d{3}33300)/],
  ['Barclays', /^20130600/],
  ['Hanseatic Bank', /^20120700/],
  ['Volkswagen Bank', /^270200/],
  ['Triodos Bank', /^50031000/],
  ['UmweltBank', /^76035000/],
  ['Fidor', /^(?:70022200|50522222)/],
  ['HypoVereinsbank', /^(?:(?!50120|5022|700205)\d{3}2\d\d[789]|20030000|207300|70012000)/],
  ['Oldenburgische Landesbank', /^(?:28\d2|26[5-7]2|2562|2912)/],
  // The online bank 1822direkt belongs to it.
  ['Frankfurter Sparkasse', /^500502/],
  ['Hamburger Sparkasse', /^20050550/],
  ['Berliner Sparkasse', /^10050000/],
  ['BW-Bank', /^60050101/],
  ['Postbank', /^(?:\d{3}100|37011000|(?!262714|500704|520712|587712)\d{3}7\d[234])/],
  [
    'Sparda-Bank',
    /^(?!200905)(?:\d{3}905|60090800|20690500|(?:12096|37060)59|33060592|36060591|40060560)/,
  ],
  ['PSD Bank', /^(?!40090900|75090900)(?:\d{3}909|\d{3}6099[23])/],
  ['BBBank', /^66090800/],
  ['GLS Bank', /^430609/],
  ['apoBank', /^30060601/],
  ['Commerzbank', /^\d{3}[48]/],
  ['Sparkasse', /^\d{3}5/],
  ['Deutsche Bank', /^\d{3}7/],
  ['Volksbank Raiffeisenbank', /^\d{3}[69]/],
]
export function bankOf(iban) {
  const [, code] = /^DE\d\d(\d{8})\d{10}$/.exec(iban) || []
  return (code && banks.find(([, pattern]) => pattern.test(code))?.[0]) || ''
}
