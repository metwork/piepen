// How banks write that somebody paid. Texts that name the payee begin with these words.
//
// They are patterns in small letters and without accents. A gap separates them, and a "_" stands for
// a gap inside of them, or for none.

// With a card at a shop.
export const cards = `
  visa_debit visa debit_mastercard debitmastercard mastercard maestro bancontact girocard
  apple_pay google_pay card_payment card_purchase card_refund debit_card credit_card
  payment(?!_(?:from|received|to)(?!\\p{L})) purchase posc? vd[pc] cnc(?=.*\\d/\\d)
  debitkartenzahlung debitkartenumsatz ec_kartenzahlung kartenzahlung kartenumsatz kaufumsatz
  bezahlung_karte par_carte avec_la_carte facture_carte ann_carte carte_bancaire carte
  fac_cb cb achat avoir paiement_psc paiement_mob paiement
  compras_c/?_deb compras? con_tarjeta tarjeta tarj cartao pago pagamento pag con_carta acquisto
  bea(?=,) betaalpas betaalautomaat kaartbetaling betaling aankoop aankopen
  kortkop kortkob kortkjop varekjop varekob dankort korttiosto kaardimakse ostus
  pirkums maksajums_ar_karti pirkinys pirkimas_kortele platnosc_karta platnosc zakup
  platba_kartou platba nakup vasarlas plata_card cumparare placilo_s_kartico kupovina kupnja
  пос покупка плащане_на_пос плащане αγορα_με_καρτα αγορα πληρωμη
`
export const debits = `
  lastschrifteinzug lastschrift basislastschrift d/?d direct_debit
  prlv prelevement prelevt prelvt recibo adeudo debito_direto deb_direto addebito
  incasso europese_domiciliering domiciliering domiciliation autogiro inkaso
`
export const transfers = `
  sepa_gutschrift ue?berweisungsgutschrift ue?berweisung echtzeitue?berweisung dauerauftrag
  transfer faster_payment payment(?!_received) standing_order \\*(?:inet|mobi) vir virement virt
  transferencia transf traspaso trf bizum_payment bizum
  bonific[oi] accredito denaro_(?:inviato|ricevuto) hai_(?:inviato|ricevuto)_un_bonifico
  europese_overschrijving instantoverschrijving overschrijving overboeking sepa_ideal
  overforing overforsel swish mobilepay vipps tilisiirto pano
  przelew prevod trvaly_prikaz atutalas nakazilo превод μεταφορα
`
// What can stand next to them.
export const details = `
  sepa sdd core b2b inst imed instantanee? inmediata istantaneo mb_way mc(?=/) contactless nfc
  internal refund reversal returned top_up_by top_up abrechnung umsatz gutschrift rue?ckgabe
  sans_contact de_debit en_euros? permanent perm periodique europeen(?:ne)? interne recu emis
  en_votre_faveur sur_le_compte cpte_a_cpte logitel remboursement rejetee?
  movil internet(?=_en_) intern[ao] recibid[ao] enviad[ao] emitid[ao] recebid[ao] a_su_cargo
  servicos serv devolucion su_circuito_internazionale nel_paese in_entrata diretto disposto
  ricevuto a_vostro_favore a_vostro_carico per_fattura rimborso storno
  algemeen doorlopend eenmalig in_euro met_(?:debet)?kaart kaart (?:naar|op|van)_rekening
`
