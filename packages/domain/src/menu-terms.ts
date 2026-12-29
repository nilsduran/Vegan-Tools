/**
 * @file menu-terms.ts
 * @description Hand-written Catalan and Spanish words for animal products and for dishes
 * that usually carry them. The Open Food Facts lexicon describes packaged food and knows
 * few menu words ("llom", "entrecot", "llagostins", "maionesa", "croquetes").
 *
 * How to add a word:
 * - List the singular. Regular plurals are found by the matcher (animal-lexicon.ts); list
 *   an irregular one, or one shorter than five letters, next to it ("bou, bous").
 * - Accents are ignored, so check what the bare word means in the other label languages:
 *   "bé" (lamb) is English "be", "raps" (monkfish) is German rapeseed, "rapé" French
 *   "râpé" (grated). Check cooking words too: Catalan "gall" (rooster) is also a wedge
 *   and "paella" a frying pan.
 *   When it collides, list it with its context ("be a la brasa").
 * - A word that is animal only sometimes goes to a DISHES group: the answer becomes "needs
 *   confirmation", never "not vegan".
 */

/** Meat, fish, seafood and slaughter by-products, whatever they are cooked with. */
const MEAT_AND_FISH = `
  vedell, vedelleta, ternero, bou, bous, buey, vaca vella, vaca vieja, vaca madurada, vaca rubia,
  entrecot, entrecotte, entrecote, entrecó, xuletó, xuleta, xulletó, txuleta, txuletón, chuletón, chuleta, chuletita, chuletilla,
  solomillo, filet mignon, filet ibèric, filet a la brasa, filet a la planxa, chateaubriand, tournedos, turnedó,
  rosbif, wagyu, angus, kobe, tomahawk, picanya, picaña, onglet, entraña, entranya, matambre, churrasco, xurrasco, xurrasquet, zancarrón,
  tira de rostit, tira de asado, tira d'asado, asado de tira, asado argentino, asado criollo, vacío a la brasa, vacío a la parrilla,
  costelló, costellons, llata, llom, lomo, llonza, jarret, jarrete, ossobuco, rabo, morcillo, babilla, contrafilet,
  espatlla, espatlleta, paletilla, paleta ibérica, paleta de bellota, paleta d'aglà,
  galta, carrillera, carrillada, bisté, bistés, cecina,
  secreto ibérico, secreto de cerdo, secreto a la brasa, secret ibèric, secret de porc, secret a la brasa,
  presa ibérica, presa de porc, presa de cerdo, presa a la brasa,
  lagarto ibérico, abanico ibérico, ibéricos, ibèrics, pincho moruno, pinchos morunos, pintxo moruno, pintxos morunos,
  pinxo moruno, pinxos morunos, parrillada argentina, parrillada mixta, graellada mixta,
  pluma ibérica, pluma de cerdo, pluma a la brasa, ploma ibèrica, ploma de porc, ploma a la brasa,

  porquet, porcella, porcí, porcina, carne de porcino, origen porcino, plasma porcino, plasma bovino,
  garrí, garrinet, cochinillo, lechón, porcellet, senglar, jabalí, cochinita,
  tocino, cansaladeta, panxeta, papada, peuets, manitas, morro, morret, oreja, orella,
  careta a la brasa, careta frita, careta fregida, costellam, costillar, codillo, garró, espinazo, espinada,
  llardó, llardons, torrezno, cotna, cotnes, porchetta, guanciale, bondiola, jabugo, pernilet, jamoncito, beacon,
  magra amb tomàquet, magra con tomate, magro con tomate, lacón,

  xaiet, xais, corder, lechazo, lechal, ternasco, borrego, carnero, cabrit, cabrito, costelleta,
  be a la brasa, be al forn, be rostit, peus de be, cuixa de be, carn de be, mitjana de be, mitjanes de be,

  fetge, fetget, higadillo, higadito, ronyó, riñón, tripa, cap i pota, cap i tripa, capipota, peu i tripa, freixura, freginat,
  sang, sangre, llengua, lengua, cervell, cervellet, sesos, criadilla, turmes, molleja, lletó, lletons,
  pedrer, pedreret, moella, moll de l'os, moll d'os, tuétano, gallinejas, entresijos, zarajos, asadura, asadurilla, menudillo, gandinga, pringá,
  fuagrás, foiegras, paté de campaña, paté de campanya, paté ibérico, paté ibèric, paté de la casa,
  paté de pebre verd, paté a la pimienta, taula de patés, tabla de patés, assortiment de patés, surtido de patés,

  embotit, embutido, embutit, xarcuteria, charcutería, fuetet, llangonissa, salsitxó, salchichón, secallona, somalla,
  espetec, xoricet, choricito, xistorra, txistorra, morcillita, botifarró, botifarreta, botifarrona, butifarrón,
  butifarreta, bull blanc, bull negre, bull de llengua, bull de fetge, bull de tonyina, bisbe negre, bisbe blanc,
  bisbot, girella, xolís, camaiot, camallot, vària negra, nduja, botillo, fiambre, farinato, androlla,
  chosco, morcón, sabadeña, rosta, salsitxa, salsitxeta, salchicha, salchichita,

  pollastret, pollito, pechuga, cuixa, cuixeta, muslo, muslito, contramuslo, contracuixa,
  gall d'indi, galls d'indi, gall rostit, gall farcit, gall de pagès, gall de corral, gall del penedès,
  gall de sant pere, gall de mar, gallo a la plancha, gallo frito, gallo al horno, gallo de corral, gallo rebozado, filetes de gallo,
  arroz con gallo, indiot, titot, pavita, aneguet, magret, oca, oques, capó, capons, capón, pularda, poularde, gallina,
  pintada rostida, pintada al forn, pintada farcida, pintades rostides, gallina de guinea,
  faisà, faisán, perdiu, perdiz, perdices, guatlla, guàtlera, codorniz, codornices, colomí, colom, pichón,
  paloma torcaz, tudons, becada, estruç, avestruz, picantó, picantón, coquelet, tord, volateria,
  plats de caça, civet de caça, estofat de caça, arròs de caça, terrina de caça, guiso de caza, estofado de caza,
  arroz de caza, paté de caza,
  conillet, conejito, llebre, liebre, cérvol, ciervo, venado, isard, cabirol, corzo, daina, gamo, bisó, bisonte,
  cavall, caballo, poltre, potro, cangur, cargol, cargolí, caragol, caragolí, granota, anca, anques, rana, ranas,

  peixet, pescadito, pescaíto, pez, mariscada, morralla, sorell, fruits de mar, frutos de mar, kanikama,
  bacallanet, kokotxa, cocotxa, cococha, llucet, lluça, merluzita, pescadilla, pescadeta, rapet, cues de rap,
  rape a la plancha, rape al horno, rape a la marinera, rape alangostado, rape en salsa, rape con gambas,
  cola de rape, colas de rape, lomo de rape, medallones de rape, salsa de rape,
  rèmol, rodaballo, orada, daurada a la sal, daurada salvatge,
  llop de mar, lubina, tonyineta, ventresca, bonítol, bonito, albacora, melva, palometa, caballa,
  sardineta, sardinilla, arengada, anxoveta, garum,
  moll de roca, molls de roca, molls fregits, molls a la planxa, molls al forn, filets de moll,
  roger de roca, rogers de roca, rogers fregits, rogers a la planxa, filets de roger, salmonete,
  escórpora, cap roig, cabracho, gallineta, dentón, sargo, sard a la planxa, sard al forn, pagell, pagel, breca,
  besuc, besugo, pagre, pargo, mabra, oblada, llissa, mújol, mero, meros, anfós,
  nero a la planxa, nero al forn, suquet de nero, cherna, xerna, corball, lluerna, raor, raors,
  morena fregida, morena frita, murena, anguila, angula, gulas, gules, lamprea, llampresa, emperador,
  círvia, serviola, seriola, llampuga, lampuga, bacaladilla, musola, mussola, cazón, tintorera, tauró, tiburón, marrajo,
  rajada a la planxa, rajada a la gallega, ala de rajada, ales de rajada, raya a la plancha, raya a la gallega,
  raya a la mantequilla, ala de raya, aranya, araña de mar, rata de mar, bruixa a la planxa, bruixes a la planxa, palaia, pelaia, palaya,
  platussa, acedía, sonso, joell, jonquillo, xanguet, chanquete, aladroc, xucla, esturió, esturión, tenca, panga,
  abadejo, maruca, mojama, moixama, espineta, hamachi, unagi, maguro, ikura, tobiko, masago, sake nigiri, niboshi,
  gilda, pintarroja, brótola, mòllera, juriol, jurel, chicharro, paparda, alatxa, alacha, pijota,
  espardenya, espardeña, cohombro de mar, cogombre de mar, nam pla, nuoc mam,

  calamarcet, calamarset, calamarsó, calamarcito, chipirón, xipiró, txipirón, chopito, xopet, puntillas, puntilletes, puntillitas,
  rabas, canana, pota fregida, anelles de pota, potón, sipió, sipiona, sepionet, sepieta, sipieta, sepiola, sepión,
  choco frito, chocos fritos, choco a la plancha, chocos a la plancha, choco a la brasa, guiso de choco, choco en su tinta, chocos en su tinta, arroz con choco,
  pops a la planxa, pops amb ceba, popet, popets, pulpito, salsa de tinta, en su tinta, en la seva tinta,
  amb la seva tinta,

  gambeta, gambita, gambons, gambón, gambot, langostino, llagostí, llagosta, llamàntol, bogavante, bogavant, escamarlà, cigaleta,
  carrabiner, cranquet, cangrejo, nècora, centollo, centolla, cabra de mar, bou de mar, buey de mar, txangurro,
  changurro, percebe, camaró, quisquilla, navalla, navaja, longueirón, tellina, coquina, vieira, petxina,
  zamburiña, zamburinya, ostrons, ostión, cañaílla, canyadilla, bígaro, orella de mar, oreja de mar, pegellida,
  lapa, lapas, dàtil de mar, dàtils de mar, garota, garotes, garoina, garoines, eriçó de mar, eriçons, erizo,
  ortiga de mar, ortigues de mar, ortigas de mar, ortiguilla, catxel, rossellona, xirla, chirla, krill, ebi,

  hueva, botarga, bottarga, poutargue, tarama, taramasalata,

  greixos animals, grasas animales, manteca colorá, manteca ibérica, manteca de vaca,
  brou d'os, brou d'ossos, brou d'olla, brou d'escudella, caldo de huesos, demi glace, demiglace, bovril,
  colapez, elastina, queratina, àcid carmínic, ácido carmínico, fosfat d'os, fosfato de hueso, pepsina,
  hemoglobina, castóreo, nubes de azúcar, núvols de sucre,

  esqueixada, hamburguesa de vaca, burger de vaca, lomo de vaca, carpaccio de vaca, steak tartar de vaca,
  gazpacho manchego, gazpachos manchegos, ropa vieja, duelos y quebrantos, zurrukutuna, sorropotún, zorza, raxo, serranito,
  cachopo, san jacobo, sanjacobo, san jacobos, cordon bleu, flamenquín, escalopí, escalopín,
  sandvitx mixt, sándwich mixto, bikini de pernil, char siu, tonkatsu, tonkotsu, sashimi, takoyaki, har gow,
  bullabesa, bouillabaisse, galantina, aspic,
  arròs a banda, arroz a banda, del senyoret, del señoret, arroz senyoret, arròs senyoret,
  paella marinera, paella mixta, paella valenciana, paella parellada, arròs parellada, arroz parellada
`;

/** Meat on their own ("vaca a la brasa"), but in a dairy text they only say whose milk it is. */
const MILK_ANIMALS = "vaca, oveja, ovella, cabra, búfala";

/**
 * Animal cuts and dishes that also give their name to a plant cooked the same way:
 * "costelles de blat de moro", "alitas de coliflor", "caviar d'albergínia". They are
 * animal unless the plant is named right after.
 */
const MEAT_UNLESS_PLANT_NAMED = `
  bistec, pastrami, costella, costilla, aleta, alita, callos, carnitas, escalopa, escalope, milanesa,
  rostit de, de rostit, rostit català, mandonguilla, pilotilla, albóndiga, albóndigas, albondiguilla, brandada, marmitako, marmitaco, caviar, manteca
`;

/** Dairy, egg and bee products, and preparations that are dairy or egg by definition. */
const DAIRY_EGG_AND_BEE = `
  lácteo, láctea, productes làctics, derivats làctics, sòlids làctics, proteïna làctia, proteïnes làcties,
  matèria grassa làctia, sèrum làctic, suero lácteo, suero en polvo, proteína de suero, sèrum en pols,
  proteïna de sèrum, xerigot, calostre, calostro, cajeta, quefir, lactitol, xocolata blanca, chocolate blanco,
  nata muntada, nata montada,
  formatget, formatge crema, quesito, queso crema, recuit, brossat, brull, brulls, tupí, tou dels til·lers, mahón,
  manxec, manchego, idiazabal, cabrales, tetilla, roncal, payoyo, majorero, torta del casar, torta de la serena,
  gamonéu, valdeón, arzúa, tronchón, ibores, queixo, cottage, mozzarela, mozarela, mozarella, muzzarella,
  burrata, burratina, stracciatella, parmesano, parmigiano, ricota, mascarpó, provoleta, provola, scamorza,
  caciocavallo, emental, boursin, chèvre, xèdar, haloumi, labneh, labne, philadelphia, tête de moine, appenzeller,
  quesadilla, quesada, cheeseburger, cheesecake, pannacotta, tzatziki, raita,
  beixamel, bechamel, besamel, besamela, crema pastissera, crema pastelera, nutella, nocilla,

  ouet, huevito, ovoproducte, ovoproducto, huevina, truiteta, tortillita,
  truita de patates, truita de patata, truita francesa, truita de carbassó, truita d'espinacs, truita de ceba,
  truita d'albergínia, truita de bolets, truita de carxofes, truita d'espàrrecs, truita de mongetes, truita paisana,
  tortilla de patata, tortilla de patatas, tortilla española, tortilla francesa, tortilla paisana, tortilla trufada,
  tortilla vaga, tortilla de calabacín, tortilla de espinacas, tortilla de cebolla, tortilla de setas,
  tortilla de alcachofas, tortilla de espárragos, tortilla de betanzos, tortilla con cebolla, tortilla sin cebolla,
  tortilla de la casa, tortilla del día, tortilla al gusto, pincho de tortilla, pintxo de tortilla,
  pintxo de truita, bocadillo de tortilla, montadito de tortilla, entrepà de truita,
  maionesa, mayonesa, mahonesa, lactonesa, holandesa, bearnesa, meunière, gribiche,
  tocino de cielo, tocinillo de cielo, tocinillo, tocinet de cel,

  cera d'abelles, cera de abeja, pol·len d'abella, polen de abeja, polen de abejas, hidromel, hidromiel, aiguamel,
  bresca, panal
`;

/** Usually cooked with meat, fish or their stock; a plant named right after settles it. */
const DISHES_UNLESS_PLANT_NAMED = `
  hamburguesa, hamburguesita, burger, filete, nugget, nuggets, kebab, shawarma, xauarma, gyros, kefta, kofta,
  carpaccio, tàrtar, tartare, steak, steak tartar, steak tartare, tataki, ceviche, cebiche, tiradito, fricandó, sarsuela, zarzuela,
  civet, ragú, ragut, bolonyesa, boloñesa, bolognesa, bolognese, estofat de, estofado de, pepito,
  paella de la casa, paella del día, paella de muntanya, paella de montaña, paella negra, paellas, fideuà, fideuada, suquet, fumet, brou de, brou casolà, caldo de, caldo casero,
  caldo gallego, consomé, dashi, bisque, terrina,
  sushi, nigiri, maki, uramaki, temaki, gyoza, karaage, katsu, yakitori, poke bowl,
  tortitas, aceitunas rellenas, olives farcides, esqualè, escualeno, quitosà, quitosan, quitosano,
  cuajo, quall
`;

/**
 * Usually made with meat, dairy, egg or lard, also in their vegetable version (béchamel in
 * "croquetes de bolets", tuna and egg in a "sandvitx vegetal"). Only a vegan word settles it.
 */
const DISHES_UNLESS_VEGAN = `
  frankfurt, fràncfort, hot dog, hot dogs, perrito caliente, micuit, al pastor,
  rajada, raya, tigres, lengua de vaca, llengua de bou, cor de bou, corazón de buey,
  escudella, escudelleta, canelons, canalons, canelones, canelón, pilota, cocido madrileño, cocido montañés,
  cocido maragato, cocido completo, puchero, olla barrejada, olla aranesa, olla podrida, fabada, favada,
  faves a la catalana, fabes a la catalana, habas a la catalana, faves ofegades, llenties a la riojana,
  lentejas a la riojana, patates a la riojana, patatas a la riojana, trinxat, croqueta,
  bomba de la barceloneta, bombes de la barceloneta, bomba picant, bombes picants, bikini, biquini, club sandwich,
  sandvitx vegetal, entrepà vegetal, sándwich vegetal, bocadillo vegetal, bocata vegetal, pastel vegetal,
  llibret, librito, carbonara, macarrons de la iaia, macarrons del cardenal, lasanya, lasaña, lasagna,
  musaca, mussaca, musaka, moussaka, empanada, empanadilla, migas extremeñas, migas manchegas, migas del pastor,
  gachas manchegas, albergínies farcides, berenjenas rellenas, carbassons farcits, calabacines rellenos,
  pebrots farcits, pimientos rellenos, piquillos rellenos, cebes farcides, col farcida, farcellets de col,
  arròs a la cubana, arroz a la cubana, arroz a la zamorana, arròs de muntanya, mar i muntanya, mar y montaña,
  xató, xatonada, empedrat, romescada, all i pebre, rossejat, arròs negre, arroz negro, a la marinera, salsa marinera,
  salpicón, ensaladilla, ensalada rusa, amanida russa, amanida cèsar, ensalada césar, caesar salad, salsa cèsar,
  amanida catalana, ensalada catalana, california roll, okonomiyaki, ramen, siu mai, shumai,
  xiao long bao, dim sum, pad thai, bibimbap, som tam, som tum, somtam, somtum,
  ensalada de papaya verde, amanida de papaia verda, green papaya salad, tom yum, tom kha, tikka masala, tandoori, korma, worcestershire,
  salsa perrins,

  allioli, alioli, all i oli, ajoaceite, salsa tàrtara, salsa rosa, salsa ranch, salsa espanyola,
  salsa española, gravy, pesto, muselina, mussolina, a la crema, velouté, parmentier, ajoarriero, gazpachuelo, chanfaina,
  remenat de, remenats de, revuelto de, revuelto con, revuelto al, gratinat, gratinada, gratinado, quiche, quitxe, soufflé, sufle,
  vol au vent, risotto, ravioli, tortellini, calzone, pizza margarita, pizza margherita,
  pizza quatre estacions, pizza cuatro estaciones, patates emmascarades, patates estrellades, patatas estrelladas,
  vichyssoise, salmorejo, sopa de ceba, sopa de cebolla, sopa d'all, sopa de ajo, sopa castellana, sopa de galets,
  sopa de fideus, fondue, café tallat, café cortado, cappuccino, capuchino, caputxino,

  crema catalana, crema cremada, flam, flams, flan, flanes, natilla, manjar blanco, mousse, tiramisú,
  pastís de, pastís del, pastís casolà, pastissos, pastel de, pastel del, pastel casero, pasteles, tarta, coulant, brownie, croissant, cruasán, brioix, brioche,
  magdalena, madalena, melindro, ensaïmada, xuixo, xuxo, bunyol, buñuelo, mona de pasqua, tortell, roscón,
  coca de sant joan, coca de crema, lioneses, profiterol, profiterole, éclair, pet de monja, pets de monja,
  carquinyoli, carquiñoli, catànies, borregos, neula, teules, barquillo, crep, creps, crepe, gofre, waffle, pancake,
  púding, pudin, pudding, budín, torrada de santa teresa, torrades de santa teresa, torrija, bescuit, bizcocho,
  semifred, semifreddo, semifrío, goxua, pantxineta, baba al rom, baba al ron, borratxos de tarragona,
  sobao, filloa, milhojas, mil fulles, milfulls, milfulles, polvorón, mantecado, mantegada, pa de pessic, rosquilla,
  llengües de gat, lenguas de gato, bienmesabe, donut, gelat, helado, batut de, batuts de, batido de,
  batidos, milkshake, trufa de xocolata,
  trufes de xocolata, trufa de chocolate, trufas de chocolate, pijama, banana split, braç de gitano,
  brazo de gitano, panellet, ametllat, macaron, pavlova, sabayón, alfajor, torró, turrón,
  llaminadura, golosina, gominola, ossets de goma, ositos de goma
`;

/** Plant products whose name contains one of the words above. */
const PLANT_TERMS = `
  pistachio cream, crema di pistacchio, creme de pistache,
  carn de codony, carne de membrillo, mel de canya, miel de caña, miel de agave, mel d'atzavara, mel d'agave,
  gelatina d'agar, gelatina de agar,
  tomàquet cor de bou, tomàquets cor de bou, tomate corazón de buey, tomates corazón de buey,
  pico de gallo, ull de perdiu, cua de cavall, cola de caballo, sangre de drago, sang de drac,
  seta ostra, setas ostra, seta de ostra, setas de ostra, bolet ostra, bolets ostra, bolet d'ostra, bolets d'ostra,
  hongo ostra, hongos ostra, ou de reig, ous de reig,
  orella de judes, orelles de judes, orella de gat, orelles de gat, oreja de judas, orejas de judas, oreja de madera,
  criadilla de tierra, criadillas de tierra, alubia riñón, alubias riñón, judía riñón, judías riñón,
  pisto manchego, melón manchego, azafrán manchego, cremor tàrtar, cremor tártaro, cream of tartar,
  té helado, té verde helado, té negro helado, té gelat, café helado, cafè gelat,
  remenat de tofu, tofu remenat, revuelto de tofu, tofu revuelto, caldo de cocción, brou de cocció,
  sin lácteos, sense làctics, sense lactis, no lácteo, no láctea, fermentos lácteos,
  pop corn, albúmina de patata, albúmina de cigró, albúmina de garbanzo, potato albumin, chickpea albumin,
  vegetable albumin, polpes,
  oyster mushroom, oyster mushrooms, butter bean, butter beans, butter lettuce, beefsteak tomato, beefsteak tomatoes,
  ferments de iogurt, fermentos de yogur, ferments de yaourt,
  lactose free, dairy free, milk free, egg free, free from dairy, free from milk, free from lactose, sans lactose, laktosefrei
`;

/** Plants that name the material: "hamburguesa de llenties", "carpaccio de remolatxa". */
const PLANT_FILLINGS = `
  tofu, seitan, soja, tempeh, heura, jackfruit, yaca, verdura, verdures, verduras, llegums, legumbres,
  llenties, lentejas, cigrons, cigró, garbanzos, mongetes, alubias, judías, pèsols, guisantes, quinoa,
  coliflor, col, coles, carbassó, calabacín, carbassa, calabaza, albergínia, berenjena, remolatxa, remolacha,
  tomàquet, tomate, pastanaga, zanahoria, carxofa, carxofes, alcachofa, alcachofas, pebrot, pebrots, pimiento, pimientos,
  bolets, setas, gírgola, gírgoles, xampinyó, xampinyons, champiñón, champiñones, ceps, boletus, portobello, shiitake, palmito, palmitos, alga, algues, algas, kombu, miso,
  alvocat, aguacate, cogombre, pepino, mango, pinya, piña, síndria, sandía, maduixa, fresa, poma, manzana,
  blat, moresc, maíz, mill, mijo, arròs, arroz, civada, avena, ametlla, ametlles, almendra, almendras, oliva, olives, aceitunas,
  cacau, cacao, karité, coco, cacauet, cacahuete, palma, horta, huerta, celulosa, cel·lulosa, alginat, alginato
`;

const toTerms = (list: string): string[] => list.split(",").map((term) => term.trim()).filter(Boolean);

/** What it takes for a listed word to name a plant-based product. */
export type PlantReading =
  /** Any plant qualifier: "formatge vegetal", "llet de soja". */
  | "qualifier"
  /** The same, or a plant named right after: "hamburguesa de llenties". */
  | "filling"
  /** Only a vegan word: "croquetes veganes". */
  | "vegan_word";

export interface MenuTermGroup {
  terms: string[];
  status: "non_vegetarian" | "vegetarian" | "ambiguous";
  plantReading: PlantReading;
  milkAnimal?: boolean;
}

export const MENU_TERM_GROUPS: MenuTermGroup[] = [
  { terms: toTerms(MEAT_AND_FISH), status: "non_vegetarian", plantReading: "qualifier" },
  { terms: toTerms(MILK_ANIMALS), status: "non_vegetarian", plantReading: "qualifier", milkAnimal: true },
  { terms: toTerms(MEAT_UNLESS_PLANT_NAMED), status: "non_vegetarian", plantReading: "filling" },
  { terms: toTerms(DAIRY_EGG_AND_BEE), status: "vegetarian", plantReading: "qualifier" },
  { terms: toTerms(DISHES_UNLESS_PLANT_NAMED), status: "ambiguous", plantReading: "filling" },
  { terms: toTerms(DISHES_UNLESS_VEGAN), status: "ambiguous", plantReading: "vegan_word" },
];
export const MENU_PLANT_TERMS: string[] = toTerms(PLANT_TERMS);
export const MENU_PLANT_FILLINGS: string[] = toTerms(PLANT_FILLINGS);
