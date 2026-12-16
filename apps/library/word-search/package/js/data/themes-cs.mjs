// Word Search's Czech themes share their ids with the English and Slovak ones. The words are common nouns of 3 to
// 12 tiles. Letters with accents have their own tiles, and CH occupies one square, as in Czech crosswords.
//
// Written for this game. The themes and messages in js/data/ are dedicated to the public domain under CC0 1.0
// (dev/README.md says more): anyone may copy, change and use them, for any purpose, without asking.

export const THEMES = [
  {
    id: "farm",
    name: "Na statku",
    words:
      "kráva prase slepice koza ovce kůň husa kachna jehně tele hříbě sele kuře kohout osel krocan králík pes " +
      "kočka stodola stáj chlév kurník traktor seno sláma pole plot brána sedlák pluh žlab mléko vejce vlna sad " +
      "louka strašák vidle žně pastvina ohrada",
  },
  {
    id: "wild",
    name: "Divoká zvířata",
    words:
      "lev tygr medvěd vlk liška jelen srna los zebra žirafa slon opice gorila nosorožec hroch velbloud klokan " +
      "koala panda levhart gepard jaguár jezevec bobr vydra veverka ježek zajíc králík bizon zubr rys antilopa " +
      "šimpanz krokodýl had ještěrka divočák kamzík svišť netopýr laň",
  },
  {
    id: "birds",
    name: "Ptáci",
    words:
      "sova vrána červenka orel jestřáb labuť čáp volavka vlaštovka vrabec papoušek holub hrdlička sýkora pěnkava " +
      "straka sokol racek tučňák pštros páv pelikán plameňák datel slavík kukačka drozd kos ledňáček skřivan " +
      "havran špaček sojka kavka výr sup hnízdo peří zobák křídlo",
  },
  {
    id: "creatures",
    name: "Drobní živočichové",
    words:
      "mravenec včela vosa moucha mol brouk beruška motýl housenka cvrček kobylka vážka komár pavouk šnek hlemýžď " +
      "žížala blecha klíště termit čmelák sršeň kukla larva pavučina plást med tykadlo stonožka štír mšice cikáda " +
      "chroust roháč mraveniště pijavice ploštice hmyz",
  },
  {
    id: "sea",
    name: "Moře",
    words:
      "vlna příliv odliv mušle krab ryba velryba žralok delfín tuleň chobotnice oliheň medúza hvězdice humr " +
      "kreveta ústřice korál útes řasa kotva loď člun plachta přístav maják ostrov pláž písek perla proud oceán " +
      "potápěč síť bóje tuňák treska úhoř mrož želva záliv příboj",
  },
  {
    id: "fruit",
    name: "Ovoce",
    words:
      "jablko hruška švestka třešeň višeň broskev meruňka hrozen banán pomeranč citron limetka meloun kiwi mango " +
      "ananas jahoda malina borůvka ostružina rybíz angrešt fík datle kokos papája nektarinka brusinka avokádo " +
      "mandarinka oliva šípek rozinka grep kdoule",
  },
  {
    id: "vegetables",
    name: "Zelenina",
    words:
      "mrkev brambora cibule česnek pórek zelí salát špenát hrách fazole kukuřice paprika rajče okurka dýně " +
      "cuketa ředkvička řepa celer petržel brokolice květák kapusta chřest lilek čočka cizrna patizon žampion " +
      "pažitka kedluben pastinák křen ředkev šalotka",
  },
  {
    id: "kitchen",
    name: "V kuchyni",
    words:
      "pánev hrnec poklička šálek hrnek mísa talíř vidlička nůž lžíce naběračka metla konvice trouba sporák " +
      "lednice mrazák dřez kohoutek topinkovač struhadlo sítko džbán sklenice tác zástěra ubrousek zásuvka police " +
      "recept váha mixér cedník váleček dóza vařečka příbor utěrka prkénko",
  },
  {
    id: "food",
    name: "Jídlo",
    words:
      "chléb máslo sýr vejce polévka salát rýže těstoviny nudle pizza sendvič klobása šunka slanina kuře maso " +
      "řízek guláš omeleta palačinka kaše jogurt topinka džem med omáčka knedlík rohlík houska sůl cukr mouka " +
      "olej ocet hořčice kečup ryba pečeně bramborák svíčková",
  },
  {
    id: "sweets",
    name: "Sladkosti",
    words:
      "koláč sušenka oplatka bonbon čokoláda karamel kobliha vafle pudink krém poleva cukr med želé lízátko " +
      "marcipán dort závin sorbet zákusek sirup pralinka perník buchta trubička větrník perníček laskonka bábovka " +
      "šlehačka zmrzlina nugát věneček cukroví roláda",
  },
  {
    id: "cafe",
    name: "V kavárně",
    words:
      "káva čaj kakao mléko džus voda limonáda espresso šálek podšálek lžička cukr smetana lístek účet spropitné " +
      "číšník stůl židle pult koláč dortík konvice pěna zrnko hrnek brčko led kavárna terasa obsluha tác ubrousek " +
      "zákusek kávovar štrúdl",
  },
  {
    id: "home",
    name: "Doma",
    words:
      "dům pokoj dveře okno stěna podlaha střecha schody chodba kuchyň ložnice koupelna půda sklep garáž balkon " +
      "komín pohovka křeslo stůl židle postel lampa koberec záclona zrcadlo hodiny police polštář peřina deka " +
      "skříň knihovna topení krb zvonek klíč zámek gauč předsíň",
  },
  {
    id: "garden",
    name: "Zahrada",
    words:
      "rýč hrábě motyka kůlna hadice trávník tráva keř strom růže tulipán sedmikráska semínko hlína květináč " +
      "kbelík kompost sekačka lavička cesta jezírko kašna pták hnízdo žížala šnek včela skleník kolečko konev " +
      "plevel cibulka kořen list plot trpaslík houpačka slunečnice záhon jabloň",
  },
  {
    id: "forest",
    name: "Les",
    words:
      "strom dub borovice bříza buk javor vrba jedle smrk modřín jasan jilm olše větev větvička list kůra kořen " +
      "kmen mech kapradí houba žalud šiška poleno pařez stezka mýtina jelen liška sova datel veverka malina " +
      "břečťan houští myslivec paseka jehličí hřib",
  },
  {
    id: "flowers",
    name: "Květiny",
    words:
      "růže tulipán sedmikráska lilie kosatec mák fialka orchidej šeřík levandule narcis šafrán sněženka " +
      "slunečnice pampeliška jetel pivoňka karafiát měsíček maceška chrpa zvonek prvosenka jasmín vřes stonek " +
      "poupě květ pyl kytice váza heřmánek kopretina astra jiřina chryzantéma leknín mečík lístek",
  },
  {
    id: "weather",
    name: "Počasí",
    words:
      "slunce déšť sníh vítr mrak mlha opar mráz led kroupy bouřka hrom blesk duha vánek vichřice mrholení " +
      "přeháňka louže vánice vedro sucho povodeň deštník předpověď teplota stupeň obloha rosa jinovatka námraza " +
      "poryv vločka chlad teplo smog oblačnost bouře oblak",
  },
  {
    id: "winter",
    name: "Zima",
    words:
      "sníh led mráz sáňky lyže brusle sněhulák šála rukavice palčák čepice kabát kožich krb kakao deka rampouch " +
      "koulovačka vánice chlad hokej kluziště iglú svíčka prosinec leden únor sob saně jedlička jmelí lopata " +
      "obleva vločka kamna sjezdovka",
  },
  {
    id: "summer",
    name: "Léto",
    words:
      "slunce pláž písek moře vlna prázdniny dovolená piknik stan zmrzlina limonáda brýle plavky ručník stín " +
      "vedro meloun jahoda gril tábor jezero bazén lehátko kyblík lopatka mušle drak sandál klobouk vějíř vánek " +
      "ostrov loďka festival koupaliště opalování třešeň výlet",
  },
  {
    id: "landscape",
    name: "Krajina",
    words:
      "kopec údolí řeka jezero potok pole louka hora vrch vrchol útes jeskyně skála kámen ostrov pobřeží břeh " +
      "záliv poušť duna les háj bažina rybník vodopád kaňon rovina nížina sopka ledovec hřeben svah pramen rokle " +
      "planina obzor cesta dolina sedlo",
  },
  {
    id: "mountains",
    name: "Hory",
    words:
      "štít vrchol hřeben svah skála balvan jeskyně ledovec sníh lavina sedlo dolina chata stan stezka značka " +
      "lano batoh mapa kompas horolezec průvodce bivak orel kamzík svišť vodopád pleso výhled přilba potok " +
      "turista hůl lanovka vyhlídka túra údolí",
  },
  {
    id: "sports",
    name: "Sport",
    words:
      "fotbal tenis golf hokej ragby box cyklistika veslování lyžování plavání běh judo karate lukostřelba šerm " +
      "surfování lezení bruslení míč gól branka síť raketa pálka tým trenér zápas závod medaile pohár skóre " +
      "rozhodčí stadion hráč vítěz volejbal basketbal házená",
  },
  {
    id: "games",
    name: "Hry a hračky",
    words:
      "panenka míč drak skládačka šachy karty kostka domino kulička káča robot medvídek vláček stavebnice buben " +
      "píšťalka balonek loutka houpačka skluzavka švihadlo obruč pěšec král královna jezdec střelec věž dáma hra " +
      "hračka bludiště hádanka kvíz kolotoč pískoviště kuželky plastelína",
  },
  {
    id: "jobs",
    name: "Povolání",
    words:
      "pekař řezník kuchař lékař lékárník zubař veterinář farmář učitel pilot řidič námořník voják policista " +
      "hasič instalatér zedník malíř spisovatel zpěvák herec tanečník soudce právník bankéř úředník číšník " +
      "kominík zahradník krejčí holič kadeřník truhlář tesař elektrikář inženýr vědec knihovník horník rybář " +
      "umělec pošťák hodinář kovář",
  },
  {
    id: "body",
    name: "Lidské tělo",
    words:
      "hlava vlas tvář oko ucho nos ústa ret jazyk zub brada líce krk rameno ruka loket zápěstí dlaň prst palec " +
      "nehet hruď záda břicho bok noha koleno kotník chodidlo pata kůže kost srdce plíce mozek sval obočí čelo " +
      "žaludek řasa",
  },
  {
    id: "health",
    name: "U lékaře",
    words:
      "lékař sestra pacient lék tableta sirup obvaz náplast injekce očkování horečka kašel rýma chřipka bolest " +
      "kýchání vyrážka teploměr ordinace nemocnice sanitka lékárna recept sádra berle vozík zdraví odpočinek " +
      "vitamín kapesník rána jizva čekárna prohlídka dávka nachlazení",
  },
  {
    id: "clothes",
    name: "Oblečení",
    words:
      "košile halenka sukně šaty kalhoty džíny šortky kabát bunda svetr šála klobouk čepice rukavice ponožka bota " +
      "kozačka sandál pantofel pásek kravata vesta pyžamo oblek uniforma kapuce knoflík zip kapsa límec rukáv " +
      "zástěra pláštěnka punčochy plavky montérky tričko mikina sako kroj",
  },
  {
    id: "travel",
    name: "Cestování",
    words:
      "výlet cesta dovolená lístek pas kufr taška batoh mapa průvodce hotel penzion kemp stan letiště let letadlo " +
      "vlak nádraží nástupiště autobus trajekt plavba přístav hranice celnice zavazadlo suvenýr pohlednice fotka " +
      "fotoaparát turista trasa kompas rezervace zpoždění památka cestovatel",
  },
  {
    id: "transport",
    name: "Doprava",
    words:
      "auto autobus tramvaj vlak taxi kolo koloběžka motorka náklaďák dodávka loď člun trajekt jachta kánoe kajak " +
      "vor letadlo vrtulník raketa balon traktor sanitka metro lanovka saně motor silnice most tunel kolej benzín " +
      "garáž parkoviště dálnice křižovatka semafor trolejbus",
  },
  {
    id: "town",
    name: "Ve městě",
    words:
      "ulice silnice náměstí park most věž kostel hrad muzeum divadlo kino knihovna škola nemocnice banka obchod " +
      "trh pekárna kavárna hotel nádraží úřad továrna kašna socha lavička lampa přechod chodník roh čtvrť galerie " +
      "pošta lékárna stadion hřiště radnice zámek sídliště tramvaj",
  },
  {
    id: "shopping",
    name: "Na nákupech",
    words:
      "obchod trh stánek košík vozík taška účtenka cena výprodej sleva pokladna fronta pult police regál mince " +
      "bankovka peněženka cenovka značka dárek zákazník prodavač velikost zrcadlo kabinka objednávka doručení " +
      "balík seznam pekárna řeznictví květinářství drogerie potraviny nákup akce karta",
  },
  {
    id: "school",
    name: "Ve škole",
    words:
      "žák učitel třída hodina lavice židle tabule křída pero tužka guma pravítko kniha sešit strana úkol test " +
      "písemka známka mapa glóbus taška aktovka přestávka zvonek tělocvična knihovna rozvrh předmět dějepis " +
      "matematika fyzika chemie zeměpis čtení psaní diktát penál kružítko nůžky ředitel",
  },
  {
    id: "office",
    name: "V kanceláři",
    words:
      "stůl židle počítač monitor klávesnice myš tiskárna papír desky soubor sešívačka sponka pero obálka razítko " +
      "dopis telefon porada zpráva šéf kolega termín kalendář diář poznámka štítek nůžky páska lepidlo zásuvka " +
      "skříň lampa nástěnka rozpočet faktura kopírka složka",
  },
  {
    id: "music",
    name: "Hudba",
    words:
      "píseň nota tón akord sbor kapela klavír kytara housle violoncello flétna buben trubka roh harfa varhany " +
      "banjo harmonika klarinet hoboj tuba saxofon basa melodie rytmus tempo zpěvák koncert opera orchestr " +
      "dirigent pódium balada ukolébavka hymna deska rádio mikrofon zpěv",
  },
  {
    id: "art",
    name: "Umění a tvoření",
    words:
      "barva štětec plátno stojan paleta tužka pastelka křída inkoust hlína keramika socha rám portrét skica " +
      "kresba koláž mozaika jehla nit vlna příze pletení lepidlo nůžky papír obraz galerie muzeum umělec ateliér " +
      "vzor výšivka krajka stín malba pastel",
  },
  {
    id: "books",
    name: "Knihy",
    words:
      "kniha strana obálka kapitola příběh román báseň pohádka bajka mýtus pověst autor spisovatel básník čtenář " +
      "název hrdina děj konec knihovna police záložka deník dopis komiks atlas slovník časopis noviny věta slovo " +
      "verš rým rejstřík tisk vydavatel knihkupectví",
  },
  {
    id: "tools",
    name: "V dílně",
    words:
      "kladivo hřebík šroub matice pila vrtačka pilník dláto hoblík klíč kleště metr vodováha žebřík lepidlo " +
      "barva štětec svěrák svorka sekera nůž hák pant drát prkno dřevo piliny lopata kbelík šroubovák přilba " +
      "kufřík nářadí dílna vrták šroubek",
  },
  {
    id: "shapes",
    name: "Tvary",
    words:
      "kruh čtverec trojúhelník obdélník ovál kostka koule válec kužel jehlan hranol šestiúhelník pětiúhelník " +
      "hvězda srdce oblouk spirála kosočtverec lichoběžník čára bod úhel strana hrana vrchol křivka poloměr " +
      "průměr střed mřížka vzor kroužek kříž elipsa půlkruh úhlopříčka čtvereček",
  },
  {
    id: "family",
    name: "Rodina",
    words:
      "máma táta otec matka rodič syn dcera dítě miminko bratr sestra dvojče teta strýc bratranec sestřenice " +
      "neteř synovec babička dědeček vnuk vnučka manželka manžel nevěsta ženich rodina domov svatba narozeniny " +
      "batole děda vnouče tchyně tchán švagr švagrová",
  },
  {
    id: "feelings",
    name: "Pocity",
    words:
      "radost láska naděje strach hněv hrdost stud starost smutek žal závist klid mír úleva překvapení potěšení " +
      "údiv důvěra pochybnost nuda odvaha laskavost trpělivost vděčnost štěstí smích úsměv slza objetí útěcha " +
      "nálada zlost nadšení zvědavost touha žárlivost lítost hrůza",
  },
  {
    id: "space",
    name: "Vesmír",
    words:
      "slunce měsíc hvězda planeta kometa meteor asteroid galaxie dráha raketa astronaut kosmonaut družice " +
      "dalekohled kráter zatmění gravitace vesmír kosmos mlhovina obloha noc svítání soumrak raketoplán kabina " +
      "sonda mimozemšťan prach prstenec obzor souhvězdí hvězdárna světlo skafandr satelit",
  },
  {
    id: "computers",
    name: "Počítače a telefony",
    words:
      "počítač notebook tablet telefon mobil obrazovka klávesnice myš kabel nabíječka baterie tlačítko ikona " +
      "aplikace soubor složka hra zpráva tiskárna skener fotoaparát reproduktor sluchátka mikrofon paměť stránka " +
      "video fotka síť signál aktualizace robot čip data kód program kurzor pixel displej",
  },
  {
    id: "celebrations",
    name: "Oslavy",
    words:
      "oslava večírek narozeniny dort svíčka dárek balonek pohlednice host pozvánka hudba tanec píseň přípitek " +
      "hostina svatba stuha mašle kostým maska průvod ohňostroj festival svátek výročí konfety lampion přání " +
      "potlesk výzdoba piknik hostitel ples veselí zábava jarmark pouť",
  },
  {
    id: "camping",
    name: "Táboření",
    words:
      "stan tábor oheň táborák baterka lucerna spacák karimatka mapa kompas lano nůž kotlík hrnec vařič zápalka " +
      "sekera dřevo poleno klacek batoh stezka túra řeka jezero les hvězda měsíc sova komár repelent deka kánoe " +
      "píšťalka špekáček slanina ešus plachta ohniště",
  },
  {
    id: "river",
    name: "U řeky",
    words:
      "řeka potok břeh most přívoz loďka vor kánoe veslo pádlo ryba pstruh kapr štika žába kachna labuť vydra " +
      "bobr rákos vrba mlýn hráz jez ostrov proud vlnka oblázek kámen písek bahno prut síť háček návnada rybář " +
      "volavka vážka sumec",
  },
  {
    id: "time",
    name: "Čas",
    words:
      "sekunda minuta hodina den týden měsíc rok desetiletí století ráno poledne odpoledne večer noc půlnoc " +
      "svítání soumrak dnešek zítřek včerejšek hodiny hodinky kalendář datum období jaro léto podzim zima víkend " +
      "narozeniny okamžik chvíle budoucnost minulost přítomnost budík stopky",
  },
  {
    id: "herbs",
    name: "Bylinky a koření",
    words:
      "sůl pepř máta bazalka tymián šalvěj kopr petržel pažitka rozmarýn oregano česnek zázvor skořice hřebíček " +
      "vanilka šafrán paprika kmín fenykl kari hořčice anýz libeček majoránka estragon koriandr kardamom kurkuma " +
      "heřmánek kopřiva meduňka lípa jitrocel měsíček koření",
  },
];

// The leftover letters reveal these traditional sayings or short congratulations, read row by row.
export const MESSAGES = [
  "Bravo",
  "Skvělé",
  "Hotovo",
  "Výborně",
  "Paráda",
  "Jen tak dál",
  "Pěkná práce",
  "Tak se to dělá",
  "Bystré oko",
  "Ostrý zrak",
  "Dobrou chuť",
  "Krásný den",
  "Hodně štěstí",
  "Jde to jako po másle",
  "Kdo hledá, najde",
  "Lež má krátké nohy",
  "Jaký otec, takový syn",
  "Vrána k vráně sedá",
  "Dobrá rada nad zlato",
  "Pomalu dál dojdeš",
  "Mýlit se je lidské",
  "Sytý hladovému nevěří",
  "Všeho moc škodí",
  "Jaká práce, taková odměna",
  "Ráno je moudřejší večera",
  "Zvyk je železná košile",
  "I mistr tesař se někdy utne",
  "Tichá voda břehy mele",
  "Kdo šetří, má za tři",
  "Hlad je nejlepší kuchař",
  "V nouzi poznáš přítele",
  "Veselá mysl, půl zdraví",
  "Bez práce nejsou koláče",
  "Kdo si počká, ten se dočká",
  "Kde je vůle, tam je cesta",
  "Nekupuj zajíce v pytli",
  "Dvakrát měř, jednou řež",
  "Ranní ptáče dál doskáče",
  "Trpělivost růže přináší",
  "Všude dobře, doma nejlépe",
  "Co oči nevidí, srdce nebolí",
  "Neříkej hop, dokud nepřeskočíš",
  "Opakování je matka moudrosti",
  "Všechno zlé je k něčemu dobré",
  "Kdo nic nedělá, nic nezkazí",
  "Zdraví je největší bohatství",
  "Komu se nelení, tomu se zelení",
  "Jablko nepadá daleko od stromu",
  "Kdo pozdě chodí, sám sobě škodí",
  "Darovanému koni na zuby nekoukej",
  "Není všechno zlato, co se třpytí",
  "Když se dva perou, třetí se směje",
  "Kdo jinému jámu kopá, sám do ní padá",
  "Kolik jazyků umíš, tolikrát jsi člověkem",
  "Jak se do lesa volá, tak se z lesa ozývá",
  "Lepší vrabec v hrsti než holub na střeše",
  "Co můžeš udělat dnes, neodkládej na zítřek",
  "Kdo se směje naposled, ten se směje nejlépe",
];
