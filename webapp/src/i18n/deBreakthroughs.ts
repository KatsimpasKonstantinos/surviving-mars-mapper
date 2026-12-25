import type { BreakthroughInfo } from '../data/breakthroughDescriptions';

/**
 * German breakthroughs, keyed by tech id. The names are those of the game's German version;
 * descriptions and notes are translated from data/breakthroughDescriptions.ts (same source
 * and license).
 */
export const deBreakthroughs: Record<string, BreakthroughInfo & { name: string }> = {
  AdvancedDroneDrive: {
    name: 'Verbesserter Drohnenantrieb',
    description: 'Drohnen bewegen sich 40 % schneller.',
  },
  AlienImprints: {
    name: 'Alien-Abdrücke',
    description:
      'Deckt neue Anomalien auf – Alien-Artefakte –, die beim Scannen die Technologiekosten in allen Forschungsfeldern senken.',
    notes: ['Erzeugt 3–10 Alien-Artefakt-Anomalien.'],
  },
  AncientTerraformingDevice: {
    name: 'Uraltes Terraforming-Gerät',
    description: 'Sofort 20 % auf alle Terraforming-Parameter.',
  },
  ArtificialMuscles: {
    name: 'Künstliche Muskeln',
    description: 'Drohnen können zwei Ressourcen gleichzeitig tragen.',
    notes: ['Können Drohnen bereits 2 tragen, sind es nun 3 (also ein Platz mehr).'],
  },
  AutonomousHubs: {
    name: 'Automatisierte Hubs',
    description: 'Drohnen-Hubs benötigen weder Strom noch Wartung.',
    notes: [
      'Gilt auch für Drohnen-Hub-Erweiterungen.',
      'Mit dem Kommandantenprofil Erfinder von Anfang an erforscht.',
    ],
  },
  CargobayOfHolding: {
    name: 'Nimmervoller Laderaum',
    description: 'Verringert das Frachtgewicht von Ressourcen um 50 %.',
  },
  Cloning: {
    name: 'Klonen',
    description:
      'Neues Turmgebäude: Klonbehälter – erschafft mit der Zeit Klone. Geklonte Kolonisten wachsen und altern doppelt so schnell.',
  },
  ConstructionNanites: {
    name: 'Nanobaumaschinen',
    description:
      'Gebäude bauen sich ohne Drohnen langsam selbst. Die Nanomaschinen holen Ressourcen aus Lagern in der Nähe.',
    notes: ['Die Lager müssen höchstens 30 Felder von der Baustelle entfernt sein.'],
  },
  CoreMetals: {
    name: 'Kernmetalle',
    description: 'Entdeckt extrem reiche unterirdische Metallvorkommen.',
    notes: ['Erzeugt 2–4 Vorkommen mit je 50.000 Metallen.'],
  },
  CoreRareMetals: {
    name: 'Kernedelmetalle',
    description: 'Entdeckt extrem reiche unterirdische Edelmetallvorkommen.',
    notes: ['Erzeugt 2–4 Vorkommen mit je 25.000 Edelmetallen.'],
  },
  CoreWater: {
    name: 'Kernwasser',
    description: 'Entdeckt extrem reiche unterirdische Wasservorkommen.',
    notes: ['Erzeugt 2–4 Vorkommen mit je 500.000 Wasser.'],
  },
  CryoSleep: {
    name: 'Kryoschlaf',
    description: 'Passagierraketen fassen 20 Kolonisten mehr.',
  },
  DesignedForestation: {
    name: 'Gestaltete Aufforstung',
    description: 'Neu gewachsene Wälder können Aussichten und Forschungsstätten hervorbringen.',
    notes: ['Mit dem Kommandantenprofil Geo-Ingenieur von Anfang an erforscht.'],
  },
  DomeStreamlining: {
    name: 'Kuppeloptimierung',
    description: 'Kuppeln kosten 50 % weniger Standardressourcen.',
  },
  DryFarming: {
    name: 'Trockenfeldbau',
    description: 'Nutzpflanzen benötigen 50 % weniger Wasser.',
    notes: ['Senkt auch den Wasserbedarf offener Farmen von 10 auf 5.'],
  },
  EternalFusion: {
    name: 'Ewige Fusion',
    description:
      'Upgrade für Fusionsreaktoren (Ewige Fusion): Sie benötigen keine Arbeiter mehr und laufen mit 150 Leistung.',
  },
  ExtractorAI: {
    name: 'Extraktoren-KI',
    description:
      'Metallextraktoren und Edelmetallextraktoren arbeiten auch ohne Kolonisten, mit 50 Leistung.',
  },
  FactoryAutomation: {
    name: 'Automatisierte Fabriken',
    description: 'Upgrade für Fabriken (Automatisierung): Sie benötigen weniger Arbeiter.',
  },
  ForeverYoung: {
    name: 'Ewig jung',
    description: 'Senioren können arbeiten und Kinder bekommen.',
  },
  FrictionlessComposites: {
    name: 'Reibungsfreie Verbundwerkstoffe',
    description: 'Windräder erzeugen 100 % mehr Strom.',
    notes: ['Gilt für alle Windkraftgebäude.'],
  },
  GemArchitecture: {
    name: 'Edelsteinstruktur',
    description:
      'Neue Kuppel: Diamantkuppel – eine diamantförmige Kuppel mit Platz für zwei Türme.',
  },
  GeneSelection: {
    name: 'Genselektion',
    description:
      'Verdoppelt die Chance, dass Kolonisten eine seltene Eigenschaft haben oder bekommen.',
  },
  GiantCrops: {
    name: 'Riesige Nutzpflanzen',
    description: 'Schaltet riesige Nutzpflanzen mit höherem Nahrungsertrag frei.',
    notes: [
      'Hydrokulturfarmen: Riesige Blätternutzpflanzen, Riesiges Weizengras und Riesiger Reis.',
      'Farmen: Riesiger Weizen, Riesige Kartoffeln und Riesiger Mais.',
    ],
  },
  GlobalSupport: {
    name: 'Globale Unterstützung',
    description:
      'Schaltet das einzigartige Gebäude und das ferngesteuerte Fahrzeug eines zufälligen Sponsors frei.',
    notes: [
      'Wiederholbar: kann mehrmals erforscht werden.',
      'Das Gebäude oder Fahrzeug wird alle 5 Spielstunden neu ausgelost.',
      'Kann den Spieleentwickler freischalten, auch wenn Paradox Interactive nicht als Sponsor verfügbar ist.',
    ],
  },
  GoodVibrations: {
    name: 'Gute Schwingungen',
    description: 'Kuppeln stellen jeden Sol Besonnenheit bei ihren Bewohnern wieder her.',
  },
  HiveMind: {
    name: 'Schwarmdenken',
    description:
      'Bewohner der Arkologie erhalten einen Leistungsbonus, der von der Anzahl unterschiedlicher Stärken und Spezialisierungen aller dortigen Kolonisten abhängt.',
    notes: ['Jede Stärke und jede Spezialisierung erhöht die Arbeitsleistung um 1.'],
  },
  HullPolarization: {
    name: 'Hüllenpolarisierung',
    description: 'Gebäude müssen seltener gewartet werden.',
    notes: ['Verringert die Wartung um 25 %.'],
  },
  HypersensitivePhotovoltaics: {
    name: 'Hochempfindliche Fotovoltaik',
    description:
      'Solarkollektoren, große Solarkollektoren und Solarreihen erzeugen 100 % mehr Strom.',
  },
  InspiringArchitecture: {
    name: 'Inspirierende Architektur',
    description: 'Kolonisten in Kuppeln mit einem Turm haben eine höhere Moral.',
    notes: ['Mehrere Türme in einer Kuppel verstärken den Effekt nicht.'],
  },
  InterplanetaryLearning: {
    name: 'Interplanetares Lernen',
    description: 'Schulen können die Eigenschaften Workaholic und Hippie vermitteln.',
  },
  LakeVaporators: {
    name: 'See-Vaporatoren',
    description: 'Seepumpen versorgen sich selbst und benötigen kein Wasser mehr.',
  },
  LandscapingNanites: {
    name: 'Landschaftsbau-Nanomaschinen',
    description: 'Landschaftsbauprojekte kommen ohne Drohnen aus und gehen insgesamt schneller.',
  },
  MagneticExtraction: {
    name: 'Magnetische Extraktion',
    description: 'Upgrade für Extraktoren (Magnetische Extraktion): 50 % mehr Produktion.',
  },
  MarsMarketing: {
    name: 'Mars-Marketing',
    description: 'Du erhältst 5 Bewerber mit seltenen Eigenschaften.',
    notes: ['Wiederholbar: kann mehrmals erforscht werden.'],
  },
  MartianDiet: {
    name: 'Marsdiät',
    description: 'Alle Kolonisten verbrauchen 25 % weniger Nahrung.',
  },
  MartianSteel: {
    name: 'Marsstahl',
    description: 'Gebäude kosten 25 % weniger Metalle.',
    notes: ['Gilt auch für Raketen und ferngesteuerte Fahrzeuge.'],
  },
  MartianbornIngenuity: {
    name: 'Marsianischer Einfallsreichtum',
    description: 'Auf dem Mars geborene Kolonisten erhalten 10 Leistung.',
  },
  MolePeople: {
    name: 'Maulwurf-Menschen',
    description:
      'Kolonisten gewinnen Besonnenheit, wenn sie im Untergrund schlafen, statt sie zu verlieren. Solange sie im Untergrund sind, erhalten sie außerdem 10 Moral.',
  },
  MultispiralArchitecture: {
    name: 'Multispiralarchitektur',
    description: 'Neue Kuppel: Ovale Kuppel – eine längliche Kuppel mit Platz für zwei Türme.',
  },
  NanoRefinement: {
    name: 'Nanoverbesserung',
    description: 'Alle Extraktoren fördern kleine Mengen weiter, wenn ihr Vorkommen erschöpft ist.',
  },
  NeoConcrete: {
    name: 'Neo-Beton',
    description: 'Kuppeln kosten 80 % weniger Beton.',
  },
  NeuralEmpathy: {
    name: 'Neurale Empathie',
    description:
      'Schaltet die seltene Eigenschaft Empath frei. Empathen heben die Moral aller Kolonisten in der Kuppel. Der Effekt addiert sich mit weiteren Empathen.',
    notes: [
      'Nach der Erforschung werden 3–5 vorhandene Kolonisten zu Empathen, unabhängig vom Alter.',
    ],
  },
  NocturnalAdaptation: {
    name: 'Nächtliche Anpassung',
    description: 'Alle Kolonisten erhalten +20 Leistung in Nachtschichten.',
  },
  OverchargeAmplification: {
    name: 'Überladungsverstärkungen',
    description: 'Verstärkungs-Upgrades steigern die Produktion noch mehr.',
    notes: ['Verstärkungs-Upgrades geben weitere 20 % Produktion.'],
  },
  PlasmaRocket: {
    name: 'Plasmarakete',
    description: 'Raketen reisen 50 % schneller zur Erde und zurück.',
    notes: ['Gilt auch für die Reisezeit zu Asteroiden.'],
  },
  PlutoniumSynthesis: {
    name: 'Plutonium-Synthese',
    description:
      'Upgrade für Stirling-Generatoren (Plutoniumkern): mehr Strom, solange sie geöffnet sind.',
  },
  PrefabCompression: {
    name: 'Fertigteilkomprimierung',
    description: 'Alle Türme können als Fertigbauten von der Erde bestellt werden.',
    notes: ['Klonbehälter können nicht bestellt werden.'],
  },
  PrintedElectronics: {
    name: 'Gedruckte elektronische Geräte',
    description:
      'Drohnen-Fertigbauten werden in der Drohnenwerkstatt aus Metallen statt aus elektronischen Geräten gebaut.',
    notes: ['Gilt auch für Bioroboter, wenn sie freigeschaltet sind.'],
  },
  ProjectPhoenix: {
    name: 'Phönix-Projekt',
    description:
      'Stirbt ein Kolonist, wird er mit einer Chance von 50 % als Jugendlicher mit denselben Eigenschaften rekonstruiert.',
  },
  RapidSleep: {
    name: 'Schnellschlaf',
    description: 'Kolonisten gewinnen beim Schlafen zusätzliche Besonnenheit.',
  },
  Replicator: {
    name: 'Replikator',
    description:
      'Neuer Turm: Replikator – stellt Delikatessen aus dem Nichts her, verbraucht aber viel Strom.',
  },
  ResilientVegetation: {
    name: 'Widerstandsfähige Vegetation',
    description:
      'Halbiert den Wasser- und Temperaturbedarf von Gras, Büschen, Bäumen und Nutzpflanzen offener Farmen.',
  },
  RobotServiceProtocols: {
    name: 'Roboter-Serviceprotokolle',
    description: 'Roboter können in Service-Gebäuden arbeiten und erhalten dort 100 Leistung.',
  },
  SafeMode: {
    name: 'Sicherheitsmodus',
    description:
      'Erleiden Kolonisten einen Nervenzusammenbruch, schlafen sie ein und wachen nach 6 Stunden mit 70 Besonnenheit auf. Sie können dadurch weder Selbstmord begehen noch Schwächen bekommen.',
  },
  ServiceBots: {
    name: 'Service-Bots',
    description:
      'Upgrade für nichtmedizinische Service-Gebäude (Service-Bots): Sie benötigen keine Arbeiter mehr und laufen mit 100 Leistung.',
    notes: [
      'Verfügbar für Kunstladen, Kleiner Kunstladen, Diner, Lebensmittelgeschäft, Kleiner Lebensmittelladen, Casino, Elektronikladen, Weltraumbar, Kleine Weltraumbar, Low-G-Freizeitpark, Megaeinkaufszentrum, Imbissstand, Fast-Food-Restaurant, Gourmetrestaurant, Panorama-Restaurant und Barista-Café.',
    ],
  },
  SoylentGreen: {
    name: 'Soylent Green',
    description: 'Die Leichen verstorbener Kolonisten werden zu Nahrung verarbeitet.',
    notes: ['Statt der Leiche bleibt 1 Nahrung zurück, die eine Drohne abholen kann.'],
  },
  SpaceRehabilitation: {
    name: 'Weltraum-Rehabilitation',
    description:
      'Kolonisten verlieren auf der Reise zum Mars mit einer Chance von 50 % eine Schwäche.',
  },
  SuperconductingComputing: {
    name: 'Supraleitende Datenverarbeitung',
    description: 'Wandelt ungenutzten Strom in Forschungspunkte um.',
    notes: [
      'Die ersten 500 ungenutzten Strom werden im Verhältnis ×1,5 in Forschung umgewandelt.',
      'Alles darüber wird im Verhältnis ×0,375 umgewandelt.',
    ],
  },
  Superfungus: {
    name: 'Superpilz',
    description:
      'Upgrade für Pilzfarmen (Superpilze): mehr Produktion und mehr Sauerstoffverbrauch.',
  },
  SuperiorCables: {
    name: 'Hochwertige Kabel',
    description: 'Stromkabel werden sofort und kostenlos gebaut und haben keine Kabelfehler mehr.',
  },
  SuperiorPipes: {
    name: 'Hochwertige Rohre',
    description: 'Rohre werden sofort und kostenlos gebaut und bekommen keine Lecks mehr.',
  },
  SustainedWorkload: {
    name: 'Kontinuierliche Auslastung',
    description: 'Verdoppelt den Leistungsbonus für Kolonisten unter starker Auslastung.',
  },
  ThePositronicBrain: {
    name: 'Der positronische Verstand',
    description:
      'In der Drohnenwerkstatt können Bioroboter gebaut werden. Sie verbrauchen Nahrung und können Eigenschaften bekommen, vermehren sich aber nicht und sterben nie an Altersschwäche.',
  },
  VectorPump: {
    name: 'Vektorpumpe',
    description: 'Upgrade für Feuchtigkeits-Vaporatoren (Vektorpumpe): 100 % mehr Wasser.',
  },
  'Vocation-Oriented Society': {
    name: 'Berufsorientierte Gesellschaft',
    description:
      'Kolonisten erhalten 10 zusätzliche Leistung, wenn alle ihre Werte im grünen Bereich liegen.',
  },
  WirelessPower: {
    name: 'Kabelloser Strom',
    description: 'Aufladestationen warten Drohnen im Umkreis von 3 Feldern sofort.',
  },
  ZeroSpaceComputing: {
    name: 'Nullvektorraumdatenverarbeitung',
    description:
      'Upgrade für Forschungslabore, Hawking-Institute und Low-G-Labore (Nullvektorraumdatenverarbeitung): mehr Forschungsproduktion.',
  },
};
