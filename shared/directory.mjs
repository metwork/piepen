// The merchants Piepen knows, by country and category. The first spelling is the display name, the
// others are how bank statements write it. A name counts in every country, wherever it is listed.
//
// Names that are also a word, a person or another merchant somewhere have a "?". They only count at
// the start of a booking's name, and only for purchases in the country they are listed under or in
// the ones that follow the "?". With "?!" they count in all countries but the ones that follow.
export const everywhere = 'everywhere'
export const directory = {
  // Merchants in many countries.
  [everywhere]: {
    Lebensmittel:
      'Lidl;ALDI;Kaufland;Penny;HelloFresh;SPAR?AT BE BG CH CY CZ ES FR GB GR HR HU IE IT MT NL NO PL PT RO SI|SPAR Express|SPAR Gourmet|SPAR Market|SPAR City|SPAR dankt|INTERSPAR|EUROSPAR|DESPAR;Carrefour;Auchan;Intermarché;E.Leclerc|Leclerc?ES FR LU PL PT SI|Centre Leclerc;Tesco;Coop?CH CZ EE GB HU IT NL NO SE SK|Ipercoop|Unicoop|Coop Alleanza;Costco;Selgros;Makro?BE CZ ES NL PL PT SK;7-Eleven|7Eleven;Too Good To Go',
    Restaurants:
      "McDonald's|Mc Donalds|McDonald|McDonalds Deutschland;Burger King|Burgerking;KFC|Kentucky Fried Chicken;Subway;Starbucks;Costa Coffee;Dunkin' Donuts|Dunkin;Espresso House;Vapiano;L'Osteria|L Osteria;Five Guys;Domino's Pizza|Dominos;Pizza Hut;Hard Rock Cafe;Wolt;Uber Eats|UberEats|Uber Trip Eats;Deliveroo;Foodora;Bolt Food;Just Eat|JustEat;Smashburger;Taco Bell;Chipotle;Pret A Manger|Pret?GB;Papa Johns;TGI Fridays;Popeyes;Krispy Kreme;Tim Hortons;Quick?BE FR LU;Hesburger;Telepizza;Autogrill;Le Pain Quotidien;Joe & the Juice;Exki;Glovo",
    Streaming:
      'Spotify;Netflix;Disney+|Disney Plus|Disneyplus;Amazon Prime Video|Prime Video|PrimeVideo|AMZN Prime Video|AMZN Digital Prime Video;Amazon Music;Apple Music;Apple TV+|Apple TV Plus;YouTube Premium|YouTube Music|YouTubePremium;TIDAL;Deezer;DAZN;Crunchyroll;Paramount+|Paramount Plus;Audible;SoundCloud;Qobuz;Napster;MUBI;HBO Max;Discovery+;Rakuten TV;BritBox;Vimeo;Podimo;BookBeat;Storytel',
    'KI-Abos':
      'Anthropic|Claude.ai|Claude Pro|Claude Max;OpenAI|Open AI|ChatGPT|Chat GPT;Ollama;Perplexity|Perplexity.ai;Mistral AI;Cursor|Cursor.com|Anysphere;Midjourney;ElevenLabs;DeepSeek;Hugging Face;Google Gemini|Gemini Advanced;GitHub Copilot;Microsoft Copilot;xAI|Grok AI;Runway AI;Stable Diffusion;Suno AI;Krea AI;Lovable.dev;Replit;Jasper AI;DeepL;Stability AI',
    Software:
      'GitHub;GitLab;JetBrains;Adobe;Microsoft 365|Office 365|MSFT 365;Notion.so|Notion Labs;Canva;Figma;Bitwarden;1Password;Grammarly;Atlassian;Slack;Zoom.us;TeamViewer;Affinity Designer;Autodesk;Todoist;Obsidian.md;Proton Pass;Malwarebytes;NordPass;ESET;Kaspersky;NortonLifeLock;Microsoft Store;Apple App Store;Google Play;Setapp;Parallels;WinRAR;Ableton;Procreate;Wondershare',
    'Hosting & Server':
      'Hetzner|Hetzner Online;Google Cloud;DigitalOcean;Cloudflare;OVH|OVHcloud;netcup;Contabo;Linode;Vultr;Scaleway;Amazon Web Services|AWS EMEA;IONOS;STRATO;Hostinger;Vercel;Render.com;Host Europe;ALL-INKL;Uberspace;Dogado;Webgo;Microsoft Azure;Oracle Cloud;Heroku;Netlify;Supabase;Backblaze;Fastly;Bunny.net;Railway.app;Docker Inc;NameSilo;Namecheap;GoDaddy;United Domains;Porkbun;domainfactory;InterNetX;Gandi.net;INWX;Domain Offensive;Dynadot;Sedo',
    'Digitale Dienste':
      'Apple Services|Apple.com/bill;Dropbox;Google One;iCloud|Apple iCloud;Microsoft OneDrive;NordVPN;Proton VPN;Surfshark;Mullvad;ExpressVPN;CyberGhost;Patreon;AllDebrid;Real-Debrid;Newshosting;Brave.com;WeTransfer;MEGA.nz;Infuse;Plex Pass',
    'Bus & Bahn':
      'FlixBus;FlixTrain;Eurostar|Thalys;Trainline|Thetrainline;Omio;Interrail|Eurail;Rail Europe;Arriva?!IT;RegioJet;Leo Express;European Sleeper;Transdev;Keolis',
    'Taxi & Sharing':
      'Uber|Uber Trip;Bolt?!HU|Bolt.eu|Bolt Operations;Free Now|Freenow;nextbike;Lime?!|Lime Bike|Lime Technology;Tier Mobility;Voi Technology|Voi?!CH FI IT RO;Sixt;Europcar;Hertz;Share Now|Free2move;BlaBlaCar;Dott?!IT;Donkey Republic;Cooltra;CityBee;Avis?!IT|Avis Autovermietung|Avis Budget|Avis Rent a Car;Enterprise Rent-A-Car;Budget Rent a Car;Buchbinder;Goldcar;Centauro Rent a Car;Record Go;OK Mobility;Sicily by Car;Rentalcars.com;DiscoverCars',
    'Tanken & Laden':
      'Shell;Esso;TotalEnergies|Total?BE FR LU NL|Total Access|Relais Total;AVIA;Agip;OMV;Orlen;IONITY;Tesla Supercharger;Eni?AT CH CY DE ES FR IT|Eni Station|Enilive;BP?AT CH CY ES GB GR LU NL PL PT|BP Express|BP Connect|bp pulse;Q8?BE DK ES IT LU NL PT SE|Q8 Easy|Q8easy;Circle K;MOL?CZ HR HU PL RO SI SK;Repsol|Waylet;Tamoil;Texaco;Gulf?BE EE GB LU NL SE;Lukoil;Petrol?BG HR SI|Crodux;Fastned;Allego;Electra?AT BE CH DE ES FR IT LU NL;Powerdot;Chargemap;Freshmile;Monta?DE DK GB IE NO SE;Recharge?DK FI NO SE',
    Auto: 'EasyPark;Parkster;APCOA;Carglass;Q-Park;Indigo?BE CH ES FR LU PL|Indigo Park|Parkindigo;Interparking;PayByPhone;Aimo Park;Flowbird;Parclick;Epass24;Norauto;Euromaster;Midas?AT BE CH ES FR IT LU PT',
    Fahrrad: 'Swapfiets',
    Shopping:
      'Amazon|AMZN|AMZ Marketplace|Amazon.de|AMZN Mktp DE;Nike;Adidas;Puma;Decathlon;Intersport;Galaxus;eBay;Etsy;AliExpress;Temu;Action?AT BE CH CZ DE ES FR HR IT LU NL PL PT RO SI SK|Action Deutschland;Pandora Jewelry;Douglas;Sephora;Sports Direct|SportsDirect;Flying Tiger Copenhagen|Flying Tiger|Tiger Copenhagen;Ale-Hop;Back Market;ManoMano;Rakuten;eMAG?BG HU RO;Allegro?CZ HU PL SI SK;OLX',
    Bekleidung:
      "Zalando;About You;ASOS;H&M;C&A;Zara;Mango;Uniqlo;Primark|Penneys;New Yorker;Peek & Cloppenburg;TK Maxx;Deichmann;Snipes;SHEIN;Vinted;Levi's;Pepco;Foot Locker;JD Sports;Pull & Bear|Pullandbear;Bershka;Stradivarius;Massimo Dutti;Oysho;Lefties;COS?!;ARKET;Weekday?!;& Other Stories|Other Stories;Monki;Reserved?!;Cropp?!DE;Mohito?BG CZ EE FI HU LT LV PL RO SI SK;Sinsay;CCC?!DE;Calzedonia;Intimissimi;Tezenis;OVS?!;Benetton;Desigual;Parfois;Kiabi;Tommy Hilfiger;Jack & Jones;Vero Moda;Superdry;Hunkemöller;Geox;Clarks?GB IE",
    Elektronik:
      'MediaMarkt|Media Markt|MediaWorld;Apple Store;Coolblue;Samsung Electronics;Fnac;Euronics;Expert?DE EE ES HU IT LT NL PT;Alza?CZ HU SK|Alza.cz|Alza.sk|Alza.hu;Elgiganten;Power?DK FI NO SE',
    'Bücher & Zeitungen': 'Relay?BE BG CH CZ ES FR HU IT LU PL PT RO SK;Inmedio',
    Drogerie:
      "dm|dm drogerie markt|dm-drogeriemarkt;Rossmann;Müller Drogerie;Rituals;Marionnaud;KIKO Milano|KIKO?!ES HR PT;L'Occitane;Yves Rocher;The Body Shop;Lush?!;Notino;Normal?AT CZ DK ES FI FR IE IT NL NO PT RO SE SK;Kruidvat;ICI PARIS XL;Hebe?CZ PL SK;Teta?CZ SK;Boots?GB IE;Primor?ES PT",
    Kinder: 'Smyths Toys;Prénatal?ES FR GR IT NL PT',
    // Those that offer both count as mobile unless the purpose names the connection at home.
    Mobilfunk: 'Vodafone;O2|Telefónica|Telefonica Germany;Lebara;Lycamobile',
    'Baumarkt & Einrichtung':
      'IKEA;Zara Home;OBI;Hornbach;Bauhaus;XXXLutz;JYSK;Mömax;Westwing;Home24;Leroy Merlin;Castorama;Brico Dépôt;Conforama;Maisons du Monde;Søstrene Grene;Möbelix;Lesnina;Praktiker?BG GR HU;Toolstation;STARK?DK FI;Sconto?CZ DE SK',
    'Strom & Gas': 'Vattenfall;E.ON;Octopus Energy;Tibber',
    Gaming:
      'Steam|Steamgames|Steampowered;PlayStation|PlayStation Network;Nintendo;Xbox;Epic Games;GOG.com;Humble Bundle;Battle.net;Twitch;Riot Games;Ubisoft;Electronic Arts;Rockstar Games;Blizzard Entertainment;Roblox;GameStop;Minecraft;Driffle',
    Kino: 'CinemaxX;Pathé?BE CH FR NL|Cinémas Pathé;Kinepolis;Cineplexx;Cinema City;Odeon?GB GR IE IT;Vue?GB IE NL|Vue Cinemas|Myvue;UCI Cinemas',
    Freizeit:
      'Legoland;Komoot;Disneyland Paris|Euro Disney;PortAventura|Port Aventura;Efteling;Walibi;Plopsaland|Plopsa;Madame Tussauds;GetYourGuide;Tiqets;Viator',
    Sport:
      'John Reed;Urban Sports Club;Wellpass;Holmes Place;ClassPass;Strava;Freeletics;Peloton;Basic-Fit|BasicFit;PureGym|Pure Gym;Anytime Fitness',
    Urlaub:
      'Booking.com;Airbnb;Expedia;Hotels.com;Trivago;TUI?!|TUI Deutschland|TUIfly;Lufthansa;Eurowings;Ryanair;easyJet;Turkish Airlines;Air France;British Airways;KLM;Emirates;Wizz Air;Motel One;Premier Inn;Marriott;Hilton;Accor;ibis Hotel|ibis Budget|ibis Styles;Agoda;Opodo;eDreams;Kiwi.com;lastminute.com;Vrbo;Hostelworld;Interhome;Novasol;Center Parcs;Landal;Roompot;Eurocamp;Vueling;Iberia?ES PT|Iberia Lineas Aereas|Iberia L.A.E.|Iberia Express;Air Europa;Volotea;Transavia;TAP Air Portugal|TAP Portugal|Flytap;Austrian Airlines;Swiss International Air Lines|Swiss Intl;Edelweiss Air;Brussels Airlines;Luxair;ITA Airways;Aegean Airlines;Aer Lingus;Jet2|Jet2.com|Jet2holidays;Scandinavian Airlines|flysas;Norwegian Air Shuttle|Norwegian Air|Norwegian.com|Norwegian?DK ES FI NO SE;Widerøe;Finnair;Icelandair;airBaltic|Air Baltic;LOT Polish Airlines|PLL LOT;Smartwings;TAROM;Croatia Airlines;KM Malta Airlines;Pegasus Airlines|Flypgs;SunExpress|Sun Express;Corendon;B&B Hotels|B&B Hotel;NH Hotels|NH Hotel;Meliá Hotels|Sol Meliá|Meliá?ES PT;Barceló Hotels|Barceló?ES PT;Iberostar;RIU Hotels|Hotel RIU|RIU Palace|RIU?ES PT;Novotel;Mercure;Radisson;Scandic?DE DK FI NO PL SE;Holiday Inn;Best Western;Travelodge;Leonardo Hotels|Leonardo Hotel;Campanile?BE FR LU NL PL PT|Hotel Campanile;MSC Cruises|MSC Kreuzfahrten|MSC Crociere;Costa Kreuzfahrten|Costa Crociere;Stena Line;DFDS;Color Line;Fjord Line;TT-Line;Scandlines;Viking Line;Tallink|Silja Line;Eckerö Line;Finnlines;Unity Line;Polferries;GNV?ES FR IT|Grandi Navi Veloci;Grimaldi Lines;Moby Lines;Tirrenia?!;Corsica Ferries;Baleària;Brittany Ferries;Irish Ferries;P&O Ferries|PO Ferries;LeShuttle|Eurotunnel;Minoan Lines;ANEK Lines;Superfast Ferries;Ferryhopper;Direct Ferries',
    Apotheke: 'Benu?BE BG CH CZ EE HU LT LV NL SK;Dr. Max?CZ IT PL RO SK',
    'Arzt & Behandlung': 'Doctolib',
    'Futter & Tierbedarf': 'Fressnapf|Maxi Zoo;Zooplus;Bitiba',
    Bildung:
      'Udemy;Coursera;Skillshare;Duolingo;Babbel;LinkedIn Learning;Blinkist;MasterClass;DataCamp;Codecademy;Busuu',
    Veranstaltungen: 'Eventim;Ticketmaster;DICE.fm',
    Versicherungen: 'Allianz;AXA;Zurich Versicherung;Generali;Helvetia',
    Sparen:
      'Scalable Capital;Robinhood|Robinhood Europe;Trade Republic;flatex|flatexDEGIRO;Interactive Brokers;eToro;Bitpanda;Bitvavo;Coinbase;Binance;Kraken.com|Payward;Vanguard',
    Spenden:
      'Ärzte ohne Grenzen|Medecins sans Frontieres;UNICEF;WWF;Greenpeace;Amnesty International;SOS-Kinderdorf;Plan International;Save the Children;GoFundMe;Sea-Watch;Wikimedia',
    Sonstiges:
      'DHL|DHL Paket;DPD|DPD Deutschland;GLS?!DE|GLS Paket|GLS Germany|General Logistics Systems;UPS?!|UPS Deutschland|United Parcel Service;FedEx;InPost|Paczkomaty;Packeta|Zásilkovna|Zásielkovňa;PostNord;Omniva',
  },
  // Germany
  DE: {
    Lebensmittel:
      "REWE|Rewe Markt;EDEKA|E Center;ALDI Süd;ALDI Nord;Netto Marken-Discount|Netto MD;Norma;tegut;Globus Markthalle|Globus?CZ DE;denn's Biomarkt|denns;Alnatura;Bio Company;basic Bio;Marktkauf;famila;Hit Markt;Combi Markt;Konsum Leipzig;Konsum Dresden;nahkauf;Mein Real;Scheck-in;Picnic;Knuspr;Flink SE;flaschenpost;Getränke Hoffmann;FRISTO;Trinkgut;Durstexpress;Kamps;BackWerk;Junge Die Bäckerei;Ditsch;Le Crobag;Der Beck;BackFactory;Wiener Feinbäcker;Bäckerei Müller;Bäckerei Schmitt;Hofpfisterei;Bäckerei Ihle;Wünsche Backwaren;Bäckerei Schäfer;Bäckerei Sehne;Bäckerei K&U;Bäcker Görtz;Bäcker Peter;Steinecke;Zeit für Brot;BrotHaus;VollCorner;Ebl Naturkost;V-Markt;Orterer;HIT Handelsgruppe;Marley Spoon;KoRo",
    Restaurants:
      "Coffee Fellows;Hans im Glück;Peter Pane;Nordsee GmbH;Dean & David;Call a Pizza;burgerme;Sausalitos;Enchilada;Extrablatt;Block House;Maredo;The Ash;ALEX Gaststätten;Wienerwald;Kochlöffel;WonderWaffel;Chidoba;Jim Block;Royal Donuts;Yorma's;Pommes Freunde;Frittenwerk;Lieferando|Takeaway.com;Mundfein;Lieferservice.de;Sushi Circle;Cotidiano;Bavaria Alm;Café del Sol;Schnitzelhaus;Asia Gourmet;Aposto;Pizza Max",
    Streaming:
      'WOW TV|Wowtv;Sky Deutschland|Sky Ticket;RTL+|RTL Plus;Joyn;waipu.tv;MagentaTV;Maxdome;Skoobe',
    'Bus & Bahn':
      'Deutsche Bahn|DB Vertrieb|DB Fernverkehr|DB Regio|DB Reisezentrum|DB Navigator;BVG|Berliner Verkehrsbetriebe;MVV;MVG|Münchner Verkehrsgesellschaft;VBB;VGN;VAG Nürnberg;HVV;Hamburger Hochbahn;KVB;VVS;VRR;RMV;Rheinbahn;Ruhrbahn;Leipziger Verkehrsbetriebe|LVB;Dresdner Verkehrsbetriebe|DVB AG;ÜSTRA;KVV|Karlsruher Verkehrsverbund;VRS|Verkehrsverbund Rhein-Sieg',
    'Taxi & Sharing': 'Miles Mobility;Cambio Carsharing|Cambio?BE DE|Cambio Mobilitätsservice',
    'Tanken & Laden':
      'Aral;JET Tankstelle;Westfalen Tankstelle;HEM Tankstelle;Star Tankstelle;EnBW mobility+',
    Auto: 'Contipark;ATU Auto;TÜV Süd;TÜV Nord;DEKRA;ADAC;ACE Auto Club Europa|Auto Club Europa;AvD Automobilclub|Automobilclub von Deutschland',
    Shopping:
      'Otto.de|Otto Versand;SportScheck;Kleinanzeigen.de;Tchibo;Woolworth;TEDi;Breuninger;Galeria Kaufhof;Karstadt;Müller Handels;Bergfreunde;Globetrotter;Thomann;Flaconi;Fielmann;Mister Spex',
    Bekleidung: "Kik Textilien;Takko;Ernsting's family;Bonprix;Engelbert Strauss",
    Elektronik: 'Saturn;Cyberport;Notebooksbilliger;Alternate;Mindfactory;Conrad Electronic',
    'Bücher & Zeitungen': 'Hugendubel;Thalia',
    Drogerie: 'Budni|Budnikowsky',
    Friseur: 'Klier;Super Cut;HairExpress;Haarwerk',
    Kinder: 'JAKO-O;myToys;BabyOne;tausendkind',
    Mobilfunk:
      'Deutsche Telekom|Telekom Deutschland|Telekom;1&1;congstar;freenet;ALDI TALK;Lidl Connect;sim.de;Blau.de;winsim;Drillisch;SIMon mobile;Otelo;Klarmobil;fraenk',
    'Internet & Telefon': 'Gigaset;Deutsche Glasfaser;NetCologne;M-net;PYUR;EWE TEL',
    'Baumarkt & Einrichtung':
      'toom Baumarkt;Hagebau;Globus Baumarkt;Poco Einrichtung;Roller Möbel;Möbel Kraft;Höffner;Porta Möbel;Hellweg;Bauzentrum;Dehner;Pflanzen Kölle',
    'Strom & Gas':
      'EnBW;Eprimo;LichtBlick;Naturstrom;Bürgerwerke;Yello Strom;Green Planet Energy|Greenpeace Energy;Mainova;RheinEnergie;EWE Energie;Stadtwerke München;enviaM|envia Mitteldeutsche Energie;SachsenEnergie|DREWAG;N-ERGIE;MVV Energie;E wie Einfach;Polarstern Energie;ExtraEnergie;Ostrom;Rabot Energy;badenova',
    Kino: 'CineStar;UCI Kino;Kinopolis',
    Freizeit: 'Europa-Park;Phantasialand;Movie Park;Therme Erding',
    Sport:
      'McFIT;FitX;clever fit;Fitness First;Fitseveneleven;RSG Group;Kieser Training;INJOY;Mrs.Sporty|MrsSporty;Bodystreet;Hansefit',
    Urlaub: 'HRS.de;Condor Flugdienst;AIDA Cruises;Mein Schiff',
    Gesundheit: 'Apollo Optik',
    Apotheke:
      'Shop Apotheke|Shop-Apotheke;DocMorris;Medpex;Aponeo;Sanicare;Redcare Pharmacy;mycare|mycare.de;apo.com',
    'Futter & Tierbedarf': 'Das Futterhaus;ZooRoyal;Futterfreund',
    Veranstaltungen: 'Reservix;Ticket.io;Konzertkasse',
    Versicherungen:
      'HUK Coburg|HUK24;ERGO Versicherung;Barmenia;Gothaer;Debeka;DEVK;R+V Versicherung;Signal Iduna;CosmosDirekt;HanseMerkur;Württembergische Versicherung;Getsafe;Techniker Krankenkasse|Die Techniker;AOK;BARMER|Barmer Ersatzkasse;DAK-Gesundheit|DAK Gesundheit;IKK classic;KKH|Kaufmännische Krankenkasse;hkk Krankenkasse|hkk;HEK Hanseatische Krankenkasse;Knappschaft;SBK Siemens-Betriebskrankenkasse|Siemens-Betriebskrankenkasse;mhplus Krankenkasse|mhplus;Mobil Krankenkasse;Audi BKK;BKK firmus;energie-BKK;DKV Deutsche Krankenversicherung;Continentale;Hallesche Krankenversicherung;Alte Leipziger;LVM Versicherung;VHV Versicherung;Provinzial;SV SparkassenVersicherung;Nürnberger Versicherung;Volkswohl Bund;BAHN-BKK',
    Sparen:
      'Smartbroker;justTRADE;finanzen.net zero;WeltSparen|Raisin Bank;Growney;Quirion;Bausparkasse Schwäbisch Hall|Schwäbisch Hall;LBS Landesbausparkasse|Landesbausparkasse;Wüstenrot Bausparkasse',
    Spenden:
      'Pro Asyl;NABU;Brot für die Welt;Welthungerhilfe;Aktion Deutschland Hilft;Misereor;betterplace;Campact',
    // The names of some unions contain words of other categories, such as "Bahn".
    Mitgliedschaft:
      'ver.di|Vereinte Dienstleistungsgewerkschaft;IG Metall;IG BCE;IG BAU|IG Bauen-Agrar-Umwelt;Eisenbahn- und Verkehrsgewerkschaft;Gewerkschaft NGG|Gewerkschaft Nahrung-Genuss-Gaststätten;Marburger Bund;Sozialverband VdK;Sozialverband Deutschland|SoVD;CDU;CSU;SPD;FDP;AfD;Bündnis 90|Die Grünen;Die Linke Landesverband|Die Linke Kreisverband|Partei Die Linke;Volt Deutschland;Bündnis Sahra Wagenknecht',
    Rundfunkbeitrag:
      'Rundfunkbeitrag|ARD ZDF Deutschlandradio Beitragsservice|Rundfunk ARD ZDF DRadio',
    Sonstiges: 'Deutsche Post|Deutsche Post AG;Hermes Germany|myHermes|Hermes Logistik;CHECK24',
  },
  // Austria
  AT: {
    Lebensmittel:
      'BILLA;Hofer?AT SI;MPREIS;Nah & Frisch;ADEG;Sutterlüty;Maximarkt;Gurkerl;Ströck?;Anker?|Ankerbrot;Der Mann?;Resch & Frisch',
    Restaurants: 'Landzeit;Aida?',
    'Bus & Bahn':
      'ÖBB;WESTbahn;Wiener Linien;Postbus?;Linz AG Linien;Graz Linien;KlimaTicket;City Airport Train',
    'Tanken & Laden': 'Turmöl;Avanti?;Genol;SMATRICS',
    Auto: 'ASFINAG;ÖAMTC;ARBÖ?;Forstinger?',
    Shopping: 'PAGRO;Hervis;Gigasport;Kastner & Öhler;willhaben',
    Bekleidung: 'Fussl Modestraße|Fussl',
    Elektronik: 'Hartlauer?;electronic4you;e-tec?|e-tec.at;Red Zac|RedZac',
    'Bücher & Zeitungen': 'LIBRO?;Morawa?',
    Drogerie: 'BIPA',
    'Baumarkt & Einrichtung': 'Lagerhaus?|Raiffeisen-Lagerhaus|Unser Lagerhaus;bellaflora',
    Sonstiges: 'Österreichische Post',
  },
  // Switzerland
  CH: {
    Lebensmittel: 'Migros|VOI Migros;Denner?;Volg?;migrolino;avec?;k kiosk',
    Restaurants: 'Brezelkönig;tibits;Coop Restaurant;Migros Restaurant',
    Streaming: 'Zattoo',
    'Bus & Bahn': 'SBB|CFF?|FFS?;PostAuto|CarPostal|AutoPostale;ZVV?;VBZ?;BLS?;Rhätische Bahn',
    'Taxi & Sharing': 'Mobility?|Mobility Carsharing|Mobility Genossenschaft;PubliBike',
    'Tanken & Laden': 'Coop Pronto;Migrol;Agrola;Ruedi Rüssel;SOCAR',
    Shopping: 'Globus?|Magazine zum Globus;Manor?;Coop City;Ochsner Sport',
    Bekleidung: 'Dosenbach?;Ochsner Shoes',
    Elektronik: 'Interdiscount;Fust?|Dipl. Ing. Fust;Digitec;Brack?|Brack.ch',
    'Bücher & Zeitungen': 'Orell Füssli;Ex Libris?',
    'Baumarkt & Einrichtung':
      'Jumbo?;Coop Bau+Hobby|Coop Bau & Hobby;Micasa?;Pfister?|Möbel Pfister;Landi?',
    Apotheke: 'Coop Vitality;Amavita?',
    Sonstiges: 'Schweizerische Post|Swiss Post|Post CH',
  },
  // Netherlands
  NL: {
    Lebensmittel:
      'Albert Heijn|AH to go;Jumbo?BE NL;PLUS?;Dirk?|Dirk van den Broek;Vomar;Hoogvliet?;DekaMarkt;Boni?;Poiesz?;Nettorama;Ekoplaza;Gall & Gall;Bakker Bart',
    Restaurants: 'FEBO;Smullers;La Place?;Bagels & Beans;New York Pizza;Thuisbezorgd',
    'Bus & Bahn':
      'NS?|NS Reizigers|NS Groep|NS International;OV-chipkaart|OVpay;GVB?;RET?;HTM?;Connexxion;Qbuzz',
    'Taxi & Sharing': 'Greenwheels;MyWheels',
    'Tanken & Laden': 'Tango?;TinQ',
    Auto: 'ANWB;Parkmobile;Yellowbrick',
    Shopping: 'HEMA;bol?BE NL|Bol.com;de Bijenkorf|Bijenkorf;Wehkamp?|Wehkamp.nl;Marktplaats',
    Bekleidung:
      'Zeeman?AT BE DE ES FR LU NL PT|Zeeman Textiel;Wibra;Scapino;vanHaren|Van Haren?BE NL',
    'Bücher & Zeitungen': 'Bruna?;AKO?',
    Drogerie: 'Etos?;Trekpleister',
    'Baumarkt & Einrichtung':
      'Praxis?;GAMMA?BE NL;KARWEI;Hubo?BE NL;Intratuin;Kwantum?BE NL;Leen Bakker;Xenos?DE NL',
    Sonstiges: 'PostNL',
  },
  // Belgium
  BE: {
    Lebensmittel: 'Colruyt;Delhaize;OKay?;Bio-Planet',
    Restaurants: 'Panos?BE LU NL',
    'Bus & Bahn': 'SNCB|NMBS;De Lijn?;STIB|MIVB;TEC?|TEC Wallonie',
    'Tanken & Laden': 'DATS 24;Octa+',
    Auto: 'Touring?;VAB?',
    Bekleidung: 'JBC?BE LU;Torfs?|Schoenen Torfs;LolaLiza;Bel&Bo;ZEB?',
    Elektronik: 'Krëfel;Vanden Borre',
    'Bücher & Zeitungen': 'Standaard Boekhandel',
    Drogerie: 'Planet Parfum;Medi-Market',
    'Baumarkt & Einrichtung': 'Brico?|BricoPlanit',
    Sonstiges: 'bpost',
  },
  // Luxembourg
  LU: {
    Lebensmittel: 'Cactus?;Pall Center;Cocottes?;Alima?;Naturata',
    'Bus & Bahn': 'CFL?',
  },
  // France
  FR: {
    Lebensmittel:
      "Système U|Super U|Hyper U|U Express|Marché U;Monoprix|Monop';Franprix;Casino Supermarché|Supermarché Casino|Casino Shop|Petit Casino|Géant Casino;Vival?;Picard?BE FR LU|Picard Surgelés;Thiriet?;Grand Frais;Biocoop;Naturalia;La Vie Claire;Bio c' Bon;Nicolas?;PAUL?BE FR LU;Marie Blachère;Brioche Dorée;La Mie Câline",
    Restaurants:
      "Flunch;Buffalo Grill;Hippopotamus?;Del Arte?|Pizza Del Arte|Ristorante Del Arte;Pomme de Pain?;Courtepaille;Columbus Café;Léon de Bruxelles;O'Tacos",
    Streaming: 'Canal+;Molotov?|Molotov.tv',
    'Bus & Bahn': "SNCF;OUIGO;RATP;Île-de-France Mobilités|Navigo;Tisséo;Lignes d'Azur",
    'Taxi & Sharing': "Heetch;Vélib';Citiz",
    'Tanken & Laden': 'Izivia',
    Auto: 'VINCI Autoroutes|Cofiroute|Escota|Autoroutes du Sud de la France;APRR;SANEF|SAPN;ATMB;Ulys;Fulli;Bip&Go;Effia;Feu Vert?ES FR;Speedy?',
    Shopping:
      "Cdiscount;La Redoute?BE CH ES FR LU PT|Laredoute;Veepee|vente-privee;leboncoin;Showroomprivé;Galeries Lafayette;Printemps?;BHV Marais;Nature & Découvertes;GiFi;La Foir'Fouille;Stokomani",
    Bekleidung:
      'Celio?BE ES FR LU;Jules?BE FR;Etam;Promod;Gémo?;Eram?BE FR;La Halle?;Chaussea;Petit Bateau?!;Sézane',
    Elektronik: 'Darty;Boulanger?;LDLC;Electro Dépôt',
    'Bücher & Zeitungen': 'Cultura?;Gibert Joseph;Maison de la Presse',
    Drogerie: 'Nocibé',
    Kinder: 'King Jouet;JouéClub',
    'Baumarkt & Einrichtung':
      'Bricomarché;Mr.Bricolage;Weldom;Bricorama;Truffaut?;Jardiland;Gamm vert;BUT?;Centrakor',
    Kino: 'UGC?BE FR;Gaumont;CGR Cinémas|Mega CGR|CGR?',
    Freizeit: 'Parc Astérix;Puy du Fou;Futuroscope',
    Gesundheit: 'Optic 2000;Krys?;Alain Afflelou|Afflelou',
    Sonstiges: 'La Poste?|Colissimo;Mondial Relay;Chronopost',
  },
  // Italy
  IT: {
    Lebensmittel:
      "Esselunga;Conad;Eurospin;MD?|MD Discount|MD Market;Pam?|Pam Panorama|Pam Local;Crai?;Iper?|Iper La grande i;Iperal;Il Gigante?;Bennet?;Tigros;Todis;IN's Mercato;Unes?|U2 Supermercato;NaturaSì|Natura Sì;Eataly;Basko?;Sole 365|Sole365",
    Restaurants:
      'Chef Express;Spizzico;Old Wild West;Roadhouse?|Roadhouse Restaurant;La Piadineria;Rossopomodoro;Sarni?',
    'Bus & Bahn':
      'ATM?|ATM Milano|Azienda Trasporti Milanesi;Trenitalia;Italo?|Italo Treno|Nuovo Trasporto Viaggiatori;Trenord;ATAC;ACTV;GTT?;TPER;Autolinee Toscane;ATVO',
    'Taxi & Sharing': 'itTaxi|appTaxi',
    'Tanken & Laden': 'IP?|Gruppo API|Italiana Petroli;Beyfin;Ewiva',
    Auto: "Autostrade per l'Italia;Autostrada del Brennero;Milano Serravalle;Telepass;UnipolMove;MooneyGo|myCicero",
    Shopping: 'La Rinascente|Rinascente;Coin?;Upim;Cisalfa Sport|Cisalfa;Subito.it',
    Bekleidung:
      'Terranova?BG CZ ES GR HR HU IT PL RO SI SK;Piazza Italia?;PittaRosso;Yamamay;Original Marines;Bata?CZ IT SK',
    Elektronik: 'Unieuro;Trony',
    'Bücher & Zeitungen': 'Feltrinelli;Mondadori;Giunti?|Giunti al Punto;Libraccio;IBS.it',
    Drogerie: 'Tigotà;Acqua & Sapone|Acqua e Sapone',
    'Baumarkt & Einrichtung':
      'Brico io|BricoIO;Bricocenter;Bricofer;Tecnomat;Mondo Convenienza;Risparmio Casa;Kasanova',
    Kino: 'The Space Cinema',
    Freizeit: 'Gardaland;Mirabilandia',
    Sonstiges: 'Poste Italiane;BRT?|BRT Corriere|Bartolini?',
  },
  // Spain
  ES: {
    Lebensmittel:
      'Mercadona;Dia?|Supermercados Dia|La Plaza de Dia;Eroski;Consum?;Alcampo;Hipercor;Supercor;Ahorramas|Ahorra Mas;BM Supermercados;Bonpreu|Esclat;Caprabo;Condis;Masymas|Mas y Mas;Froiz;Gadis?;HiperDino|SuperDino;Covirán;Alimerka;Primaprix;Ametller Origen;Granier?;Manolo Bakes',
    Restaurants:
      "100 Montaditos;Goiko?|Goiko Grill;Foster's Hollywood;VIPS?;Rodilla?;Ginos?;La Tagliatella;Pans & Company",
    'Bus & Bahn':
      'Renfe;Iryo;ALSA?;Avanza?;Metro de Madrid;EMT Madrid;TMB?|Transports Metropolitans de Barcelona;Metrovalencia;Metro Bilbao;TIB?|Transport de les Illes Balears;Titsa',
    'Taxi & Sharing': 'Cabify;BiciMAD;Bicing',
    'Tanken & Laden':
      'Moeve?ES PT|Cepsa;Petronor;Plenergy|Plenoil;Ballenoil;Petroprix;Disa?;Wenea;Zunder?ES FR PT',
    Auto: 'Telpark;Saba?ES IT PT;elParking;Bip&Drive;Vía-T?;RACC',
    Shopping: 'El Corte Inglés;Wallapop;Miravia',
    Bekleidung: "Cortefiel;Springfield?ES FR PT;Women'secret;Sfera?ES PT;Bimba y Lola;Merkal",
    Elektronik: 'PcComponentes',
    'Bücher & Zeitungen': 'Casa del Libro',
    Drogerie: 'Druni;Clarel;Arenal Perfumerías|Perfumerías Arenal',
    'Baumarkt & Einrichtung': 'Obramat|Bricomart',
    Kino: 'Cinesa;Yelmo?|Yelmo Cines|Cines Yelmo',
    Urlaub: 'Paradores?|Paradores de Turismo;Viajes El Corte Inglés;Halcón Viajes',
    Sonstiges: 'Correos?|Correos Express;SEUR;MRW?ES PT',
  },
  // Portugal
  PT: {
    Lebensmittel:
      'Continente?|Modelo Continente;Pingo Doce;Meu Super?;Apolónia?;Amanhecer?;A Padaria Portuguesa|Padaria Portuguesa',
    Restaurants: 'H3?;Vitaminas?',
    'Bus & Bahn':
      'CP?|Comboios de Portugal;Metropolitano de Lisboa|Metro de Lisboa;Carris?;Metro do Porto;STCP;Fertagus;Rede Expressos;navegante?;Vamus?',
    'Tanken & Laden': 'Galp;PRIO?;miio;Mobi.E',
    Auto: 'Via Verde?;Brisa?;EMEL?',
    Bekleidung: 'Salsa?ES PT|Salsa Jeans;Tiffosi',
    Elektronik: 'Worten?ES PT;Radio Popular?;PCDIGA',
    'Bücher & Zeitungen': 'Bertrand?|Livraria Bertrand;Wook',
    Drogerie: 'Wells?;Perfumes & Companhia',
    'Baumarkt & Einrichtung': 'Espaço Casa;Gato Preto?;De Borla?',
    Sonstiges: 'CTT?|CTT Correios|CTT Expresso',
  },
  // United Kingdom
  GB: {
    Lebensmittel:
      "Sainsbury's;Asda;Morrisons;Waitrose;Co-op?|Co-op Food|Co-operative Food;Iceland?GB IE|Iceland Foods;Londis;Costcutter;Nisa?|Nisa Local;Farmfoods;Ocado;M&S Simply Food|M&S Foodhall|M&S Food;Gail's?|Gail's Bakery;Hotel Chocolat",
    Restaurants:
      "Greggs;Nando's;Caffè Nero;Wagamama;Wetherspoon;Itsu?;PizzaExpress|Pizza Express;Zizzi?GB IE;Franco Manca;Welcome Break",
    'Bus & Bahn':
      'Transport for London|TfL?|TfL Travel|TfL.gov.uk;National Rail;LNER;GWR?|Great Western Railway;Avanti West Coast;South Western Railway;ScotRail;Heathrow Express;Gatwick Express;Stansted Express;National Express;Megabus;Stagecoach',
    'Tanken & Laden': 'Gridserve;InstaVolt;Pod Point',
    Auto: 'RingGo;JustPark;NCP?|National Car Parks;Dart Charge;Halfords;Kwik Fit',
    Shopping:
      'Marks & Spencer|M&S?GB IE;John Lewis?|John Lewis & Partners;Selfridges;Harrods;Argos?;Poundland;Home Bargains;B&M?FR GB|B&M Bargains|B&M Retail',
    Bekleidung: 'Next?GB IE|Next Retail;River Island;New Look?GB IE;Matalan',
    Elektronik: 'Currys?GB IE|Currys PC World',
    'Bücher & Zeitungen': 'WHSmith|WH Smith|TGJones;Waterstones',
    Drogerie: 'Superdrug;Savers?',
    'Baumarkt & Einrichtung': 'B&Q?;Screwfix;Wickes?;Dunelm',
    Kino: 'Cineworld',
    Freizeit: 'Alton Towers;Thorpe Park',
    Sonstiges: 'Royal Mail;Evri',
  },
  // Ireland
  IE: {
    Lebensmittel: 'Dunnes Stores|Dunnes;SuperValu;Centra?;Mace?GB IE;Daybreak?',
    Restaurants: "Supermac's;Insomnia?|Insomnia Coffee;Apache Pizza;Eddie Rocket's;Camile Thai",
    'Bus & Bahn': 'Irish Rail|Iarnród Éireann;Dublin Bus;Bus Éireann;Luas?;Leap Card;Aircoach',
    'Tanken & Laden': 'Applegreen;Maxol;Top Oil',
    Auto: 'eFlow?!;AA Ireland',
    Shopping: 'Brown Thomas;Arnotts;Harvey Norman;Dealz',
    Elektronik: 'DID Electrical;Power City',
    'Bücher & Zeitungen': 'Eason?|Easons?',
    'Baumarkt & Einrichtung': "Woodie's?;Homestore + More",
    Apotheke: 'McCauley?|McCauley Pharmacy;McCabes Pharmacy',
    Sonstiges: 'An Post?',
  },
  // Denmark
  DK: {
    Lebensmittel:
      "Netto?DK FR PL;Føtex;Bilka?;REMA 1000;Coop 365|365discount;SuperBrugsen|Dagli'Brugsen|Brugsen;Kvickly;MENY?DK NO;Løvbjerg;Min Købmand;Nemlig.com;Lagkagehuset",
    'Bus & Bahn': 'DSB?;Rejsekort;Movia?;Midttrafik',
    'Tanken & Laden': 'OK?|OK Benzin;Uno-X|UnoX;INGO?DK SE',
    Auto: 'Storebælt|Sund & Bælt;Øresundsbron|Øresundsbroen;BroBizz',
    Shopping: 'Magasin?|Magasin du Nord',
    Elektronik: 'Proshop',
    Drogerie: 'Matas?',
    'Baumarkt & Einrichtung': 'Silvan?;Harald Nyborg;jem & fix|jem og fix;XL-BYG;Imerco;Plantorama',
    Freizeit: 'Tivoli?',
    Urlaub: 'DanCenter;Sol og Strand;Molslinjen;Bornholmslinjen',
  },
  // Sweden
  SE: {
    Lebensmittel:
      'ICA?|ICA Supermarket|ICA Nära|ICA Maxi|ICA Kvantum|Maxi ICA;Willys?;Hemköp;City Gross;Systembolaget;Pressbyrån',
    Restaurants: 'MAX Burgers',
    'Bus & Bahn':
      'SJ?;SL?|Storstockholms Lokaltrafik;Västtrafik;Skånetrafiken;Snälltåget;Arlanda Express;Flygbussarna',
    'Tanken & Laden': 'OKQ8;Preem;St1?FI NO SE',
    Shopping: 'Åhléns;Rusta;DollarStore;Gekås?|Gekås Ullared;Stadium?DK FI SE',
    Bekleidung: 'KappAhl;Lindex;Gina Tricot;Dressmann?FI NO SE',
    Elektronik: 'NetOnNet;Kjell & Company',
    'Baumarkt & Einrichtung':
      'Biltema;Jula?FI NO PL SE;Clas Ohlson;Byggmax;Plantagen?FI SE|Plantasjen',
    Kino: 'Filmstaden',
    Freizeit: 'Liseberg',
    Apotheke: 'Apoteket;Apotek Hjärtat;Kronans Apotek',
  },
  // Norway
  NO: {
    Lebensmittel:
      'KIWI?;Extra?|Coop Extra;Obs?|Coop Obs;Joker?;Bunnpris;Vinmonopolet;Narvesen;Deli de Luca',
    'Bus & Bahn': 'Vy?NO SE;Ruter?;Skyss;Flytoget;Entur',
    'Tanken & Laden': 'YX?',
    Auto: 'AutoPASS|Fjellinjen',
    Shopping: 'Europris',
    Elektronik: 'Elkjøp',
    Kinder: 'Extra Leker',
    'Baumarkt & Einrichtung':
      'Maxbo;Byggmakker;Obs Bygg|Coop Obs Bygg;Coop Byggmix|Extra Bygg;Bohus?NO SE',
    Urlaub: 'Hurtigruten;Havila',
    Apotheke: 'Apotek 1;Boots Apotek|Boots?;Vitusapotek|Vitus Apotek',
    Sonstiges: 'Posten Norge|Posten Bring',
  },
  // Finland
  FI: {
    Lebensmittel:
      'K-Market|K-Supermarket|K-Citymarket;S-market?;Prisma?EE FI;Alepa;Sale?;Minimani;R-kioski;Alko?',
    Restaurants: 'Kotipizza;Fazer?',
    'Bus & Bahn': 'VR?|VR-Yhtymä|VR Group;HSL?|Helsingin seudun liikenne;Matkahuolto;OnniBus;Nysse',
    'Tanken & Laden': 'Neste?EE FI LT LV|Neste Oil;ABC?;Teboil',
    Auto: 'Motonet',
    Shopping: 'Tokmanni;Stockmann?EE FI LV;Sokos?;XXL?FI NO SE|XXL Sport',
    Elektronik: 'Gigantti;Verkkokauppa.com',
    'Baumarkt & Einrichtung': 'K-Rauta;Puuilo;Masku?',
    Urlaub: 'Sokos Hotels|Sokos Hotel',
    Apotheke: 'Yliopiston Apteekki',
    Sonstiges: 'Posti?',
  },
  // Estonia
  EE: {
    Lebensmittel:
      'Selver?;Rimi?EE LT LV;Maxima?EE LT LV;Grossi?|Grossi Toidukaubad;Barbora?EE LT LV|Barbora.ee|Barbora.lv|Barbora.lt',
    'Bus & Bahn': 'Elron;Lux Express',
    'Tanken & Laden': 'Olerex;Alexela',
    Elektronik: 'Klick?;Kaup24',
    'Baumarkt & Einrichtung': 'Bauhof?',
    Apotheke: 'Apotheka;Südameapteek',
  },
  // Latvia
  LV: {
    Lebensmittel: 'Mego?;Elvi?;LaTS?',
    'Bus & Bahn': 'Vivi?|Pasažieru vilciens;Rīgas satiksme',
    'Tanken & Laden': 'Virši?;Viada',
    Elektronik: 'RD Electronics;1a.lv',
    'Baumarkt & Einrichtung': 'Depo?EE LT LV',
    Apotheke: 'Mēness aptieka',
    Sonstiges: 'Latvijas Pasts',
  },
  // Lithuania
  LT: {
    Lebensmittel: 'Iki?;Norfa;Šilas?;Aibė?LT LV',
    'Bus & Bahn': 'LTG Link',
    'Tanken & Laden': 'Baltic Petroleum',
    Elektronik: 'Topo Centras|Topocentras;Varle.lt;Pigu.lt;Avitela',
    'Baumarkt & Einrichtung': 'Senukai|K-Senukai;Moki Veži',
    Apotheke: 'Eurovaistinė;Camelia?;Gintarinė vaistinė',
    Sonstiges: 'Lietuvos paštas|LP Express',
  },
  // Poland
  PL: {
    Lebensmittel:
      'Biedronka?!;Żabka?!;Dino?|Dino Polska;Stokrotka?;Lewiatan;POLOmarket;Delikatesy Centrum;Topaz?;Groszek?;Społem',
    Restaurants: 'Pyszne.pl',
    'Bus & Bahn':
      'PKP Intercity|PKP?;Polregio;Koleje Mazowieckie;Jakdojade;ZTM?|Warszawski Transport Publiczny',
    'Taxi & Sharing': 'Traficar;iTaxi',
    'Tanken & Laden': 'Moya?;GreenWay?PL SK',
    Auto: 'e-TOLL?',
    Elektronik: 'RTV Euro AGD;Media Expert?;x-kom;Neonet',
    'Bücher & Zeitungen': 'Empik',
    Drogerie: 'Super-Pharm',
    Kinder: 'Smyk?PL RO',
    'Baumarkt & Einrichtung': 'PSB Mrówka|Mrówka?',
    Kino: 'Helios?;Multikino',
    Freizeit: 'Energylandia',
    Sonstiges: 'Poczta Polska',
  },
  // Czechia
  CZ: {
    Lebensmittel: 'Albert?;Hruška?;Rohlík?|Rohlik.cz;Košík?|Košík.cz',
    Restaurants: 'Bageterie Boulevard',
    'Bus & Bahn': 'České dráhy;Dopravní podnik hl. m. Prahy|PID Lítačka|DPP?',
    'Tanken & Laden': 'EuroOil;Tank ONO',
    Auto: 'edalnice',
    Elektronik: 'Datart;CZC.cz;Planeo Elektro|Planeo?CZ SK',
    'Baumarkt & Einrichtung': 'Mountfield',
    Sonstiges: 'Česká pošta|Balíkovna;PPL?|PPL CZ',
  },
  // Slovakia
  SK: {
    Lebensmittel: 'COOP Jednota;Terno?;Yeme?;Kraj?',
    'Bus & Bahn': 'ZSSK|Železničná spoločnosť Slovensko;Slovak Lines;Dopravný podnik Bratislava',
    'Tanken & Laden': 'Slovnaft',
    Auto: 'eznamka|e-známka',
    Elektronik: 'NAY?',
    'Bücher & Zeitungen': 'Martinus?CZ SK|Martinus.sk|Martinus.cz;Panta Rhei?',
    Sonstiges: 'Slovenská pošta',
  },
  // Hungary
  HU: {
    Lebensmittel: 'CBA?BG CZ HU RO SK;Reál?;Príma?',
    'Bus & Bahn': 'MÁV?|MÁV-START;Volánbusz;BKK?|Budapesti Közlekedési Központ|BudapestGO',
    'Taxi & Sharing': 'MOL Limo;MOL Bubi',
    Auto: 'Nemzeti Útdíjfizetési|e-matrica',
    'Bücher & Zeitungen': 'Libri?',
    Sonstiges: 'Magyar Posta;Foxpost',
  },
  // Slovenia
  SI: {
    Lebensmittel: 'Mercator?HR SI;Tuš?|Engrotuš',
    'Bus & Bahn': 'Slovenske železnice;LPP?;Nomago',
    Auto: 'DARS?AT DE HR HU IT SI|DarsGo|evinjeta;AMZS',
    Elektronik: 'Big Bang?;mimovrste',
    'Bücher & Zeitungen': 'Mladinska knjiga',
    'Baumarkt & Einrichtung': 'Merkur?;Rutar?AT SI',
    Sonstiges: 'Pošta Slovenije',
  },
  // Croatia
  HR: {
    Lebensmittel: 'Konzum;Plodine?;Studenac?;Tommy?;KTC?;Ribola;NTL?;Mlinar?;Pan-Pek;Bobis?;Tisak?',
    'Bus & Bahn': 'HŽ Putnički prijevoz;ZET?;Promet Split;Libertas Dubrovnik',
    'Tanken & Laden': 'INA?;Tifon?',
    Auto: 'Hrvatske autoceste|HAC?;Bina-Istra;Autocesta Zagreb-Macelj;HAK?|Hrvatski autoklub',
    Elektronik: 'Links?|Links.hr;HGSPOT;Sancta Domenica',
    'Baumarkt & Einrichtung': 'Pevex;Emmezeta',
    Urlaub: 'Jadrolinija;Krilo?|Kapetan Luka;TP Line;Valamar;Maistra?',
    Sonstiges: 'Hrvatska pošta',
  },
  // Romania
  RO: {
    Lebensmittel: 'Mega Image;Profi?;La Doi Pași;Froo?',
    'Bus & Bahn': 'CFR Călători|CFR?;Metrorex;STB?',
    'Tanken & Laden': 'Petrom;Rompetrol',
    Auto: 'erovinieta|CNAIR',
    Elektronik: 'Altex?;Flanco?;Media Galaxy;PC Garage',
    'Bücher & Zeitungen': 'Cărturești',
    'Baumarkt & Einrichtung': 'Dedeman?;Mobexpert',
    Apotheke: 'Catena?|Farmacia Catena;Sensiblu;Help Net?|HelpNet',
    Sonstiges: 'Poșta Română;FAN Courier;Cargus;Sameday?BG HU RO',
  },
  // Bulgaria
  BG: {
    Lebensmittel: 'Fantastico?|Фантастико?;T-Market?;Bulmag;eBag',
    Restaurants: 'Happy?|Happy Bar & Grill',
    'Bus & Bahn': 'BDZ?|БДЖ?',
    Auto: 'BGTOLL',
    Elektronik: 'Technopolis?;Technomarket?;Zora?;Ardes?',
    Drogerie: 'Lilly?',
    'Baumarkt & Einrichtung': 'HomeMax',
    Sonstiges: 'Econt;Speedy?;Bulgarian Posts|Български пощи',
  },
  // Greece
  GR: {
    Lebensmittel:
      'Sklavenitis?CY GR;AB Vassilopoulos|AB Vasilopoulos|ΑΒ Βασιλόπουλος;My Market?;Masoutis?;Kritikos?;Galaxias?;Market In?',
    Restaurants:
      "Goody's?CY GR|Goody's Burger House;Everest?CY GR;Gregorys?CY GR|Grigoris?CY GR;Mikel?CY GR|Mikel Coffee;Coffee Island;efood",
    'Bus & Bahn': 'Hellenic Train;KTEL;OASA;OASTH;STASY?',
    'Tanken & Laden': 'EKO?BG CY GR;Avin?;Aegean Oil;Revoil;Elin?',
    Auto: 'Attiki Odos;Nea Odos;Olympia Odos;Egnatia Odos;Kentriki Odos;Gefyra?',
    Shopping: 'Skroutz',
    Elektronik: 'Kotsovolos?CY GR;Plaisio?;Public?CY GR',
    Drogerie: 'Hondos Center',
    Kinder: 'Jumbo?BG CY GR RO',
    Urlaub: 'Sky Express?!;Blue Star Ferries;Hellenic Seaways;SeaJets;Golden Star Ferries',
    Sonstiges: 'ELTA?|Hellenic Post;ACS Courier',
  },
  // Cyprus
  CY: {
    Lebensmittel: 'Alphamega;Papantoniou?;Metro?',
    'Tanken & Laden': 'Petrolina',
  },
  // Malta
  MT: {
    Lebensmittel: "Welbee's;PAVI?;PAMA?;Greens?",
    'Bus & Bahn': 'Malta Public Transport|Tallinja',
    Urlaub: 'Gozo Channel;Virtu Ferries',
  },
}
