// The directory of merchants, and the ones the user added or changed.
import { special } from './category-names.mjs'
import { t } from './language.mjs'

// The first spelling is the display name. Other spellings are bank statement aliases.
const directory = {
  Lebensmittel:
    "REWE|Rewe Markt;EDEKA|E Center;Lidl;ALDI Süd|Aldi Sud;ALDI Nord;ALDI;Kaufland;Netto Marken-Discount|Netto MD;Penny;Norma;tegut;Globus Markthalle;denn's Biomarkt|denns;Alnatura;Bio Company;basic Bio;Marktkauf;famila;Hit Markt;Combi Markt;Konsum Leipzig;Konsum Dresden;nahkauf;Mein Real;Scheck-in;Picnic;Knuspr;Flink SE;flaschenpost;Getränke Hoffmann;FRISTO;Trinkgut;Durstexpress;Kamps;BackWerk;Junge Die Bäckerei;Ditsch;Le Crobag;Der Beck;BackFactory;Wiener Feinbäcker;Bäckerei Müller;Bäckerei Schmitt;Hofpfisterei;Bäckerei Ihle;Wünsche Backwaren;Bäckerei Schäfer;Bäckerei Sehne;Bäckerei K&U;Bäcker Görtz;Bäcker Peter;Steinecke;Zeit für Brot;BrotHaus;VollCorner;Ebl Naturkost;V-Markt;Orterer;HIT Handelsgruppe;HelloFresh;Marley Spoon;KoRo",
  Restaurants:
    "McDonald's|Mc Donalds|McDonald|McDonalds Deutschland;Burger King|Burgerking;KFC|Kentucky Fried Chicken;Subway;Starbucks;Costa Coffee;Coffee Fellows;Dunkin' Donuts|Dunkin;Espresso House;Vapiano;L'Osteria|L Osteria;Hans im Glück;Peter Pane;Five Guys;Nordsee GmbH;Dean & David;Domino's Pizza|Dominos;Pizza Hut;Call a Pizza;burgerme;Sausalitos;Enchilada;Extrablatt;Block House;Maredo;The Ash;ALEX Gaststätten;Hard Rock Cafe;Wienerwald;Kochlöffel;WonderWaffel;Chidoba;Jim Block;Royal Donuts;Yorma's;Pommes Freunde;Frittenwerk;Lieferando|Takeaway.com;Wolt;Uber Eats|UberEats|Uber Trip Eats;Deliveroo;Foodora;Just Eat;Mundfein;Lieferservice.de;Smashburger;Taco Bell;Chipotle;Pret A Manger;Sushi Circle;Cotidiano;Bavaria Alm;Café del Sol;Schnitzelhaus;Asia Gourmet;Aposto;Pizza Max",
  Streaming:
    'Spotify;Netflix;Disney+|Disney Plus|Disneyplus;Amazon Prime Video|Prime Video|PrimeVideo|AMZN Prime Video|AMZN Digital Prime Video;Amazon Music;Apple Music;Apple TV+|Apple TV Plus;YouTube Premium|YouTube Music|YouTubePremium;TIDAL;Deezer;DAZN;Crunchyroll;WOW TV|Wowtv;Sky Deutschland|Sky Ticket;Paramount+|Paramount Plus;RTL+|RTL Plus;Joyn;Audible;SoundCloud;Qobuz;Napster;waipu.tv;Zattoo;MagentaTV;Maxdome;MUBI;HBO Max;Discovery+;Rakuten TV;BritBox;Vimeo;Skoobe;Podimo;BookBeat;Storytel',
  'KI-Abos':
    'Anthropic|Claude.ai|Claude Pro|Claude Max;OpenAI|Open AI|ChatGPT|Chat GPT;Ollama;Perplexity|Perplexity.ai;Mistral AI;Cursor|Cursor.com|Anysphere;Midjourney;ElevenLabs;DeepSeek;Hugging Face;Google Gemini|Gemini Advanced;GitHub Copilot;Microsoft Copilot;xAI|Grok AI;Runway AI;Stable Diffusion;Suno AI;Krea AI;Lovable.dev;Replit;Jasper AI;DeepL;Stability AI',
  Software:
    'GitHub;GitLab;JetBrains;Adobe;Microsoft 365|Office 365|MSFT 365;Notion.so|Notion Labs;Canva;Figma;Bitwarden;1Password;Grammarly;Atlassian;Slack;Zoom.us;TeamViewer;Affinity Designer;Autodesk;Todoist;Obsidian.md;Proton Pass;Malwarebytes;NordPass;ESET;Kaspersky;NortonLifeLock;Microsoft Store;Apple App Store;Google Play;Setapp;Parallels;WinRAR;Ableton;Procreate;Wondershare',
  'Hosting & Server':
    'Hetzner|Hetzner Online;Google Cloud;DigitalOcean;Cloudflare;OVH|OVHcloud;netcup;Contabo;Linode;Vultr;Scaleway;Amazon Web Services|AWS EMEA;IONOS;STRATO;Hostinger;Vercel;Render.com;Host Europe;ALL-INKL;Uberspace;Dogado;Webgo;Microsoft Azure;Oracle Cloud;Heroku;Netlify;Supabase;Backblaze;Fastly;Bunny.net;Railway.app;Docker Inc;NameSilo;Namecheap;GoDaddy;United Domains;Porkbun;domainfactory;InterNetX;Gandi.net;INWX;Domain Offensive;Dynadot;Sedo',
  'Digitale Dienste':
    'Apple Services|Apple.com/bill;Dropbox;Google One;iCloud|Apple iCloud;Microsoft OneDrive;NordVPN;Proton VPN;Surfshark;Mullvad;ExpressVPN;CyberGhost;Patreon;AllDebrid;Real-Debrid;Newshosting;Brave.com;WeTransfer;MEGA.nz;Infuse;Plex Pass',
  'Bus & Bahn':
    'Deutsche Bahn|DB Vertrieb|DB Fernverkehr|DB Regio|DB Reisezentrum|DB Navigator;BVG|Berliner Verkehrsbetriebe;MVV;MVG|Münchner Verkehrsgesellschaft;VBB;VGN;VAG Nürnberg;HVV;Hamburger Hochbahn;KVB;VVS;VRR;RMV;FlixBus;FlixTrain;ÖBB;SBB;Eurostar;SNCF;Rheinbahn;Ruhrbahn;Leipziger Verkehrsbetriebe|LVB;Dresdner Verkehrsbetriebe|DVB AG;ÜSTRA;KVV|Karlsruher Verkehrsverbund;VRS|Verkehrsverbund Rhein-Sieg',
  'Taxi & Sharing':
    'Uber|Uber Trip;Bolt.eu;Free Now|Freenow;nextbike;Lime Bike;Tier Mobility;Voi Technology;Sixt;Europcar;Hertz;Miles Mobility;Share Now;Cambio Carsharing',
  'Tanken & Laden':
    'Aral;Shell;Esso;TotalEnergies;JET Tankstelle;AVIA;Agip;OMV;Orlen;Westfalen Tankstelle;HEM Tankstelle;Star Tankstelle;EnBW mobility+;IONITY;Tesla Supercharger',
  Auto: 'EasyPark;Parkster;APCOA;Contipark;ATU Auto;Carglass;TÜV Süd;TÜV Nord;DEKRA;ADAC;ACE Auto Club Europa|Auto Club Europa;AvD Automobilclub|Automobilclub von Deutschland',
  Shopping:
    'Amazon|AMZN|AMZ Marketplace|Amazon.de|AMZN Mktp DE;Otto.de|Otto Versand;Nike;Adidas;Puma;Decathlon;Intersport;SportScheck;Galaxus;eBay;Etsy;AliExpress;Temu;Kleinanzeigen.de;Tchibo;Woolworth;TEDi;Action Deutschland;Breuninger;Galeria Kaufhof;Karstadt;Müller Handels;Bergfreunde;Globetrotter;Thomann;Pandora Jewelry;Douglas;Sephora;Flaconi;Fielmann;Mister Spex',
  Bekleidung:
    "Zalando;About You;ASOS;H&M;C&A;Zara;Mango;Uniqlo;Primark;New Yorker;Peek & Cloppenburg;TK Maxx;Deichmann;Snipes;SHEIN;Vinted;Kik Textilien;Takko;Ernsting's family;Bonprix;Levi's;Engelbert Strauss",
  Elektronik:
    'MediaMarkt|Media Markt;Saturn;Apple Store;Cyberport;Notebooksbilliger;Alternate;Mindfactory;Conrad Electronic;Coolblue;Samsung Electronics',
  'Bücher & Zeitungen': 'Hugendubel;Thalia',
  Drogerie:
    'dm|dm drogerie markt|dm-drogeriemarkt;Rossmann;Müller Drogerie;Budni|Budnikowsky;Rituals',
  Friseur: 'Klier;Super Cut;HairExpress;Haarwerk',
  Kinder: 'JAKO-O;myToys;BabyOne;Smyths Toys;tausendkind',
  // Those that offer both count as mobile unless the purpose names the connection at home.
  Mobilfunk:
    'Deutsche Telekom|Telekom Deutschland|Telekom;Vodafone;O2|Telefónica|Telefonica Germany;1&1;congstar;freenet;ALDI TALK;Lidl Connect;sim.de;Blau.de;winsim;Drillisch;SIMon mobile;Otelo;Klarmobil;Lebara;Lycamobile;fraenk',
  'Internet & Telefon': 'Gigaset;Deutsche Glasfaser;NetCologne;M-net;PYUR;EWE TEL',
  'Baumarkt & Einrichtung':
    'IKEA;OBI;Hornbach;Bauhaus;toom Baumarkt;Hagebau;Globus Baumarkt;Poco Einrichtung;XXXLutz;JYSK;Mömax;Roller Möbel;Möbel Kraft;Höffner;Porta Möbel;Westwing;Home24;Hellweg;Bauzentrum;Dehner;Pflanzen Kölle',
  'Strom & Gas':
    'Vattenfall;E.ON;EnBW;Octopus Energy;Tibber;Eprimo;LichtBlick;Naturstrom;Bürgerwerke|Burgerwerke;Yello Strom;Green Planet Energy|Greenpeace Energy;Mainova;RheinEnergie;EWE Energie;Stadtwerke München;enviaM|envia Mitteldeutsche Energie;SachsenEnergie|DREWAG;N-ERGIE;MVV Energie;E wie Einfach;Polarstern Energie;ExtraEnergie;Ostrom;Rabot Energy;badenova',
  Gaming:
    'Steam|Steamgames|Steampowered;PlayStation|PlayStation Network;Nintendo;Xbox;Epic Games;GOG.com;Humble Bundle;Battle.net;Twitch;Riot Games;Ubisoft;Electronic Arts;Rockstar Games;Blizzard Entertainment;Roblox;GameStop;Minecraft;Driffle',
  Kino: 'CinemaxX;CineStar;UCI Kino;Kinopolis',
  Freizeit: 'Europa-Park;Phantasialand;Movie Park;Legoland;Therme Erding;Komoot',
  Sport:
    'McFIT;FitX;clever fit;Fitness First;John Reed;Urban Sports Club;Wellpass;Fitseveneleven;RSG Group;Kieser Training;INJOY;Holmes Place;Mrs.Sporty|MrsSporty;Bodystreet;Hansefit;ClassPass;Strava;Freeletics;Peloton',
  Urlaub:
    'Booking.com;Airbnb;Expedia;Hotels.com;HRS.de;Trivago;TUI Deutschland;Lufthansa;Eurowings;Ryanair;easyJet;Condor Flugdienst;Turkish Airlines;Air France;British Airways;KLM;Emirates;Wizz Air;Motel One;Premier Inn;Marriott;Hilton;Accor;ibis Hotel;AIDA Cruises;Mein Schiff',
  Gesundheit: 'Apollo Optik',
  Apotheke:
    'Shop Apotheke|Shop-Apotheke;DocMorris;Medpex;Aponeo;Sanicare;Redcare Pharmacy;mycare|mycare.de;apo.com',
  'Arzt & Behandlung': 'Doctolib',
  'Futter & Tierbedarf': 'Fressnapf;Zooplus;Das Futterhaus;ZooRoyal;Futterfreund;Bitiba',
  Bildung:
    'Udemy;Coursera;Skillshare;Duolingo;Babbel;LinkedIn Learning;Blinkist;MasterClass;DataCamp;Codecademy;Busuu',
  Veranstaltungen: 'Eventim;Ticketmaster;Reservix;Ticket.io;DICE.fm;Konzertkasse',
  Versicherungen:
    'Allianz;HUK Coburg|HUK24;AXA;Zurich Versicherung;ERGO Versicherung;Generali;Barmenia;Gothaer;Debeka;DEVK;R+V Versicherung;Signal Iduna;CosmosDirekt;HanseMerkur;Württembergische Versicherung;Getsafe;Techniker Krankenkasse|Die Techniker;AOK;BARMER|Barmer Ersatzkasse;DAK-Gesundheit|DAK Gesundheit;IKK classic;KKH|Kaufmännische Krankenkasse;hkk Krankenkasse|hkk;HEK Hanseatische Krankenkasse;Knappschaft;SBK Siemens-Betriebskrankenkasse|Siemens-Betriebskrankenkasse;mhplus Krankenkasse|mhplus;Mobil Krankenkasse;Audi BKK;BKK firmus;energie-BKK;DKV Deutsche Krankenversicherung;Continentale;Hallesche Krankenversicherung;Alte Leipziger;LVM Versicherung;VHV Versicherung;Provinzial;SV SparkassenVersicherung;Nürnberger Versicherung;Helvetia;Volkswohl Bund',
  Sparen:
    'Scalable Capital;Robinhood|Robinhood Europe;Trade Republic;flatex|flatexDEGIRO;Smartbroker;justTRADE;finanzen.net zero;Interactive Brokers;eToro;WeltSparen|Raisin Bank;Growney;Quirion;Bitpanda;Bitvavo;Coinbase;Binance;Kraken.com|Payward;Bausparkasse Schwäbisch Hall|Schwäbisch Hall;LBS Landesbausparkasse|Landesbausparkasse;Wüstenrot Bausparkasse;Vanguard',
  Spenden:
    'Pro Asyl;Ärzte ohne Grenzen|Arzte ohne Grenzen|Medecins sans Frontieres;UNICEF;WWF;Greenpeace;Amnesty International;NABU;SOS-Kinderdorf;Brot für die Welt|Brot fur die Welt;Welthungerhilfe;Aktion Deutschland Hilft;Plan International;Save the Children;Misereor;betterplace;GoFundMe;Campact;Sea-Watch;Wikimedia',
  // The names of some unions contain words of other categories, such as "Bahn".
  Mitgliedschaft:
    'ver.di|Vereinte Dienstleistungsgewerkschaft;IG Metall;IG BCE;IG BAU|IG Bauen-Agrar-Umwelt;Eisenbahn- und Verkehrsgewerkschaft;Gewerkschaft NGG|Gewerkschaft Nahrung-Genuss-Gaststätten;Marburger Bund;Sozialverband VdK;Sozialverband Deutschland|SoVD;CDU;CSU;SPD;FDP;AfD;Bündnis 90|Bundnis 90|Die Grünen;Die Linke Landesverband|Die Linke Kreisverband|Partei Die Linke;Volt Deutschland;Bündnis Sahra Wagenknecht',
  Rundfunkbeitrag:
    'Rundfunkbeitrag|ARD ZDF Deutschlandradio Beitragsservice|Rundfunk ARD ZDF DRadio',
  Sonstiges:
    'Deutsche Post|Deutsche Post AG;DHL|DHL Paket;Hermes Germany|myHermes|Hermes Logistik;DPD Deutschland|DPD;GLS Paket|General Logistics Systems;UPS Deutschland|United Parcel Service;CHECK24',
}

export function normalizeShop(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ü/g, 'ue')
    .replace(/ö/g, 'oe')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .replace(/\+/g, ' plus ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
// Some lists share a category. Their own name stays as the kind, for subscription checks.
const sharedCategories = {
  'KI-Abos': 'Digitale Dienste',
  Software: 'Digitale Dienste',
}
const catalogue = Object.entries(directory).flatMap(([kind, list]) =>
  list.split(';').map((entry) => {
    const [name, ...aliases] = entry.split('|')
    const cat = sharedCategories[kind] || kind
    return { id: normalizeShop(name), name, aliases, cat, kind, brand: name }
  }),
)
const shopIndexes = new WeakMap()
const defaultShops = {}
export function shopIndex(s) {
  const custom = s.shops || defaultShops
  if (shopIndexes.has(custom)) return shopIndexes.get(custom)
  const names = new Map(),
    list = [],
    hits = new WeakMap(),
    byName = new Map() // The same partners come again and again.
  const add = (shop) => {
    list.push(shop)
    for (const name of [shop.name, ...shop.aliases]) {
      const token = normalizeShop(name)
      if (token) names.set(token, shop)
    }
  }
  for (const item of catalogue) {
    const override = Object.hasOwn(custom, item.id) && custom[item.id]
    add(override ? { ...override, id: item.id, brand: item.name, edited: true } : item)
  }
  for (const [id, item] of Object.entries(custom))
    if (id.startsWith('@')) add({ ...item, id, edited: true, brand: '' })
  const depths = new Map()
  for (const name of names.keys()) {
    const parts = name.split(' ')
    depths.set(parts[0], Math.max(depths.get(parts[0]) || 0, parts.length))
  }
  function scan(text) {
    const parts = normalizeShop(text).split(' ')
    for (let i = 0; i < parts.length; i++) {
      const depth = depths.get(parts[i])
      if (!depth) continue
      for (let j = Math.min(parts.length, i + depth); j > i; j--) {
        const found = names.get(parts.slice(i, j).join(' '))
        if (found) return found
      }
    }
  }
  function lookup(r) {
    const old = hits.get(r)
    if (old && old.name === r.name && old.note === r.note) return old.shop
    if (!byName.has(r.name)) byName.set(r.name, scan(r.name))
    const shop = byName.get(r.name) || scan(r.note)
    hits.set(r, { name: r.name, note: r.note, shop })
    return shop
  }
  const index = { list, names, lookup }
  shopIndexes.set(custom, index)
  return index
}
export function findShop(r, s) {
  return shopIndex(s).lookup(r)
}
export function changeShop(s, id, name, cat, aliases) {
  const index = shopIndex(s)
  const old = index.list.find((item) => item.id === id)
  name = name.trim()
  const terms = [name, ...aliases.map((x) => x.trim()).filter(Boolean)]
  // Retain the former name so a rename still matches older statements.
  if (old && normalizeShop(old.name) !== normalizeShop(name)) terms.push(old.name)
  if (old?.brand && normalizeShop(old.brand) !== normalizeShop(name)) terms.push(old.brand)
  for (const text of terms) {
    const token = normalizeShop(text),
      owner = index.names.get(token)
    if (
      token.length < 2 ||
      text.length > 90 ||
      /^(paypal|klarna|sumup|stripe|visa|mastercard|kartenzahlung|lastschrift)$/.test(token)
    )
      throw Error(t('Please enter a distinctive merchant name.'))
    if (owner && owner.id !== id) throw Error(t('Already taken by {name}.', { name: owner.name }))
  }
  if (!cat || cat === special.transfer) throw Error(t('Please choose a suitable category.'))
  const item = {
    name,
    cat,
    aliases: [...new Set(terms.slice(1).filter((x) => normalizeShop(x) !== normalizeShop(name)))],
  }
  id ||= '@' + normalizeShop(name)
  s.shops = { ...s.shops, [id]: item }
  return id
}
export function removeShop(s, id) {
  s.shops = { ...s.shops }
  delete s.shops[id]
  delete s.tags['shop:' + id]
  setShopImage(s, id, '')
}
// The user's own picture of a merchant, as a data: address. It is kept apart from the rules,
// because a merchant with a rule of its own is categorized by that rule alone.
export function setShopImage(s, id, image) {
  if (image) s.shopImages = { ...s.shopImages, [id]: image }
  else if (s.shopImages) delete s.shopImages[id]
}

// Merchant category codes are independent of bank transaction codes.
const mccGroups = {
  Lebensmittel: '5411 5422 5441 5451 5462 5499 5921',
  Restaurants: '5811 5812 5813 5814',
  'Bus & Bahn': '4111 4112 4131',
  'Taxi & Sharing': '4121 7512',
  'Tanken & Laden': '5541 5542 5552',
  Auto: '4784 7523 7538 7542',
  Mobilität: '4789',
  Fahrrad: '5940',
  Urlaub: '4511 4722 7011',
  Apotheke: '5912',
  'Arzt & Behandlung': '8011 8021 8042 8062',
  Drogerie: '7298',
  Friseur: '7230',
  Bekleidung: '5611 5621 5641 5651 5661 5691',
  Elektronik: '5732',
  Shopping: '5311 5331 5399',
  Tierarzt: '0742',
  'Futter & Tierbedarf': '5995',
  Sport: '7997',
  Mitgliedschaft: '8641 8699',
  Kino: '7832',
  Gaming: '5816',
  Mobilfunk: '4814',
  'Bücher & Zeitungen': '5942 5994',
  Bildung: '8220',
  Bargeld: '6010 6011',
  Sparen: '6211',
  'Steuern & Abgaben': '9222 9311',
  Spenden: '8398',
}
const merchantCodes = new Map(
  Object.entries(mccGroups).flatMap(([cat, codes]) => codes.split(' ').map((code) => [code, cat])),
)
export function mccCategory(code) {
  return merchantCodes.get(String(code))
}

// File name of a merchant icon in web/shops/.
export const shopSlug = (name) =>
  normalizeShop(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

// Names in capitals only are easier to read without them.
export const calmName = (name) =>
  name === name.toUpperCase()
    ? name.replace(/\p{L}{3,}/gu, (w) => w[0] + w.slice(1).toLowerCase())
    : name
export function paymentTitle(name) {
  const stripped = name
    .replace(/^(?:(?:visa|mastercard)\s+)?(?:sumup|paypal|stripe)\s*\*+\s*/i, '')
    .trim()
  return !stripped || stripped === name ? name : calmName(stripped)
}
