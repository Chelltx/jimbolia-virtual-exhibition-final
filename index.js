/*
 * Copyright 2016 Google Inc. All rights reserved.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
'use strict';

(function() {
  var Marzipano = window.Marzipano;
  var bowser = window.bowser;
  var screenfull = window.screenfull;
  var data = window.APP_DATA;

  // Langue par défaut : français ('fr')
  var currentLang = 'fr';
  var activeScene = null;
  var txtHotspotsRegistry = [];
  var contentHotspotRegistry = [];
  var linkHotspotsRegistry = [];
  var activeModalHotspot = null;
  var sceneTransitionTimer = null;

  // Registre des points Objets detoures (Xavier - Prefixe item-)
  var itemHotspotsRegistry = [];
  var activeItemHotspot = null;
  var activeObjectIndex = 0;
  var activeItemIndex = 0;
  var itemIsZoomed = false;
  var itemPanX = 0;
  var itemPanY = 0;

  function hasConstrainedConnection() {
    var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return Boolean(connection && (connection.saveData || connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g' || connection.effectiveType === '3g'));
  }

  // Registre des points Photo (Meritxell - Prefixe pic-)
  var picHotspotsRegistry = [];
  var activePicHotspot = null;
  var picModalInitialized = false;
  var picCurrentIndex = 0;

  var UI_TRANSLATIONS = {
    ro: {
      splashBadge: 'JIMBOLIA • TUR VIRTUAL 360°',
      splashTitle: 'Cu toate țiglele pe casă',
      splashDesc: 'Bine ați venit în reprezentarea virtuală interactivă a expoziției temporare „Cu toate țiglele pe casă” din Jimbolia. Explorați sălile la 360°, examinați exponatele în detaliu și consultați documentele colecției.',
      seoTitle: 'Cu toate țiglele pe casă | Tur virtual 360°',
      seoDescription: 'Descoperiți expoziția temporară „Cu toate țiglele pe casă” din Jimbolia: tur virtual 360°, obiecte interactive și arhivele industriei ceramice.',
      cta: '📄 Apasă pentru a deschide documentul (PDF)',
      openNewTab: 'Deschide într-o filă nouă ↗',
      close: 'Închide',
      itemZoomHover: '🔍 Apasă pentru zoom',
      itemViewsSuffix: 'vederi',
      itemObjectsSuffix: 'obiecte',
      itemHintZoomIn: 'Apasă pe obiect pentru zoom ×2',
      itemHintZoomOut: 'Trage pentru a explora • Apasă pentru a ieși',
      itemDefaultObject: 'Obiectul',
      itemDefaultView: 'Foto',
      picZoomIn: 'Mărește',
      picZoomOut: 'Micșorează',
      openStandalone: 'Deschide vizita într-o filă nouă ↗'
    },
    en: {
      splashBadge: 'JIMBOLIA • 360° VIRTUAL TOUR',
      splashTitle: 'With All the Tiles on the Roof',
      splashDesc: 'Welcome to the interactive virtual representation of the temporary exhibition "With All the Tiles on the Roof" (Cu toate țiglele pe casă) in Jimbolia. Explore the rooms in 360°, inspect the artifacts in detail, and browse the exhibition\'s documents.',
      seoTitle: 'Cu toate țiglele pe casă | 360° Virtual Tour',
      seoDescription: 'Discover the temporary exhibition “Cu toate țiglele pe casă” in Jimbolia: a 360° virtual tour, interactive objects, and ceramic-industry archives.',
      cta: '📄 Click to open document (PDF)',
      openNewTab: 'Open in new tab ↗',
      close: 'Close',
      itemZoomHover: '🔍 Click to zoom',
      itemViewsSuffix: 'views',
      itemObjectsSuffix: 'objects',
      itemHintZoomIn: 'Click object to zoom ×2',
      itemHintZoomOut: 'Drag to pan • Click to reset',
      itemDefaultObject: 'Object',
      itemDefaultView: 'Photo',
      picZoomIn: 'Zoom in',
      picZoomOut: 'Zoom out',
      openStandalone: 'Open the full visit in a new tab ↗'
    },
    fr: {
      splashBadge: 'JIMBOLIA • VISITE VIRTUELLE À 360°',
      splashTitle: 'Cu toate țiglele pe casă',
      splashDesc: 'Bienvenue dans la représentation virtuelle interactive de l’exposition temporaire « Cu toate țiglele pe casă » à Jimbolia. Explorez les salles à 360°, examinez les pièces en détail et consultez les documents de la collection.',
      seoTitle: 'Cu toate țiglele pe casă | Visite virtuelle 360°',
      seoDescription: 'Découvrez l’exposition temporaire « Cu toate țiglele pe casă » à Jimbolia : une visite virtuelle à 360°, des objets interactifs et les archives de l’industrie de la céramique.',
      cta: '📄 Cliquez pour ouvrir le document (PDF)',
      openNewTab: 'Ouvrir dans un nouvel onglet ↗',
      close: 'Fermer',
      itemZoomHover: '🔍 Cliquez pour agrandir',
      itemViewsSuffix: 'vues',
      itemObjectsSuffix: 'objets',
      itemHintZoomIn: 'Cliquez sur l’objet pour agrandir ×2',
      itemHintRotate: 'Faites glisser pour faire pivoter • Cliquez pour agrandir',
      itemHintZoomOut: 'Faites glisser pour explorer • Cliquez pour réinitialiser',
      itemDefaultObject: 'Objet',
      itemDefaultView: 'Vue',
      picZoomIn: 'Agrandir',
      picZoomOut: 'Rétrécir',
      openStandalone: 'Ouvrir la visite en plein écran ↗'
    }
  };

  var FRENCH_SCENE_NAMES = {
    '0-1-outside-pano-1-final': '01. Extérieur',
    '1-2-outside-pano-2-final': '02. Extérieur',
    '2-3-downstairs-pano-1-final': '03. Hall d’accueil',
    '3-4-midstairs-pano-1-final': '04. Les fabriques de Jimbolia',
    '4-5-upstairs-pano-1-final': '05. Les fabriques de Jimbolia 2',
    '5-6-room-1-pano-1-final': '06. La dynastie Bohn',
    '6-7-room-1-pano-2-final': '07. Géologie et argile',
    '7-8-room-1-pano-3-final': '08. Extraction et transport',
    '8-9-room-1-pano-4-final': '09. Transport 2',
    '9-10-room-1-pano-5-final': '10. La famille Treiss',
    '10-11-room-1-pano-6-final': '11. Paléontologie',
    '11-12-upstairs-pano-2-final': '12. Objets décoratifs',
    '12-13-midstairs-pano-2-final': '13. Édifices',
    '13-14-downstairs-pano-2-final': '14. Processus de production',
    '14-15-tunnel-pano-1-final': '15. Four Hoffmann',
    '15-16-room-2-pano-1-final': '16. Projection de 2018',
    '16-17-room-2-pano-2-clean-final': '17. Monographie de la céramique',
    '17-18-room-2-pano-3-final': '18. Tuiles des voisins',
    '18-19-room-3-pano-1-final': '19. Salle 3',
    '19-20-room-3-pano-2-clean-final': '20. Bohn 1934',
    '20-21-room-3-pano-3-final': '21. Terre cuite et langage',
    '21-22-room-3-pano-4-final': '22. Affiches et publicités',
    '22-23-room-3-pano-5-final': '23. Pyramide de la vie',
    '23-24-room-3-pano-6-final': '24. Conditions de travail',
    '24-25-room-3-pano-7-final': '25. Les ouvriers kubikos',
    '25-26-room-3-pano-8-final': '26. Bohn 1931'
  };

  // Les textes de cartel sont conservés dans les données source en anglais.
  // Ces traductions sont appliquées à l’affichage français sans modifier les
  // autres langues ni le titre officiel de l’exposition.
  var FRENCH_EXHIBIT_TEXTS = {
    'This exhibition revives the history of Jimbolia\'s brick and tile factories through archives, sounds, and workers\' testimonies.\nCreated by GAL Banat-Vest and the Jimbolia Youth Association with 24 volunteers from 9 countries, it turns local memory into living heritage.': 'Cette exposition fait revivre l’histoire des fabriques de briques et de tuiles de Jimbolia à travers des archives, des sons et des témoignages d’ouvriers.\nConçue par le GAL Banat-Vest et l’Association des jeunes de Jimbolia avec 24 bénévoles de 9 pays, elle transforme la mémoire locale en patrimoine vivant.',
    'Operating from 1897 to 1918 near the Abator district, Josef Quint’s factory used a single ring kiln and manual labor. Crafting bricks and Biberschwanz tiles for Jimbolia, it persevered as a small artisanal unit alongside large industrial factories.': 'Active de 1897 à 1918 près du quartier de l’Abattoir, la fabrique de Josef Quint utilisait un unique four annulaire et une main-d’œuvre manuelle. Produisant des briques et des tuiles plates Biberschwanz pour Jimbolia, elle a perduré comme petite unité artisanale aux côtés des grandes fabriques industrielles.',
    'Founded around 1905 by Josef Farkas senior, this factory crafted tiled stoves and expanded to Timișoara and Oradea. After studying ceramics in Germany, Josef junior modernized production, earning praise for making some of the finest stoves by 1934.': 'Fondée vers 1905 par Josef Farkas père, cette fabrique produisait des poêles en faïence et s’est développée jusqu’à Timișoara et Oradea. Après des études de céramique en Allemagne, Josef fils modernisa la production ; en 1934, ses poêles étaient reconnus parmi les plus beaux.',
    'Founded in 1936 by Jimbolia’s Bohn factory to cut high transport costs, the Feldioara branch operated its own power plant producing tiles, bricks, and stoves. Hit by wartime market losses after the Second Vienna Award, it fell into steep post-war decline by 1945.': 'Fondée en 1936 par la fabrique Bohn de Jimbolia afin de réduire les coûts élevés de transport, la succursale de Feldioara possédait sa propre centrale électrique et produisait tuiles, briques et poêles. Touchée par la perte de marchés pendant la guerre après le deuxième arbitrage de Vienne, elle déclina fortement après 1945.',
    'In the early 20th century, the Bohn name covered two major Jimbolia factories that merged in 1933 into an industrial giant employing up to 2,500 workers. Nationalised in 1948 after the Fritsch heirs were forced out, it became Ceramica Jimbolia.': 'Au début du XXe siècle, le nom Bohn désignait deux grandes fabriques de Jimbolia. Réunies en 1933, elles formèrent un géant industriel employant jusqu’à 2 500 ouvriers. Nationalisée en 1948 après l’éviction des héritiers Fritsch, l’entreprise devint Ceramica Jimbolia.',
    'From handmade bricks to industrial empires, Jimbolia’s clay industry grew through hard work, wars, redrawn borders, and crises. This exhibition bridges past and present, inviting us to keep “all tiles on the roof” by safeguarding local memory.': 'Des briques façonnées à la main aux empires industriels, l’industrie de l’argile de Jimbolia s’est développée au gré du travail, des guerres, des frontières redessinées et des crises. Cette exposition relie passé et présent et nous invite à préserver la mémoire locale, pour garder « Cu toate țiglele pe casă ».',
    'Founded in 1894 by Josef Treiss and Dr. Karl Diel, this local brickworks sparked a fierce rivalry. After Jakob Muschong’s 1902 stock takeover and modernization, Michael Bohn senior took full control, turning it into an interwar industrial giant.': 'Fondée en 1894 par Josef Treiss et le Dr Karl Diel, cette briqueterie locale fut à l’origine d’une vive rivalité. Après la prise de contrôle par actions de Jakob Muschong en 1902 et la modernisation du site, Michael Bohn père en devint l’unique propriétaire et en fit un géant industriel de l’entre-deux-guerres.',
    'Located on today’s Tudor Vladimirescu Street, Josef Leitheim’s workshop kept Jimbolia’s traditional pottery alive through manual and mechanised craft. Under communist management, his small team made flowerpots for Arad greenhouses and decorative vases until he left in 1979.': 'Situé dans l’actuelle rue Tudor Vladimirescu, l’atelier de Josef Leitheim a maintenu vivante la poterie traditionnelle de Jimbolia, entre travail manuel et mécanisation. Sous gestion communiste, sa petite équipe fabriqua des pots de fleurs pour les serres d’Arad et des vases décoratifs jusqu’à son départ en 1979.',
    'Founded in 1903 by Josef Treiss to rival Bohn, the “Hungária” brickworks expanded to Brașov before WWI debts halted output in 1914. Revived by his son Michael as Treissische Ziegelei, the factory was demolished in 1932.': 'Fondée en 1903 par Josef Treiss pour concurrencer Bohn, la briqueterie « Hungária » se développa jusqu’à Brașov avant que les dettes liées à la Première Guerre mondiale n’interrompent la production en 1914. Relancée par son fils Michael sous le nom de Treissische Ziegelei, elle fut démolie en 1932.',
    'Opened in 1888 by tanner Johann Koch and local partners, this early Jimbolia brickworks won a Millennium Exhibition quality diploma. Serving local demand with around 25 permanent workers, it passed to Pál Matye in 1903 before closing in 1904.': 'Ouverte en 1888 par le tanneur Johann Koch et des associés locaux, cette première briqueterie de Jimbolia obtint un diplôme de qualité à l’Exposition du Millénaire. Elle répondait à la demande locale avec environ 25 ouvriers permanents, passa à Pál Matye en 1903, puis ferma en 1904.',
    'This installation represents an hourglass. Beneath, we can see the raw materials used in the creation of the roof tiles hanging overhead. In this balance, we also see a reflection of the materials’ life cycle: once they\'re recycled, they return to their original state as raw materials. This also reflects our collective memory; for now, we remember the tile factories and the workers that made the tile industry flourish in Jimbolia, but eventually, our memory will fade. With this exhibition, we wish to keep our collective memory alive for a while longer.': 'Cette installation représente un sablier. En dessous apparaissent les matières premières utilisées pour fabriquer les tuiles suspendues au-dessus de nous. Cette balance évoque aussi le cycle de vie des matériaux : une fois recyclés, ils retournent à leur état premier de matières premières. Elle fait également écho à notre mémoire collective : nous nous souvenons aujourd’hui des fabriques de tuiles et des ouvriers qui ont fait prospérer cette industrie à Jimbolia, mais ce souvenir finira par s’estomper. Par cette exposition, nous souhaitons entretenir cette mémoire collective encore quelque temps.',
    'Since settlers arrived in 1766, digging earth around Jimbolia’s central rectangle left depressions still known today as caule. Later industrial pits supplied yellow, sandy, and blue clay—mixed with sawdust and cleared of calcareous shell remains—for the town’s factories.': 'Depuis l’arrivée des colons en 1766, l’extraction de terre autour du rectangle central de Jimbolia a laissé des dépressions encore appelées aujourd’hui caule. Plus tard, les carrières industrielles fournirent aux fabriques de la ville des argiles jaune, sableuse et bleue, mélangées à de la sciure et débarrassées des résidus calcaires de coquillages.',
    'A 60-centimetre narrow-gauge railway—reaching 46 km by 1959—linked Jimbolia’s clay pits and kilns, using tipping wagons (Grondwagle) and platform wagons (Kaschtewagle).\nBucket-chain excavators (baggere), later built in the factory\'s own workshops, loaded the clay, while small industrial locomotives nicknamed “Mucki” replaced horses to haul the trains.': 'Un chemin de fer à voie étroite de 60 centimètres, long de 46 km en 1959, reliait les carrières d’argile et les fours de Jimbolia. Il utilisait des wagonnets basculants (Grondwagle) et des wagons-plateaux (Kaschtewagle).\nLes excavatrices à godets (baggere), ensuite construites dans les ateliers de la fabrique, chargeaient l’argile ; de petites locomotives industrielles surnommées « Mucki » remplacèrent les chevaux pour tirer les convois.',
    'On 31 October 1972, excavator operator Hans Becker and Filip Stuprich struck a hard object in Ceramica’s new clay pit, unearthing the skull of a five-tonne woolly mammoth.\nFrom 1953 to 1987, biology teacher Karl-Hans Gross rescued fossils from blue clay layers up to 25 metres deep, restoring them with his students for the Jimbolia Technological High School museum.': 'Le 31 octobre 1972, l’excavateur Hans Becker et Filip Stuprich heurtèrent un objet dur dans la nouvelle carrière d’argile de Ceramica : le crâne d’un mammouth laineux de cinq tonnes.\nDe 1953 à 1987, le professeur de biologie Karl-Hans Gross sauva des fossiles issus de couches d’argile bleue profondes de 25 mètres, puis les restaura avec ses élèves pour le musée du lycée technologique de Jimbolia.'
  };

  var FRENCH_EXHIBIT_TITLES = {
    'Hourglass': 'Sablier'
  };


  // Grab elements from DOM.
  var panoElement = document.querySelector('#pano');
  var sceneNameElement = document.querySelector('#titleBar .sceneName');
  var sceneListElement = document.querySelector('#sceneList');
  var sceneElements = document.querySelectorAll('#sceneList .scene');
  var sceneListToggleElement = document.querySelector('#sceneListToggle');
  var autorotateToggleElement = document.querySelector('#autorotateToggle');
  var fullscreenToggleElement = document.querySelector('#fullscreenToggle');

  // Detect desktop or mobile mode.
  if (window.matchMedia) {
    var setMode = function() {
      if (mql.matches) {
        document.body.classList.remove('desktop');
        document.body.classList.add('mobile');
      } else {
        document.body.classList.remove('mobile');
        document.body.classList.add('desktop');
      }
    };
    var mql = matchMedia("(max-width: 500px), (max-height: 500px)");
    setMode();
    mql.addListener(setMode);
  } else {
    document.body.classList.add('desktop');
  }

  // Detect whether we are on a touch device.
  document.body.classList.add('no-touch');
  window.addEventListener('touchstart', function() {
    document.body.classList.remove('no-touch');
    document.body.classList.add('touch');
  });

  // Use tooltip fallback mode on IE < 11.
  if (bowser.msie && parseFloat(bowser.version) < 11) {
    document.body.classList.add('tooltip-fallback');
  }

  // Viewer options.
  var viewerOpts = {
    controls: {
      mouseViewMode: data.settings.mouseViewMode
    }
  };

  // Initialize viewer.
  var viewer = new Marzipano.Viewer(panoElement, viewerOpts);

  // Create scenes.
  var scenes = data.scenes.map(function(data) {
    var urlPrefix = "tiles";
    var source = Marzipano.ImageUrlSource.fromString(
      urlPrefix + "/" + data.id + "/{z}/{f}/{y}/{x}.jpg",
      { cubeMapPreviewUrl: urlPrefix + "/" + data.id + "/preview.jpg" });
    // On 3G or data-saver connections, cap panoramas at the intermediate level.
    // Marzipano still starts with the preview, but avoids the most expensive tiles.
    var panoramaLevels = hasConstrainedConnection() ? data.levels.slice(0, 2) : data.levels;
    var geometry = new Marzipano.CubeGeometry(panoramaLevels);

    var limiter = Marzipano.RectilinearView.limit.traditional(data.faceSize, 100*Math.PI/180, 120*Math.PI/180);
    var view = new Marzipano.RectilinearView(data.initialViewParameters, limiter);

    var scene = viewer.createScene({
      source: source,
      geometry: geometry,
      view: view,
      pinFirstLevel: true
    });

    // Create link hotspots.
    data.linkHotspots.forEach(function(hotspot) {
      var element = createLinkHotspotElement(hotspot);
      scene.hotspotContainer().createHotspot(element, { yaw: hotspot.yaw, pitch: hotspot.pitch });
    });

    // Create info hotspots.
    data.infoHotspots.forEach(function(hotspot) {
      var element = createInfoHotspotElement(hotspot);
      scene.hotspotContainer().createHotspot(element, { yaw: hotspot.yaw, pitch: hotspot.pitch });
    });

    return {
      data: data,
      scene: scene,
      view: view
    };
  });

  // Set up autorotate, if enabled.
  var autorotate = Marzipano.autorotate({
    yawSpeed: 0.03,
    targetPitch: 0,
    targetFov: Math.PI/2
  });
  if (data.settings.autorotateEnabled) {
    autorotateToggleElement.classList.add('enabled');
  }

  // Set handler for autorotate toggle.
  autorotateToggleElement.addEventListener('click', toggleAutorotate);

  // Set up fullscreen mode, if supported.
  if (screenfull.enabled && data.settings.fullscreenButton) {
    document.body.classList.add('fullscreen-enabled');
    fullscreenToggleElement.addEventListener('click', function() {
      screenfull.toggle();
    });
    screenfull.on('change', function() {
      if (screenfull.isFullscreen) {
        fullscreenToggleElement.classList.add('enabled');
      } else {
        fullscreenToggleElement.classList.remove('enabled');
      }
    });
  } else {
    document.body.classList.add('fullscreen-disabled');
  }

  // Set handler for scene list toggle.
  sceneListToggleElement.addEventListener('click', toggleSceneList);

  // Start with the scene list open on desktop.
  if (!document.body.classList.contains('mobile')) {
    showSceneList();
  }

  // Set handler for scene switch.
  scenes.forEach(function(scene) {
    var el = document.querySelector('#sceneList .scene[data-id="' + scene.data.id + '"]');
    if (el) {
      el.addEventListener('click', function() {
        switchScene(scene);
        // On mobile, hide scene list after selecting a scene.
        if (document.body.classList.contains('mobile')) {
          hideSceneList();
        }
      });
    }
  });

  // DOM elements for view controls.
  var viewUpElement = document.querySelector('#viewUp');
  var viewDownElement = document.querySelector('#viewDown');
  var viewLeftElement = document.querySelector('#viewLeft');
  var viewRightElement = document.querySelector('#viewRight');
  var viewInElement = document.querySelector('#viewIn');
  var viewOutElement = document.querySelector('#viewOut');

  // Dynamic parameters for controls.
  var velocity = 0.7;
  var friction = 3;

  // Associate view controls with elements.
  var controls = viewer.controls();
  controls.registerMethod('upElement',    new Marzipano.ElementPressControlMethod(viewUpElement,     'y', -velocity, friction), true);
  controls.registerMethod('downElement',  new Marzipano.ElementPressControlMethod(viewDownElement,   'y',  velocity, friction), true);
  controls.registerMethod('leftElement',  new Marzipano.ElementPressControlMethod(viewLeftElement,   'x', -velocity, friction), true);
  controls.registerMethod('rightElement', new Marzipano.ElementPressControlMethod(viewRightElement,  'x',  velocity, friction), true);
  controls.registerMethod('inElement',    new Marzipano.ElementPressControlMethod(viewInElement,  'zoom', -velocity, friction), true);
  controls.registerMethod('outElement',   new Marzipano.ElementPressControlMethod(viewOutElement, 'zoom',  velocity, friction), true);

  function sanitize(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function getSceneDisplayName(sceneData, lang) {
    if (!sceneData) {
      return '';
    }
    if (lang === 'fr' && FRENCH_SCENE_NAMES[sceneData.id]) {
      return FRENCH_SCENE_NAMES[sceneData.id];
    }
    if (lang === 'en' && typeof sceneData.nameEn === 'string' && sceneData.nameEn.trim() !== '') {
      return sceneData.nameEn.trim();
    }
    return sceneData.name || '';
  }

  function getLocalizedValue(source, field, lang, fallback) {
    if (!source) {
      return fallback || '';
    }
    var localized = source[field + '_' + lang];
    if (typeof localized === 'string' && localized.trim() !== '') {
      return localized;
    }
    if (lang === 'fr') {
      var englishValue = source[field + '_en'];
      if (field === 'title' && FRENCH_EXHIBIT_TITLES[englishValue]) {
        return FRENCH_EXHIBIT_TITLES[englishValue];
      }
      if (field === 'text' && FRENCH_EXHIBIT_TEXTS[englishValue]) {
        return FRENCH_EXHIBIT_TEXTS[englishValue];
      }
      localized = source[field + '_en'];
      if (typeof localized === 'string' && localized.trim() !== '') {
        return localized;
      }
    }
    localized = source[field + '_ro'];
    if (typeof localized === 'string' && localized.trim() !== '') {
      return localized;
    }
    return typeof source[field] === 'string' ? source[field] : (fallback || '');
  }

  function updateAllSceneListNames(lang) {
    for (var i = 0; i < data.scenes.length; i++) {
      var sData = data.scenes[i];
      var textEl = document.querySelector('#sceneList .scene[data-id="' + sData.id + '"] .text');
      if (textEl) {
        textEl.textContent = getSceneDisplayName(sData, lang);
      }
    }
  }

  function highlightSceneInSidebar(targetId, isHighlighted) {
    if (!targetId) {
      return;
    }
    var targetEl = document.querySelector('#sceneList .scene[data-id="' + targetId + '"]');
    if (!targetEl) {
      return;
    }
    if (isHighlighted) {
      targetEl.classList.add('link-target-highlight');
    } else {
      targetEl.classList.remove('link-target-highlight');
    }
  }

  function clearAllSidebarHighlights() {
    var highlighted = document.querySelectorAll('#sceneList .scene.link-target-highlight');
    for (var i = 0; i < highlighted.length; i++) {
      highlighted[i].classList.remove('link-target-highlight');
    }
  }

  function positionTooltipSmart(wrapper, tooltipEl) {
    if (!wrapper || !tooltipEl) {
      return;
    }

    // Reinitialise les ajustements precedents
    tooltipEl.classList.remove('tooltip-bottom', 'tooltip-shifted-x');
    tooltipEl.style.marginLeft = '';
    tooltipEl.style.maxHeight = '';

    var hostRect = wrapper.getBoundingClientRect();
    var tipRect = tooltipEl.getBoundingClientRect();

    // Dimensions planchers realistes selon le type de bulle (evite toute coupe avant chargement complet d'une grande image)
    var minWidth = 220;
    var minHeight = 140;
    if (tooltipEl.classList.contains('pic-hotspot-tooltip')) {
      minWidth = 460;
      minHeight = 390;
    } else if (tooltipEl.classList.contains('txt-hotspot-tooltip') || tooltipEl.classList.contains('content-hotspot-tooltip')) {
      minWidth = 400;
      minHeight = 260;
    } else if (tooltipEl.classList.contains('item-hotspot-preview')) {
      minWidth = 240;
      minHeight = 250;
    }

    var tipWidth = Math.max(tipRect.width || 0, minWidth);
    var tipHeight = Math.max(tipRect.height || 0, minHeight);

    // 1. Calcul vertical : compare l'espace disponible au-dessus et en dessous
    var topSafeMargin = 48; // Barre du haut (40px) + marge
    var bottomSafeMargin = 16;
    var spaceAbove = hostRect.top - topSafeMargin - 14;
    var spaceBelow = window.innerHeight - hostRect.bottom - bottomSafeMargin - 14;

    var openBottom = false;
    if (spaceAbove < tipHeight && spaceBelow > spaceAbove) {
      openBottom = true;
      tooltipEl.classList.add('tooltip-bottom');
    }

    // Plafonne la hauteur maximale de la bulle si l'ecran est petit pour qu'elle ne soit jamais coupee
    var availableVertical = openBottom ? spaceBelow : spaceAbove;
    if (availableVertical > 140 && availableVertical < tipHeight) {
      tooltipEl.style.maxHeight = Math.floor(availableVertical) + 'px';
    }

    // 2. Calcul horizontal : garde la bulle 100% dans l'ecran et en dehors de la barre de gauche ouverte
    var sidebarWidth = (sceneListElement && sceneListElement.classList.contains('enabled') && !document.body.classList.contains('mobile')) ? 195 : 0;
    var minLeft = sidebarWidth + 14;
    var maxRight = window.innerWidth - 14;

    // Recalcule la position reelle de la bulle une fois sa classe verticale appliquee
    var currentTipRect = tooltipEl.getBoundingClientRect();
    var actualWidth = currentTipRect.width > 0 ? currentTipRect.width : tipWidth;
    var actualLeft = currentTipRect.left;
    var actualRight = actualLeft + actualWidth;

    var deltaX = 0;
    if (actualLeft < minLeft) {
      deltaX = minLeft - actualLeft;
    } else if (actualRight > maxRight) {
      deltaX = maxRight - actualRight;
    }

    if (Math.abs(deltaX) > 1) {
      tooltipEl.classList.add('tooltip-shifted-x');
      if (tooltipEl.classList.contains('link-hotspot-tooltip')) {
        tooltipEl.style.left = 'calc(50% + ' + Math.round(deltaX) + 'px)';
      } else {
        tooltipEl.style.marginLeft = Math.round(deltaX) + 'px';
      }
    }
  }

  function switchScene(scene) {
    if (!scene) {
      return;
    }
    if (activeScene) {
      document.body.classList.add('scene-changing');
      clearTimeout(sceneTransitionTimer);
      sceneTransitionTimer = setTimeout(function() {
        document.body.classList.remove('scene-changing');
      }, 460);
    }
    activeScene = scene;
    clearAllSidebarHighlights();
    stopAutorotate();
    scene.view.setParameters(scene.data.initialViewParameters);
    scene.scene.switchTo();
    startAutorotate();
    updateSceneName(scene);
    updateSceneList(scene);
  }

  function updateSceneName(scene) {
    if (!scene || !sceneNameElement) {
      return;
    }
    sceneNameElement.innerHTML = sanitize(getSceneDisplayName(scene.data, currentLang));
  }

  function updateSceneList(scene) {
    for (var i = 0; i < sceneElements.length; i++) {
      var el = sceneElements[i];
      if (el.getAttribute('data-id') === scene.data.id) {
        el.classList.add('current');
      } else {
        el.classList.remove('current');
      }
    }
  }

  function showSceneList() {
    sceneListElement.classList.add('enabled');
    sceneListToggleElement.classList.add('enabled');
  }

  function hideSceneList() {
    sceneListElement.classList.remove('enabled');
    sceneListToggleElement.classList.remove('enabled');
  }

  function toggleSceneList() {
    sceneListElement.classList.toggle('enabled');
    sceneListToggleElement.classList.toggle('enabled');
  }

  function startAutorotate() {
    if (!autorotateToggleElement.classList.contains('enabled')) {
      return;
    }
    viewer.startMovement(autorotate);
    viewer.setIdleMovement(3000, autorotate);
  }

  function stopAutorotate() {
    viewer.stopMovement();
    viewer.setIdleMovement(Infinity);
  }

  function toggleAutorotate() {
    if (autorotateToggleElement.classList.contains('enabled')) {
      autorotateToggleElement.classList.remove('enabled');
      stopAutorotate();
    } else {
      autorotateToggleElement.classList.add('enabled');
      startAutorotate();
    }
  }

  function createLinkHotspotElement(hotspot) {
    var wrapper = document.createElement('div');
    wrapper.classList.add('hotspot');
    wrapper.classList.add('link-hotspot');

    // Pastille moderne sombre translucide + fleche SVG orientable
    var circle = document.createElement('div');
    circle.classList.add('link-hotspot-circle');
    circle.innerHTML =
      '<svg class="link-hotspot-svg" viewBox="0 0 24 24" fill="none" stroke="#f5c28a" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
        '<line x1="12" y1="19" x2="12" y2="5"></line>' +
        '<polyline points="5 12 12 5 19 12"></polyline>' +
      '</svg>';

    var svgEl = circle.querySelector('.link-hotspot-svg');
    if (svgEl) {
      var rotationValue = typeof hotspot.rotation === 'number' ? hotspot.rotation : 0;
      svgEl.style.webkitTransform = 'rotate(' + rotationValue + 'rad)';
      svgEl.style.transform = 'rotate(' + rotationValue + 'rad)';
    }

    // Infobulle au survol avec le nom de la scene de destination traduit
    var tooltip = document.createElement('div');
    tooltip.classList.add('hotspot-tooltip');
    tooltip.classList.add('link-hotspot-tooltip');
    var targetSceneData = findSceneDataById(hotspot.target);
    tooltip.textContent = getSceneDisplayName(targetSceneData, currentLang);

    wrapper.appendChild(circle);
    wrapper.appendChild(tooltip);

    linkHotspotsRegistry.push({
      hotspot: hotspot,
      tooltipEl: tooltip
    });

    // Synchronisation au survol avec la barre laterale gauche + anti-debordement
    wrapper.addEventListener('mouseenter', function() {
      positionTooltipSmart(wrapper, tooltip);
      highlightSceneInSidebar(hotspot.target, true);
    });

    wrapper.addEventListener('mouseleave', function() {
      highlightSceneInSidebar(hotspot.target, false);
    });

    wrapper.addEventListener('click', function() {
      highlightSceneInSidebar(hotspot.target, false);
      switchScene(findSceneById(hotspot.target));
    });

    stopTouchAndScrollEventPropagation(wrapper);

    return wrapper;
  }

  function createInfoHotspotElement(hotspot) {

    // Redirige uniquement les points commencant par "T" vers le module Texte/PDF de Xavier
    if (hotspot.title && /^T\s*\d*\s*:/i.test(hotspot.title.trim())) {
      return txtCreateHotspot(hotspot);
    }

    // Redirige uniquement les points commencant par "I" vers la vitrine Objets de Xavier
    if (hotspot.title && /^I\s*\d*\s*:/i.test(hotspot.title.trim())) {
      return itemCreateHotspot(hotspot);
    }

    // Redirige uniquement les points commencant par "P" vers la modale Photo de Meritxell
    if (hotspot.title && /^P\s*\d*\s*:/i.test(hotspot.title.trim())) {
      return picCreateHotspot(hotspot);
    }

    // Redirige les points commencant par "C" vers le module Content Hotspot (Texte bilingue)
    if (hotspot.title && /^C\s*\d*\s*:/i.test(hotspot.title.trim())) {
      return contentHotspotCreate(hotspot);
    }

    // Redirige les points avec type "info" vers le nouveau module
    if (hotspot.type === 'info') {
      return infoCreateHotspot(hotspot);
    }

    // Create wrapper element to hold icon and tooltip.
    var wrapper = document.createElement('div');
    wrapper.classList.add('hotspot');
    wrapper.classList.add('info-hotspot');

    // Create hotspot/tooltip header.
    var header = document.createElement('div');
    header.classList.add('info-hotspot-header');

    // Create image element.
    var iconWrapper = document.createElement('div');
    iconWrapper.classList.add('info-hotspot-icon-wrapper');
    var icon = document.createElement('img');
    icon.src = 'img/info.png';
    icon.classList.add('info-hotspot-icon');
    iconWrapper.appendChild(icon);

    // Create title element.
    var titleWrapper = document.createElement('div');
    titleWrapper.classList.add('info-hotspot-title-wrapper');
    var title = document.createElement('div');
    title.classList.add('info-hotspot-title');
    title.innerHTML = hotspot.title;
    titleWrapper.appendChild(title);

    // Create close element.
    var closeWrapper = document.createElement('div');
    closeWrapper.classList.add('info-hotspot-close-wrapper');
    var closeIcon = document.createElement('img');
    closeIcon.src = 'img/close.png';
    closeIcon.classList.add('info-hotspot-close-icon');
    closeWrapper.appendChild(closeIcon);

    // Construct header element.
    header.appendChild(iconWrapper);
    header.appendChild(titleWrapper);
    header.appendChild(closeWrapper);

    // Create text element.
    var text = document.createElement('div');
    text.classList.add('info-hotspot-text');
    text.innerHTML = hotspot.text;

    // Place header and text into wrapper element.
    wrapper.appendChild(header);
    wrapper.appendChild(text);

    // Create a modal for the hotspot content to appear on mobile mode.
    var modal = document.createElement('div');
    modal.innerHTML = wrapper.innerHTML;
    modal.classList.add('info-hotspot-modal');
    document.body.appendChild(modal);

    var toggle = function() {
      wrapper.classList.toggle('visible');
      modal.classList.toggle('visible');
    };

    // Show content when hotspot is clicked.
    wrapper.querySelector('.info-hotspot-header').addEventListener('click', toggle);

    // Hide content when close icon is clicked.
    modal.querySelector('.info-hotspot-close-wrapper').addEventListener('click', toggle);

    // Prevent touch and scroll events from reaching the parent element.
    // This prevents the view control logic from interfering with the hotspot.
    stopTouchAndScrollEventPropagation(wrapper);

    return wrapper;
  }

  // ==========================================================================
  // ECRAN D'ACCUEIL & SELECTEUR DE LANGUE RO | EN (Xavier - Prefixes lang-)
  // ==========================================================================

  function splashUpdateContent(lang) {
    var ui = UI_TRANSLATIONS[lang] || UI_TRANSLATIONS.ro;
    var badgeEl = document.getElementById('splash-badge');
    var titleEl = document.getElementById('splash-title');
    var descEl = document.getElementById('splash-desc');
    if (badgeEl) {
      badgeEl.textContent = ui.splashBadge;
    }
    if (titleEl) {
      titleEl.textContent = ui.splashTitle;
    }
    if (descEl) {
      descEl.textContent = ui.splashDesc;
    }
    var splashBtns = document.querySelectorAll('#splash-modal .splash-lang-btn');
    for (var i = 0; i < splashBtns.length; i++) {
      if (splashBtns[i].getAttribute('data-splash-lang') === lang) {
        splashBtns[i].classList.add('active');
      } else {
        splashBtns[i].classList.remove('active');
      }
    }
  }

  function splashInitModal() {
    var splash = document.getElementById('splash-modal');
    if (!splash) {
      return;
    }
    var buttons = splash.querySelectorAll('.splash-lang-btn');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('mouseenter', function() {
        var previewLang = this.getAttribute('data-splash-lang');
        if (previewLang) {
          splashUpdateContent(previewLang);
        }
      });
      buttons[i].addEventListener('click', function() {
        var chosenLang = this.getAttribute('data-splash-lang') || 'ro';
        langSetLanguage(chosenLang);
        splash.classList.add('splash-hidden');
      });
    }
    stopTouchAndScrollEventPropagation(splash);
    splashUpdateContent(currentLang);
  }

  function langInitSwitcher() {
    var switcher = document.getElementById('lang-switcher');
    if (!switcher) {
      return;
    }
    var buttons = switcher.querySelectorAll('.lang-switcher-btn');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function(event) {
        event.stopPropagation();
        var selectedLang = this.getAttribute('data-lang');
        if (selectedLang) {
          langSetLanguage(selectedLang);
        }
      });
    }
    stopTouchAndScrollEventPropagation(switcher);
    langSetLanguage(currentLang);
  }

  function langSetLanguage(lang) {
    if (lang !== 'ro' && lang !== 'en' && lang !== 'fr') {
      return;
    }
    currentLang = lang;
    document.documentElement.lang = lang;

    var switcher = document.getElementById('lang-switcher');
    if (switcher) {
      var track = switcher.querySelector('.lang-switcher-track');
      if (track) {
        track.setAttribute('data-active', lang);
      }
      var buttons = switcher.querySelectorAll('.lang-switcher-btn');
      for (var i = 0; i < buttons.length; i++) {
        var btnLang = buttons[i].getAttribute('data-lang');
        if (btnLang === lang) {
          buttons[i].classList.add('active');
        } else {
          buttons[i].classList.remove('active');
        }
      }
    }

    splashUpdateContent(lang);

    // Met a jour la liste des scenes a gauche et le titre de la scene active
    updateAllSceneListNames(lang);
    if (activeScene) {
      updateSceneName(activeScene);
    }

    // Met a jour les infobulles des fleches de navigation
    for (var l = 0; l < linkHotspotsRegistry.length; l++) {
      var linkEntry = linkHotspotsRegistry[l];
      var destData = findSceneDataById(linkEntry.hotspot.target);
      if (linkEntry.tooltipEl && destData) {
        linkEntry.tooltipEl.textContent = getSceneDisplayName(destData, lang);
      }
    }

    var ui = UI_TRANSLATIONS[lang];
    document.title = ui.seoTitle;
    var metaDescription = document.getElementById('meta-description');
    var ogTitle = document.getElementById('og-title');
    var ogDescription = document.getElementById('og-description');
    if (metaDescription) metaDescription.setAttribute('content', ui.seoDescription);
    if (ogTitle) ogTitle.setAttribute('content', ui.seoTitle);
    if (ogDescription) ogDescription.setAttribute('content', ui.seoDescription);
    if (window.updateEmbeddedVisitLinkLabel) {
      window.updateEmbeddedVisitLinkLabel();
    }

    // Met a jour toutes les bulles des points Texte
    for (var j = 0; j < txtHotspotsRegistry.length; j++) {
      var item = txtHotspotsRegistry[j];
      item.titleEl.textContent = txtGetTitle(item.hotspot, lang);
      item.bodyEl.textContent = txtGetText(item.hotspot, lang);
      item.ctaTextEl.textContent = ui.cta;
    }

    // Met a jour les libelles de la modale PDF
    var newTabEl = document.getElementById('pdf-modal-newtab');
    if (newTabEl) {
      newTabEl.textContent = ui.openNewTab;
    }
    var closeBtn = document.getElementById('pdf-modal-close');
    if (closeBtn) {
      closeBtn.setAttribute('title', ui.close);
    }

    // Si la modale PDF est ouverte, met a jour son titre et son texte de secours
    var modal = document.getElementById('pdf-modal');
    if (modal && modal.classList.contains('pdf-modal-visible') && activeModalHotspot) {
      var titleEl = document.getElementById('pdf-modal-title');
      var fallbackEl = document.getElementById('pdf-modal-fallback');
      if (titleEl) {
        titleEl.textContent = txtGetTitle(activeModalHotspot, lang);
      }
      if (fallbackEl && fallbackEl.style.display === 'block') {
        fallbackEl.textContent = txtGetText(activeModalHotspot, lang);
      }
    }

    // Met a jour les apercus des points Objets detoures
    for (var k = 0; k < itemHotspotsRegistry.length; k++) {
      var entry = itemHotspotsRegistry[k];
      if (entry.titleEl) {
        entry.titleEl.textContent = itemGetTitle(entry.hotspot, lang);
      }
      if (entry.badgeEl) {
        entry.badgeEl.textContent = itemGetHoverBadge(entry.hotspot, lang);
      }
    }

    // Met a jour les apercus des points Photo
    for (var m = 0; m < picHotspotsRegistry.length; m++) {
      var picEntry = picHotspotsRegistry[m];
      if (picEntry.titleEl) {
        picEntry.titleEl.textContent = picGetTitle(picEntry.hotspot, lang);
      }
    }

    // Met a jour les points Content Hotspot (C)
    for (var n = 0; n < contentHotspotRegistry.length; n++) {
      var cEntry = contentHotspotRegistry[n];
      if (cEntry.titleEl) {
        cEntry.titleEl.textContent = contentHotspotGetTitle(cEntry.hotspot, lang);
      }
      if (cEntry.bodyEl) {
        cEntry.bodyEl.textContent = contentHotspotGetText(cEntry.hotspot, lang);
      }
    }

    // Si la modale Photo est ouverte, met a jour son titre et sa description [Meritxell]
    var picModal = document.getElementById('pic-modal');
    if (picModal && picModal.classList.contains('pic-modal-visible') && activePicHotspot) {
      var picTitleEl = document.getElementById('pic-modal-title');
      var picDescEl = document.getElementById('pic-modal-desc');
      var picCloseBtn = document.getElementById('pic-modal-close');
      if (picTitleEl) {
        picTitleEl.textContent = picGetTitle(activePicHotspot, lang);
      }
      // Met a jour la description de l'image courante avec fallback
      if (picDescEl) {
        var descText = '';
        var currentImgObj = activePicHotspot.images && Array.isArray(activePicHotspot.images)
          ? activePicHotspot.images[picCurrentIndex]
          : null;

        // 1. Essayer la description de l'image specifique
        descText = getLocalizedValue(currentImgObj, 'desc', lang, '');
        if (!descText) descText = getLocalizedValue(activePicHotspot, 'desc', lang, '');
        if (!descText) descText = getLocalizedValue(activePicHotspot, 'text', lang, '');
        picDescEl.textContent = descText;
      }
      if (picCloseBtn) {
        picCloseBtn.setAttribute('title', UI_TRANSLATIONS[lang].close);
      }
    }

    // Si la vitrine Objet est ouverte, met a jour son titre dynamique, sa description, ses boutons et l'aide au zoom
    var itemModal = document.getElementById('item-modal');
    if (itemModal && itemModal.classList.contains('item-modal-visible') && activeItemHotspot) {
      var itemCloseBtn = document.getElementById('item-modal-close');
      itemUpdateModalHeader(activeItemHotspot, activeObjectIndex, activeItemIndex, lang);
      if (itemCloseBtn) {
        itemCloseBtn.setAttribute('title', ui.close);
      }
      itemRenderControls(activeItemHotspot, lang);
      itemUpdateHintText();
    }
  }

  // ==========================================================================
  // FONCTIONS TEXTE & PDF (Xavier - Prefixes txt et pdf)
  // ==========================================================================

  function txtFormatTitle(rawTitle) {
    if (!rawTitle) {
      return '';
    }
    return rawTitle.replace(/^T\s*\d*\s*:\s*/i, '');
  }

  function txtGetTitle(hotspot, lang) {
    var raw = getLocalizedValue(hotspot, 'title', lang, hotspot.title || '');
    return txtFormatTitle(raw);
  }

  function txtGetText(hotspot, lang) {
    return getLocalizedValue(hotspot, 'text', lang, hotspot.text || '');
  }

  function txtCreateHotspot(hotspot) {
    var wrapper = document.createElement('div');
    wrapper.classList.add('hotspot');
    wrapper.classList.add('txt-hotspot');

    // Cercle avec icone document blanche SVG
    var circle = document.createElement('div');
    circle.classList.add('txt-hotspot-circle');
    circle.innerHTML =
      '<svg class="txt-hotspot-icon" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>' +
        '<polyline points="14 2 14 8 20 8"></polyline>' +
        '<line x1="16" y1="13" x2="8" y2="13"></line>' +
        '<line x1="16" y1="17" x2="8" y2="17"></line>' +
        '<polyline points="10 9 9 9 8 9"></polyline>' +
      '</svg>';

    // Bulle explicative au survol
    var tooltip = document.createElement('div');
    tooltip.classList.add('txt-hotspot-tooltip');

    var titleEl = document.createElement('div');
    titleEl.classList.add('txt-hotspot-tooltip-title');
    titleEl.textContent = txtGetTitle(hotspot, currentLang);

    var bodyEl = document.createElement('div');
    bodyEl.classList.add('txt-hotspot-tooltip-body');
    bodyEl.textContent = txtGetText(hotspot, currentLang);

    var ctaEl = document.createElement('div');
    ctaEl.classList.add('txt-hotspot-tooltip-cta');

    var ctaTextEl = document.createElement('span');
    ctaTextEl.textContent = UI_TRANSLATIONS[currentLang].cta;

    var ctaArrowEl = document.createElement('span');
    ctaArrowEl.innerHTML = '&#8594;';

    ctaEl.appendChild(ctaTextEl);
    ctaEl.appendChild(ctaArrowEl);

    tooltip.appendChild(titleEl);
    tooltip.appendChild(bodyEl);
    tooltip.appendChild(ctaEl);

    wrapper.appendChild(circle);
    wrapper.appendChild(tooltip);

    // Enregistre le point pour la mise a jour instantanee lors du changement de langue
    txtHotspotsRegistry.push({
      hotspot: hotspot,
      titleEl: titleEl,
      bodyEl: bodyEl,
      ctaTextEl: ctaTextEl
    });

    wrapper.addEventListener('mouseenter', function() {
      positionTooltipSmart(wrapper, tooltip);
    });

    // Ouverture de la fenetre PDF au clic sur l'icone ou la bulle
    wrapper.addEventListener('click', function(event) {
      event.stopPropagation();
      pdfOpenModal(hotspot);
    });

    stopTouchAndScrollEventPropagation(wrapper);

    return wrapper;
  }

  var pdfModalInitialized = false;

  function pdfInitModal() {
    if (pdfModalInitialized) {
      return;
    }
    var modal = document.getElementById('pdf-modal');
    var closeBtn = document.getElementById('pdf-modal-close');
    if (!modal || !closeBtn) {
      return;
    }

    closeBtn.addEventListener('click', function() {
      pdfCloseModal();
    });

    // Ferme si on clique sur le fond sombre autour du PDF
    modal.addEventListener('click', function(event) {
      if (event.target === modal) {
        pdfCloseModal();
      }
    });

    // Ferme avec la touche Echap du clavier
    document.addEventListener('keydown', function(event) {
      if (event.key === 'Escape' && modal.classList.contains('pdf-modal-visible')) {
        pdfCloseModal();
      }
    });

    // Empeche le scroll de la molette dans le PDF de zoomer la vue 360
    stopTouchAndScrollEventPropagation(modal);

    pdfModalInitialized = true;
  }

  function pdfOpenModal(hotspot) {
    pdfInitModal();
    activeModalHotspot = hotspot;

    var modal = document.getElementById('pdf-modal');
    var titleEl = document.getElementById('pdf-modal-title');
    var frameEl = document.getElementById('pdf-modal-frame');
    var fallbackEl = document.getElementById('pdf-modal-fallback');
    var newTabEl = document.getElementById('pdf-modal-newtab');
    var closeBtn = document.getElementById('pdf-modal-close');

    if (!modal) {
      return;
    }

    var ui = UI_TRANSLATIONS[currentLang];
    titleEl.textContent = txtGetTitle(hotspot, currentLang) || 'Document';
    if (newTabEl) {
      newTabEl.textContent = ui.openNewTab;
    }
    if (closeBtn) {
      closeBtn.setAttribute('title', ui.close);
    }

    var pdfUrl = hotspot.pdf;
    if (pdfUrl && typeof pdfUrl === 'string' && pdfUrl.trim() !== '') {
      frameEl.src = pdfUrl;
      frameEl.style.display = 'block';
      fallbackEl.style.display = 'none';
      newTabEl.href = pdfUrl;
      newTabEl.style.display = 'inline-block';
    } else {
      frameEl.src = 'about:blank';
      frameEl.style.display = 'none';
      newTabEl.style.display = 'none';
      fallbackEl.textContent = txtGetText(hotspot, currentLang);
      fallbackEl.style.display = 'block';
    }

    modal.classList.add('pdf-modal-visible');
  }

  function pdfCloseModal() {
    var modal = document.getElementById('pdf-modal');
    var frameEl = document.getElementById('pdf-modal-frame');
    if (!modal) {
      return;
    }
    activeModalHotspot = null;
    modal.classList.remove('pdf-modal-visible');
    setTimeout(function() {
      if (!modal.classList.contains('pdf-modal-visible') && frameEl) {
        frameEl.src = 'about:blank';
      }
    }, 260);
  }

  // ==========================================================================
  // VITRINE OBJETS DETOURES (Xavier - Prefixe item-)
  // ==========================================================================

  function itemGetTitle(hotspot, lang) {
    return getLocalizedValue(hotspot, 'title', lang, '').trim();
  }

  function itemGetActiveTitle(hotspot, objIndex, imgIndex, lang) {
    var objects = itemGetNormalizedObjects(hotspot);
    var currentObj = objects[objIndex];
    if (currentObj) {
      var images = Array.isArray(currentObj.images) ? currentObj.images : [];
      var currentImg = images[imgIndex];
      var imageTitle = getLocalizedValue(currentImg, 'title', lang, '');
      if (imageTitle.trim() !== '') return imageTitle.trim();
      var objectTitle = getLocalizedValue(currentObj, 'title', lang, '');
      if (objectTitle.trim() !== '') return objectTitle.trim();
      var objectLabel = getLocalizedValue(currentObj, 'label', lang, '');
      if (objectLabel.trim() !== '') return objectLabel.trim();
    }
    return itemGetTitle(hotspot, lang);
  }

  function itemUpdateModalHeader(hotspot, objIndex, imgIndex, lang) {
    var titleEl = document.getElementById('item-modal-title');
    var descEl = document.getElementById('item-modal-desc');
    if (titleEl) {
      var titleText = itemGetActiveTitle(hotspot, objIndex, imgIndex, lang);
      titleEl.textContent = titleText;
      titleEl.style.display = titleText ? 'block' : 'none';
    }
    if (descEl) {
      var descText = itemGetDescription(hotspot, lang);
      descEl.textContent = descText;
      descEl.style.display = descText ? 'block' : 'none';
    }
  }

  function itemGetDescription(hotspot, lang) {
    var description = getLocalizedValue(hotspot, 'desc', lang, '');
    if (description.trim() !== '') {
      return description.trim();
    }
    var text = getLocalizedValue(hotspot, 'text', lang, '');
    if (text.trim() !== '' && text.trim() !== 'Text') {
      return text.trim();
    }
    return '';
  }

  function itemGetNormalizedObjects(hotspot) {
    if (Array.isArray(hotspot.objects) && hotspot.objects.length > 0) {
      return hotspot.objects.filter(function(obj) {
        return obj && Array.isArray(obj.images) && obj.images.length > 0;
      });
    }
    if (Array.isArray(hotspot.images) && hotspot.images.length > 0) {
      return [{ images: hotspot.images }];
    }
    return [];
  }

  function itemGetObjectLabel(obj, index, lang) {
    return getLocalizedValue(obj, 'label', lang, UI_TRANSLATIONS[lang].itemDefaultObject + ' ' + (index + 1)).trim();
  }

  function itemGetImageLabel(imgObj, index, lang) {
    return getLocalizedValue(imgObj, 'label', lang, UI_TRANSLATIONS[lang].itemDefaultView + ' ' + (index + 1)).trim();
  }

  function itemGetHoverBadge(hotspot, lang) {
    var ui = UI_TRANSLATIONS[lang];
    var objects = itemGetNormalizedObjects(hotspot);
    if (objects.length > 1) {
      return ui.itemZoomHover + ' • ' + objects.length + ' ' + ui.itemObjectsSuffix;
    }
    var imgCount = (objects.length === 1) ? objects[0].images.length : 0;
    if (imgCount > 1) {
      return ui.itemZoomHover + ' • ' + imgCount + ' ' + ui.itemViewsSuffix;
    }
    return ui.itemZoomHover;
  }

  function getItemModelPath(hotspot, objectIndex) {
    var objects = itemGetNormalizedObjects(hotspot);
    var currentObject = objects[objectIndex];
    if (currentObject && typeof currentObject.model === 'string' && currentObject.model.trim() !== '') {
      return currentObject.model.trim();
    }
    if (hotspot && typeof hotspot.model === 'string' && hotspot.model.trim() !== '') {
      return hotspot.model.trim();
    }
    return '';
  }

  function itemCreateHotspot(hotspot) {
    var wrapper = document.createElement('div');
    wrapper.classList.add('hotspot');
    wrapper.classList.add('item-hotspot');

    var objects = itemGetNormalizedObjects(hotspot);
    var hasImages = objects.length > 0;
    if (hasImages) {
      wrapper.classList.add('item-has-images');
    }

    // Pastille discrete avec icone cube 3D SVG
    var circle = document.createElement('div');
    circle.classList.add('item-hotspot-circle');
    circle.innerHTML =
      '<svg class="item-hotspot-icon" viewBox="0 0 24 24" fill="none" stroke="#f5c28a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>' +
        '<polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>' +
        '<line x1="12" y1="22.08" x2="12" y2="12"></line>' +
      '</svg>';

    wrapper.appendChild(circle);

    if (hasImages) {
      var preview = document.createElement('div');
      preview.classList.add('item-hotspot-preview');

      var previewImg = document.createElement('img');
      previewImg.classList.add('item-hotspot-preview-img');
      previewImg.src = objects[0].images[0].src;
      previewImg.alt = itemGetTitle(hotspot, currentLang);

      var titleEl = document.createElement('div');
      titleEl.classList.add('item-hotspot-preview-title');
      titleEl.textContent = itemGetTitle(hotspot, currentLang);

      var badgeEl = document.createElement('div');
      badgeEl.classList.add('item-hotspot-preview-badge');
      badgeEl.textContent = itemGetHoverBadge(hotspot, currentLang);

      preview.appendChild(previewImg);
      preview.appendChild(titleEl);
      preview.appendChild(badgeEl);
      wrapper.appendChild(preview);

      itemHotspotsRegistry.push({
        hotspot: hotspot,
        titleEl: titleEl,
        badgeEl: badgeEl
      });

      wrapper.addEventListener('mouseenter', function() {
        positionTooltipSmart(wrapper, preview);
      });

      wrapper.addEventListener('click', function(event) {
        event.stopPropagation();
        itemOpenModal(hotspot);
      });
    }

    stopTouchAndScrollEventPropagation(wrapper);
    return wrapper;
  }

  var itemModalInitialized = false;

  function itemInitModal() {
    if (itemModalInitialized) {
      return;
    }
    var modal = document.getElementById('item-modal');
    var closeBtn = document.getElementById('item-modal-close');
    var zoomBtn = document.getElementById('item-modal-zoom-btn');
    var modelBtn = document.getElementById('item-modal-3d-btn');
    var stage = document.getElementById('item-modal-stage');
    var img = document.getElementById('item-modal-img');

    if (!modal || !closeBtn || !stage || !img) {
      return;
    }

    closeBtn.addEventListener('click', function() {
      itemCloseModal();
    });

    modal.addEventListener('click', function(event) {
      if (event.target === modal) {
        itemCloseModal();
      }
    });

    if (zoomBtn) {
      zoomBtn.addEventListener('click', function(event) {
        event.stopPropagation();
        itemSetZoom(!itemIsZoomed);
      });
    }

    if (modelBtn) {
      modelBtn.addEventListener('click', function(event) {
        event.stopPropagation();
        var model = document.getElementById('item-modal-model');
        var image = document.getElementById('item-modal-img');
        if (!model) return;
        if (!model.getAttribute('src') && model.dataset.modelSrc) {
          model.setAttribute('src', model.dataset.modelSrc);
        }
        if (!model.getAttribute('src')) return;
        var showingModel = model.classList.toggle('item-model-visible');
        if (image) image.style.display = showingModel ? 'none' : '';
        modelBtn.classList.toggle('active', showingModel);
        modelBtn.textContent = showingModel ? '2D' : '3D';
      });
    }

    // Gestion du clic / tap pour zoomer et du glisser pour explorer
    var isPointerDown = false;
    var hasDragged = false;
    var startX = 0;
    var startY = 0;
    var originPanX = 0;
    var originPanY = 0;

    function getClientPoint(e) {
      if (e.touches && e.touches.length > 0) {
        return { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
      return { x: e.clientX, y: e.clientY };
    }

    function onPointerDown(e) {
      if (e.target !== img && e.target !== stage) {
        return;
      }
      var pt = getClientPoint(e);
      isPointerDown = true;
      hasDragged = false;
      startX = pt.x;
      startY = pt.y;
      originPanX = itemPanX;
      originPanY = itemPanY;
    }

    function onPointerMove(e) {
      if (!isPointerDown || !itemIsZoomed) {
        return;
      }
      var pt = getClientPoint(e);
      var dx = pt.x - startX;
      var dy = pt.y - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        hasDragged = true;
      }
      itemPanX = originPanX + dx;
      itemPanY = originPanY + dy;
      itemApplyTransform();
    }

    function onPointerUp(e) {
      if (!isPointerDown) {
        return;
      }
      isPointerDown = false;
      if (!hasDragged && e.target === img) {
        itemSetZoom(!itemIsZoomed);
      }
    }

    stage.addEventListener('mousedown', onPointerDown);
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);

    stage.addEventListener('touchstart', onPointerDown, { passive: true });
    stage.addEventListener('touchmove', onPointerMove, { passive: true });
    stage.addEventListener('touchend', onPointerUp);

    // Navigation clavier (Echap pour fermer, Fleches gauche/droite pour changer de vue)
    document.addEventListener('keydown', function(event) {
      if (!modal.classList.contains('item-modal-visible') || !activeItemHotspot) {
        return;
      }
      var objects = itemGetNormalizedObjects(activeItemHotspot);
      var currentObj = objects[activeObjectIndex];
      var images = currentObj ? currentObj.images : [];

      if (event.key === 'Escape') {
        itemCloseModal();
      } else if (event.key === 'ArrowRight' && images.length > 1) {
        var nextIdx = (activeItemIndex + 1) % images.length;
        itemSelectImage(nextIdx);
      } else if (event.key === 'ArrowLeft' && images.length > 1) {
        var prevIdx = (activeItemIndex - 1 + images.length) % images.length;
        itemSelectImage(prevIdx);
      }
    });

    stopTouchAndScrollEventPropagation(modal);
    itemModalInitialized = true;
  }

  function itemApplyTransform() {
    var img = document.getElementById('item-modal-img');
    if (!img) {
      return;
    }
    if (itemIsZoomed) {
      img.style.webkitTransform = 'translate(' + itemPanX + 'px, ' + itemPanY + 'px) scale(2)';
      img.style.transform = 'translate(' + itemPanX + 'px, ' + itemPanY + 'px) scale(2)';
    } else {
      img.style.webkitTransform = 'translate(0px, 0px) scale(1)';
      img.style.transform = 'translate(0px, 0px) scale(1)';
    }
  }

  function itemUpdateHintText() {
    var hintEl = document.getElementById('item-modal-hint');
    if (!hintEl) {
      return;
    }
    var ui = UI_TRANSLATIONS[currentLang];
    var objects = activeItemHotspot ? itemGetNormalizedObjects(activeItemHotspot) : [];
    var currentObj = objects[activeObjectIndex];
    var hasMultipleViews = currentObj && currentObj.images && currentObj.images.length > 1;
    hintEl.textContent = itemIsZoomed ? ui.itemHintZoomOut : (hasMultipleViews && ui.itemHintRotate ? ui.itemHintRotate : ui.itemHintZoomIn);
  }

  function itemSetZoom(zoomed) {
    itemIsZoomed = zoomed;
    itemPanX = 0;
    itemPanY = 0;

    var img = document.getElementById('item-modal-img');
    var zoomBtn = document.getElementById('item-modal-zoom-btn');
    var zoomPlus = document.getElementById('item-modal-zoom-plus');

    if (img) {
      if (zoomed) {
        img.classList.add('item-zoomed');
      } else {
        img.classList.remove('item-zoomed');
      }
    }
    if (zoomBtn) {
      if (zoomed) {
        zoomBtn.classList.add('active');
      } else {
        zoomBtn.classList.remove('active');
      }
    }
    if (zoomPlus) {
      zoomPlus.style.display = zoomed ? 'none' : 'block';
    }

    itemApplyTransform();
    itemUpdateHintText();
  }

  function itemRenderControls(hotspot, lang) {
    var footerEl = document.getElementById('item-modal-footer');
    var objectsEl = document.getElementById('item-modal-objects');
    var tabsEl = document.getElementById('item-modal-tabs');
    if (!footerEl || !objectsEl || !tabsEl) {
      return;
    }

    objectsEl.innerHTML = '';
    tabsEl.innerHTML = '';

    var objects = itemGetNormalizedObjects(hotspot);
    var showObjects = objects.length > 1;

    if (showObjects) {
      objectsEl.classList.add('item-row-visible');
      for (var o = 0; o < objects.length; o++) {
        (function(objIdx) {
          var objBtn = document.createElement('button');
          objBtn.type = 'button';
          objBtn.className = 'item-modal-obj-btn' + (objIdx === activeObjectIndex ? ' active' : '');
          objBtn.textContent = itemGetObjectLabel(objects[objIdx], objIdx, lang);
          objBtn.addEventListener('click', function(event) {
            event.stopPropagation();
            itemSelectObject(objIdx);
          });
          objectsEl.appendChild(objBtn);
        })(o);
      }
    } else {
      objectsEl.classList.remove('item-row-visible');
    }

    var currentObj = objects[activeObjectIndex];
    var images = (currentObj && Array.isArray(currentObj.images)) ? currentObj.images : [];
    var showTabs = images.length > 1;

    if (showTabs) {
      tabsEl.classList.add('item-row-visible');
      for (var i = 0; i < images.length; i++) {
        (function(imgIdx) {
          var tabBtn = document.createElement('button');
          tabBtn.type = 'button';
          tabBtn.className = 'item-modal-tab-btn' + (imgIdx === activeItemIndex ? ' active' : '');
          tabBtn.setAttribute('title', itemGetImageLabel(images[imgIdx], imgIdx, lang));

          var thumbImg = document.createElement('img');
          thumbImg.className = 'item-modal-tab-thumb';
          thumbImg.src = images[imgIdx].src;
          thumbImg.alt = itemGetImageLabel(images[imgIdx], imgIdx, lang);

          var numBadge = document.createElement('span');
          numBadge.className = 'item-modal-tab-num';
          numBadge.textContent = String(imgIdx + 1);

          tabBtn.appendChild(thumbImg);
          tabBtn.appendChild(numBadge);

          tabBtn.addEventListener('click', function(event) {
            event.stopPropagation();
            itemSelectImage(imgIdx);
          });
          tabsEl.appendChild(tabBtn);
        })(i);
      }
    } else {
      tabsEl.classList.remove('item-row-visible');
    }

    if (showObjects) {
      footerEl.classList.add('item-footer-visible');
    } else {
      footerEl.classList.remove('item-footer-visible');
    }
  }

  function itemSelectObject(objIndex) {
    if (!activeItemHotspot) {
      return;
    }
    var objects = itemGetNormalizedObjects(activeItemHotspot);
    if (objIndex < 0 || objIndex >= objects.length) {
      return;
    }
    activeObjectIndex = objIndex;
    activeItemIndex = 0;
    itemRenderControls(activeItemHotspot, currentLang);
    itemSelectImage(0);
  }

  function itemSelectImage(index) {
    if (!activeItemHotspot) {
      return;
    }
    var objects = itemGetNormalizedObjects(activeItemHotspot);
    var currentObj = objects[activeObjectIndex];
    var images = currentObj ? currentObj.images : [];

    if (index < 0 || index >= images.length) {
      return;
    }
    activeItemIndex = index;
    itemSetZoom(false);

    itemUpdateModalHeader(activeItemHotspot, activeObjectIndex, index, currentLang);

    var img = document.getElementById('item-modal-img');
    var model = document.getElementById('item-modal-model');
    var modelBtn = document.getElementById('item-modal-3d-btn');
    if (img) {
      img.src = images[index].src;
      img.style.display = '';
      img.alt = itemGetActiveTitle(activeItemHotspot, activeObjectIndex, index, currentLang);
    }
    if (model) {
      model.removeAttribute('src');
      model.dataset.modelSrc = getItemModelPath(activeItemHotspot, activeObjectIndex);
      model.classList.remove('item-model-visible');
    }
    if (modelBtn) {
      modelBtn.style.display = getItemModelPath(activeItemHotspot, activeObjectIndex) ? 'inline-flex' : 'none';
      modelBtn.setAttribute('title', currentLang === 'fr' ? 'Voir en 3D' : 'View in 3D');
      modelBtn.classList.remove('active');
      modelBtn.textContent = '3D';
    }

    var tabButtons = document.querySelectorAll('#item-modal-tabs .item-modal-tab-btn');
    for (var i = 0; i < tabButtons.length; i++) {
      if (i === index) {
        tabButtons[i].classList.add('active');
      } else {
        tabButtons[i].classList.remove('active');
      }
    }
  }

  function itemOpenModal(hotspot) {
    itemInitModal();
    activeItemHotspot = hotspot;
    activeObjectIndex = 0;
    activeItemIndex = 0;

    var modal = document.getElementById('item-modal');
    var closeBtn = document.getElementById('item-modal-close');

    if (!modal) {
      return;
    }

    itemUpdateModalHeader(hotspot, 0, 0, currentLang);

    if (closeBtn) {
      closeBtn.setAttribute('title', UI_TRANSLATIONS[currentLang].close);
    }

    itemRenderControls(hotspot, currentLang);
    itemSelectImage(0);
    modal.classList.add('item-modal-visible');
  }

  function itemCloseModal() {
    var modal = document.getElementById('item-modal');
    var img = document.getElementById('item-modal-img');
    if (!modal) {
      return;
    }
    activeItemHotspot = null;
    itemSetZoom(false);
    modal.classList.remove('item-modal-visible');
    setTimeout(function() {
      if (!modal.classList.contains('item-modal-visible') && img) {
        img.src = '';
      }
      var model = document.getElementById('item-modal-model');
      if (!modal.classList.contains('item-modal-visible') && model) {
        model.removeAttribute('src');
      }
    }, 260);
  }

  function initNetworkAwareness() {
    var status = document.getElementById('network-status');
    if (!status) return;
    function updateNetworkStatus() {
      var isSlow = hasConstrainedConnection();
      document.body.classList.toggle('slow-connection', Boolean(isSlow));
      if (!navigator.onLine) {
        status.textContent = 'Hors connexion : les contenus déjà consultés restent disponibles.';
      } else if (isSlow) {
        status.textContent = 'Connexion limitée : panoramas allégés et chargement progressif activés.';
      } else {
        status.textContent = '';
      }
      status.classList.toggle('visible', Boolean(status.textContent));
    }
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    if (navigator.connection) navigator.connection.addEventListener('change', updateNetworkStatus);
    updateNetworkStatus();
  }

  function registerOfflineCache() {
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function(error) {
        console.warn('Offline cache unavailable:', error);
      });
    }
  }

  function initEmbeddedVisitLink() {
    var button = document.getElementById('open-standalone-visit');
    if (!button || window.top === window.self) return false;
    var compactViewport = window.matchMedia('(max-width: 700px), (max-height: 520px)');
    var forceCompactEmbed = new URLSearchParams(window.location.search).has('compact-embed');
    function updateLabel() {
      button.textContent = UI_TRANSLATIONS[currentLang].openStandalone;
    }
    function updateVisibility() {
      button.hidden = !(compactViewport.matches || forceCompactEmbed);
    }
    updateLabel();
    updateVisibility();
    button.addEventListener('click', function() {
      window.open(window.location.href, '_blank', 'noopener,noreferrer');
    });
    compactViewport.addEventListener('change', updateVisibility);
    window.updateEmbeddedVisitLinkLabel = updateLabel;
    if (compactViewport.matches || forceCompactEmbed) {
      document.body.classList.add('compact-embedded-visit');
      return true;
    }
    return false;
  }

  // ==========================================================================
  // POINTS PHOTO & FENETRE MODALE IMAGE (Meritxell - Prefixe pic-)
  // ==========================================================================

  function picGetTitle(hotspot, lang) {
    var localizedTitle = getLocalizedValue(hotspot, 'title', lang, '');
    if (localizedTitle.trim() !== '') return localizedTitle.trim();
    // Fallback: strip the "P" prefix from the generic title
    return txtFormatTitle(hotspot.title || '');
  }

  function picGetDescription(hotspot, lang) {
    return getLocalizedValue(hotspot, 'desc', lang, getLocalizedValue(hotspot, 'text', lang, '')).trim();
  }

  function picCreateHotspot(hotspot) {
    var wrapper = document.createElement('div');
    wrapper.classList.add('hotspot');
    wrapper.classList.add('pic-hotspot');

    var circle = document.createElement('div');
    circle.classList.add('pic-hotspot-circle');
    var iconImg = document.createElement('img');
    iconImg.classList.add('pic-hotspot-icon');
    iconImg.src = 'img/photo.png';
    iconImg.alt = 'Photo';
    circle.appendChild(iconImg);

    var tooltip = document.createElement('div');
    tooltip.classList.add('pic-hotspot-tooltip');

    var titleEl = document.createElement('div');
    titleEl.classList.add('pic-hotspot-tooltip-title');
    titleEl.textContent = picGetTitle(hotspot, currentLang);

    // Recuperer la liste des images
    var imageUrls = [];
    if (Array.isArray(hotspot.images)) {
      for (var i = 0; i < hotspot.images.length; i++) {
        var imgItem = hotspot.images[i];
        if (typeof imgItem === 'string') {
          imageUrls.push(imgItem);
        } else if (imgItem && imgItem.src) {
          imageUrls.push(imgItem.src);
        }
      }
    } else if (hotspot.image) {
      imageUrls.push(hotspot.image);
    }

    // Ajouter une classe si plusieurs images
    if (imageUrls.length > 1) {
      wrapper.classList.add('pic-has-multiple-images');
    }

    // Creer la grille d'images
    var gridEl = document.createElement('div');
    gridEl.classList.add('pic-hotspot-tooltip-grid');
    if (imageUrls.length === 1) {
      gridEl.classList.add('single-image');
    }

    for (var j = 0; j < imageUrls.length; j++) {
      var gridImg = document.createElement('img');
      gridImg.src = imageUrls[j];
      gridImg.alt = picGetTitle(hotspot, currentLang);
      gridImg.loading = 'lazy';
      gridEl.appendChild(gridImg);
    }

    tooltip.appendChild(titleEl);
    tooltip.appendChild(gridEl);

    wrapper.appendChild(circle);
    wrapper.appendChild(tooltip);

    picHotspotsRegistry.push({
      hotspot: hotspot,
      titleEl: titleEl
    });

    wrapper.addEventListener('mouseenter', function() {
      positionTooltipSmart(wrapper, tooltip);
    });

    wrapper.addEventListener('click', function(event) {
      event.stopPropagation();
      picOpenModal(hotspot);
    });

    stopTouchAndScrollEventPropagation(wrapper);

    return wrapper;
  }

  function picInitModal() {
    if (picModalInitialized) {
      return;
    }
    var modal = document.getElementById('pic-modal');
    var closeBtn = document.getElementById('pic-modal-close');
    var imgEl = document.getElementById('pic-modal-img');
    if (!modal || !closeBtn) {
      return;
    }

    closeBtn.addEventListener('click', function() {
      picCloseModal();
    });

    // Click on image to zoom in/out
    if (imgEl) {
      imgEl.addEventListener('click', function(event) {
        event.stopPropagation();
        if (imgEl.classList.contains('item-zoomed')) {
          // Zoom out
          imgEl.classList.remove('item-zoomed');
          imgEl.style.transform = '';
          imgEl.style.cursor = 'zoom-in';
        } else {
          // Zoom in
          imgEl.classList.add('item-zoomed');
          imgEl.style.transform = 'scale(2)';
          imgEl.style.cursor = 'grab';
        }
      });
    }

    modal.addEventListener('click', function(event) {
      if (event.target === modal) {
        picCloseModal();
      }
    });

    document.addEventListener('keydown', function(event) {
      if (event.key === 'Escape' && modal.classList.contains('pic-modal-visible')) {
        picCloseModal();
      }
    });

    stopTouchAndScrollEventPropagation(modal);

    picModalInitialized = true;
  }

  function picOpenModal(hotspot) {
    picInitModal();
    activePicHotspot = hotspot;

    var modal = document.getElementById('pic-modal');
    var titleEl = document.getElementById('pic-modal-title');
    var imgEl = document.getElementById('pic-modal-img');
    var descEl = document.getElementById('pic-modal-desc');
    var closeBtn = document.getElementById('pic-modal-close');
    var prevBtn = document.getElementById('pic-modal-prev');
    var nextBtn = document.getElementById('pic-modal-next');
    var zoomBtn = document.getElementById('pic-modal-zoom-btn');
    var hintBtn = document.getElementById('pic-modal-hint-btn');
    var hintTooltip = document.getElementById('pic-modal-hint-tooltip');

    if (!modal) {
      return;
    }

    var ui = UI_TRANSLATIONS[currentLang];
    titleEl.textContent = picGetTitle(hotspot, currentLang) || 'Fotografie';
    if (closeBtn) {
      closeBtn.setAttribute('title', ui.close);
    }

    // Set hint tooltip text based on language
    if (hintTooltip) {
      if (currentLang === 'ro') {
        hintTooltip.textContent = 'Ține apăsat click pentru a trage imaginea zoom';
      } else if (currentLang === 'fr') {
        hintTooltip.textContent = 'Maintenez le clic pour déplacer l’image agrandie';
      } else {
        hintTooltip.textContent = 'Hold click to drag zoomed image';
      }
    }

    // Recupereaza lista de imagini
    var images = [];
    if (Array.isArray(hotspot.images)) {
      for (var i = 0; i < hotspot.images.length; i++) {
        var imgItem = hotspot.images[i];
        if (typeof imgItem === 'string') {
          images.push({ src: imgItem, desc_ro: '', desc_en: '' });
        } else if (imgItem && typeof imgItem.src === 'string') {
          images.push({
            src: imgItem.src,
            desc_ro: imgItem.desc_ro || '',
            desc_en: imgItem.desc_en || ''
          });
        }
      }
    } else if (hotspot.image && typeof hotspot.image === 'string' && hotspot.image.trim() !== '') {
      images.push({ src: hotspot.image, desc_ro: '', desc_en: '' });
    }

    // Functie pentru a obtine descrierea cu fallback
    function getImageDescription(imgObj, hotspot, lang) {
      return getLocalizedValue(imgObj, 'desc', lang, getLocalizedValue(hotspot, 'desc', lang, getLocalizedValue(hotspot, 'text', lang, '')));
    }

    picCurrentIndex = 0;

    // ==========================================================================
    // Variabile globale pentru Pan si Zoom
    // ==========================================================================
    var isPanning = false;
    var startX = 0;
    var startY = 0;
    var translateX = 0;
    var translateY = 0;
    var currentScale = 1;
    var isZoomed = false;

    // Functie pentru a aplica transformarea
    function applyPicTransform() {
      imgEl.style.transform = 'translate(' + translateX + 'px, ' + translateY + 'px) scale(' + currentScale + ')';
    }

    // Functie pentru a actualiza butonul de zoom
    function updateZoomButton(zoomed) {
      if (zoomBtn) {
        if (zoomed) {
          zoomBtn.classList.add('zoomed');
          zoomBtn.setAttribute('title', 'Micșorează');
          zoomBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" stroke="#ffffff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
            '<circle cx="11" cy="11" r="8"></circle>' +
            '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
            '<line x1="8" y1="11" x2="14" y2="11"></line>' +
            '</svg>';
        } else {
          zoomBtn.classList.remove('zoomed');
          zoomBtn.setAttribute('title', 'Mărește');
          zoomBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" stroke="#ffffff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
            '<circle cx="11" cy="11" r="8"></circle>' +
            '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
            '<line x1="11" y1="8" x2="11" y2="14"></line>' +
            '<line x1="8" y1="11" x2="14" y2="11"></line>' +
            '</svg>';
        }
      }
    }

    // 1. Pointer Down (Start Pan sau Zoom)
    imgEl.addEventListener('pointerdown', function(e) {
      // Opreste propagarea evenimentelor parinte
      e.stopPropagation();
      e.preventDefault();
      
      imgEl.setPointerCapture(e.pointerId);
      startX = e.clientX - translateX;
      startY = e.clientY - translateY;
      
      if (isZoomed) {
        isPanning = true;
        imgEl.style.cursor = 'grabbing';
      } else {
        isPanning = false;
        imgEl.style.cursor = 'zoom-in';
      }
    });

    // 2. Pointer Move (Pan)
    imgEl.addEventListener('pointermove', function(e) {
      if (isPanning) {
        // Opreste propagarea evenimentelor parinte
        e.stopPropagation();
        e.preventDefault();
        
        translateX = e.clientX - startX;
        translateY = e.clientY - startY;
        applyPicTransform();
      }
    });

    // 3. Pointer Up (Stop Pan)
    imgEl.addEventListener('pointerup', function(e) {
      if (isPanning) {
        e.stopPropagation();
        isPanning = false;
        imgEl.style.cursor = 'grab';
      }
    });

    // 4. Pointer Leave (Stop Pan)
    imgEl.addEventListener('pointerleave', function(e) {
      if (isPanning) {
        isPanning = false;
        imgEl.style.cursor = 'grab';
      }
    });

    // 5. Click pentru Zoom (daca nu e pan)
    var clickStartX = 0;
    var clickStartY = 0;
    imgEl.addEventListener('pointerdown', function(e) {
      clickStartX = e.clientX;
      clickStartY = e.clientY;
    });

    imgEl.addEventListener('pointerup', function(e) {
      // Opreste propagarea evenimentelor parinte
      e.stopPropagation();
      
      // Daca miscarea e foarte mica, e un click
      if (Math.abs(e.clientX - clickStartX) < 5 && Math.abs(e.clientY - clickStartY) < 5) {
        var rect = imgEl.getBoundingClientRect();
        var x = e.clientX - rect.left;
        var y = e.clientY - rect.top;
        
        if (!isZoomed) {
          isZoomed = true;
          currentScale = 2;
          translateX = -(x * (currentScale - 1));
          translateY = -(y * (currentScale - 1));
          imgEl.style.cursor = 'grab';
          updateZoomButton(true);
        } else {
          isZoomed = false;
          currentScale = 1;
          translateX = 0;
          translateY = 0;
          imgEl.style.cursor = 'zoom-in';
          updateZoomButton(false);
        }
        
        applyPicTransform();
      }
    });

    // 6. Buton Zoom Click Handler
    if (zoomBtn) {
      zoomBtn.onclick = function(e) {
        e.stopPropagation();
        e.preventDefault();
        
        if (isZoomed) {
          // Zoom out
          isZoomed = false;
          currentScale = 1;
          translateX = 0;
          translateY = 0;
          imgEl.style.cursor = 'zoom-in';
          updateZoomButton(false);
        } else {
          // Zoom in in centrul imaginii
          isZoomed = true;
          currentScale = 2;
          var rect = imgEl.getBoundingClientRect();
          
          translateX = -(rect.width / 2 * (currentScale - 1));
          translateY = -(rect.height / 2 * (currentScale - 1));
          
          imgEl.style.cursor = 'grab';
          updateZoomButton(true);
        }
        
        applyPicTransform();
      };
    }
    // ==========================================================================

    function showImage(index) {
      if (images.length === 0) {
        imgEl.src = '';
        imgEl.style.display = 'none';
        descEl.textContent = '';
        if (prevBtn) prevBtn.style.display = 'none';
        if (nextBtn) nextBtn.style.display = 'none';
        return;
      }
      if (index < 0) index = images.length - 1;
      if (index >= images.length) index = 0;
      picCurrentIndex = index;
      imgEl.src = images[picCurrentIndex].src;
      imgEl.style.display = 'block';

      // Actualizeaza descrierea
      var descText = getImageDescription(images[picCurrentIndex], hotspot, currentLang);
      descEl.textContent = descText;

      // Reset zoom state
      isZoomed = false;
      currentScale = 1;
      translateX = 0;
      translateY = 0;
      applyPicTransform();
      imgEl.style.cursor = 'zoom-in';

      // Reset zoom button
      updateZoomButton(false);

      if (prevBtn) prevBtn.style.display = images.length > 1 ? 'flex' : 'none';
      if (nextBtn) nextBtn.style.display = images.length > 1 ? 'flex' : 'none';
    }

    showImage(0);

    if (prevBtn) {
      prevBtn.onclick = function(event) {
        event.stopPropagation();
        showImage(picCurrentIndex - 1);
      };
    }

    if (nextBtn) {
      nextBtn.onclick = function(event) {
        event.stopPropagation();
        showImage(picCurrentIndex + 1);
      };
    }

    modal.classList.add('pic-modal-visible');
  }

  function picCloseModal() {
    var modal = document.getElementById('pic-modal');
    var imgEl = document.getElementById('pic-modal-img');
    var prevBtn = document.getElementById('pic-modal-prev');
    var nextBtn = document.getElementById('pic-modal-next');
    var zoomBtn = document.getElementById('pic-modal-zoom-btn');
    var hintBtn = document.getElementById('pic-modal-hint-btn');
    var hintTooltip = document.getElementById('pic-modal-hint-tooltip');
    if (!modal) {
      return;
    }
    activePicHotspot = null;
    modal.classList.remove('pic-modal-visible');

    // Reset state
    if (imgEl) {
      imgEl.style.transform = '';
      imgEl.style.cursor = 'zoom-in';
    }

    // Reset zoom button
    if (zoomBtn) {
      zoomBtn.classList.remove('zoomed');
      zoomBtn.setAttribute('title', 'Mărește');
      zoomBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" stroke="#ffffff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="11" cy="11" r="8"></circle>' +
        '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
        '<line x1="11" y1="8" x2="11" y2="14"></line>' +
        '<line x1="8" y1="11" x2="14" y2="11"></line>' +
        '</svg>';
    }

    // Reset hint tooltip visibility
    if (hintTooltip) {
      hintTooltip.style.opacity = '0';
      hintTooltip.style.visibility = 'hidden';
    }

    setTimeout(function() {
      if (!modal.classList.contains('pic-modal-visible') && imgEl) {
        imgEl.src = '';
        imgEl.style.transform = '';
        imgEl.style.cursor = 'zoom-in';
      }
      if (prevBtn) prevBtn.style.display = 'none';
      if (nextBtn) nextBtn.style.display = 'none';
    }, 260);
  }


  // ==========================================================================
  // CONTENT HOTSPOT (C) - Texte bilingue
  // ==========================================================================

  function contentHotspotGetTitle(hotspot, lang) {
    var raw = getLocalizedValue(hotspot, 'title', lang, hotspot.title || '');
    return raw.replace(/^C\s*\d*\s*:\s*/i, '');
  }

  function contentHotspotGetText(hotspot, lang) {
    return getLocalizedValue(hotspot, 'text', lang, hotspot.text || '');
  }

  function contentHotspotCreate(hotspot) {
    var wrapper = document.createElement('div');
    wrapper.classList.add('hotspot');
    wrapper.classList.add('content-hotspot');

    // Cercle avec icone info
    var circle = document.createElement('div');
    circle.classList.add('content-hotspot-circle');
    circle.innerHTML =
      '<svg class="content-hotspot-icon" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="10"></circle>' +
        '<line x1="12" y1="16" x2="12" y2="12"></line>' +
        '<line x1="12" y1="8" x2="12.01" y2="8"></line>' +
      '</svg>';

    // Bulle explicative au survol
    var tooltip = document.createElement('div');
    tooltip.classList.add('content-hotspot-tooltip');

    var titleEl = document.createElement('div');
    titleEl.classList.add('content-hotspot-tooltip-title');
    titleEl.textContent = contentHotspotGetTitle(hotspot, currentLang);

    var bodyEl = document.createElement('div');
    bodyEl.classList.add('content-hotspot-tooltip-body');
    bodyEl.textContent = contentHotspotGetText(hotspot, currentLang);

    tooltip.appendChild(titleEl);
    tooltip.appendChild(bodyEl);

    wrapper.appendChild(circle);
    wrapper.appendChild(tooltip);

    // Enregistre le point pour la mise a jour instantanee lors du changement de langue
    contentHotspotRegistry.push({
      hotspot: hotspot,
      titleEl: titleEl,
      bodyEl: bodyEl
    });

    wrapper.addEventListener('mouseenter', function() {
      positionTooltipSmart(wrapper, tooltip);
    });

    // Empecher les evenements de toucher et de defilement
    stopTouchAndScrollEventPropagation(wrapper);

    return wrapper;
  }

  // Prevent touch and scroll events from reaching the parent element.
  function stopTouchAndScrollEventPropagation(element) {
    var eventList = [ 'touchstart', 'touchmove', 'touchend', 'touchcancel',
                      'wheel', 'mousewheel' ];
    for (var i = 0; i < eventList.length; i++) {
      element.addEventListener(eventList[i], function(event) {
        event.stopPropagation();
      });
    }
  }

  function findSceneById(id) {
    for (var i = 0; i < scenes.length; i++) {
      if (scenes[i].data.id === id) {
        return scenes[i];
      }
    }
    return null;
  }

  function findSceneDataById(id) {
    for (var i = 0; i < data.scenes.length; i++) {
      if (data.scenes[i].id === id) {
        return data.scenes[i];
      }
    }
    return null;
  }

  // ==========================================================================
  // POINTS INFO GENERIQUES (Prefixe info-)
  // ==========================================================================

  function infoGetTitle(hotspot, lang) {
    return getLocalizedValue(hotspot, 'title', lang, hotspot.title || '').trim();
  }

  function infoGetText(hotspot, lang) {
    return getLocalizedValue(hotspot, 'text', lang, hotspot.text || '').trim();
  }

  function infoCreateHotspot(hotspot) {
    var wrapper = document.createElement('div');
    wrapper.classList.add('hotspot');
    wrapper.classList.add('info-hotspot');

    // Cercle avec icone info
    var circle = document.createElement('div');
    circle.classList.add('info-hotspot-circle');
    var iconWrapper = document.createElement('div');
    iconWrapper.classList.add('info-hotspot-icon-wrapper');
    var icon = document.createElement('img');
    icon.src = 'img/info.png';
    icon.classList.add('info-hotspot-icon');
    iconWrapper.appendChild(icon);

    // Titre
    var titleWrapper = document.createElement('div');
    titleWrapper.classList.add('info-hotspot-title-wrapper');
    var title = document.createElement('div');
    title.classList.add('info-hotspot-title');
    title.innerHTML = infoGetTitle(hotspot, currentLang);
    titleWrapper.appendChild(title);

    // Bouton fermer
    var closeWrapper = document.createElement('div');
    closeWrapper.classList.add('info-hotspot-close-wrapper');
    var closeIcon = document.createElement('img');
    closeIcon.src = 'img/close.png';
    closeIcon.classList.add('info-hotspot-close-icon');
    closeWrapper.appendChild(closeIcon);

    // Construire l'en-tete
    var header = document.createElement('div');
    header.classList.add('info-hotspot-header');
    header.appendChild(iconWrapper);
    header.appendChild(titleWrapper);
    header.appendChild(closeWrapper);

    // Texte
    var text = document.createElement('div');
    text.classList.add('info-hotspot-text');
    text.innerHTML = infoGetText(hotspot, currentLang);

    // Placer l'en-tete et le texte dans le wrapper
    wrapper.appendChild(header);
    wrapper.appendChild(text);

    // Creer une modale pour le contenu sur mobile
    var modal = document.createElement('div');
    modal.innerHTML = wrapper.innerHTML;
    modal.classList.add('info-hotspot-modal');
    document.body.appendChild(modal);

    var toggle = function() {
      wrapper.classList.toggle('visible');
      modal.classList.toggle('visible');
    };

    // Afficher le contenu au clic sur l'en-tete
    wrapper.querySelector('.info-hotspot-header').addEventListener('click', toggle);

    // Cacher le contenu au clic sur le bouton fermer
    modal.querySelector('.info-hotspot-close-wrapper').addEventListener('click', toggle);

    // Empecher les evenements de toucher et de defilement d'atteindre l'element parent
    stopTouchAndScrollEventPropagation(wrapper);

    return wrapper;
  }

  // Initialise l'ecran d'accueil, le selecteur de langue et affiche la premiere scene.
  var compactEmbeddedVisit = initEmbeddedVisitLink();
  if (!compactEmbeddedVisit) {
    splashInitModal();
    langInitSwitcher();
    initNetworkAwareness();
    registerOfflineCache();
    switchScene(scenes[0]);
  }

})();
