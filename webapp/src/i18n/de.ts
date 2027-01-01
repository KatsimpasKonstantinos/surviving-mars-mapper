/**
 * German texts, keyed by the English ones. `t()` only accepts these keys, so a text without
 * a translation is a type error. `{name}` marks a value that is filled in.
 * Game terms follow the game's own German version.
 */
export const de = {
  /* ---- Navigation ---- */
  Map: 'Karte',
  'Colony Map': 'Koloniekarte',
  Finder: 'Finder',
  Compare: 'Vergleichen',
  Breakthroughs: 'Durchbrüche',
  FAQ: 'FAQ',
  'Other Projects': 'Weitere Projekte',
  Language: 'Sprache',
  'Toggle navigation menu': 'Menü öffnen oder schließen',
  '{n} pinned': '{n} angeheftet',
  'Your DLCs': 'Deine DLCs',
  All: 'Alle',
  None: 'Keine',
  '{n} of {total}': '{n} von {total}',
  'DLCs change the breakthrough order.': 'DLCs ändern die Reihenfolge der Durchbrüche.',

  /* ---- Site attributes ---- */
  'Dust Devils': 'Staubteufel',
  'Dust Storms': 'Staubstürme',
  Meteors: 'Meteoriten',
  'Cold Waves': 'Kältewellen',
  Metals: 'Metalle',
  Concrete: 'Beton',
  Water: 'Wasser',
  Altitude: 'Höhenlage',
  Temperature: 'Temperatur',
  'Temp.': 'Temp.',
  Terrain: 'Gelände',
  Challenge: 'Herausforderung',
  Threats: 'Bedrohungen',
  Resources: 'Ressourcen',
  Disasters: 'Katastrophen',
  Site: 'Ort',
  Match: 'Match',
  '{label}: {n} of {total}': '{label}: {n} von {total}',

  /* ---- Values from the site data ---- */
  'Very Flat': 'Sehr flach',
  Steep: 'Abschüssig',
  Rough: 'Uneben',
  Mountainous: 'Gebirgig',
  'Colony Site': 'Koloniestandort',
  'North Cap': 'Nordkap',
  'South Cap': 'Südkap',
  'Gale Crater': 'Gale-Krater',
  'Viking 1 Landing Area': 'Landezone Viking 1',
  'Viking 2 Landing Area': 'Landezone Viking 2',
  'Mars Pathfinder Landing Area': 'Landezone Mars Pathfinder',
  'Opportunity Landing Area': 'Landezone Opportunity',
  'Spirit Landing Area': 'Landezone Spirit',

  /* ---- Coordinates, copying, pinning ---- */
  Coordinate: 'Koordinate',
  'e.g. 12N45E': 'z. B. 12N45E',
  'Use 0–70 N/S and 0–180 E/W, e.g. 12N45E': 'Nutze 0–70 N/S und 0–180 E/W, z. B. 12N45E',
  'Copy to clipboard': 'In die Zwischenablage kopieren',
  'Copied!': 'Kopiert!',
  Copied: 'Kopiert',
  'Select a site to compare it': 'Wähle einen Ort, um ihn zu vergleichen',
  'Remove from comparison': 'Aus dem Vergleich entfernen',
  'Comparison is full ({n} sites)': 'Der Vergleich ist voll ({n} Orte)',
  'Add to comparison': 'Zum Vergleich hinzufügen',
  Pinned: 'Angeheftet',

  /* ---- Loading and errors ---- */
  'Loading…': 'Lädt…',
  'Loading map data... {n}%': 'Kartendaten werden geladen… {n}%',
  'Something went wrong on this page.': 'Auf dieser Seite ist etwas schiefgelaufen.',
  'Could not load the map data ({message}).':
    'Die Kartendaten konnten nicht geladen werden ({message}).',
  'Try again': 'Erneut versuchen',
  'Assigning idle drones to terraform...': 'Untätige Drohnen werden zum Terraforming eingeteilt…',
  'Filtering out passenger applicants with the Idiot trait...':
    'Bewerber mit der Eigenschaft „Idiot“ werden aussortiert…',
  'Insulting enemy colony...': 'Die Nachbarkolonie wird beleidigt…',
  'Calculating potential for a Meteor to hit the colony...':
    'Die Wahrscheinlichkeit eines Meteoriteneinschlags wird berechnet…',
  'Forgetting to repair subsurface heaters...': 'Die Reparatur der Heizungen wird vergessen…',
  'Serving Soylent Green at the Space Diner...': 'Im Diner wird Soylent Green serviert…',
  'Awaiting additional funding from Earth...': 'Auf weitere Gelder von der Erde wird gewartet…',
  'Declaring Independence...': 'Die Unabhängigkeit wird erklärt…',
  'This sector has not been scanned yet.': 'Dieser Sektor wurde noch nicht gescannt.',
  'Back to the map': 'Zurück zur Karte',

  /* ---- Map page ---- */
  'Selected landing site': 'Ausgewählter Landeplatz',
  'Map template {id}': 'Kartenvorlage {id}',
  'Click the map to pick a landing site': 'Klick auf die Karte, um einen Landeplatz zu wählen',
  'The map cannot be shown. Maybe WebGL is switched off in your browser.':
    'Die Karte kann nicht angezeigt werden. Vielleicht ist WebGL in deinem Browser ausgeschaltet.',
  'Copy coordinate': 'Koordinate kopieren',
  'Copy link to this site': 'Link zu diesem Ort kopieren',
  'Loading site data… {n}%': 'Daten werden geladen… {n}%',
  'Site data could not be loaded.': 'Die Daten konnten nicht geladen werden.',
  'First breakthrough choice': 'Erste Durchbruch-Wahl',
  'Full tree →': 'Ganzer Baum →',
  'Select a site': 'Ort auswählen',
  'Mars map': 'Marskarte',
  'Map view': 'Kartenansicht',
  'Mars map. Click to select a landing site, or use the arrow keys to move the selection (Shift moves 5°).':
    'Marskarte. Klicke, um einen Landeplatz auszuwählen, oder verschiebe die Auswahl mit den Pfeiltasten (mit Umschalt um 5°).',
  'Initialising Map…': 'Karte wird vorbereitet…',
  match: 'Match',

  /* ---- Heatmaps ---- */
  Heatmap: 'Heatmap',
  'Heatmap layers': 'Heatmap-Ebenen',
  '{label} heatmap': 'Heatmap: {label}',
  Custom: 'Eigene',
  'Your match': 'Dein Match',
  'Finder results': 'Finder-Ergebnisse',
  'No heatmap': 'Keine Heatmap',
  'Hide heatmap': 'Heatmap ausblenden',
  'Heatmap opacity': 'Deckkraft der Heatmap',
  Low: 'Niedrig',
  High: 'Hoch',
  Preferences: 'Vorlieben',
  '{n} matching sites': '{n} passende Orte',
  'No Finder filters set': 'Keine Finder-Filter gesetzt',
  'Edit filters': 'Filter bearbeiten',
  'Set filters': 'Filter setzen',

  /* ---- Breakthrough page ---- */
  'Enter a coordinate or select a site on the {map} to view its breakthroughs.':
    'Gib eine Koordinate ein oder wähle einen Ort auf der {map}, um seine Durchbrüche zu sehen.',
  map: 'Karte',
  'Copy link to this breakthrough path': 'Link zu diesem Durchbruch-Pfad kopieren',
  'Challenge {n}%': 'Herausforderung {n}%',
  'Show on map': 'Auf der Karte zeigen',
  'Pick one breakthrough per choice. Below each option you see what the choice after it would offer; click one of those to pick both.':
    'Wähle pro Wahl einen Durchbruch. Unter jeder Option siehst du, was danach angeboten wird. Klicke dort, um beide zu wählen.',
  'For anomalies on the surface, with {dlcs}. Change that under {menu} at the top.':
    'Für Anomalien an der Oberfläche, mit {dlcs}. Ändern kannst du das oben unter {menu}.',
  'all DLCs': 'allen DLCs',
  'no DLC that changes breakthroughs': 'keinem DLC, das Durchbrüche ändert',
  'Choice {n}': 'Wahl {n}',
  'From here on the order may differ: visiting asteroids or getting breakthroughs from events changes it.':
    'Ab hier kann die Reihenfolge abweichen: Asteroidenbesuche und Durchbrüche aus Ereignissen ändern sie.',
  'After {name}': 'Nach {name}',
  Then: 'dann',
  'Pick {name}, then {next}': '{name} wählen, dann {next}',
  'Clear choices': 'Auswahl löschen',
  'Descriptions: {wiki} ({license})': 'Beschreibungen: {wiki}, übersetzt ({license})',

  /* ---- Compare page ---- */
  'Compare sites': 'Orte vergleichen',
  'No sites pinned yet.': 'Noch keine Orte angeheftet.',
  'Pin up to {n} landing sites with the compare button next to the coordinate on the {map}, or in the {finder}, to see them side by side.':
    'Hefte bis zu {n} Landeplätze mit dem Vergleichen-Knopf neben der Koordinate auf der {map} oder im {finder} an, um sie nebeneinander zu sehen.',
  'Copy link to this comparison': 'Link zu diesem Vergleich kopieren',
  'Clear all': 'Alle entfernen',
  Remove: 'Entfernen',
  'Remove {site} from comparison': '{site} aus dem Vergleich entfernen',
  'Set preferences': 'Vorlieben festlegen',
  'First breakthroughs': 'Erste Durchbrüche',
  '{name}: open the tree with this pick': '{name}: Baum mit dieser Wahl öffnen',
  'Highlighted is the best value of a row by your match preferences. Without one, more resources and fewer disasters are better. Sites with the same bars can still differ a little.':
    'Hervorgehoben ist der beste Wert einer Zeile nach deinen Match-Vorlieben. Ohne Vorliebe sind mehr Ressourcen und weniger Katastrophen besser. Orte mit gleichen Balken können sich trotzdem etwas unterscheiden.',

  /* ---- Finder ---- */
  'Landing site finder': 'Landeplatz-Finder',
  'Search all columns': 'Alle Spalten durchsuchen',
  'Search all columns…': 'Alle Spalten durchsuchen…',
  'Match preferences': 'Match-Vorlieben',
  'Reset filters': 'Filter zurücksetzen',
  'Show results on map': 'Ergebnisse auf der Karte',
  'Use the filter icon in a column header. Click Threats or Resources to see each one.':
    'Filtere mit dem Symbol im Spaltenkopf. Klicke auf Bedrohungen oder Ressourcen, um sie einzeln zu sehen.',
  'Swipe the table for threats, resources and more':
    'Wische in der Tabelle nach links für Bedrohungen, Ressourcen und mehr',
  'Show single columns': 'Einzelne Spalten zeigen',
  'Show fewer columns': 'Weniger Spalten zeigen',
  'Searching breakthrough paths… {n}%': 'Durchbruch-Pfade werden gesucht… {n}%',
  '{n} of {total} sites': '{n} von {total} Orten',
  selected: 'ausgewählt',
  'All match preferences are set to ignore, so the Match column is empty.':
    'Alle Match-Vorlieben stehen auf „egal“, deshalb ist die Match-Spalte leer.',
  'How well the site fits your preferences (0–100). Click "Match preferences" to adjust.':
    'Wie gut der Ort zu deinen Vorlieben passt (0–100). Anpassen kannst du sie unter „Match-Vorlieben“.',
  'Site Name': 'Ortsname',
  '(unnamed)': '(ohne Namen)',
  Environment: 'Umgebung',
  Topography: 'Topografie',
  'Temp (°C)': 'Temp. (°C)',
  'Altitude (m)': 'Höhe (m)',
  Total: 'Gesamt',
  'Sum of all threat bars ({range})': 'Summe aller Bedrohungsbalken ({range})',
  'Sum of all resource bars ({range})': 'Summe aller Ressourcenbalken ({range})',
  'The first choice offered. Filter for breakthroughs to see the pick path that gets them all.':
    'Die erste angebotene Wahl. Filtere nach Durchbrüchen, um den Pfad zu sehen, der alle bringt.',
  'Pick {n}: {name}': 'Wahl {n}: {name}',
  'Open this pick path on the Breakthrough page': 'Diesen Pfad auf der Durchbruch-Seite öffnen',
  'Open the breakthrough tree': 'Durchbruch-Baum öffnen',
  Path: 'Pfad',
  Tree: 'Baum',
  'Map ID': 'Karten-ID',

  /* ---- Finder: column filters ---- */
  'Search…': 'Suchen…',
  'Search filter values': 'Filterwerte durchsuchen',
  '{n} selected': '{n} ausgewählt',
  'Nothing selected = all': 'Nichts ausgewählt = alle',
  '{n} of {total} selected': '{n} von {total} ausgewählt',
  'Pick up to {n}': 'Wähle bis zu {n}',
  'No matches': 'Keine Treffer',
  Clear: 'Leeren',
  'Get by choice': 'Bekommen bis Wahl',
  '{nth} choice': '{nth} Wahl',
  'Searching pick paths… {n}%': 'Pfade werden gesucht… {n}%',
  'Offered at the first choice.': 'Wird bei der ersten Wahl angeboten.',
  'Sites where you can pick it by the {nth} choice.':
    'Orte, an denen du ihn bis zur {nth} Wahl bekommst.',
  'Sites where you can pick all of them by the {nth} choice.':
    'Orte, an denen du alle bis zur {nth} Wahl bekommst.',

  /* ---- Finder: match preferences ---- */
  Presets: 'Vorlagen',
  Preset: 'Vorlage',
  'Easy start': 'Leichter Start',
  'Hard but rich': 'Schwer, aber ergiebig',
  'Max challenge': 'Maximal schwer',
  ignore: 'egal',
  less: 'weniger',
  fewer: 'weniger',
  more: 'mehr',
  flatter: 'flacher',
  rougher: 'unebener',
  easier: 'leichter',
  harder: 'schwerer',
  'much less': 'viel weniger',
  'much fewer': 'viel weniger',
  'much more': 'viel mehr',
  'much flatter': 'viel flacher',
  'much rougher': 'viel unebener',
  'much easier': 'viel leichter',
  'much harder': 'viel schwerer',
  'The Match column ranks the sites by how well they fit (0–100). Use the column filters for hard requirements.':
    'Die Match-Spalte bewertet, wie gut ein Ort passt (0–100). Für feste Bedingungen nutze die Spaltenfilter.',
  'Everything is ignored. Pick less or more for at least one criterion.':
    'Alles steht auf „egal“. Wähle bei mindestens einem Kriterium weniger oder mehr.',
  'Show match on map': 'Match auf der Karte',

  /* ---- Colony map ---- */
  'Open the colony map': 'Koloniekarte öffnen',
  'The map could not be loaded.': 'Die Karte konnte nicht geladen werden.',
  'Building the landscape…': 'Landschaft wird gebaut …',
  'Only the base of the map: its mountains and craters could not be built.':
    'Nur die Grundform der Karte: Ihre Berge und Krater konnten nicht gebaut werden.',
  Finds: 'Funde',
  'Show all': 'Alles zeigen',
  'Depth of the finds': 'Tiefe der Funde',
  Shallow: 'Flach',
  Deep: 'Tief',
  'Deep finds only appear with the technology Deep Scanning.':
    'Tiefe Funde erscheinen erst mit der Technologie Tiefenscan.',
  '{name} (deep)': '{name} (tief)',
  'Very low grade': 'Sehr niedrige Qualität',
  'Low grade': 'Niedrige Qualität',
  'Average grade': 'Durchschnittliche Qualität',
  'High grade': 'Hohe Qualität',
  'Very high grade': 'Sehr hohe Qualität',
  Breakthrough: 'Durchbruch',
  // \u00AD is where a long word may be broken
  'Tech unlocks': 'Neue Technologien',
  'Tech unlock': 'Neue Technologien',
  'Research boosts': 'Forschungs\u00ADschübe',
  'Research boost': 'Forschungsschub',
  Events: 'Ereignisse',
  Event: 'Ereignis',
  'Rare Metals': 'Edelmetalle',
  'Surface metals': 'Oberflächen\u00ADmetalle',
  'Surface polymers': 'Oberflächen\u00ADpolymere',
  Vistas: 'Aussichts\u00ADpunkte',
  Vista: 'Aussichtspunkt',
  'Research sites': 'Forschungs\u00ADstätten',
  'Research site': 'Forschungsstätte',
  'Cold areas': 'Kältegebiete',
  'Cold area': 'Kältegebiet',
  'Maps of this site': 'Karten dieses Orts',
  '{n} possible maps': '{n} mögliche Karten',
  'The game picks one each time it starts. The landscape in 3D shows which one you have.':
    'Das Spiel wählt bei jedem Start eine davon. Welche du hast, zeigt dir die Landschaft in 3D.',
  'Map {n}': 'Karte {n}',
  'Game rules': 'Spielregeln',
  Rules: 'Regeln',
  '{n} game rules': '{n} Spielregeln',
  'Rough Terrain': 'Schwieriges Terrain',
  'Winter is Coming': 'Der Winter naht',
  'No Disasters': 'Keine Katastrophen',
  'Chaos Theory': 'Chaostheorie',
  Sponsor: 'Sponsor',
  'Paradox Interactive': 'Paradox Interactive',
  'All other rules and sponsors leave the map as it is.':
    'Alle anderen Regeln und Sponsoren lassen die Karte, wie sie ist.',
  'With Chaos Theory, four of these breakthroughs disappear at random when the colony starts.':
    'Mit Chaostheorie verschwinden beim Start der Kolonie vier dieser Durchbrüche, rein zufällig.',

  /* ---- FAQ ---- */
  'What is this?': 'Was ist das hier?',
  'A tool to find the perfect landing site in {relaunched}. For the 2018 game, use {link}.':
    'Ein Werkzeug, um den perfekten Landeplatz in {relaunched} zu finden. Für das Spiel von 2018 nutze {link}.',
  'this site': 'diese Seite',
  'How accurate are the breakthroughs?': 'Wie genau sind die Durchbrüche?',
  "They are predicted from the site's seed, for surface anomalies in a game without special rules. Feeding the Future and Machine Utopia change the order, so select the DLCs you play with at the top.":
    'Sie werden aus dem Seed des Ortes berechnet, für Anomalien an der Oberfläche in einem Spiel ohne Sonderregeln. Feeding the Future und Machine Utopia ändern die Reihenfolge, wähle deshalb oben die DLCs aus, mit denen du spielst.',
  'Visiting an asteroid reshuffles the remaining breakthroughs, and events that give you one can shift the order. Chaos Theory, Tech Variety and the Futurist commander are not supported.':
    'Ein Asteroidenbesuch mischt die übrigen Durchbrüche neu, und Ereignisse, die dir einen schenken, können die Reihenfolge verschieben. Chaostheorie, Verschiedene Technologien und der Kommandant Futurist werden nicht unterstützt.',
  'How do I find a site with certain breakthroughs?':
    'Wie finde ich einen Ort mit bestimmten Durchbrüchen?',
  'In the Finder, filter the Breakthroughs column by up to three of them and choose by which choice you want them all. Each result shows what to pick; faded icons are fillers.':
    'Filtere im Finder die Spalte „Durchbrüche“ nach bis zu drei davon und lege fest, bis zu welcher Wahl du alle haben willst. Jedes Ergebnis zeigt, was du wählen musst. Blasse Symbole sind Lückenfüller.',
  'How do I search for a certain resource?': 'Wie suche ich nach einer bestimmten Ressource?',
  'In the table of the Finder, click Resources to get a column each for metals, concrete and water, then click the filter icon next to its name. Threats works the same way. On a phone, swipe the table to the left first.':
    'Klicke in der Tabelle des Finders auf „Ressourcen“, dann haben Metalle, Beton und Wasser je eine eigene Spalte, und dort auf das Filtersymbol neben dem Namen. Mit „Bedrohungen“ geht es genauso. Auf dem Handy wische die Tabelle zuerst nach links.',
  'What is the "Match" column?': 'Was ist die Spalte „Match“?',
  'It rates each site from 0 to 100 by your {preferences} in the Finder. Use it to rank sites, and the column filters for hard requirements.':
    'Sie bewertet jeden Ort von 0 bis 100 nach deinen {preferences} im Finder. Nutze sie zum Sortieren und die Spaltenfilter für feste Bedingungen.',
  'Found a bug or want to contribute? Head over to {github}.':
    'Fehler gefunden oder Lust mitzuhelfen? Dann schau auf {github} vorbei.',
  'Download the data': 'Daten herunterladen',
  'How exact is the colony map?': 'Wie genau ist die Koloniekarte?',
  'Everything on it is calculated step by step like in the game (version 1.2.1). Compared with 472 maps read out of the game at 179 sites all over Mars, with and without game rules, every place, depth and amount was the same. Underground and asteroids are not included.':
    'Alles darauf wird Schritt für Schritt wie im Spiel berechnet (Version 1.2.1). Im Vergleich mit 472 aus dem Spiel ausgelesenen Karten von 179 Landeplätzen überall auf dem Mars, mit und ohne Spielregeln, war jeder Ort, jede Tiefe und jede Menge gleich. Untergrund und Asteroiden sind nicht dabei.',
  'About one site in ten has several maps. The game picks one each time the program starts, so restart it before a new game if you want another one.':
    'Etwa jeder zehnte Ort hat mehrere Karten. Das Spiel wählt bei jedem Programmstart eine davon. Starte es also vor einem neuen Spiel neu, wenn du eine andere willst.',
  'The game plans 13 breakthroughs, but takes four away when a colony starts and saves them for planetary anomalies. The map shows the nine that stay.':
    'Das Spiel plant 13 Durchbrüche, nimmt beim Start einer Kolonie aber vier davon weg und hebt sie für planetare Anomalien auf. Die Karte zeigt die neun, die bleiben.',
  'Rough Terrain, Winter is Coming, No Disasters and the sponsor Paradox Interactive lead to another map. Choose what you play with under "Game rules" above the map. With Chaos Theory, chance decides which breakthroughs stay, so the map shows all of them. Everything else makes no difference.':
    'Schwieriges Terrain, Der Winter naht, Keine Katastrophen und der Sponsor Paradox Interactive führen zu einer anderen Karte. Wähle über der Karte unter „Spielregeln“ aus, womit du spielst. Mit Chaostheorie entscheidet der Zufall, welche Durchbrüche bleiben, deshalb zeigt die Karte dann alle. Alles andere macht keinen Unterschied.',
  'How does the breakthrough predictor work?': 'Wie funktioniert die Durchbruch-Vorhersage?',
  'The breakthroughs of a site are not random: the game calculates them, and this page repeats that calculation step by step.':
    'Die Durchbrüche eines Ortes sind kein Zufall: Das Spiel berechnet sie, und diese Seite rechnet das Schritt für Schritt nach.',
  'Every coordinate has a fixed seed, a number the game uses to start its random generator. The seeds of all {n} sites were exported from the game.':
    'Jede Koordinate hat einen festen Seed, eine Zahl, mit der das Spiel seinen Zufallsgenerator startet. Die Seeds aller {n} Orte wurden aus dem Spiel exportiert.',
  'The game takes its list of all breakthroughs, 65 to 67 depending on your DLCs, and shuffles it once with that generator. The same seed and the same list always give the same order.':
    'Das Spiel nimmt seine Liste aller Durchbrüche, je nach DLCs 65 bis 67, und mischt sie einmal mit diesem Generator. Gleicher Seed und gleiche Liste ergeben immer dieselbe Reihenfolge.',
  'The first three breakthroughs in that order are your first choice. Core Metals, Core Rare Metals, Core Water and Mole People are skipped, because only underground anomalies offer them. With Machine Utopia, Service Bots is skipped too.':
    'Die ersten drei Durchbrüche dieser Reihenfolge sind deine erste Wahl. Kernmetalle, Kernedelmetalle, Kernwasser und Maulwurf-Menschen werden übersprungen, weil nur Anomalien im Untergrund sie anbieten. Mit Machine Utopia gilt das auch für Service-Bots.',
  'The breakthrough you pick leaves the list. The other two go back in further down, at positions that also come from the seed, so they can turn up again later. The next three are your next choice.':
    'Der gewählte Durchbruch verlässt die Liste. Die anderen beiden kommen weiter hinten wieder hinein, an Stellen, die ebenfalls aus dem Seed folgen. Sie können also später wieder auftauchen. Die nächsten drei sind deine nächste Wahl.',
  'That is why every pick leads to its own, predictable next choice, shown as a tree on the {page} page. It is also why DLCs matter: one more breakthrough in the list changes the whole shuffle.':
    'Deshalb führt jede Wahl zu einer eigenen, vorhersagbaren nächsten Wahl, die du auf der Seite {page} als Baum siehst. Und deshalb sind die DLCs wichtig: Ein Durchbruch mehr in der Liste verändert das ganze Mischen.',
} as const satisfies Record<string, string>;

/** An English text that has a translation */
export type Text = keyof typeof de;

/** Texts of AG Grid's own column filters (its keys) */
export const deGrid: Record<string, string> = {
  contains: 'Enthält',
  startsWith: 'Beginnt mit',
  equals: 'Gleich',
  lessThanOrEqual: 'Höchstens',
  greaterThanOrEqual: 'Mindestens',
  inRange: 'Zwischen',
  inRangeStart: 'Von',
  inRangeEnd: 'Bis',
  filterOoo: 'Filtern…',
  resetFilter: 'Zurücksetzen',
  noRowsToShow: 'Keine Orte gefunden',
  noMatchingRows: 'Keine passenden Orte',
  loadingOoo: 'Lädt…',
};
