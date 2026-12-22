/**
 * @file ResourcesPage.tsx
 * @description One page to understand veganism: a short guessing game about what animals can do, one
 * question to think about, what would change on the land, things to watch or read by the time you have,
 * a short history and how to start.
 *
 * Every figure links to its source. Posters, covers and thumbnails are the real ones, served from
 * public/images/resources so that opening the page asks nothing of third parties.
 */

import { useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, MapPin, ScanLine } from "lucide-react";
import { Link } from "react-router-dom";
import { AnimalFace, type AnimalKind } from "../components/AnimalFace";
import { VideoEmbed } from "../components/VideoEmbed";
import { tx, useLanguage } from "../i18n";
import { useDocumentHead } from "../utils/seo";
import "./ResourcesPage.css";

function Out({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="res-link">
      <span>{children}</span>
      <ExternalLink size={14} aria-hidden="true" />
    </a>
  );
}

// ── Guess who ───────────────────────────────────────────────────────────

const GUESSES: { kind: AnimalKind; name: string }[] = [
  { kind: "pig", name: "The pig" },
  { kind: "fish", name: "The fish" },
  { kind: "sheep", name: "The sheep" },
  { kind: "bumblebee", name: "The bumblebee" },
];

const ROUNDS: { answer: AnimalKind; clue: string; reveal: string; source: string; href: string }[] = [
  {
    answer: "sheep",
    clue: "Remembers 50 companions by their faces, even after two years.",
    reveal: "The sheep. How many faces from school could you still put a name to?",
    source: "Nature, 2001",
    href: "https://www.nature.com/articles/35102669",
  },
  {
    answer: "bumblebee",
    clue: "Rolls little wooden balls for no reward. One individual did it 117 times.",
    reveal: "The bumblebee. And the young ones play more than the old ones. Sound familiar?",
    source: "Queen Mary University, 2022",
    href: "https://www.qmul.ac.uk/news/latest-news/2022/se/first-ever-study-shows-bumble-bees-play.html",
  },
  {
    answer: "pig",
    clue: "Learned to move the cursor of a video game with a joystick.",
    reveal: "The pig. With the snout, on a joystick made for hands.",
    source: "Frontiers in Psychology, 2021",
    href: "https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2021.631755/full",
  },
  {
    answer: "fish",
    clue: "Sees a mark on its own body in the mirror and tries to rub it off.",
    reveal: "The fish: a cleaner wrasse. We used to think almost only great apes could do that.",
    source: "PLOS Biology, 2022",
    href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8853551/",
  },
];

function GuessWho() {
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<AnimalKind | null>(null);
  const current = ROUNDS[round];

  if (!current) {
    return (
      <div className="guess guess-end" aria-live="polite">
        <p className="guess-moral">{tx("None of them should have to pass a test to deserve to live.")}</p>
        <p>
          {tx("And yet hundreds of millions of animals are killed for food every day. Each one was someone.")}{" "}
          <Out href="https://ourworldindata.org/how-many-animals-get-slaughtered-every-day">Our World in Data</Out>
        </p>
        <button type="button" className="guess-again" onClick={() => setRound(0)}>
          {tx("Play again")}
        </button>
      </div>
    );
  }

  return (
    <div className="guess">
      <p className="guess-count">
        {round + 1} / {ROUNDS.length}
      </p>
      <p className="guess-clue">{tx(current.clue)}</p>
      <div className="guess-options">
        {GUESSES.map(({ kind, name }) => {
          const state = !picked ? "" : kind === current.answer ? "is-answer" : kind === picked ? "is-miss" : "is-off";
          return (
            <button
              key={kind}
              type="button"
              className={`guess-option ${state}`}
              disabled={picked !== null}
              onClick={() => setPicked(kind)}
            >
              <AnimalFace kind={kind} />
              <span>{tx(name)}</span>
            </button>
          );
        })}
      </div>
      <div className="guess-reveal" aria-live="polite">
        {picked ? (
          <>
            <p>
              <strong>{picked === current.answer ? tx("You got it.") : tx("Surprise.")}</strong> {tx(current.reveal)}{" "}
              <Out href={current.href}>{current.source}</Out>
            </p>
            <button
              type="button"
              className="res-button"
              onClick={() => {
                setPicked(null);
                setRound(round + 1);
              }}
            >
              <span>{tx("Next one")}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

// ── Farmland ────────────────────────────────────────────────────────────

/** Pie of today's farmland: the quarter a plant-based world would still need, pulled out of the rest. */
function Farmland() {
  const rings = [45, 72, 99, 126, 153];
  return (
    <section id="land" className="res-section res-land">
      <div>
        <h2>{tx("Three out of every four fields could rest")}</h2>
        <p>
          {tx(
            "If the whole world ate plants, the land used to produce food would go from 4.1 to 1 billion hectares. The area set free would be as big as North America and Brazil together.",
          )}{" "}
          <Out href="https://ourworldindata.org/land-use-diets">Our World in Data</Out>
        </p>
      </div>
      <svg
        className="illustration land-pie"
        viewBox="0 0 400 400"
        role="img"
        aria-label={tx("Pie chart of today's farmland: 75% would be set free and 25% would be enough to eat plants")}
      >
        <g className="land-free">
          <path d="M190 210H365A175 175 0 1 1 190 35Z" />
          {rings.map((r) => (
            <path key={r} className="land-ring" d={`M${190 + r} 210A${r} ${r} 0 1 1 190 ${210 - r}`} />
          ))}
          <text x="160" y="300" className="land-figure">75%</text>
          <text x="160" y="332">{tx("would be set free")}</text>
        </g>
        <g className="land-needed" transform="translate(15 -15)">
          <path d="M190 210V35A175 175 0 0 1 365 210Z" />
          {rings.map((r) => (
            <path key={r} className="land-ring" d={`M190 ${210 - r}A${r} ${r} 0 0 1 ${190 + r} 210`} />
          ))}
          <text x="262" y="150" className="land-figure">25%</text>
          <text x="262" y="176">{tx("for eating")}</text>
        </g>
      </svg>
    </section>
  );
}

// ── Watch and read ──────────────────────────────────────────────────────

const VIDEOS = [
  {
    id: "Hcb6_44OjIo",
    title: "i went vegan as a joke... it changed me",
    by: "kodekai",
    length: "23 min",
    hook: "It started as a joke. It stopped being one.",
  },
  {
    id: "Z3u7hXpOm58",
    title: "You Will Never Look at Your Life in the Same Way Again",
    by: "Ed Winters",
    length: "32 min",
    hook: "The talk to send to whoever tells you “I could never”.",
  },
  {
    id: "KRF41taqVUI",
    title: "The Truth: Why I Went Vegan",
    by: "UnJaded Jade",
    length: "21 min",
    hook: "Someone explaining, without preaching, why she changed her mind.",
  },
  {
    id: "tsNBKKRXqI4",
    title: "1 Vegan vs 20 Meat Eaters",
    by: "Jubilee",
    length: "1 h 38 min",
    hook: "Philosopher Jack Symes and every objection from every family dinner, one after another.",
  },
];

const FILMS = [
  {
    title: "Dominion",
    poster: "dominion",
    year: 2018,
    length: "120 min",
    hook: "What farms and slaughterhouses would rather you didn't see.",
    hard: true,
    href: "https://watchdominion.org/",
    action: "Watch Free",
  },
  {
    title: "Blackfish",
    poster: "blackfish",
    year: 2013,
    length: "83 min",
    hook: "The orca Tilikum, and what a show costs the one who performs it.",
    hard: true,
    href: "https://en.wikipedia.org/wiki/Blackfish_(film)",
    action: "Wikipedia",
  },
  {
    title: "Seaspiracy",
    poster: "seaspiracy",
    year: 2021,
    length: "89 min",
    hook: "He set out to film plastic in the sea and ended up looking at the nets.",
    hard: true,
    href: "https://www.netflix.com/title/81014008",
    action: "Netflix",
  },
  {
    title: "The Game Changers",
    poster: "the-game-changers",
    year: 2018,
    length: "86 min",
    hook: "For whoever still asks you where you get your protein. Elite athletes answer.",
    hard: false,
    href: "https://gamechangersmovie.com/",
    action: "Official site",
  },
];

const amazon = (asin: string) => ({ shop: "Amazon", href: `https://www.amazon.com/dp/${asin}?tag=vegantools-20` });

type Edition = { title: string; cover: string; shop: string; href: string };

const BOOKS: (Edition & { by: string; year: string; hook: string; ca?: Edition })[] = [
  {
    title: "Animal Liberation Now",
    by: "Peter Singer",
    year: "1975 / 2023",
    hook: "The book that made the word “speciesism” famous.",
    cover: "animal-liberation-now",
    ...amazon("0063226707"),
  },
  {
    title: "Why We Love Dogs, Eat Pigs, and Wear Cows",
    by: "Melanie Joy",
    year: "2009",
    hook: "Why a dog has a name and a pig has a price.",
    cover: "why-we-love-dogs-en",
    ...amazon("1590035011"),
    ca: {
      title: "Per què ens estimem els gossos, ens mengem els porcs i ens vestim amb les vaques",
      cover: "why-we-love-dogs-ca",
      shop: "Saldonar",
      href: "https://www.saldonar.com/llibre/per-que-ens-estimem-els-gossos-ens-mengem-els-porcs-i-ens-vestim-amb-les-vaques",
    },
  },
  {
    title: "The Sexual Politics of Meat",
    by: "Carol J. Adams",
    year: "1990",
    hook: "What do sexism and a plate of meat have in common? More than it seems.",
    cover: "sexual-politics-of-meat",
    shop: "Author's site",
    href: "https://caroljadams.com/spom-the-book",
  },
  {
    title: "This Is Vegan Propaganda",
    by: "Ed Winters",
    year: "2022",
    hook: "An answer for almost everything, with the sources at hand.",
    cover: "this-is-vegan-propaganda",
    ...amazon("1785043765"),
  },
];

type Shelf = "videos" | "films" | "books";

const SHELVES: { id: Shelf; time: string; what: string }[] = [
  { id: "videos", time: "A while", what: "Videos" },
  { id: "films", time: "An evening", what: "Documentaries" },
  { id: "books", time: "A few days", what: "Books" },
];

function WatchAndRead() {
  const language = useLanguage();
  const [shelf, setShelf] = useState<Shelf>("videos");
  return (
    <section id="watch" className="res-section">
      <h2>{tx("How much time do you have?")}</h2>
      <div className="shelf-tabs" role="group" aria-label={tx("How much time do you have?")}>
        {SHELVES.map(({ id, time, what }) => (
          <button key={id} type="button" aria-pressed={shelf === id} onClick={() => setShelf(id)}>
            <strong>{tx(time)}</strong>
            <span>{tx(what)}</span>
          </button>
        ))}
      </div>

      {shelf === "videos" && (
        <div className="shelf shelf-videos">
          {VIDEOS.map(({ id, title, by, length, hook }) => (
            <article key={id} className="shelf-item">
              <div className="video-frame">
                <VideoEmbed videoId={id} title={tx(title)} length={length} poster={`/images/resources/video-${id}.webp`} />
              </div>
              <h3>{tx(title)}</h3>
              <p>{tx(hook)}</p>
              <p className="shelf-by">{by}</p>
            </article>
          ))}
        </div>
      )}

      {shelf === "films" && (
        <div className="shelf shelf-films">
          {FILMS.map(({ title, poster, year, length, hook, hard, href, action }) => (
            <article key={title} className="shelf-item">
              <img className="shelf-poster" src={`/images/resources/${poster}.webp`} alt="" loading="lazy" />
              <h3>{title}</h3>
              <p className="shelf-by">
                {year} · {length}
              </p>
              <p>{tx(hook)}</p>
              {hard && <p className="film-warning">{tx("Contains real footage of animals suffering.")}</p>}
              <Out href={href}>{action === "Netflix" || action === "Wikipedia" ? action : tx(action)}</Out>
            </article>
          ))}
        </div>
      )}

      {shelf === "books" && (
        <>
          <div className="shelf shelf-books">
            {BOOKS.map((book) => {
              // Whoever reads in Catalan gets the Catalan edition when there is one.
              const { title, by, year, hook, cover, shop, href } = language === "ca" ? { ...book, ...book.ca } : book;
              return (
                <article key={cover} className="shelf-item">
                  <img className="shelf-poster" src={`/images/resources/${cover}.webp`} alt="" loading="lazy" />
                  <h3>{title}</h3>
                  <p className="shelf-by">
                    {by} · {year}
                  </p>
                  <p>{tx(hook)}</p>
                  <Out href={href}>{shop === "Author's site" ? tx(shop) : shop}</Out>
                </article>
              );
            })}
          </div>
          <p className="res-note">
            {tx("Try your library first.")}{" "}
            {tx(
              "As an Amazon Associate I earn from qualifying purchases. This means that if you click on an affiliate link and make a purchase, we may receive a small commission at no additional cost to you.",
            )}
          </p>
        </>
      )}
    </section>
  );
}

// ── History ─────────────────────────────────────────────────────────────

const HISTORY: { when: string; what: string }[] = [
  {
    when: "c. 500 BCE",
    what: "Pythagoras preaches kindness towards every species. In India, Jainism makes doing no harm, ahimsa, its first rule.",
  },
  {
    when: "11th century",
    what: "In Syria, the blind poet al-Ma'arri gives up meat, fish, milk, eggs and honey. Bees, he writes, do not make it for others.",
  },
  {
    when: "1944",
    what: "Six people in England look for a word. They reject “dairyban”, “vitan” and “benevore”. “Vegan” wins. Phew.",
  },
  { when: "1970", what: "Richard Ryder writes “speciesism” in a leaflet. Five years later, Peter Singer takes it around the world." },
  { when: "2001", what: "Melanie Joy names what had no name because it seemed normal: carnism." },
  {
    when: "2024",
    what: "In New York, scientists and philosophers sign that ignoring the possible consciousness of a fish or an insect is irresponsible.",
  },
  { when: "Today", what: "The story goes on with every plate we choose." },
];

// ── Where to give ───────────────────────────────────────────────────────

type Organisation = { name: string; what: string; href: string; ca?: { name: string; href: string } };

const GIVING: { where: string; why: string; list: Organisation[] }[] = [
  {
    where: "Around the world",
    why: "Recommended by Animal Charity Evaluators, which studies how much each organisation achieves with the money it receives.",
    list: [
      {
        name: "Animal Welfare Observatory",
        what: "From Spain, it gets companies and laws to change for hens, chickens and fishes.",
        href: "https://animalwelfareobservatory.org/",
        ca: { name: "Observatorio de Bienestar Animal", href: "https://observatoriodebienestaranimal.org/" },
      },
      {
        name: "The Humane League",
        what: "It gets companies to give up cages, and checks that they keep their word.",
        href: "https://thehumaneleague.org/",
      },
      {
        name: "Shrimp Welfare Project",
        what: "It works for farmed shrimps, among the most numerous and most forgotten animals.",
        href: "https://www.shrimpwelfareproject.org/",
      },
    ],
  },
  {
    where: "In Catalonia, and in Catalan",
    why: "They are not on the Animal Charity Evaluators list. We chose them for what they work on and because they speak to people in Catalan.",
    list: [
      {
        name: "ADDA",
        what: "Defending animals since 1976. It asks the Catalan government to stop new pig megafarms.",
        href: "https://www.addaong.org/ca/",
      },
      {
        name: "Associació Vegana de Catalunya",
        what: "It spreads veganism with workshops, courses and Vegan Fest.",
        href: "https://associacioveganacatalunya.org/",
      },
    ],
  },
];

// ── Page ────────────────────────────────────────────────────────────────

const CROWD: AnimalKind[] = ["hen", "cow", "pig", "sheep", "bumblebee"];

export function ResourcesPage() {
  const language = useLanguage();
  useDocumentHead({
    title: tx("Resources: someone, not something"),
    description: tx(
      "What animals can do, what would change if we stopped using them, and where to start: videos, documentaries, books and practical advice.",
    ),
    path: "/resources",
    type: "article",
  });

  return (
    <div className="page resources-page">
      <nav className="values-nav" aria-label={tx("Navigation")}>
        <Link to="/" className="values-back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{tx("Back to Home")}</span>
        </Link>
      </nav>

      <header className="res-hero">
        <h1>{tx("Someone, not something.")}</h1>
        <div className="res-crowd">
          {CROWD.map((kind) => (
            <AnimalFace key={kind} kind={kind} />
          ))}
        </div>
      </header>

      <section id="guess" className="res-section">
        <h2>{tx("Guess who")}</h2>
        <GuessWho />
      </section>

      <section id="question" className="res-question">
        <blockquote>
          <p>
            {tx("The question is not, Can they reason? nor, Can they talk? but,")} <em>{tx("Can they suffer?")}</em>
          </p>
          <footer>
            Jeremy Bentham, 1789 · <Out href="https://www.utilitarianism.com/jeremybentham.html">{tx("Source")}</Out>
          </footer>
        </blockquote>
        <p>
          {tx(
            "Veganism is taking the answer seriously: not using animals for food, clothing or anything else, as far as is possible and practicable.",
          )}{" "}
          <Out href="https://www.vegansociety.com/go-vegan/definition-veganism">{tx("The Vegan Society's definition")}</Out>
        </p>
      </section>

      <Farmland />

      <WatchAndRead />

      <section id="history" className="res-section">
        <h2>{tx("An old idea with a young name")}</h2>
        <ol className="res-history">
          {HISTORY.map(({ when, what }) => (
            <li key={when}>
              <span className="res-when">{/^\d+$/.test(when) ? when : tx(when)}</span>
              <p>{tx(what)}</p>
            </li>
          ))}
        </ol>
        <p className="res-note">
          {tx("To check it:")} <Out href="https://www.vegansociety.com/about-us/history">The Vegan Society</Out>
          <Out href="https://en.wikipedia.org/wiki/Al-Ma%27arri">al-Ma'arri</Out>
          <Out href="https://en.wikipedia.org/wiki/Speciesism">{tx("Speciesism")}</Out>
          <Out href="https://en.wikipedia.org/wiki/Carnism">{tx("Carnism")}</Out>
          <Out href="https://sites.google.com/nyu.edu/nydeclaration/declaration">{tx("New York Declaration")}</Out>
        </p>
      </section>

      <section id="start" className="res-section">
        <h2>{tx("Good to know when you start")}</h2>
        <div className="res-start">
          <article>
            <h3>{tx("B12: the one you can't skip")}</h3>
            <p>
              {tx(
                "No plant provides it reliably. A supplement or fortified foods, and that's it. For adults, a well-planned vegan diet can be nutritionally adequate.",
              )}
            </p>
            <Out href="https://veganhealth.org/vitamin-b12/">{tx("How much to take")}</Out>
            <Out href="https://pubmed.ncbi.nlm.nih.gov/39923894/">{tx("Dietitians' position, 2025")}</Out>
          </article>
          <article>
            <h3>{tx("“Vegan” and “cruelty-free” are not the same")}</h3>
            <p>
              {tx(
                "One is about what's inside; the other, about whether it was tested on animals. A lipstick can be one and not the other.",
              )}
            </p>
            <Out href="https://www.leapingbunny.org/">Leaping Bunny</Out>
            <Out href="https://www.crueltyfreekitty.com/">Cruelty-Free Kitty</Out>
          </article>
          <article>
            <h3>{tx("The wardrobe can wait")}</h3>
            <p>{tx("You don't have to empty it today. When something wears out, look for one without leather, wool, silk, down or fur.")}</p>
            <Out href="https://goodonyou.eco/">Good On You</Out>
            <Out href="https://petaapprovedvegan.peta.org/">PETA-Approved Vegan</Out>
          </article>
          <article>
            <h3>{tx("Nobody starts knowing how")}</h3>
            <p>{tx("Veganuary sends you an email a day for a month. The cheat sheet has an answer for the brother-in-law.")}</p>
            <Out href="https://veganuary.com/try-vegan/">Veganuary</Out>
            <Out href="https://vegancheatsheet.org/">Vegan Cheat Sheet</Out>
          </article>
        </div>
        <p className="res-note">
          {tx("This is general information, not medical advice. If you are pregnant, have a health condition or it is for a child, talk to a dietitian.")}
        </p>
      </section>

      <section className="res-close">
        <h2>{tx("If you give money, make it go far")}</h2>
        <p>
          {tx(
            "There is little money for animals, so where it goes matters. These organisations work to change companies, laws and habits, not one case at a time.",
          )}
        </p>
        <div className="res-giving">
          {GIVING.map(({ where, why, list }, index) => (
            <div key={where}>
              <h3>{tx(where)}</h3>
              <p>
                {tx(why)}{" "}
                {index === 0 && <Out href="https://animalcharityevaluators.org/recommended-charities/">{tx("See the full list")}</Out>}
              </p>
              <ul>
                {list.map((organisation) => {
                  const { name, what, href } = language === "ca" ? { ...organisation, ...organisation.ca } : organisation;
                  return (
                    <li key={name}>
                      <Out href={href}>{name}</Out>
                      <p>{tx(what)}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <div className="res-tools">
        <Link to="/map" className="res-button">
          <MapPin size={16} aria-hidden="true" />
          <span>{tx("Find dinner for tonight")}</span>
        </Link>
        <Link to="/scanner" className="res-button">
          <ScanLine size={16} aria-hidden="true" />
          <span>{tx("Scan what's in the cupboard")}</span>
        </Link>
      </div>
    </div>
  );
}
