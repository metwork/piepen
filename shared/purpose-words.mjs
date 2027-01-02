// Words that say what a payment is for, as banks, employers, landlords and offices write them, by
// language and category. A comma separates them. Small words such as "de" can be missing in a
// statement, and accents as well.
//
// "Word?" is an ordinary word or a surname somewhere. It only counts in the purpose, not in the name
// of whoever is on the other side, and only in the countries of its language.
// "ABC?FR" is a short name of an office or a tax. It counts in names too, but only in these countries.
// "-Word" also counts at the end of a longer word, as in "Autoverzekering".
export const purposeWords = {
  de: {
    // A pay slip, or what a bank charges.
    Gehalt:
      'Bezüge, Dienstbezüge, Besoldung, Gehälter, Löhne, Ausbildungsvergütung, Entgeltabrechnung',
    'Rente & Pension':
      'Rente?, Alterspension, Witwenrente, Waisenrente, Erwerbsminderungsrente, Invalidenrente, Ruhegeld, Ruhegehalt, Versorgungsbezüge, Pensionsversicherungsanstalt, Pensionsversicherung, AHV',
    Kindergeld: 'Familienbeihilfe, Familienzulage, Familienzulagen, Kinderzulage, Kinderzulagen',
    'Staatliche Leistungen':
      'Arbeitsmarktservice, Notstandshilfe, Kinderbetreuungsgeld, Wochengeld, Mindestsicherung, Pflegegeld, Sozialhilfe, Grundsicherung, Arbeitslosenkasse, Ergänzungsleistungen, Prämienverbilligung, Klimabonus',
    Kapitalerträge: 'Habenzins, Guthabenzinsen, Zinsertrag, Zinserträge',
    Bankgebühren:
      'Entgeltabrechnung, Entgeltabschluss, Sollzinsen, Überziehungszinsen, Kontospesen, Kontogebühr, Kontogebühren, Kartengebühr, Jahresgebühr Karte, Depotgebühr, Depotgebühren',
    Bargeld:
      'Barbehebung, Barbezug, Bancomat?, Bankomatbehebung, Behebung Automat, Auszahlung Karte',
    Miete: 'Mietzins, Untermiete, Garagenmiete, Stellplatzmiete',
    Wohnen:
      'Betriebskosten, Wasserwerk, Wasserwerke, Wasserbetriebe, Wasserversorgung, Abwasser, Müllabfuhr',
    Rundfunkbeitrag: 'Serafe, ORF Beitrag, ORF Beitrags Service, GIS Gebühren, Rundfunkgebühren',
    'Steuern & Abgaben':
      'Steueramt, Steuerverwaltung, Gemeindeabgaben, Gemeindesteuer, Gemeindesteuern, Staatssteuer, Staatssteuern, Kantonssteuer, Bundessteuer, Kirchenbeitrag, Kirchgeld, Kirchensteuer, Steuernachzahlung, Steuervorauszahlung, Einkommenssteuer, Grunderwerbsteuer, Grunderwerbssteuer, Grundbesitzabgaben, Zweitwohnungsteuer, Zweitwohnungssteuer, Kfz Steuer, Motorfahrzeugsteuer, Zollamt',
    'Strom & Gas': 'Fernwärme, Netzkosten?',
    Versicherungen: 'Gesundheitskasse, Krankenkassenprämie, Krankenkassenprämien',
  },
  // English is written in every country, so these count in all of them.
  en: {
    Gehalt: 'Wages, Payroll, Paycheck, Paycheque, Salaries',
    'Rente & Pension': 'Pension?, State Pension, Pensions, Retirement Pension, Old Age Pension',
    Kindergeld: 'Child Benefit',
    'Staatliche Leistungen':
      'Social Welfare, Social Protection, Universal Credit, Jobseekers Allowance, Jobseeker Allowance, Jobseekers Benefit, Jobseeker Benefit, Unemployment Benefit, Illness Benefit, Maternity Benefit, Paternity Benefit, Carers Allowance, Disability Allowance, Housing Benefit',
    Kapitalerträge:
      'Interest?, Interest Paid, Interest Earned, Credit Interest, Interest Payment, Deposit Interest, Dividend, Dividends',
    Erstattungen: 'Reversal, Chargeback, Reimbursement, Rebate',
    Bargeldeinzahlung:
      'Cash Deposit, Cash Lodgement, Cash Lodgment, Cash Paid, ATM Deposit, ATM Lodgement, Deposit ATM, Deposit Cash',
    Bankgebühren:
      'Account Fee, Account Fees, Maintenance Fee, Maintaining Account, Overdraft Fee, Overdraft Interest, Debit Interest, Card Fee, Foreign Transaction Fee, Non Sterling Transaction Fee, FX Fee, ATM Fee, Withdrawal Fee, Transaction Fee, Transaction Fees, Plan Fee, Service Charge?, Bank Charge, Bank Charges, Bank Fee, Bank Fees, Account Charges',
    Bargeld: 'Cash Withdrawal, Withdrawal Cash, Cash Machine, Cashpoint, Cash Advance',
    Baufinanzierung: 'Mortgage, Mortgages, Home Loan',
    Kredit:
      'Loan?, Loan Repayment, Loan Payment, Car Loan, Personal Loan, Student Loan, Car Finance',
    Miete: 'Rent?, Monthly Rent, House Rent, Apartment Rent, Flat Rent, Room Rent, Rent Payment',
    Wohnen: 'Water Bill, Water Supply, Waterworks, Property Management, Refuse Collection',
    Rundfunkbeitrag: 'TV Licence, TV Licensing, Television Licence',
    'Steuern & Abgaben':
      'HMRC, HM Revenue, Revenue Commissioners, Collector General, Income Tax, Property Tax, Council Tax, Motor Tax, Road Tax, Vehicle Tax, Stamp Duty, Tax Office, Customs Duty',
    'Strom & Gas': 'Electricity?, Electricity Bill, Gas Bill, Energy Bill, Heating Oil',
    'Internet & Telefon': 'Broadband, Landline',
    Mobilfunk: 'Phone Bill, Mobile Bill, Mobile Topup, Mobile Top Up',
    Versicherungen: 'Insurance, Insurances',
  },
  fr: {
    Gehalt:
      'Salaire, Salaires, Paie?, Paye?, Rémunération, Rémunérations, Appointements, Traitement?',
    'Rente & Pension':
      'Retraite, Retraites, Pension Retraite, Pension Invalidité, Service Fédéral des Pensions, CNAV, CARSAT, Agirc Arrco, Agirc, Arrco',
    Kindergeld:
      'Allocations Familiales, Allocation Familiale, Famiris, Famiwal, Parentia, Kidslife',
    'Staatliche Leistungen':
      "Allocation Logement, Aide au Logement, Aide Personnalisée au Logement, Prime d'Activité, Pôle Emploi, France Travail, Allocation Chômage, Allocations Chômage, Allocation de Chômage, Allocations de Chômage, Caisse de Chômage, Chômage, Indemnités Journalières, Rentrée Scolaire, CAPAC?BE, ONEM?BE",
    Kapitalerträge: 'Intérêt?, Intérêts, Dividende, Dividendes, Coupons?',
    Erstattungen: 'Remboursement, Remboursements, Rembt, Remb?, CPAM, Assurance Maladie',
    Bargeldeinzahlung:
      "Versement d'Espèces, Dépôt d'Espèces, Remise d'Espèces, Versement Automate, Versement Cash, Dépôt Cash, Versement GAB, Versement DAB, Dépôt GAB",
    Bankgebühren:
      "Tenue de Compte, Frais Bancaires, Frais de Compte, Frais de Virement, Frais de Retrait, Frais sur Paiement, Frais de Paiement, Cotisation Carte, Cotisation Mensuelle Carte, Cotisation Compte, Cotisation Annuelle Carte, Commission d'Intervention, Commissions d'Intervention, Agios?, Intérêts Débiteurs, Frais de Gestion?",
    Bargeld:
      "Retrait?, Retrait d'Espèces, Retrait DAB, Retrait GAB, Retrait Distributeur, Retrait Cash, Retrait Guichet, Retrait CB, Distributeur de Billets",
    Baufinanzierung:
      'Prêt Immobilier, Prêt Immo, Prêt Hypothécaire, Prêt Habitat, Crédit Immobilier, Crédit Immo, Crédit Hypothécaire, Crédit Habitat, Crédit Habitation, Crédit Logement',
    Kredit:
      'Prêt?, Échéance Prêt, Échéance Crédit, Échéance de Prêt, Remboursement Prêt, Remboursement Crédit, Prêt Personnel, Prêt Auto, Prêt Étudiant, Crédit Auto, Crédit Consommation, Crédit Conso, Crédit Renouvelable',
    Miete: 'Loyer?, Loyers',
    Wohnen:
      "Copropriété, Syndic, Charges Locatives, Charges de Copropriété, Eaux Usées, Service des Eaux, Régie des Eaux, Syndicat des Eaux, Compagnie des Eaux, Facture d'Eau, Distribution d'Eau",
    Rundfunkbeitrag:
      'Redevance TV, Redevance Télé, Redevance Audiovisuelle, Redevance Radio Télévision',
    'Steuern & Abgaben':
      "Impôt, Impôts, Direction Générale des Finances Publiques, Finances Publiques, DGFIP, Trésor Public, Taxe Foncière, Taxes Foncières, Taxe d'Habitation, Taxe de Circulation, Prélèvement à la Source, Précompte Immobilier, Précompte Professionnel, SPF Finances, Contributions Directes, Administration Fiscale, Amende?, Amendes, Urssaf",
    'Strom & Gas':
      'Électricité?, Facture Électricité, Gaz, Gaz Naturel, Fioul, Mazout, Chauffage Urbain, Énergie Verte',
    'Internet & Telefon': 'Box Internet, Abonnement Internet, Fibre Optique, Ligne Fixe',
    Mobilfunk: 'Forfait Mobile, Abonnement Mobile, Téléphonie Mobile, Forfait Téléphone',
    Versicherungen: 'Assurance, Assurances, Assurance Maladie, Mutuelle, Mutualité, Prévoyance',
  },
  it: {
    Gehalt:
      'Stipendio, Stipendi, Salario, Emolumento, Emolumenti, Retribuzione, Retribuzioni, Cedolino, Tredicesima, Quattordicesima, Busta Paga',
    'Rente & Pension': 'Pensione, Pensioni',
    Kindergeld: 'Assegno Unico, Assegni Familiari, Assegno Familiare, Assegno Universale',
    'Staatliche Leistungen':
      'NASpI, Disoccupazione, Indennità di Disoccupazione, Reddito di Cittadinanza, Assegno di Inclusione, Cassa Integrazione, Indennità di Maternità, Indennità di Malattia',
    Kapitalerträge:
      'Interessi, Interessi Attivi, Interessi Creditori, Dividendo, Dividendi, Cedola, Cedole',
    Erstattungen: 'Rimborso, Rimborsi',
    Bargeldeinzahlung:
      'Versamento Contanti, Versamento Contante, Versamento ATM, Versamento Cash, Versamento Bancomat, Versamento Self',
    Bankgebühren:
      'Canone Conto, Canone Mensile Conto, Canone Carta, Canone Mensile Carta, Canone Annuo Carta, Spese Conto, Spese Tenuta Conto, Tenuta Conto, Imposta di Bollo, Commissioni Bancarie, Commissione Prelievo, Commissione Bonifico, Commissioni Prelievo, Commissioni Bonifico, Interessi Passivi, Interessi Debitori',
    Bargeld: 'Prelievo, Prelevamento, Prelevamenti, Prelievo Bancomat, Sportello Automatico',
    Baufinanzierung: 'Mutuo?, Rata Mutuo, Mutuo Casa, Mutuo Ipotecario',
    Kredit:
      'Prestito, Prestiti, Rata Prestito, Finanziamento, Finanziamenti, Rata Finanziamento, Cessione del Quinto',
    Miete: 'Affitto, Affitti, Canone di Locazione, Canone di Affitto, Locazione, Pigione',
    Wohnen:
      'Condominio, Spese Condominiali, Rata Condominiale, Rate Condominiali, Quote Condominiali, Quota Condominiale, Oneri Condominiali, Acquedotto, Servizio Idrico, Bolletta Acqua, Tassa Rifiuti',
    Rundfunkbeitrag: 'Canone RAI, Canone TV, Abbonamento RAI',
    'Steuern & Abgaben':
      'Agenzia delle Entrate, Agenzia Riscossione, Imposta, Imposte, Delega F24, F24?IT, IMU?IT, TARI?IT, Bollo Auto, Tassa Automobilistica, Tributi, Tributo?, PagoPA, Multa?, Multe?, Contravvenzione, Sanzione Amministrativa',
    'Strom & Gas':
      'Energia, Energia Elettrica, Bolletta?, Bolletta Luce, Bolletta Gas, Luce e Gas, Fornitura Gas, Teleriscaldamento, Utenze?',
    'Internet & Telefon': 'Linea Fissa, Bolletta Telefono, Bolletta Internet, Fibra Ottica',
    Mobilfunk: 'Ricarica Telefonica, Ricarica Cellulare, Ricarica Telefono, Ricarica Mobile',
    Versicherungen: 'Assicurazione, Assicurazioni, Polizza, Polizze, RC Auto',
  },
  // With a few Catalan words.
  es: {
    Gehalt: 'Nómina, Nóminas, Salario, Salarios, Sueldo, Sueldos, Haberes, Paga Extra',
    'Rente & Pension':
      'Pensiones, Jubilación, Clases Pasivas, Pensión de Viudedad, Pensión de Jubilación',
    Kindergeld: 'Prestación por Hijo, Prestación Familiar, Ayuda por Hijo',
    'Staatliche Leistungen':
      'Prestación por Desempleo, Desempleo, Subsidio, SEPE?ES, Ingreso Mínimo Vital, Prestación por Nacimiento, Incapacidad Temporal, Renta Mínima',
    Kapitalerträge: 'Intereses, Dividendo, Dividendos, Abono de Intereses',
    Erstattungen: 'Reembolso, Reembolsos, Devolución, Devoluciones, Retrocesión',
    Bargeldeinzahlung:
      'Ingreso en Efectivo, Ingreso Cajero, Ingreso en Cajero Automático, Entrega en Efectivo, Depósito en Efectivo, Imposición en Efectivo, Ingreso ATM',
    Bankgebühren:
      'Comisión de Mantenimiento, Comisión Mantenimiento Cuenta, Mantenimiento de Cuenta, Comisión de Administración, Comisión Tarjeta, Comisión Cajero, Comisión por Transferencia, Comisión Transferencia, Comisión por Retirada, Comisión por Descubierto, Comisiones Bancarias, Cuota Tarjeta, Cuota Anual Tarjeta, Intereses Deudores, Intereses de Descubierto',
    Bargeld:
      'Retirada de Efectivo, Retirada Cajero, Retirada en Cajero, Reintegro Cajero, Reintegro Efectivo, Disposición de Efectivo, Disposición en Cajero, Extracción de Efectivo, Cajero Automático, Cajero?, Reintegro?',
    Baufinanzierung: 'Hipoteca, Hipotecas, Préstamo Hipotecario, Cuota Hipoteca',
    Kredit:
      'Préstamo, Préstamos, Cuota Préstamo, Recibo Préstamo, Crédito Personal, Crédito al Consumo, Financiación Coche',
    Miete:
      'Alquiler?, Alquiler Piso, Alquiler Vivienda, Alquiler Casa, Alquiler Habitación, Alquiler Garaje, Alquiler Local, Arrendamiento, Arrendamientos, Lloguer',
    Wohnen:
      'Comunidad de Propietarios, Gastos de Comunidad, Cuota Comunidad, Recibo Comunidad, Comunidad de Vecinos, Comunitat de Propietaris, Cdad Prop, Administración de Fincas, Recibo Agua, Suministro de Agua, Aguas Municipales, Tasa de Basuras, Tasa Basura',
    'Steuern & Abgaben':
      'Agencia Tributaria, AEAT?ES, Hacienda?, Hacienda Pública, Hacienda Foral, Impuesto, Impuestos, Tributos, IRPF, IBI?ES, Gestión Tributaria, Multa?, Multa de Tráfico, Declaración de la Renta, Cuota de Autónomos, Autónomos?',
    'Strom & Gas':
      'Electricidad?, Gas Natural, Suministro Eléctrico, Recibo Luz, Factura Luz, Recibo de la Luz, Factura de la Luz, Recibo Gas, Factura Gas, Luz y Gas',
    'Internet & Telefon': 'Fibra Óptica, Telefonía Fija, Teléfono Fijo',
    Mobilfunk: 'Recarga Móvil, Recarga de Móvil, Telefonía Móvil, Línea Móvil',
    Versicherungen:
      'Seguro?, Seguros, Aseguradora, Póliza, Seguro de Hogar, Seguro del Hogar, Seguro Coche, Seguro de Coche, Seguro Auto, Seguro de Vida, Seguro de Salud, Seguro Moto, Seguro Médico, Seguro de Decesos',
  },
  pt: {
    Gehalt:
      'Salário, Salários, Ordenado, Ordenados, Vencimento?, Vencimentos?, Remuneração, Remunerações, Subsídio de Férias, Subsídio de Natal, Subsídio de Alimentação',
    'Rente & Pension':
      'Pensão?, Pensões, Pensão de Velhice, Pensão de Reforma, Reforma?, Aposentação, Caixa Geral de Aposentações',
    Kindergeld: 'Abono de Família',
    'Staatliche Leistungen':
      'Subsídio de Desemprego, Subsídio de Doença, Subsídio Parental, Subsídio?, Rendimento Social de Inserção',
    Kapitalerträge: 'Juros, Juros Credores',
    Erstattungen: 'Devolução, Devoluções, Estorno, Estornos',
    Bargeldeinzahlung:
      'Depósito em Numerário, Depósito de Numerário, Entrega de Numerário, Depósito em Dinheiro, Depósito ATM, Depósito Caixa Automático',
    Bankgebühren:
      'Manutenção de Conta, Comissão de Manutenção, Comissão Manutenção Conta, Comissão de Gestão, Comissões Bancárias, Comissão Transferência, Comissão de Transferência, Anuidade Cartão, Anuidade do Cartão, Imposto do Selo, Imposto de Selo, Juros Devedores, Despesas de Manutenção',
    Bargeld: 'Levantamento, Levantamentos, Levantamento Multibanco, Levantamento de Numerário',
    Baufinanzierung:
      'Crédito à Habitação, Crédito Habitação, Empréstimo Habitação, Prestação da Casa',
    Kredit:
      'Empréstimo, Empréstimos, Crédito Pessoal, Crédito Automóvel, Crédito ao Consumo, Prestação Crédito, Prestação do Crédito',
    Miete:
      'Renda?, Rendas?, Renda de Casa, Renda da Casa, Renda Mensal, Renda do Apartamento, Renda do Quarto, Arrendamento, Arrendamentos, Aluguel',
    Wohnen:
      'Condomínio, Condomínios, Quota de Condomínio, Serviços Municipalizados, SMAS?PT, Fatura da Água, Fatura Água, Conta da Água',
    'Steuern & Abgaben':
      'Autoridade Tributária, Imposto, Impostos, Pagamento ao Estado, Pagamentos ao Estado, Portal das Finanças, Finanças?, IRS?PT, IMI?PT, IUC?PT, Coima, Coimas, Multa?',
    'Strom & Gas':
      'Eletricidade?, Gás Natural, Fatura da Luz, Fatura Luz, Conta da Luz, Fatura Gás, Fatura do Gás',
    Mobilfunk: 'Telemóvel, Telemóveis, Carregamento Telemóvel, Carregamento de Telemóvel',
    Versicherungen:
      'Seguradora, Seguradoras, Apólice, Seguro Automóvel, Seguro da Casa, Seguro Multirriscos, Seguro de Saúde',
  },
  nl: {
    Gehalt:
      '-Salaris?, Salarissen, Loon?, Maandloon, Weekloon, Nettoloon, Loonbetaling, Salarisbetaling, Bezoldiging, Wedde?, Vakantiegeld, Vakantietoeslag, Eindejaarspremie',
    'Rente & Pension':
      '-Pensioen?, Pensioenen, Pensioenfonds, Pensioendienst, Pensioenuitkering, AOW, Lijfrente',
    Kindergeld: 'Kinderbijslag, Kindgebonden Budget, Groeipakket, Kinderbijslagfonds',
    'Staatliche Leistungen':
      '-Uitkering, Zorgtoeslag, Huurtoeslag, Kinderopvangtoeslag, Toeslagen?, Studiefinanciering, Leefloon, Werkloosheid?, Ziekengeld',
    Kapitalerträge: 'Rente?, Spaarrente, Creditrente, Dividenduitkering, Dividenden, Couponrente',
    Erstattungen:
      'Terugbetaling, Terugbetalingen, Restitutie, Teruggave, Teruggaaf, Terugstorting, Terugboeking, Retour?',
    Bargeldeinzahlung:
      'Geldstorting, Contante Storting, Storting Contant, Storting Contanten, Kasstorting, Cash Storting, Storting Cash, Storting Geldautomaat, Stortautomaat, Stortingsautomaat, Sealbag',
    Bankgebühren:
      'Bankkosten, Kosten Betaalrekening, Kosten Rekening, Kosten Betaalpakket, Kosten Betaalpas, Kosten Geldopname, Kosten Oranjepakket, Kosten Basispakket, Rekeningkosten, Beheerskosten?, Debetrente, Kaartbijdrage',
    Bargeld:
      'Geldopname, Geldopneming, Geldopvraging, Geldautomaat, Geldmaat, Geldafhaling, Kasopname, Cashafhaling, Cash Opname, Opname Cash',
    Baufinanzierung:
      '-Hypotheek, Hypotheken, Hypotheekrente, Hypotheekbetaling, Hypothecaire Lening, Hypothecair Krediet, Woonkrediet, Woonlening',
    Kredit:
      'Lening, Leningen, Aflossing, Kredietaflossing, Persoonlijke Lening, Autolening, Studielening, Studieschuld, Doorlopend Krediet, Afbetaling?',
    Miete:
      'Huur?, Maandhuur, Huishuur, Huurbetaling, Huurpenningen, Kamerhuur, Woninghuur, Kale Huur, Huur Woning, Huur Appartement, Huur Kamer, Huur Huis',
    Wohnen:
      'Vereniging van Eigenaars, Vereniging van Eigenaren, VvE?NL, Woningstichting, Woonstichting, Woningcorporatie, Woningbouwvereniging, Sociale Huisvesting, Servicekosten, Syndicus, Waterbedrijf, Waterleiding, Waterleidingbedrijf, Watermaatschappij, Drinkwater?, Drinkwaterbedrijf',
    'Steuern & Abgaben':
      'Belastingdienst, -Belasting, Belastingen, Gemeentebelastingen, Waterschap, Waterschapsbelastingen, Hoogheemraadschap, Rioolheffing, Afvalstoffenheffing, Gemeentelijke Heffingen, CJIB, Verkeersboete, Onroerende Voorheffing, Bedrijfsvoorheffing, FOD Financiën, Naheffingsaanslag, Voorlopige Aanslag',
    'Strom & Gas': 'Elektriciteit?, Stroom?, Aardgas, Stadsverwarming, Stookolie',
    'Internet & Telefon': 'Glasvezel, Internetabonnement, Vaste Telefonie',
    Mobilfunk: 'Beltegoed, Telefoonabonnement, Mobiel Abonnement, Mobiele Telefonie',
    Versicherungen:
      '-Verzekering, -Verzekeringen, -Verzekeraar, Zorgpremie, Mutualiteit, Ziekenfonds, Zorgkas, Schuldsaldo',
  },
  da: {
    Gehalt: 'Løn?, Lønoverførsel, Lønudbetaling, Månedsløn, Feriepenge, Feriegodtgørelse',
    'Rente & Pension': 'Folkepension, Førtidspension, Efterløn, Pensionsudbetaling, Alderspension',
    Kindergeld: 'Børnepenge, Børneydelse, Børne- og Ungeydelse, Børnetilskud',
    'Staatliche Leistungen': 'Dagpenge, Sygedagpenge, Barselsdagpenge, Kontanthjælp, Boligstøtte',
    Kapitalerträge: 'Rente?, Renter?, Rentetilskrivning, Udbytte, Aktieudbytte',
    Erstattungen: 'Refusion, Tilbagebetaling, Tilbageførsel, Refundering',
    Bargeldeinzahlung: 'Kontantindbetaling, Kontant Indbetaling, Kontantindsættelse',
    Bankgebühren: 'Kontogebyr, Kortgebyr, Overtræksrente, Overtræksgebyr, Valutagebyr',
    Bargeld: 'Kontanthævning, Kontant Hævning, Hæveautomat, Pengeautomat',
    Baufinanzierung: 'Realkredit, Realkreditlån',
    Kredit: 'Lån?, Billån, Forbrugslån, Studielån, Låneydelse',
    Miete: 'Husleje, Boligleje, Huslejebetaling, Værelsesleje',
    Wohnen: 'Ejerforening, Grundejerforening, Andelsboligforening, Vandværk, Vandforsyning',
    'Steuern & Abgaben':
      'Skat?DK, Skattestyrelsen, Gældsstyrelsen, Motorstyrelsen, Restskat, Ejendomsskat, Grundskyld, Vægtafgift',
    'Strom & Gas': 'Elregning, Elforsyning, Fjernvarme, Naturgas',
    'Internet & Telefon': 'Bredbånd, Fibernet',
    Mobilfunk: 'Mobilabonnement, Mobilregning, Taletid',
    Versicherungen: '-Forsikring, -Forsikringer, Sygesikring',
  },
  no: {
    Gehalt: 'Lønn?, Lønnsutbetaling, Lønnsoverføring, Månedslønn, Feriepenger',
    'Rente & Pension': '-Pensjon, Uføretrygd',
    Kindergeld: 'Barnetrygd, Kontantstøtte',
    'Staatliche Leistungen':
      'Dagpenger, Sykepenger, Foreldrepenger, Arbeidsavklaringspenger, Bostøtte, Omsorgspenger',
    Kapitalerträge: 'Rente?, Renter?, Renteinntekt, Renteinntekter, Utbytte, Aksjeutbytte',
    Erstattungen: 'Refusjon, Tilbakebetaling, Tilbakeføring',
    Bargeldeinzahlung: 'Kontantinnskudd, Innskudd Kontant, Innskuddsautomat',
    Bankgebühren: 'Overtrekksrente, Valutapåslag, Årspris Kort',
    Bargeld: 'Minibank, Minibankuttak, Kontantuttak',
    Baufinanzierung: 'Boliglån, Huslån',
    Kredit: 'Forbrukslån, Lånekassen, Avdrag?',
    Miete: 'Husleie, Husleiebetaling, Månedsleie, Hybelleie',
    Wohnen: 'Felleskostnader, Felleskostnad, Fellesutgifter, Borettslag, Vannverk',
    Rundfunkbeitrag: 'Kringkastingsavgift, NRK Lisens',
    'Steuern & Abgaben':
      'Skatteetaten, Restskatt, Forskuddsskatt, Eiendomsskatt, Kommunale Avgifter, Trafikkforsikringsavgift',
    'Strom & Gas': 'Strøm, Strømregning, Nettleie, Kraftlag, Fjernvarme',
    Mobilfunk: 'Mobilabonnement',
  },
  sv: {
    Gehalt: 'Lön?, Löner, Löneutbetalning, Lönebetalning, Månadslön, Semesterersättning',
    'Rente & Pension':
      'Ålderspension, Tjänstepension, Folkpension, Garantipension, Arbetspension, Pensionsutbetalning, Pensionsmyndigheten',
    Kindergeld: 'Barnbidrag, Flerbarnstillägg',
    'Staatliche Leistungen':
      'Föräldrapenning, Sjukpenning, Bostadsbidrag, Studiemedel, Studiebidrag, Studiestöd, Arbetslöshetsersättning, Aktivitetsstöd, Försörjningsstöd',
    Kapitalerträge:
      'Ränta?, Räntor?, Ränteintäkt, Ränteutbetalning, Sparränta, Aktieutdelning, Utdelning',
    Erstattungen: 'Återbetalning, Återbäring, Återföring',
    Bargeldeinzahlung:
      'Kontantinsättning, Insättning Kontant, Kontant Insättning, Insättningsautomat',
    Bankgebühren:
      'Kontoavgift, Kortavgift, Bankavgift, Bankavgifter, Årsavgift Kort, Årsavgift Bankkort, Övertrasseringsavgift, Övertrasseringsränta, Valutaväxlingspåslag',
    Bargeld: 'Kontantuttag, Uttagsautomat, Bankomat, Bankomatuttag, Automatuttag',
    Baufinanzierung: 'Bolån?, Bostadslån, Huslån',
    Kredit: 'Lån?, Billån, Privatlån, Studielån, Amortering, Lånebetalning',
    Miete: 'Hyra?, Månadshyra, Hyresavi, Hyresbetalning, Hyresinbetalning, Bostadshyra',
    Wohnen: 'Bostadsrättsförening, Samfällighetsförening, Bolagsvederlag, Vattenverk',
    Rundfunkbeitrag: 'Radiotjänst',
    'Steuern & Abgaben':
      'Skatteverket, Skatteförvaltningen, Skattekonto, -Skatt?, Förskottsskatt, Kvarskatt, Fordonsskatt, Fastighetsskatt, Fastighetsavgift, Trängselskatt',
    'Strom & Gas': 'Elräkning, Elnät, Elnätsavgift, Elhandel, Elöverföring, Fjärrvärme',
    'Internet & Telefon': 'Bredband',
    Mobilfunk: 'Mobilabonnemang, Mobilräkning, Kontantkort',
    Versicherungen: '-Försäkring, -Försäkringar, Försäkringsbolag',
  },
  fi: {
    Gehalt: '-Palkka, Palkat, Palkanmaksu, Palkkaennakko, Lomaraha, Lomakorvaus',
    'Rente & Pension': '-Eläke, Eläkkeet, Eläkevakuutus, Eläkevakuutusyhtiö',
    Kindergeld: 'Lapsilisä, Lapsilisät',
    'Staatliche Leistungen':
      'Asumistuki, Opintotuki, Opintoraha, Toimeentulotuki, Kotihoidontuki, Työmarkkinatuki, Työttömyysturva, Työttömyyskassa, Työttömyyspäiväraha, Ansiopäiväraha, Peruspäiväraha, Sairauspäiväraha, Vanhempainraha, Äitiysraha',
    Kapitalerträge:
      'Korko?, Korot?, Talletuskorko, Korkotuotto, Hyvityskorko, Osinko, Osingot, Osinkotuotto',
    Erstattungen: 'Hyvitys, Palautus, Palautukset, Maksunpalautus, Veronpalautus, Takaisinmaksu',
    Bargeldeinzahlung: 'Käteispano, Käteistalletus, Käteisen Talletus, Talletusautomaatti',
    Bankgebühren:
      'Palvelumaksu, Palvelumaksut, Tilinhoitomaksu, Nostopalkkio, Valuutanvaihtopalkkio, Kortin Kuukausimaksu',
    Bargeld:
      'Käteisnosto, Käteisen Nosto, Automaattinosto, Nostoautomaatti, Käteisautomaatti, Ottoautomaatti, Nosto?',
    Baufinanzierung: 'Asuntolaina, Asuntolainan, Asuntovelka',
    Kredit:
      '-Laina?, Lainan Lyhennys, Lainanlyhennys, Lainanhoito, Lyhennys, Opintolaina, Kulutusluotto, Osamaksu',
    Miete: 'Vuokra, Vuokrat, Vuokranmaksu, Vuokralasku, Kuukausivuokra, Asuntovuokra, Huonevuokra',
    Wohnen:
      '-Vastike, Taloyhtiö, Asunto Oy, As Oy, Kiinteistö Oy, Vesimaksu, Vesilasku, Vesilaitos, Vesihuolto, Jätehuolto, Isännöinti',
    Rundfunkbeitrag: 'Yle Vero',
    'Steuern & Abgaben':
      'Verohallinto, Vero?, Verot?, Kiinteistövero, Ajoneuvovero, Jäännösvero, Ennakkovero, Tulovero, Veronmaksu, Pysäköintivirhemaksu',
    'Strom & Gas':
      'Sähkö?, Sähkölasku, Sähkönsiirto, Sähkönmyynti, Sähköyhtiö, Sähköverkko, Kaukolämpö, Maakaasu, Energialasku',
    'Internet & Telefon': 'Laajakaista, Valokuitu, Nettiliittymä, Internetliittymä',
    Mobilfunk: 'Puhelinlasku, Puhelinliittymä, Matkapuhelin, Mobiililiittymä',
    Versicherungen: '-Vakuutus, Vakuutukset, Vakuutusyhtiö, Vakuutusmaksu',
  },
  et: {
    Gehalt: 'Palk?, Töötasu, Töötasud, Palgamakse, Palgaülekanne, Puhkusetasu, Kuupalk',
    'Rente & Pension': 'Vanaduspension, Toitjakaotuspension, Pensionimakse, Pensionifond',
    Kindergeld: 'Lapsetoetus, Lapsetoetused, Lastetoetus, Peretoetus, Peretoetused',
    'Staatliche Leistungen':
      'Vanemahüvitis, Töötutoetus, Töötuskindlustushüvitis, Haigushüvitis, Töövõimetoetus, Toimetulekutoetus, Sünnitoetus, Õppetoetus, Toetus?',
    Kapitalerträge: 'Intress, Intressid, Intressitulu, Dividendid, Dividendimakse',
    Erstattungen: 'Tagasimakse, Tagastus, Tagastamine, Tagasikanne, Raha Tagasi',
    Bargeldeinzahlung:
      'Sularaha Sissemakse, Sissemakse Sularahas, Sularaha Sissemaks, Sissemaks Sularahas, Sularahasissemakse, Sissemakseautomaat',
    Bankgebühren:
      'Teenustasu, Teenustasud, Kontohooldustasu, Kaarditasu, Hooldustasu, Kaardi Kuutasu',
    Bargeld:
      'Sularaha Väljamakse, Sularaha Väljavõtmine, Sularaha Väljavõtt, Sularahaautomaat, Pangaautomaat, Sularaha?',
    Baufinanzierung: 'Kodulaen, Kodulaenu, Eluasemelaen, Hüpoteeklaen',
    Kredit:
      'Laen?, Laenu?, Laenumakse, Väikelaen, Tarbimislaen, Autolaen, Õppelaen, Järelmaks, Liisingumakse',
    Miete: 'Üür?, Üürimakse, Üüriarve, Üüriraha, Korteriüür, Korteri Üür',
    Wohnen:
      'Korteriühistu, KÜ?EE, Kommunaalid, Kommunaalmaksed, Kommunaalkulud, Kommunaalteenused, Korterimaks, Veevärk, Prügivedu',
    'Steuern & Abgaben':
      'Maksu- ja Tolliamet, Maksuamet, Tulumaks, Maamaks, Sotsiaalmaks, Mootorsõidukimaks, Parkimistrahv',
    'Strom & Gas':
      'Elekter?, Elektrienergia, Elektriarve, Elektrivõrk, Võrguteenus, Gaasiarve, Maagaas, Kaugküte',
    'Internet & Telefon': 'Lairiba, Koduinternet, Internetiühendus',
    Mobilfunk: 'Mobiiltelefon, Mobiiliarve, Telefoniarve',
    Versicherungen: '-Kindlustus, Kindlustusmakse, Kindlustusmaksed',
  },
  lv: {
    Gehalt: 'Alga?, Algas?, Darba Alga, Darba Algas, Darba Samaksa, Atalgojums',
    'Rente & Pension': 'Pensija, Pensijas',
    Kindergeld:
      'Ģimenes Valsts Pabalsts, Ģimenes Pabalsts, Bērna Kopšanas Pabalsts, Bērna Piedzimšanas Pabalsts',
    'Staatliche Leistungen':
      'Pabalsts, Pabalsti, Bezdarbnieka Pabalsts, Slimības Pabalsts, Maternitātes Pabalsts, Vecāku Pabalsts',
    Kapitalerträge: 'Procenti?, Uzkrātie Procenti, Procentu Ienākumi, Procentu Izmaksa, Dividendes',
    Erstattungen: 'Atmaksa, Naudas Atmaksa, Naudas Atgriešana',
    Bargeldeinzahlung: 'Skaidras Naudas Iemaksa, Naudas Iemaksa, Iemaksa Bankomātā',
    Bankgebühren:
      'Apkalpošanas Maksa, Konta Apkalpošana, Kartes Apkalpošana, Komisijas Maksa, Kartes Maksa',
    Bargeld:
      'Skaidras Naudas Izmaksa, Skaidras Naudas Izņemšana, Naudas Izņemšana, Izmaksa Bankomātā, Bankomāts',
    Baufinanzierung: 'Hipotekārais Kredīts, Hipotekārā Kredīta, Mājokļa Kredīts, Hipotēka',
    Kredit:
      'Kredīta Maksājums, Kredīta Atmaksa, Aizdevums, Aizdevuma Atmaksa, Patēriņa Kredīts, Līzings, Līzinga Maksājums',
    Miete:
      'Īre?, Dzīvokļa Īre, Dzīvokļa Īres, Īres Maksa, Īres Maksājums, Telpu Īre, Telpu Noma, Nomas Maksa',
    Wohnen:
      'Apsaimniekošana, Apsaimniekošanas Maksa, Komunālie Maksājumi, Komunālie Pakalpojumi, Namu Pārvalde, Dzīvokļu Īpašnieku, Ūdensvads, Ūdenssaimniecība, Atkritumu Izvešana',
    'Steuern & Abgaben':
      'Valsts Ieņēmumu Dienests, Valsts Kase, Nodoklis, Nodokļi, Nodokļu Maksājums, Nekustamā Īpašuma Nodoklis, Ienākuma Nodoklis',
    'Strom & Gas':
      'Elektrība?, Elektroenerģija, Elektroenerģijas, Enerģija, Siltumenerģija, Siltumapgāde, Dabasgāze',
    'Internet & Telefon': 'Interneta Pieslēgums',
    Mobilfunk: 'Mobilais Telefons, Mobilie Sakari, Priekšapmaksas Karte',
    Versicherungen: 'Apdrošināšana, Apdrošināšanas, OCTA?LV, KASKO',
  },
  lt: {
    Gehalt: 'Atlyginimas, Atlyginimo, Alga?, Darbo Užmokestis, Darbo Užmokesčio, Darbo Užmokestį',
    'Rente & Pension': 'Pensijos, Senatvės Pensija',
    Kindergeld: 'Vaiko Pinigai, Išmoka Vaikui, Vaiko Išmoka, Išmokos Vaikui',
    'Staatliche Leistungen':
      'Nedarbo Išmoka, Nedarbo Draudimo Išmoka, Motinystės Išmoka, Tėvystės Išmoka, Vaiko Priežiūros Išmoka, Ligos Išmoka, Pašalpa, Išmoka?, Užimtumo Tarnyba',
    Kapitalerträge: 'Palūkanos, Palūkanų, Dividendai, Dividendų',
    Erstattungen: 'Grąžinimas, Pinigų Grąžinimas, Grąžinta',
    Bargeldeinzahlung:
      'Grynųjų Įnešimas, Grynųjų Pinigų Įnešimas, Pinigų Įnešimas, Įnešimas Grynaisiais, Grynųjų Įmokėjimas',
    Bankgebühren:
      'Aptarnavimo Mokestis, Komisinis Mokestis, Komisiniai, Sąskaitos Administravimas, Sąskaitos Tvarkymas, Kortelės Mokestis',
    Bargeld:
      'Grynųjų Išėmimas, Grynųjų Pinigų Išėmimas, Pinigų Išėmimas, Išėmimas Bankomate, Bankomatas, Grynųjų Išdavimas, Grynųjų Pinigų Išdavimas',
    Baufinanzierung: 'Būsto Paskola, Būsto Paskolos, Būsto Kreditas',
    Kredit:
      'Paskola, Paskolos, Paskolos Grąžinimas, Vartojimo Kreditas, Lizingo Įmoka, Kredito Įmoka, Lizingas',
    Miete: 'Nuoma?, Buto Nuoma, Buto Nuomos, Būsto Nuoma, Kambario Nuoma, Nuomos Mokestis',
    Wohnen:
      'Komunaliniai Mokesčiai, Komunalinės Paslaugos, Komunaliniai, Daugiabučio Administravimas, Namo Administravimas, Namų Bendrija, Vandentiekis, Atliekų Tvarkymas',
    'Steuern & Abgaben':
      'Valstybinė Mokesčių Inspekcija, Mokesčių Inspekcija, VMI?LT, Pajamų Mokestis, Gyventojų Pajamų Mokestis, Turto Mokestis, Žemės Mokestis',
    'Strom & Gas':
      'Elektra?, Elektros Energija, Elektros Energijos, Gamtinės Dujos, Šilumos Energija, Šilumos Tinklai',
    'Internet & Telefon': 'Šviesolaidis, Interneto Paslaugos',
    Mobilfunk: 'Mobilusis Ryšys, Mobiliojo Ryšio',
    Versicherungen: 'Draudimas, Draudimo, Draudimo Įmoka',
  },
  pl: {
    Gehalt: 'Wynagrodzenie, Wynagrodzenia, Pensja?, Pobory?',
    'Rente & Pension': 'Emerytura, Emerytury, Renta?',
    Kindergeld: 'Świadczenie Wychowawcze, Zasiłek Rodzinny',
    'Staatliche Leistungen':
      'Zasiłek, Zasiłek Chorobowy, Zasiłek Macierzyński, Zasiłek dla Bezrobotnych',
    Kapitalerträge: 'Odsetki, Kapitalizacja Odsetek, Dywidenda, Dywidendy',
    Erstattungen: 'Zwrot, Zwroty, Zwrot Środków, Zwrot Podatku',
    Bargeldeinzahlung:
      'Wpłata Gotówki, Wpłata Gotówkowa, Wpłatomat, Wpłata we Wpłatomacie, Wpłata w Kasie',
    Bankgebühren: 'Opłata za Kartę, Opłata za Prowadzenie, Prowadzenie Rachunku, Prowadzenie Konta',
    Bargeld: 'Wypłata Gotówki, Wypłata Gotówkowa, Wypłata z Bankomatu, Wypłata w Bankomacie',
    Baufinanzierung: 'Kredyt Hipoteczny, Kredytu Hipotecznego, Kredyt Mieszkaniowy',
    Kredit: 'Rata Kredytu, Rata Pożyczki, Pożyczka, Pożyczki, Spłata Kredytu, Spłata Pożyczki',
    Miete: 'Czynsz, Najem Mieszkania, Wynajem Mieszkania, Odstępne',
    Wohnen:
      'Spółdzielnia Mieszkaniowa, Wspólnota Mieszkaniowa, Opłata za Mieszkanie, Wodociągi, Wywóz Śmieci, Opłata za Śmieci',
    Rundfunkbeitrag: 'Abonament RTV',
    'Steuern & Abgaben': 'Urząd Skarbowy, Podatek, Podatki, Podatek Dochodowy, Opłata Skarbowa',
    'Strom & Gas': 'Prąd?, Energia Elektryczna, Rachunek za Prąd',
    Mobilfunk: 'Doładowanie Telefonu, Telefon Komórkowy',
    Versicherungen:
      'Ubezpieczenie, Ubezpieczenia, Polisa, Składka Ubezpieczeniowa, Towarzystwo Ubezpieczeń',
  },
  cs: {
    Gehalt: 'Mzda, Mzdy, Výplata?, Plat?',
    'Rente & Pension': 'Důchod, Důchody, Starobní Důchod, Invalidní Důchod',
    Kindergeld: 'Přídavek na Dítě, Přídavky na Děti',
    'Staatliche Leistungen':
      'Podpora v Nezaměstnanosti, Úřad Práce, Rodičovský Příspěvek, Příspěvek na Bydlení, Nemocenské Dávky',
    Kapitalerträge: 'Úrok?, Úroky, Připsané Úroky, Dividenda, Dividendy',
    Erstattungen: 'Vrácení, Vratka, Vrácení Peněz, Dobropis, Refundace',
    Bargeldeinzahlung:
      'Vklad Hotovosti, Hotovostní Vklad, Vklad v Hotovosti, Vklad v Bankomatu, Vkladomat, Vklad na Pokladně',
    Bankgebühren: 'Vedení Účtu, Poplatek za Vedení, Poplatek za Výběr, Poplatek za Kartu',
    Bargeld: 'Výběr Hotovosti, Výběr v Hotovosti, Výběr z Bankomatu, Hotovostní Výběr',
    Baufinanzierung: 'Hypotéka, Hypotéky, Hypoteční Úvěr, Splátka Hypotéky',
    Kredit: 'Půjčka, Půjčky, Úvěr, Splátka Úvěru, Splátka Půjčky, Spotřebitelský Úvěr',
    Miete: 'Nájem?, Nájemné, Pronájem?, Pronájem Bytu, Podnájem',
    Wohnen:
      'Společenství Vlastníků, SVJ?CZ, Fond Oprav, Správa Domu, Bytové Družstvo, Vodné a Stočné, Vodárna, Vodárny, Odvoz Odpadu, Komunální Odpad',
    Rundfunkbeitrag: 'Televizní Poplatek, Rozhlasový Poplatek, Koncesionářský Poplatek',
    'Steuern & Abgaben':
      'Finanční Úřad, Celní Úřad, Daň?, Daň z Příjmů, Daň z Nemovitosti, Silniční Daň, Pokuta',
    'Strom & Gas': 'Elektřina?, Elektrická Energie, Plyn?, Zemní Plyn, Teplárna, Teplárny',
    Mobilfunk: 'Dobití Kreditu, Mobilní Telefon',
    Versicherungen: 'Pojištění, Pojišťovna, Pojistné, Pojistka, Povinné Ručení',
  },
  sk: {
    Gehalt: 'Mzda, Mzdy, Výplata?, Plat?, Výplata Mzdy',
    'Rente & Pension': 'Dôchodok, Dôchodky, Starobný Dôchodok, Invalidný Dôchodok, Penzia',
    Kindergeld: 'Prídavok na Dieťa, Prídavky na Deti, Rodinné Prídavky',
    'Staatliche Leistungen':
      'Dávka v Nezamestnanosti, Rodičovský Príspevok, Materská Dávka, Nemocenské Dávky, Úrad Práce, Materské?, Nemocenské?, Dávka?',
    Kapitalerträge: 'Úrok?, Úroky, Pripísané Úroky, Dividenda',
    Erstattungen: 'Vrátenie, Vrátenie Peňazí, Vrátenie Platby, Refundácia, Dobropis',
    Bargeldeinzahlung:
      'Vklad Hotovosti, Hotovostný Vklad, Vklad v Hotovosti, Vklad v Bankomate, Vklad cez Bankomat, Vkladomat',
    Bankgebühren:
      'Vedenie Účtu, Balík Služieb, Poplatok za Vedenie, Poplatok za Výber, Poplatok za Kartu',
    Bargeld: 'Výber Hotovosti, Výber v Hotovosti, Výber z Bankomatu, Hotovostný Výber',
    Baufinanzierung: 'Hypotéka, Hypotéky, Hypotekárny Úver, Splátka Hypotéky, Úver na Bývanie',
    Kredit:
      'Pôžička, Pôžičky, Úver, Splátka Úveru, Splátka Pôžičky, Spotrebný Úver, Splátka Lízingu',
    Miete: 'Nájom, Nájomné, Prenájom?, Prenájom Bytu, Podnájom',
    Wohnen:
      'Spoločenstvo Vlastníkov, Správa Bytov, Správa Domu, Fond Opráv, Bytové Družstvo, Bytový Podnik, Vodné a Stočné, Vodárne, Vodárenská Spoločnosť, Odvoz Odpadu, Komunálny Odpad',
    'Steuern & Abgaben':
      'Daňový Úrad, Finančná Správa, Colný Úrad, Daň?, Daň z Príjmov, Daň z Nehnuteľností, Miestny Poplatok, Pokuta',
    'Strom & Gas':
      'Elektrina?, Elektrická Energia, Plyn?, Zemný Plyn, Tepláreň, Tepelné Hospodárstvo',
    'Internet & Telefon': 'Optický Internet, Pevná Linka',
    Mobilfunk: 'Dobitie Kreditu, Mobilný Telefón',
    Versicherungen: 'Poistenie, Poisťovňa, Poistné, Poistka, Povinné Zmluvné Poistenie, PZP?SK',
  },
  hu: {
    Gehalt: 'Munkabér, Bérutalás, Fizetés?, Bér?, Illetmény',
    'Rente & Pension': 'Nyugdíj',
    Kindergeld: 'Családi Pótlék',
    'Staatliche Leistungen': 'Álláskeresési Járadék, Táppénz, Csecsemőgondozási Díj',
    Kapitalerträge: 'Kamat?, Kamatjóváírás, Kamatfizetés, Osztalék',
    Erstattungen: 'Visszatérítés, Pénzvisszatérítés, Visszautalás, Visszafizetés',
    Bargeldeinzahlung: 'Készpénzbefizetés, Készpénz Befizetés, Pénztári Befizetés',
    Bankgebühren:
      'Számlavezetési Díj, Számlavezetés, Kártyadíj, Tranzakciós Díj, Tranzakciós Illeték, Átutalási Díj',
    Bargeld: 'Készpénzfelvétel, Készpénz Felvétel, Pénzfelvétel',
    Baufinanzierung: 'Lakáshitel, Jelzáloghitel, Jelzálog',
    Kredit: 'Hiteltörlesztés, Törlesztőrészlet, Törlesztés, Kölcsön, Személyi Kölcsön',
    Miete: 'Lakbér, Bérleti Díj, Albérlet, Albérleti Díj',
    Wohnen: 'Közös Költség, Társasház, Vízmű, Vízművek, Vízdíj, Szemétdíj',
    'Steuern & Abgaben':
      'Adóhivatal, Gépjárműadó, Ingatlanadó, Iparűzési Adó, Személyi Jövedelemadó',
    'Strom & Gas': 'Villanyszámla, Áramdíj, Áramszámla, Földgáz, Gázszámla, Távhő',
    Mobilfunk: 'Mobilfeltöltés, Telefonszámla, Egyenlegfeltöltés',
    Versicherungen: '-Biztosítás, Biztosító, Biztosítási Díj',
  },
  sl: {
    Gehalt:
      'Plača?, Plače?, Izplačilo Plače, Nakazilo Plače, Osebni Dohodek, Regres?, Regres za Letni Dopust',
    'Rente & Pension': 'Pokojnina, Pokojnine, Pokojninsko in Invalidsko',
    Kindergeld: 'Otroški Dodatek',
    'Staatliche Leistungen':
      'Denarna Socialna Pomoč, Socialna Pomoč, Denarno Nadomestilo, Porodniško Nadomestilo, Starševsko Nadomestilo, Varstveni Dodatek, Državna Štipendija, Štipendija, Zavod za Zaposlovanje, Center za Socialno Delo',
    Kapitalerträge: 'Obresti, Pripis Obresti, Dividende',
    Erstattungen:
      'Vračilo, Vračila, Vračilo Denarja, Vračilo Dohodnine, Povračilo, Povračilo Stroškov',
    Bargeldeinzahlung: 'Polog Gotovine, Gotovinski Polog, Polog na Bankomatu, Polog Bankomat',
    Bankgebühren:
      'Vodenje Računa, Vodenje Osebnega Računa, Stroški Vodenja, Nadomestilo za Vodenje, Članarina Kartice',
    Bargeld: 'Dvig Gotovine, Gotovinski Dvig, Dvig na Bankomatu, Dvig Bankomat, Dvig?',
    Baufinanzierung: 'Stanovanjski Kredit, Hipotekarni Kredit',
    Kredit:
      'Posojilo, Obrok Kredita, Obrok Posojila, Odplačilo Kredita, Potrošniški Kredit, Obrok Lizinga',
    Miete: 'Najemnina, Najemnine, Najem?, Najem Stanovanja',
    Wohnen:
      'Upravnik, Rezervni Sklad, Obratovalni Stroški, Stanovanjski Sklad, Vodovod, Vodovod Kanalizacija, Komunala, Komunalno Podjetje, Komunalne Storitve, Odvoz Smeti',
    Rundfunkbeitrag: 'RTV Prispevek',
    'Steuern & Abgaben':
      'Finančna Uprava, FURS?SI, Dohodnina, Davek?, Davki?, Stavbnega Zemljišča, Globa?, Prispevki za Socialno Varnost',
    'Strom & Gas':
      'Elektrika?, Električna Energija, Plin?, Zemeljski Plin, Toplarna, Daljinsko Ogrevanje',
    Mobilfunk: 'Mobilna Telefonija',
    Versicherungen: 'Zavarovanje, Zavarovalnica, Zavarovalna Premija',
  },
  hr: {
    Gehalt:
      'Plaća?, Plaće?, Isplata Plaće, Redovno Primanje, Redovno Mjesečno Primanje, Božićnica, Osobni Dohodak',
    'Rente & Pension': 'Mirovina, Mirovine, Starosna Mirovina, Mirovinsko Osiguranje',
    Kindergeld: 'Doplatak za Djecu, Dječji Doplatak',
    'Staatliche Leistungen':
      'Naknada za Nezaposlene, Novčana Naknada, Rodiljna Naknada, Roditeljska Naknada, Socijalna Pomoć, Zavod za Zapošljavanje, Bolovanje, Stipendija',
    Kapitalerträge: 'Kamata?, Kamate?, Pripis Kamate, Pasivna Kamata, Dividenda',
    Erstattungen: 'Povrat, Povrat Sredstava, Povrat Novca, Povrat Poreza, Refundacija',
    Bargeldeinzahlung:
      'Uplata Gotovine, Gotovinska Uplata, Uplata na Bankomatu, Uplata Bankomat, Polaganje Gotovine',
    Bankgebühren:
      'Vođenje Računa, Naknada za Vođenje, Naknada za Podizanje, Naknada za Karticu, Članarina Kartice, Naknada za Paket',
    Bargeld:
      'Isplata Gotovine, Gotovinska Isplata, Isplata na Bankomatu, Isplata Bankomat, Podizanje Gotovine, Podizanje Novca',
    Baufinanzierung: 'Stambeni Kredit',
    Kredit:
      'Rata Kredita, Otplata Kredita, Anuitet, Zajam, Nenamjenski Kredit, Gotovinski Kredit, Rata Leasinga',
    Miete: 'Najamnina, Stanarina, Najam?, Najam Stana',
    Wohnen:
      'Pričuva, Zajednička Pričuva, Upravitelj Zgrade, Suvlasnici, Stambeno Upravljanje, Vodoopskrba, Odvodnja, Komunalne Usluge, Komunalno, Odvoz Otpada',
    Rundfunkbeitrag: 'HRT Pristojba, HRT?HR, Hrvatska Radiotelevizija, RTV Pristojba',
    'Steuern & Abgaben':
      'Porezna Uprava, Carinska Uprava, Porez, Porezi, Prirez, Državni Proračun, Komunalna Naknada, Naknada za Uređenje Voda, Prekršajna Kazna, Ministarstvo Financija',
    'Strom & Gas': 'Struja?, Račun za Struju, Plinara, Opskrba Plinom, Toplinarstvo',
    Versicherungen: 'Osiguranje, Osiguranja, Polica Osiguranja, Autoodgovornost',
  },
  ro: {
    Gehalt: 'Salariu, Salarii, Drepturi Salariale, Plată Salariu, Avans Salariu',
    'Rente & Pension': 'Pensie?, Pensii, Pensia?, Casa de Pensii',
    Kindergeld: 'Alocație de Stat, Alocația de Stat, Alocație Copii, Alocație Copil',
    'Staatliche Leistungen':
      'Indemnizație de Șomaj, Ajutor de Șomaj, Șomaj, Indemnizație Creștere Copil, Ajutor Social, Concediu Medical',
    Kapitalerträge: 'Dobândă, Dobânda, Dobânzi, Dividende',
    Erstattungen: 'Rambursare, Restituire, Returnare, Stornare',
    Bargeldeinzahlung: 'Depunere Numerar, Depunere de Numerar, Depunere Cash, Depunere ATM',
    Bankgebühren:
      'Administrare Cont, Comision de Administrare, Comision Retragere, Comision Tranzacție, Comision Transfer',
    Bargeld: 'Retragere Numerar, Retragere de Numerar, Retragere Cash, Retragere ATM',
    Baufinanzierung: 'Credit Ipotecar, Credit Imobiliar',
    Kredit:
      'Rată Credit, Rate Credit, Rambursare Credit, Împrumut, Credit de Consum, Credit Nevoi Personale',
    Miete: 'Chirie, Chirii, Chiria',
    Wohnen:
      'Asociația de Proprietari, Asociație de Proprietari, Întreținere?, Întreținere Bloc, Apă Canal, Salubritate',
    'Steuern & Abgaben':
      'ANAF, Impozit, Impozite, Impozite și Taxe, Taxe și Impozite, Taxe Locale, Trezoreria, Amendă',
    'Strom & Gas': 'Energie Electrică, Curent Electric, Gaze Naturale, Gaz Metan, Termoficare',
    Mobilfunk: 'Reîncărcare Cartelă, Telefonie Mobilă, Abonament Telefon',
    Versicherungen: 'Asigurare, Asigurări, Asigurarea, Poliță de Asigurare',
  },
  bg: {
    Gehalt: 'Заплата?, Заплати?, Работна Заплата, Трудово Възнаграждение, Възнаграждение',
    'Rente & Pension': 'Пенсия, Пенсии',
    Kindergeld: 'Детски Надбавки, Помощ за Дете, Семейни Помощи',
    'Staatliche Leistungen':
      'Обезщетение за Безработица, Обезщетение, Социална Помощ, Социални Помощи, Майчинство',
    Kapitalerträge: 'Лихва, Лихви, Дивидент, Дивиденти',
    Erstattungen: 'Възстановяване, Възстановена Сума, Връщане, Върната Сума',
    Bargeldeinzahlung:
      'Вноска в Брой, Внасяне в Брой, Вноска на Каса, Внасяне на Каса, Касова Вноска, Вноска на АТМ, Вноска АТМ',
    Bankgebühren:
      'Такса Обслужване, Такса за Обслужване, Обслужване на Сметка, Месечна Такса Сметка, Такса Поддръжка, Такса Теглене, Такса Превод, Такса за Превод, Такса Карта',
    Bargeld: 'Теглене, Теглене в Брой, Теглене на Каса, Теглене на АТМ, Теглене АТМ',
    Baufinanzierung: 'Ипотечен Кредит, Ипотека, Жилищен Кредит',
    Kredit:
      'Потребителски Кредит, Погасяване на Кредит, Погасяване Кредит, Вноска по Кредит, Вноска Кредит, Погасителна Вноска, Заем?, Лизингова Вноска',
    Miete: 'Наем?, Наеми?',
    Wohnen: 'Етажна Собственост, Домоуправител, Такса Вход, Поддръжка Вход, Водоснабдяване, ВиК?BG',
    'Steuern & Abgaben':
      'Национална Агенция за Приходите, НАП?BG, Данък, Данъци, Местни Данъци, Такса Смет, Осигуровки, Глоба?',
    'Strom & Gas': 'Електроенергия, Електричество?, Топлофикация, Природен Газ',
    Mobilfunk: 'Мобилен Телефон, Мобилни Услуги, Телефонна Сметка',
    Versicherungen:
      'Застраховка, Застраховки, Застраховане, Застрахователна, Гражданска Отговорност',
  },
  el: {
    Gehalt: 'Μισθός, Μισθού, Μισθοδοσία, Μισθοδοσίας, Αποδοχές',
    'Rente & Pension': 'Σύνταξη, Σύνταξης, Συντάξεις, Κύρια Σύνταξη, Επικουρική Σύνταξη',
    Kindergeld: 'Επίδομα Παιδιού, Επίδομα Παιδιών, Επίδομα Τέκνων, Επίδομα Γέννησης',
    'Staatliche Leistungen':
      'Επίδομα, Επιδόματα, Επίδομα Ανεργίας, Επίδομα Στέγασης, Επίδομα Θέρμανσης, Εγγυημένο Εισόδημα',
    Kapitalerträge: 'Τόκοι, Τόκος, Τόκων, Πιστωτικοί Τόκοι, Μέρισμα, Μερίσματα',
    Erstattungen: 'Επιστροφή, Επιστροφή Χρημάτων, Επιστροφή Φόρου',
    Bargeldeinzahlung: 'Κατάθεση Μετρητών, Κατάθεση ΑΤΜ, Κατάθεση σε ΑΤΜ, Κατάθεση Μετρητοίς',
    Bankgebühren:
      'Έξοδα Τήρησης, Τήρηση Λογαριασμού, Έξοδα Κίνησης, Έξοδα Συναλλαγής, Προμήθεια Συναλλαγής, Έξοδα Μεταφοράς, Έξοδα Εμβάσματος, Προμήθεια Ανάληψης, Χρεωστικοί Τόκοι',
    Bargeld: 'Ανάληψη, Ανάληψη Μετρητών, Ανάληψη ΑΤΜ, Ανάληψη από ΑΤΜ, Αναλήψεις',
    Baufinanzierung: 'Στεγαστικό Δάνειο, Στεγαστικού Δανείου',
    Kredit: 'Δάνειο, Δανείου, Δόση Δανείου, Καταναλωτικό Δάνειο, Πληρωμή Δανείου',
    Miete: 'Ενοίκιο, Ενοίκια, Ενοικίου, Μίσθωμα, Μισθώματα',
    Wohnen:
      'Κοινόχρηστα, Koinoxrista, Κοινοχρήστων, Διαχείριση Πολυκατοικίας, Ύδρευση, Ύδρευσης, Λογαριασμός Νερού, ΔΕΥΑ?GR',
    'Steuern & Abgaben':
      'ΑΑΔΕ?GR, ΕΝΦΙΑ, Φόρος?, Φόρου?, Φόροι?, Φόρος Εισοδήματος, Εφορία, ΔΟΥ?GR, Τέλη Κυκλοφορίας, Δημοτικά Τέλη, Τμήμα Φορολογίας, Πρόστιμο, Ασφαλιστικές Εισφορές',
    'Strom & Gas':
      'Ρεύμα?, Ηλεκτρικό Ρεύμα, Λογαριασμός Ρεύματος, Ηλεκτρική Ενέργεια, Φυσικό Αέριο, Πετρέλαιο Θέρμανσης',
    'Internet & Telefon': 'Σταθερή Τηλεφωνία',
    Mobilfunk: 'Κινητή Τηλεφωνία, Καρτοκινητό, Λογαριασμός Κινητού',
    Versicherungen: 'Ασφάλεια?, Ασφάλεια Αυτοκινήτου, Ασφαλιστική, Ασφαλιστήριο, Ασφάλιστρα',
  },
}
// Offices that pay pensions and benefits and collect contributions. The purpose says more than their
// name, so that only counts without it.
export const offices =
  "Österreichische Gesundheitskasse, ÖGK?AT, SVS?AT, BVAEB, Caisse d'Allocations Familiales, CAF?FR, INPS, INSS, Seguridad Social, TGSS, Segurança Social, SVB?NL, UWV, RVA?BE, Ausgleichskasse, Försäkringskassan, Folkpensionsanstalten, Kela?FI, Kansaneläkelaitos, Sotsiaalkindlustusamet, Töötukassa, VSAA, Sociālās Apdrošināšanas Aģentūra, Sodra?LT, Socialinio Draudimo Fondo, ZUS?PL, Zakład Ubezpieczeń Społecznych, ČSSZ, Správa Sociálního Zabezpečení, Sociálna Poisťovňa, Udbetaling Danmark, NAV?NO, Magyar Államkincstár, НОИ?BG, Национален Осигурителен Институт, ΕΦΚΑ?GR, ΟΠΕΚΑ?GR, ΔΥΠΑ"
// Taxes that a bank keeps back from interest, dividends and sales. A credit that names them is what is
// left, so they only count in a debit.
export const keptBack =
  'Kapitalertragsteuer, Kapitalertragssteuer, KapSt?DE, KapESt?DE, KESt?AT DE, Abgeltungsteuer, Abgeltungssteuer, Solidaritätszuschlag, SolZ?DE, Vorabpauschale, Quellensteuer, Verrechnungssteuer'
// The first or last word of a fee that the bank takes itself. With anybody on the other side it can be
// any fee.
export const fees =
  'Entgelt, Entgelte, Gebühr, Gebühren, Spesen, Fee, Fees, Charge, Charges, Frais, Cotisation, Commission, Commissions, Commissione, Commissioni, Canone, Spese, Comisión, Comisiones, Comissão, Comissões, Kosten, Provisie, Gebyr, Avgift, Teenustasu, Komisija, Mokestis, Opłata, Prowizja, Poplatek, Poplatky, Poplatok, Díj, Jutalék, Provizija, Nadomestilo, Stroški, Naknada, Comision, Comisioane, Такса, Комисиона, Προμήθεια, Έξοδα'
// These contain words from above and mean something else.
export const otherMeanings =
  'Rent a Car, Rent Car, Car Rent, Rent a Bike, Alquiler de Coches, Alquiler de Coche, Alquiler de Vehículos, Alquiler Vehículo, Alquiler de Bicicletas, Alquiler de Motos, Alquiler Furgoneta, Pension Alimentaire, Pensión Alimenticia, Pensión de Alimentos, Pensão de Alimentos, Pensie Alimentară, Pensie de Întreținere, Centro Prelievi, Prelievo Sangue, Pago Seguro, Pagos Seguros, Compra Segura, Huur Auto, Vuokra Auto, Bankomat Zahlung, Bankomat Kasse, Bankomat Kassa, Bankomat Karte, Interest Free, Interest Rate'
// The months in the same languages, in small letters and without accents.
export const months =
  'january february march july september october november december januar februar marz mai juni ' +
  'juli oktober dezember janvier fevrier mars juin juillet aout septembre octobre novembre ' +
  'decembre gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre ' +
  'dicembre enero febrero abril mayo junio septiembre octubre noviembre diciembre janeiro ' +
  'fevereiro maio junho julho setembro outubro novembro dezembro januari februari maart mei ' +
  'augustus maj augusti marts desember tammikuu tammikuuta helmikuu helmikuuta maaliskuu ' +
  'maaliskuuta huhtikuu huhtikuuta toukokuu toukokuuta kesakuu kesakuuta heinakuu heinakuuta ' +
  'elokuu elokuuta syyskuu syyskuuta lokakuu lokakuuta marraskuu marraskuuta joulukuu ' +
  'joulukuuta jaanuar veebruar aprill juuni juuli oktoober detsember janvaris februaris aprilis ' +
  'maijs junijs julijs augusts septembris oktobris novembris decembris sausis sausio vasaris ' +
  'vasario kovas kovo balandis balandzio geguze geguzes birzelis birzelio liepa liepos ' +
  'rugpjutis rugpjucio rugsejis rugsejo spalis spalio lapkritis lapkricio gruodis gruodzio ' +
  'styczen stycznia luty lutego marzec kwiecien kwietnia czerwiec czerwca lipiec lipca sierpien ' +
  'sierpnia wrzesien wrzesnia pazdziernik pazdziernika listopad listopada grudzien grudnia ' +
  'leden ledna unor unora brezen brezna duben dubna kveten kvetna cerven cervna cervenec ' +
  'cervence srpen srpna zari rijen rijna listopadu prosinec prosince januara februara marec ' +
  'aprila septembra oktobra novembra decembra marcius majus junius julius augusztus szeptember ' +
  'ianuarie februarie martie aprilie iunie iulie septembrie octombrie noiembrie decembrie junij ' +
  'julij avgust sijecanj sijecnja veljaca veljace ozujak ozujka travanj travnja svibanj svibnja ' +
  'lipanj lipnja srpanj srpnja kolovoz kolovoza rujan rujna studeni studenoga prosinac prosinca ' +
  'януари февруари март април маи юни юли август септември октомври ноември декември ιανουαριου ' +
  'ιανουαριος φεβρουαριου φεβρουαριος μαρτιου μαρτιος απριλιου απριλιος μαιου μαιος ιουνιου ' +
  'ιουνιος ιουλιου ιουλιος αυγουστου αυγουστος σεπτεμβριου σεπτεμβριος οκτωβριου οκτωβριος ' +
  'νοεμβριου νοεμβριος δεκεμβριου δεκεμβριος'
// These are first names or ordinary words as well.
export const unclearMonths =
  'april august augusta avril jul jula julija julio jun juna june maja marca marco mart may jan ' +
  'janv ene gen feb febr fev mar apr abr avr mag giu lug juil aug ago sep sept set oct okt ott ' +
  'out nov dec dez dic'
