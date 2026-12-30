/**
 * @file privacy-text.ts
 * @description The privacy policy, in both languages. It is here and not in i18n.ts because the build also writes it into
 * the HTML of /privacy (vite.config.ts), and because i18n.ts is downloaded on every page.
 * Every sentence describes what the code does: if the code changes, change it here too.
 */

export interface LegalText {
  title: string;
  lead: string;
  updated: string;
  sections: Array<{ heading: string; paragraphs?: string[]; items?: string[] }>;
}

export const PRIVACY: Record<"ca" | "en", LegalText> = {
  en: {
    title: "Privacy Policy",
    lead: "Vegan Tools (vegantools.org) helps you find vegan food: restaurants on a map, menus read dish by dish and a product scanner. You can use it without an account. We do not track you, show ads or sell data.",
    updated: "Last updated: 30 December 2026",
    sections: [
      {
        heading: "1. If you sign in with Google",
        paragraphs: [
          "Google gives us your name, your email address, your profile photo and an identifier of your Google account. We do not ask for anything else: we cannot see your password, your emails, your contacts or your files.",
          "We use this data only to create your account, let you in and show your name and photo in your profile and next to the reviews you write. We do not use it for advertising or to train artificial intelligence, we do not sell it, and we share it only with the providers that run the service (section 5).",
          "You can remove the access at any time in your Google account, and delete your Vegan Tools account in Settings.",
        ],
      },
      {
        heading: "2. What we keep if you have an account",
        items: [
          "Your email address, username, name and photo. If you use a password, only an encrypted version of it.",
          "Your visits, with their date, rating, dishes and notes. Only you can see them.",
          "The dishes you give a heart to. The restaurant's page shows how many people liked each dish, without names, and your review of the place lists the ones you liked.",
          "Your reviews and your Top 4. They are public: anyone can see them, and reviews show your username and photo.",
          "Your corrections to restaurants, menus and dishes, and your reports that a place has closed. The result is public; who made them is not.",
        ],
      },
      {
        heading: "3. Photos, menus and products",
        items: [
          "The photo of a product or a label is sent to Google Gemini to be read. We do not keep it.",
          "The ingredients that you type, and the ingredient list of a scanned product, are sent to Google Gemini to be judged.",
          "The photo, PDF or link of a menu is read by Gemini and by DeepSeek, an open model, and its dishes are translated by GPT-6 Luna, from OpenAI. We use these last two through OpenRouter, and only with companies that do not keep what we send. We keep the file and the result, because the menu is useful to other people. Do not upload images in which people can be seen.",
          "If you report a wrongly classified dish, we keep the restaurant, the dish, what we said about it and what you write, but not who you are. Do not write personal details in it.",
          "Barcodes and product names are looked up in Open Food Facts, Open Beauty Facts and Open Products Facts.",
        ],
      },
      {
        heading: "4. Your location",
        paragraphs: [
          "We use your location only if you allow it, to show places near you. It goes to our server and, to search, to the map services in section 5. We do not save it in your account or keep a history of it.",
        ],
      },
      {
        heading: "5. Who else takes part",
        paragraphs: ["We share only what each service needs to do its job:"],
        items: [
          "Supabase: accounts, database and files.",
          "Render: hosts the website and our server.",
          "Google: sign-in, if you choose it, and Gemini to read photos and menus and to search for information about products and restaurants.",
          "OpenRouter: gives access to the models DeepSeek, which copies menus, and GPT-6 Luna, from OpenAI, which translates them.",
          "Geoapify, Photon, Nominatim and Overpass: search for places. OSRM: how long it takes to get there.",
          "CARTO, Geoapify, OpenFreeMap and OpenStreetMap: the map. As with any website, whoever serves the map or an image receives your IP address.",
          "YouTube: only if you press play on a video.",
          "Some of these companies are in the United States or other countries outside the European Union. When they process personal data for us, they do it under the safeguards that the GDPR requires, such as the European Commission's standard contractual clauses.",
        ],
      },
      {
        heading: "6. Cookies and data on your device",
        paragraphs: [
          "We do not use advertising or analytics cookies. Your browser keeps what the app needs to work: your session, language, theme, chosen city, lists, visits and recent scans. You can delete it in the browser. We only count totals, such as how many menus are read each day, without knowing who reads them.",
          "Whether you are vegan, vegetarian or neither stays on your device: we do not receive it or show it to anyone.",
        ],
      },
      {
        heading: "7. How we protect it and how long we keep it",
        items: [
          "Everything travels encrypted (HTTPS), and only our server can read the database.",
          "We keep your account data until you delete the account.",
          "We make backup copies in case something is damaged. They are private and we delete them after three months at most, so the data of a deleted account can remain in one until then.",
        ],
      },
      {
        heading: "8. Your rights",
        paragraphs: [
          "In Settings you can download your data and delete your account. Deleting it removes your profile, visits, reviews, dish hearts and Top 4. Your corrections to restaurants and menus stay, without your name.",
          "Under the GDPR you can also ask to see, correct, limit or object to the use of your data, and complain to your data protection authority (in Spain, the AEPD). We use your data to give you the service you ask for and, for the location, with your permission.",
          "You must be 16 or older to create an account.",
          "Vegan Tools is a non-profit project by Nils Duran, who is responsible for the data. For anything about your data, write to support@vegantools.org.",
        ],
      },
    ],
  },
  ca: {
    title: "Política de privacitat",
    lead: "Vegan Tools (vegantools.org) t'ajuda a trobar menjar vegà: restaurants en un mapa, cartes llegides plat per plat i un escàner de productes. El pots fer servir sense compte. No et rastregem, no hi ha anuncis i no venem dades.",
    updated: "Darrera actualització: 30 de desembre de 2026",
    sections: [
      {
        heading: "1. Si entres amb Google",
        paragraphs: [
          "Google ens dona el teu nom, el correu, la foto de perfil i un identificador del teu compte de Google. No demanem res més: no podem veure la contrasenya, els correus, els contactes ni els fitxers.",
          "Fem servir aquestes dades només per crear el compte, deixar-te entrar i ensenyar el teu nom i la foto al perfil i al costat de les ressenyes que escrius. No les fem servir per a publicitat ni per entrenar intel·ligència artificial, no les venem, i només les compartim amb els proveïdors que fan funcionar el servei (apartat 5).",
          "Pots retirar l'accés quan vulguis al teu compte de Google, i esborrar el compte de Vegan Tools a Configuració.",
        ],
      },
      {
        heading: "2. Què desem si tens compte",
        items: [
          "El correu, el nom d'usuari, el nom i la foto. Si entres amb contrasenya, només una versió xifrada.",
          "Les visites, amb la data, la valoració, els plats i les notes. Només les veus tu.",
          "Els plats a què poses un cor. La fitxa del restaurant diu a quanta gent ha agradat cada plat, sense noms, i la teva ressenya del local diu els que t'han agradat.",
          "Les ressenyes i el Top 4. Són públics: els pot veure tothom, i a les ressenyes hi surten el teu nom d'usuari i la foto.",
          "Les correccions de restaurants, cartes i plats, i els avisos que un local ha tancat. El resultat és públic; qui els ha fet, no.",
        ],
      },
      {
        heading: "3. Fotos, cartes i productes",
        items: [
          "La foto d'un producte o d'una etiqueta s'envia a Google Gemini perquè la llegeixi. No la desem.",
          "Els ingredients que escrius, i la llista d'ingredients d'un producte escanejat, s'envien a Google Gemini perquè els jutgi.",
          "La foto, el PDF o l'enllaç d'una carta els llegeixen Gemini i DeepSeek, un model obert, i els plats els tradueix GPT-6 Luna, d'OpenAI. Aquests dos els fem servir a través d'OpenRouter, i només amb empreses que no guarden el que els enviem. Desem el fitxer i el resultat, perquè la carta serveix a altres persones. No hi pugis imatges on es vegi gent.",
          "Si avises que un plat està mal classificat, desem el restaurant, el plat, què en dèiem i el que hi escriguis, però no qui ets. No hi posis dades personals.",
          "Els codis de barres i els noms de productes es busquen a Open Food Facts, Open Beauty Facts i Open Products Facts.",
        ],
      },
      {
        heading: "4. La teva ubicació",
        paragraphs: [
          "Només la fem servir si ho permets, per ensenyar-te llocs a prop. Va al nostre servidor i, per fer la cerca, als serveis de mapes de l'apartat 5. No la desem al compte ni en guardem cap historial.",
        ],
      },
      {
        heading: "5. Qui més hi intervé",
        paragraphs: ["Compartim només el que cada servei necessita per fer la seva feina:"],
        items: [
          "Supabase: comptes, base de dades i fitxers.",
          "Render: allotja el web i el nostre servidor.",
          "Google: l'inici de sessió, si el tries, i Gemini per llegir fotos i cartes i per buscar informació de productes i restaurants.",
          "OpenRouter: dona accés als models DeepSeek, que copia les cartes, i GPT-6 Luna, d'OpenAI, que les tradueix.",
          "Geoapify, Photon, Nominatim i Overpass: la cerca de llocs. OSRM: quant es triga a arribar-hi.",
          "CARTO, Geoapify, OpenFreeMap i OpenStreetMap: el mapa. Com a qualsevol web, qui serveix el mapa o una imatge rep la teva adreça IP.",
          "YouTube: només si reprodueixes un vídeo.",
          "Algunes d'aquestes empreses són als Estats Units o en altres països de fora de la Unió Europea. Quan tracten dades personals per a nosaltres, ho fan amb les garanties que demana el RGPD, com ara les clàusules contractuals tipus de la Comissió Europea.",
        ],
      },
      {
        heading: "6. Galetes i dades al teu dispositiu",
        paragraphs: [
          "No fem servir galetes de publicitat ni d'analítica. El navegador desa el que l'app necessita per funcionar: la sessió, l'idioma, el tema, la ciutat triada, les llistes, les visites i els escanejos recents. Ho pots esborrar des del navegador. Només comptem totals, com ara quantes cartes es llegeixen cada dia, sense saber qui les llegeix.",
          "Si ets vegà, vegetarià o cap de les dues coses es queda al teu dispositiu: no ho rebem ni ho ensenyem a ningú.",
        ],
      },
      {
        heading: "7. Com ho protegim i quant de temps ho guardem",
        items: [
          "Tot viatja xifrat (HTTPS), i només el nostre servidor pot llegir la base de dades.",
          "Guardem les dades del compte fins que l'esborres.",
          "Fem còpies de seguretat per si alguna cosa es fa malbé. Són privades i les esborrem al cap de tres mesos com a màxim; fins llavors, les dades d'un compte esborrat poden continuar en alguna.",
        ],
      },
      {
        heading: "8. Els teus drets",
        paragraphs: [
          "A Configuració pots baixar les teves dades i esborrar el compte. En esborrar-lo desapareixen el perfil, les visites, les ressenyes, els cors als plats i el Top 4. Les correccions de restaurants i cartes es queden, sense el teu nom.",
          "Segons el RGPD també pots demanar veure, corregir o limitar l'ús de les teves dades, oposar-t'hi, i reclamar a l'autoritat de protecció de dades (l'AEPD a Espanya, o l'APDCAT en el seu àmbit). Fem servir les dades per donar-te el servei que demanes i, la ubicació, amb el teu permís.",
          "Per crear un compte has de tenir 16 anys o més.",
          "Vegan Tools és un projecte sense ànim de lucre de Nils Duran, que és el responsable de les dades. Per a qualsevol cosa sobre les teves dades, escriu a support@vegantools.org.",
        ],
      },
    ],
  },
};

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The policy as plain HTML, for whoever reads the page without running JavaScript. */
export function legalHtml({ title, lead, updated, sections }: LegalText): string {
  const body = sections.map(({ heading, paragraphs = [], items = [] }) =>
    `<h2>${escape(heading)}</h2>${paragraphs.map((text) => `<p>${escape(text)}</p>`).join("")}${items.length ? `<ul>${items.map((text) => `<li>${escape(text)}</li>`).join("")}</ul>` : ""}`);
  return `<main class="page reading"><h1>${escape(title)}</h1><p class="reading-lead">${escape(lead)}</p><p class="reading-date">${escape(updated)}</p>${body.join("")}<p><a href="/">Vegan Tools</a> · <a href="/terms">Terms</a></p></main>`;
}
