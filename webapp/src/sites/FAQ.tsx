import './FAQ.css';
import { Link } from 'react-router';
import { useTranslate } from '../i18n';
import PageWrapper from '../components/PageWrapper';

/** Landing sites in the game: 70°N–70°S × 180°W–180°E, one per degree */
const SITE_COUNT = 141 * 361;

function FAQ() {
  const t = useTranslate();
  return (
    <PageWrapper>
      <div className="Faq">
        <div className="faq-header">
          <h1>{t('FAQ')}</h1>
          <div className="faq-download" role="group" aria-label={t('Download the data')}>
            <span>{t('Download the data')}</span>
            <a className="btn" href="/mars_data.csv" download="surviving_mars_relaunched.csv">
              CSV
            </a>
            <a className="btn" href="/mars_data.db" download="surviving_mars_relaunched.db">
              SQLite
            </a>
          </div>
        </div>

        <section className="faq-item card">
          <h2>{t('What is this?')}</h2>
          <p>
            {t.rich(
              'A tool to find the perfect landing site in {relaunched}. For the 2018 game, use {link}.',
              {
                relaunched: (
                  <a href="https://survivingmars.paradoxwikis.com/Surviving_Mars:_Relaunched">
                    Surviving Mars: Relaunched
                  </a>
                ),
                link: (
                  <a href="https://kingdarboja.github.io/surviving-mars-stats/vanilla">
                    {t('this site')}
                  </a>
                ),
              },
            )}
          </p>
          <p>
            {t.rich('Found a bug or want to contribute? Head over to {github}.', {
              github: (
                <a href="https://github.com/KatsimpasKonstantinos/surviving-mars-mapper">GitHub</a>
              ),
            })}
          </p>
        </section>

        <section className="faq-item card">
          <h2>{t('How accurate are the breakthroughs?')}</h2>
          <p>
            {t(
              "They are predicted from the site's seed, for surface anomalies in a game without special rules. Feeding the Future and Machine Utopia change the order, so select the DLCs you play with at the top.",
            )}
          </p>
          <p>
            {t(
              'Visiting an asteroid reshuffles the remaining breakthroughs, and events that give you one can shift the order. Chaos Theory, Tech Variety and the Futurist commander are not supported.',
            )}
          </p>
        </section>

        <section className="faq-item card">
          <h2>{t('How do I find a site with certain breakthroughs?')}</h2>
          <p>
            {t(
              'In the Finder, filter the Breakthroughs column by up to three of them and choose by which choice you want them all. Each result shows what to pick; faded icons are fillers.',
            )}
          </p>
        </section>

        <section className="faq-item card">
          <h2>{t('How do I search for a certain resource?')}</h2>
          <p>
            {t(
              'In the table of the Finder, click Resources to get a column each for metals, concrete and water, then click the filter icon next to its name. Threats works the same way. On a phone, swipe the table to the left first.',
            )}
          </p>
        </section>

        <section className="faq-item card">
          <h2>{t('What is the "Match" column?')}</h2>
          <p>
            {t.rich(
              'It rates each site from 0 to 100 by your {preferences} in the Finder. Use it to rank sites, and the column filters for hard requirements.',
              { preferences: <em>{t('Match preferences')}</em> },
            )}
          </p>
        </section>

        <section className="faq-item card">
          <h2>{t('How exact is the colony map?')}</h2>
          <p>
            {t(
              'Everything on it is calculated step by step like in the game (version 1.2.1). Compared with 472 maps read out of the game at 179 sites all over Mars, with and without game rules, every place, depth and amount was the same. Underground and asteroids are not included.',
            )}
          </p>
          <p>
            {t(
              'About one site in ten has several maps. The game picks one each time the program starts, so restart it before a new game if you want another one.',
            )}
          </p>
          <p>
            {t(
              'The game plans 13 breakthroughs, but takes four away when a colony starts and saves them for planetary anomalies. The map shows the nine that stay.',
            )}
          </p>
          <p>
            {t(
              'Rough Terrain, Winter is Coming, No Disasters and the sponsor Paradox Interactive lead to another map. Choose what you play with under "Game rules" above the map. With Chaos Theory, chance decides which breakthroughs stay, so the map shows all of them. Everything else makes no difference.',
            )}
          </p>
        </section>

        <section className="faq-item card">
          <h2>{t('How does the breakthrough predictor work?')}</h2>
          <p>
            {t(
              'The breakthroughs of a site are not random: the game calculates them, and this page repeats that calculation step by step.',
            )}
          </p>
          <ol>
            <li>
              {t(
                'Every coordinate has a fixed seed, a number the game uses to start its random generator. The seeds of all {n} sites were exported from the game.',
                { n: t.number(SITE_COUNT) },
              )}
            </li>
            <li>
              {t(
                'The game takes its list of all breakthroughs, 65 to 67 depending on your DLCs, and shuffles it once with that generator. The same seed and the same list always give the same order.',
              )}
            </li>
            <li>
              {t(
                'The first three breakthroughs in that order are your first choice. Core Metals, Core Rare Metals, Core Water and Mole People are skipped, because only underground anomalies offer them. With Machine Utopia, Service Bots is skipped too.',
              )}
            </li>
            <li>
              {t(
                'The breakthrough you pick leaves the list. The other two go back in further down, at positions that also come from the seed, so they can turn up again later. The next three are your next choice.',
              )}
            </li>
          </ol>
          <p>
            {t.rich(
              'That is why every pick leads to its own, predictable next choice, shown as a tree on the {page} page. It is also why DLCs matter: one more breakthrough in the list changes the whole shuffle.',
              { page: <Link to="/breakthrough">{t('Breakthrough')}</Link> },
            )}
          </p>
        </section>
      </div>
    </PageWrapper>
  );
}

export default FAQ;
