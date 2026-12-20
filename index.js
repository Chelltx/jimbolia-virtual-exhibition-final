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

  var SUPPORTED_LANGUAGES = {
    ar: 'العربية', bg: 'Български', bn: 'বাংলা', cs: 'Čeština',
    da: 'Dansk', de: 'Deutsch', el: 'Ελληνικά', en: 'English',
    es: 'Español', et: 'Eesti', fi: 'Suomi', fr: 'Français',
    ga: 'Gaeilge', hi: 'हिन्दी', hr: 'Hrvatski', hu: 'Magyar',
    id: 'Bahasa Indonesia', it: 'Italiano', lt: 'Lietuvių',
    lv: 'Latviešu', mt: 'Malti', nl: 'Nederlands', pl: 'Polski',
    pt: 'Português', ro: 'Română', sk: 'Slovenčina',
    sl: 'Slovenščina', sv: 'Svenska', ur: 'اردو', zh: '中文（简体）',
    ru: 'Русский',
    ja: '日本語',
    ko: '한국어',
    tr: 'Türkçe',
    uk: 'Українська',
    vi: 'Tiếng Việt',
    he: 'עברית',
    fa: 'فارسی',
    ms: 'Bahasa Melayu',
    nb: 'Norsk bokmål',
    th: 'ไทย',
    sw: 'Kiswahili',
    ta: 'தமிழ்',
    te: 'తెలుగు'
  };
  var RTL_LANGUAGES = { ar: true, ur: true, he: true, fa: true };

  // Prefer the visitor's language; English remains the safe default.
  function getPreferredLanguage() {
    var browserLanguages = navigator.languages && navigator.languages.length ?
      navigator.languages : [navigator.language || 'en'];
    for (var languageIndex = 0; languageIndex < browserLanguages.length; languageIndex++) {
      var language = String(browserLanguages[languageIndex] || '').toLowerCase();
      var languageCode = language.split('-')[0];
      if (SUPPORTED_LANGUAGES[languageCode]) return languageCode;
    }
    return 'en';
  }

  var currentLang = getPreferredLanguage();
  var activeScene = null;
  var txtHotspotsRegistry = [];
  var contentHotspotRegistry = [];
  var linkHotspotsRegistry = [];
  var activeModalHotspot = null;
  var sceneTransitionTimer = null;
  var panoramaPreloadTimer = null;

  // Registre des points Objets detoures (Xavier - Prefixe item-)
  var itemHotspotsRegistry = [];
  var activeItemHotspot = null;
  var activeObjectIndex = 0;
  var activeItemIndex = 0;
  var itemIsZoomed = false;
  var itemPanX = 0;
  var itemPanY = 0;
  var LOW_POLY_MODELS = {
    'assets/models/bone-1.glb': 'assets/models-low/bone-1-low.glb',
    'assets/models/bone-3.glb': 'assets/models-low/bone-3-low.glb',
    'assets/models/bone-5.glb': 'assets/models-low/bone-5-low.glb',
    'assets/models/bone-6.glb': 'assets/models-low/bone-6-low.glb',
    'assets/models/bone-ivory.glb': 'assets/models-low/bone-ivory-low.glb'
  };

  function hasConstrainedConnection() {
    var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return Boolean(connection && (connection.saveData || connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g' || connection.effectiveType === '3g'));
  }

  function hasVeryConstrainedConnection() {
    var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return Boolean(connection && (connection.saveData || connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g'));
  }

  function hasFastLocalConnection() {
    var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return Boolean(connection && (connection.type === 'wifi' || connection.type === 'ethernet'));
  }

  // Fetch every high-definition tile of one scene with a deliberately small
  // concurrency. The tiles are retained by the browser and the service worker.
  function preloadPanorama(scene, onComplete) {
    if (!scene || hasConstrainedConnection() || scene.panoramaPreloaded) {
      if (onComplete) onComplete();
      return;
    }
    if (scene.panoramaPreloading) {
      if (onComplete) scene.panoramaPreloadCallbacks.push(onComplete);
      return;
    }

    var levels = scene.data.levels;
    var levelIndex = levels.length - 1;
    var level = levels[levelIndex];
    if (!level || !level.size || !level.tileSize) {
      if (onComplete) onComplete();
      return;
    }

    scene.panoramaPreloading = true;
    scene.panoramaPreloadCallbacks = onComplete ? [onComplete] : [];
    var tilesPerFace = Math.ceil(level.size / level.tileSize);
    var faces = ['b', 'd', 'f', 'l', 'r', 'u'];
    var queue = [];
    var concurrency = 2;
    var completed = 0;

    for (var faceIndex = 0; faceIndex < faces.length; faceIndex++) {
      for (var y = 0; y < tilesPerFace; y++) {
        for (var x = 0; x < tilesPerFace; x++) {
          queue.push('tiles/' + scene.data.id + '/' + levelIndex + '/' + faces[faceIndex] + '/' + y + '/' + x + '.jpg');
        }
      }
    }

    function loadNext() {
      var url = queue.shift();
      if (!url) {
        completed++;
        if (completed === concurrency) {
          scene.panoramaPreloaded = true;
          scene.panoramaPreloading = false;
          var callbacks = scene.panoramaPreloadCallbacks;
          scene.panoramaPreloadCallbacks = [];
          for (var callbackIndex = 0; callbackIndex < callbacks.length; callbackIndex++) {
            callbacks[callbackIndex]();
          }
        }
        return;
      }
      fetch(url, { cache: 'force-cache' })
        .catch(function() {})
        .then(loadNext);
    }

    for (var worker = 0; worker < concurrency; worker++) {
      loadNext();
    }
  }

  function schedulePanoramaPreload(scene) {
    clearTimeout(panoramaPreloadTimer);
    if (hasConstrainedConnection() || scene.panoramaPreloaded || scene.panoramaPreloading) {
      return;
    }
    panoramaPreloadTimer = setTimeout(function() {
      preloadPanorama(scene);
    }, hasFastLocalConnection() ? 2200 : 3600);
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
      cta: 'Apasă pentru a deschide documentul (PDF)',
      ctaVideo: 'Apasă pentru a reda videoclipul',
      openNewTab: 'Deschide într-o filă nouă ↗',
      close: 'Închide',
      itemZoomHover: 'Apasă pentru zoom',
      itemViewsSuffix: 'vederi',
      itemObjectsSuffix: 'obiecte',
      itemHintZoomIn: 'Apasă pe obiect pentru zoom ×2',
      itemHintZoomOut: 'Trage pentru a explora • Apasă pentru a ieși',
      itemDefaultObject: 'Obiectul',
      itemDefaultView: 'Foto',
      picZoomIn: 'Mărește',
      picZoomOut: 'Micșorează',
      gyroEnable: 'Activează navigarea prin mișcarea dispozitivului',
      gyroDisable: 'Dezactivează navigarea prin mișcarea dispozitivului',
      gyroUnavailable: 'Giroscopul nu este disponibil pe acest dispozitiv.',
      openStandalone: 'Deschide vizita într-o filă nouă ↗'
    },
    en: {
      splashBadge: 'JIMBOLIA • 360° VIRTUAL TOUR',
      splashTitle: 'With All the Tiles on the Roof',
      splashDesc: 'Welcome to the interactive virtual representation of the temporary exhibition "With All the Tiles on the Roof" (Cu toate țiglele pe casă) in Jimbolia. Explore the rooms in 360°, inspect the artifacts in detail, and browse the exhibition\'s documents.',
      seoTitle: 'Cu toate țiglele pe casă | 360° Virtual Tour',
      seoDescription: 'Discover the temporary exhibition “Cu toate țiglele pe casă” in Jimbolia: a 360° virtual tour, interactive objects, and ceramic-industry archives.',
      cta: 'Click to open document (PDF)',
      ctaVideo: 'Click to play video',
      openNewTab: 'Open in new tab ↗',
      close: 'Close',
      itemZoomHover: 'Click to zoom',
      itemViewsSuffix: 'views',
      itemObjectsSuffix: 'objects',
      itemHintZoomIn: 'Click object to zoom ×2',
      itemHintZoomOut: 'Drag to pan • Click to reset',
      itemDefaultObject: 'Object',
      itemDefaultView: 'Photo',
      picZoomIn: 'Zoom in',
      picZoomOut: 'Zoom out',
      gyroEnable: 'Enable motion navigation',
      gyroDisable: 'Disable motion navigation',
      gyroUnavailable: 'The gyroscope is unavailable on this device.',
      openStandalone: 'Open the full visit in a new tab ↗'
    },
    fr: {
      splashBadge: 'JIMBOLIA • VISITE VIRTUELLE À 360°',
      splashTitle: 'Cu toate țiglele pe casă',
      splashDesc: 'Bienvenue dans la représentation virtuelle interactive de l’exposition temporaire « Cu toate țiglele pe casă » à Jimbolia. Explorez les salles à 360°, examinez les pièces en détail et consultez les documents de la collection.',
      seoTitle: 'Cu toate țiglele pe casă | Visite virtuelle 360°',
      seoDescription: 'Découvrez l’exposition temporaire « Cu toate țiglele pe casă » à Jimbolia : une visite virtuelle à 360°, des objets interactifs et les archives de l’industrie de la céramique.',
      cta: 'Cliquez pour ouvrir le document (PDF)',
      ctaVideo: 'Cliquez pour lire la vidéo',
      openNewTab: 'Ouvrir dans un nouvel onglet ↗',
      close: 'Fermer',
      itemZoomHover: 'Cliquez pour agrandir',
      itemViewsSuffix: 'vues',
      itemObjectsSuffix: 'objets',
      itemHintZoomIn: 'Cliquez sur l’objet pour agrandir ×2',
      itemHintRotate: 'Faites glisser pour faire pivoter • Cliquez pour agrandir',
      itemHintZoomOut: 'Faites glisser pour explorer • Cliquez pour réinitialiser',
      itemDefaultObject: 'Objet',
      itemDefaultView: 'Vue',
      picZoomIn: 'Agrandir',
      picZoomOut: 'Rétrécir',
      gyroEnable: 'Activer la navigation par mouvement',
      gyroDisable: 'Désactiver la navigation par mouvement',
      gyroUnavailable: 'Le gyroscope n’est pas disponible sur cet appareil.',
      openStandalone: 'Ouvrir la visite en plein écran ↗'
    },
    ar: {
      splashBadge: 'جيمبوليا • جولة افتراضية بزاوية 360 درجة',
      splashTitle: 'مع وجود جميع البلاط على السقف',
      splashDesc: 'مرحبًا بكم في العرض الافتراضي التفاعلي للمعرض المؤقت «مع كل البلاط على السقف» (Cu toate țiglele pe casă) في جيمبوليا. استكشفوا الغرف بزاوية 360 درجة، وتفحصوا القطع الأثرية بالتفصيل، وتصفحوا وثائق المعرض.',
      seoTitle: 'المنزل مغطى بالكامل بالقرميد | جولة افتراضية بزاوية 360 درجة',
      seoDescription: 'اكتشف المعرض المؤقت «Cu toate țiglele pe casă» في جيمبوليا: جولة افتراضية بزاوية 360 درجة، وعناصر تفاعلية، وأرشيفات صناعة الخزف.',
      cta: 'انقر لفتح المستند (PDF)',
      ctaVideo: 'انقر لتشغيل الفيديو',
      openNewTab: 'فتح في علامة تبويب جديدة ↗',
      close: 'إغلاق',
      itemZoomHover: 'انقر للتكبير',
      itemViewsSuffix: 'المشاهدات',
      itemObjectsSuffix: 'الأشياء',
      itemHintZoomIn: 'انقر على الكائن لتكبير الصورة بمقدار ×2',
      itemHintZoomOut: 'اسحب للتحريك • انقر لإعادة الضبط',
      itemDefaultObject: 'الموضوع',
      itemDefaultView: 'صورة',
      picZoomIn: 'تكبير',
      picZoomOut: 'تصغير العرض',
      gyroEnable: 'تمكين التنقل بالحركة',
      gyroDisable: 'تعطيل التنقل بالحركة',
      gyroUnavailable: 'الجيروسكوب غير متوفر في هذا الجهاز.',
      openStandalone: 'افتح الزيارة الكاملة في علامة تبويب جديدة ↗'
    },
    bg: {
      splashBadge: 'ДЖИМБОЛИЯ • 360° ВИРТУАЛНА ОБИКОЛКА',
      splashTitle: 'С всички керемиди на покрива',
      splashDesc: 'Добре дошли в интерактивното виртуално представяне на временната изложба „С всички керемиди на покрива“ (Cu toate țiglele pe casă) в Джимболия. Разгледайте залите в 360°, разгледайте експонатите в детайли и прегледайте документите към изложбата.',
      seoTitle: 'С всички керемиди на къщата | 360° виртуална разходка',
      seoDescription: 'Открийте временната изложба „Cu toate țiglele pe casă“ в Джимболия: виртуална разходка на 360°, интерактивни експонати и архиви на керамичната промишленост.',
      cta: 'Кликнете, за да отворите документа (PDF)',
      ctaVideo: 'Кликнете, за да пуснете видеото',
      openNewTab: 'Отвори в нов раздел ↗',
      close: 'Затвори',
      itemZoomHover: 'Кликнете, за да увеличите',
      itemViewsSuffix: 'прегледи',
      itemObjectsSuffix: 'обекти',
      itemHintZoomIn: 'Кликнете върху обекта, за да увеличите изображението 2 пъти',
      itemHintZoomOut: 'Плъзнете, за да преместите изображението • Кликнете, за да възстановите първоначалното състояние',
      itemDefaultObject: 'Обект',
      itemDefaultView: 'Снимка',
      picZoomIn: 'Увеличи',
      picZoomOut: 'Намали мащаба',
      gyroEnable: 'Активиране на навигацията чрез движение',
      gyroDisable: 'Деактивиране на навигацията чрез движение',
      gyroUnavailable: 'На това устройство гироскопът не е наличен.',
      openStandalone: 'Отвори цялата страница в нов раздел ↗'
    },
    bn: {
      splashBadge: 'জিম্বোলিয়া • ৩৬০° ভার্চুয়াল ট্যুর',
      splashTitle: 'ছাদে সব টাইলস নিয়ে',
      splashDesc: 'জিম্বোলিয়ার অস্থায়ী প্রদর্শনী "With All the Tiles on the Roof" (Cu toate țiglele pe casă)-এর ইন্টারেক্টিভ ভার্চুয়াল উপস্থাপনায় আপনাকে স্বাগতম।  কক্ষগুলো ৩৬০°-এ অন্বেষণ করুন, নিদর্শনগুলো বিস্তারিতভাবে পরিদর্শন করুন এবং প্রদর্শনীর নথিপত্র ব্রাউজ করুন।',
      seoTitle: 'ঘরের সব টাইলস | ৩৬০° ভার্চুয়াল ট্যুর',
      seoDescription: 'জিম্বোলিয়ায় "Cu toate țiglele pe casă" অস্থায়ী প্রদর্শনী আবিষ্কার করুন: ৩৬০° ভার্চুয়াল ট্যুর, ইন্টারেক্টিভ বস্তু এবং সিরামিক শিল্পের আর্কাইভ।',
      cta: 'ডকুমেন্ট (পিডিএফ) খুলতে ক্লিক করুন',
      ctaVideo: 'ভিডিও চালাতে ক্লিক করুন',
      openNewTab: 'নতুন ট্যাবে খুলুন ↗',
      close: 'বন্ধ করুন',
      itemZoomHover: 'বড় করতে ক্লিক করুন',
      itemViewsSuffix: 'দৃশ্য',
      itemObjectsSuffix: 'বস্তুসমূহ',
      itemHintZoomIn: 'অবজেক্টে ক্লিক করে ২× জুম করুন',
      itemHintZoomOut: 'প্যান করতে টেনে নিন • রিসেট করতে ক্লিক করুন',
      itemDefaultObject: 'বস্তু',
      itemDefaultView: 'ছবি',
      picZoomIn: 'জুম ইন',
      picZoomOut: 'দূরত্ব বাড়ান',
      gyroEnable: 'গতি নেভিগেশন সক্ষম করুন',
      gyroDisable: 'মোশন নেভিগেশন নিষ্ক্রিয় করুন',
      gyroUnavailable: 'এই ডিভাইসে জাইরোস্কোপ উপলব্ধ নেই।',
      openStandalone: 'নতুন ট্যাবে সম্পূর্ণ ভিজিট খুলুন ↗'
    },
    cs: {
      splashBadge: 'JIMBOLIA • 360° VIRTUÁLNÍ PROHLÍDKA',
      splashTitle: 'Když jsou na střeše všechny tašky',
      splashDesc: 'Vítejte v interaktivní virtuální prezentaci dočasné výstavy „S veškerými taškami na střeše“ (Cu toate țiglele pe casă) v Jimbolii. Prohlédněte si místnosti v 360°, podrobně si prohlédněte exponáty a prolistujte si dokumenty k výstavě.',
      seoTitle: 'Dům s kompletní střešní krytinou | Virtuální prohlídka 360°',
      seoDescription: 'Objevte dočasnou výstavu „Cu toate țiglele pe casă“ v Jimbolii: virtuální prohlídku v 360°, interaktivní exponáty a archivy keramického průmyslu.',
      cta: 'Kliknutím otevřete dokument (PDF)',
      ctaVideo: 'Kliknutím spustíte video',
      openNewTab: 'Otevřít v nové záložce ↗',
      close: 'Zavřít',
      itemZoomHover: 'Kliknutím zvětšíte',
      itemViewsSuffix: 'zobrazení',
      itemObjectsSuffix: 'objekty',
      itemHintZoomIn: 'Kliknutím na objekt zvětšíte obrázek 2×',
      itemHintZoomOut: 'Přetažením posunete zobrazení • Kliknutím obnovíte výchozí stav',
      itemDefaultObject: 'Předmět',
      itemDefaultView: 'Fotografie',
      picZoomIn: 'Zvětšit',
      picZoomOut: 'Zmenšit zobrazení',
      gyroEnable: 'Zapnout navigaci pohybem',
      gyroDisable: 'Zakázat navigaci pohybem',
      gyroUnavailable: 'Na tomto zařízení není k dispozici gyroskop.',
      openStandalone: 'Otevřít celou stránku v nové záložce ↗'
    },
    da: {
      splashBadge: 'JIMBOLIA • 360° VIRTUEL TUR',
      splashTitle: 'Med alle tagstenene på taget',
      splashDesc: 'Velkommen til den interaktive virtuelle fremstilling af den midlertidige udstilling »With All the Tiles on the Roof« (Cu toate țiglele pe casă) i Jimbolia. Udforsk lokalerne i 360°, se nærmere på genstandene, og gennemse udstillingens dokumenter.',
      seoTitle: 'Med alle tagstenene på plads | 360° virtuel rundtur',
      seoDescription: 'Oplev den midlertidige udstilling »Cu toate țiglele pe casă« i Jimbolia: en 360° virtuel rundvisning, interaktive genstande og arkiver fra keramikindustrien.',
      cta: 'Klik her for at åbne dokumentet (PDF)',
      ctaVideo: 'Klik her for at afspille videoen',
      openNewTab: 'Åbn i nyt faneblad ↗',
      close: 'Luk',
      itemZoomHover: 'Klik for at zoome',
      itemViewsSuffix: 'visninger',
      itemObjectsSuffix: 'objekter',
      itemHintZoomIn: 'Klik på objektet for at zoome ind ×2',
      itemHintZoomOut: 'Træk for at panorere • Klik for at nulstille',
      itemDefaultObject: 'Formål',
      itemDefaultView: 'Foto',
      picZoomIn: 'Zoom ind',
      picZoomOut: 'Zoom ud',
      gyroEnable: 'Aktivér bevægelsesnavigation',
      gyroDisable: 'Deaktiver bevægelsesnavigation',
      gyroUnavailable: 'Gyroskopet er ikke tilgængeligt på denne enhed.',
      openStandalone: 'Åbn hele besøget i en ny fane ↗'
    },
    de: {
      splashBadge: 'JIMBOLIA • 360°-VIRTUELLER RUNDGANG',
      splashTitle: 'Wenn alle Dachziegel auf dem Dach liegen',
      splashDesc: 'Willkommen zur interaktiven virtuellen Darstellung der Sonderausstellung „Mit allen Dachziegeln auf dem Haus“ (Cu toate țiglele pe casă) in Jimbolia. Erkunden Sie die Räume in 360°, betrachten Sie die Exponate im Detail und stöbern Sie in den Dokumenten der Ausstellung.',
      seoTitle: 'Das Haus ist komplett gedeckt | 360°-Rundgang',
      seoDescription: 'Entdecken Sie die Sonderausstellung „Cu toate țiglele pe casă“ in Jimbolia: einen virtuellen 360°-Rundgang, interaktive Exponate und Archive der Keramikindustrie.',
      cta: 'Zum Öffnen des Dokuments (PDF) hier klicken',
      ctaVideo: 'Zum Abspielen des Videos hier klicken',
      openNewTab: 'In einem neuen Tab öffnen ↗',
      close: 'Schließen',
      itemZoomHover: 'Zum Vergrößern bitte anklicken',
      itemViewsSuffix: 'Aufrufe',
      itemObjectsSuffix: 'Objekte',
      itemHintZoomIn: 'Klicken Sie auf das Objekt, um es auf das Doppelte zu vergrößern ×2',
      itemHintZoomOut: 'Zum Schwenken ziehen • Zum Zurücksetzen anklicken',
      itemDefaultObject: 'Objekt',
      itemDefaultView: 'Foto',
      picZoomIn: 'Vergrößern',
      picZoomOut: 'Verkleinern',
      gyroEnable: 'Bewegungsnavigation aktivieren',
      gyroDisable: 'Bewegungssteuerung deaktivieren',
      gyroUnavailable: 'Das Gyroskop ist auf diesem Gerät nicht verfügbar.',
      openStandalone: 'Den vollständigen Besuch in einem neuen Tab öffnen ↗'
    },
    el: {
      splashBadge: 'JIMBOLIA • ΕΙΚΟΝΙΚΗ ΠΕΡΙΗΓΗΣΗ 360°',
      splashTitle: 'Με όλα τα κεραμίδια στη στέγη',
      splashDesc: 'Καλώς ήρθατε στη διαδραστική εικονική αναπαράσταση της προσωρινής έκθεσης «Με όλα τα κεραμίδια στη στέγη» (Cu toate țiglele pe casă) στη Τζιμπολία. Εξερευνήστε τους χώρους σε 360°, παρατηρήστε τα εκθέματα λεπτομερώς και περιηγηθείτε στα έγγραφα της έκθεσης.',
      seoTitle: 'Με όλα τα κεραμίδια στη στέγη | Εικονική περιήγηση 360°',
      seoDescription: 'Ανακαλύψτε την προσωρινή έκθεση «Cu toate țiglele pe casă» στη Τζιμπολία: μια εικονική περιήγηση 360°, διαδραστικά αντικείμενα και αρχεία της κεραμικής βιομηχανίας.',
      cta: 'Κάντε κλικ για να ανοίξετε το έγγραφο (PDF)',
      ctaVideo: 'Κάντε κλικ για αναπαραγωγή του βίντεο',
      openNewTab: 'Άνοιγμα σε νέα καρτέλα ↗',
      close: 'Κλείσιμο',
      itemZoomHover: 'Κάντε κλικ για μεγέθυνση',
      itemViewsSuffix: 'αποψίες',
      itemObjectsSuffix: 'αντικείμενα',
      itemHintZoomIn: 'Κάντε κλικ στο αντικείμενο για μεγέθυνση ×2',
      itemHintZoomOut: 'Σύρετε για μετακίνηση • Κάντε κλικ για επαναφορά',
      itemDefaultObject: 'Αντικείμενο',
      itemDefaultView: 'Φωτογραφία',
      picZoomIn: 'Μεγέθυνση',
      picZoomOut: 'Μικρή κλίμακα',
      gyroEnable: 'Ενεργοποίηση πλοήγησης με κίνηση',
      gyroDisable: 'Απενεργοποίηση πλοήγησης με κίνηση',
      gyroUnavailable: 'Το γυροσκόπιο δεν είναι διαθέσιμο σε αυτή τη συσκευή.',
      openStandalone: 'Άνοιξε την πλήρη σελίδα της επίσκεψης σε νέα καρτέλα ↗'
    },
    es: {
      splashBadge: 'JIMBOLIA • VISITA VIRTUAL DE 360°',
      splashTitle: 'Con todas las tejas en el tejado',
      splashDesc: 'Bienvenidos a la representación virtual interactiva de la exposición temporal «Con todas las tejas en el tejado» (Cu toate țiglele pe casă) en Jimbolia. Explora las salas en 360°, examina los objetos con detalle y consulta los documentos de la exposición.',
      seoTitle: 'Con todas las tejas en la casa | Visita virtual en 360°',
      seoDescription: 'Descubre la exposición temporal «Cu toate țiglele pe casă» en Jimbolia: un recorrido virtual en 360°, objetos interactivos y archivos de la industria cerámica.',
      cta: 'Haz clic para abrir el documento (PDF)',
      ctaVideo: 'Haz clic para reproducir el vídeo',
      openNewTab: 'Abrir en una pestaña nueva ↗',
      close: 'Cerrar',
      itemZoomHover: 'Haz clic para ampliar',
      itemViewsSuffix: 'visitas',
      itemObjectsSuffix: 'objetos',
      itemHintZoomIn: 'Haz clic en el objeto para ampliarlo ×2',
      itemHintZoomOut: 'Arrastra para desplazarte • Haz clic para restablecer',
      itemDefaultObject: 'Objeto',
      itemDefaultView: 'Foto',
      picZoomIn: 'Aumentar el zoom',
      picZoomOut: 'Alejar la imagen',
      gyroEnable: 'Activar la navegación por movimientos',
      gyroDisable: 'Desactivar la navegación por movimiento',
      gyroUnavailable: 'El giroscopio no está disponible en este dispositivo.',
      openStandalone: 'Abrir la visita completa en una nueva pestaña ↗'
    },
    et: {
      splashBadge: 'JIMBOLIA • 360° VIRTUAALNE EKSKURSIOON',
      splashTitle: 'Kui kõik katusekivid on paigas',
      splashDesc: 'Tere tulemast Jimbolias toimuva ajutise näituse „Kõik katusekivid paigas“ (Cu toate țiglele pe casă) interaktiivsesse virtuaalsesse esitlusse. Uurige ruume 360° vaates, vaadake eksponaate üksikasjalikult ja sirvige näituse dokumente.',
      seoTitle: 'Kogu maja on katusekividega kaetud | 360° virtuaaltuur',
      seoDescription: 'Avastage Jimbolias toimuv ajutine näitus „Cu toate țiglele pe casă”: 360° virtuaaltuur, interaktiivsed eksponaadid ja keraamikatööstuse arhiivid.',
      cta: 'Klõpsake, et avada dokument (PDF)',
      ctaVideo: 'Klõpsa, et videot vaadata',
      openNewTab: 'Ava uues vahekaardis ↗',
      close: 'Sulge',
      itemZoomHover: 'Klõpsa suurendamiseks',
      itemViewsSuffix: 'vaated',
      itemObjectsSuffix: 'objektid',
      itemHintZoomIn: 'Klõpsa objektil, et suurendada pilti 2 korda',
      itemHintZoomOut: 'Lohistades saab pilti nihutada • Klõpsates saab taastada algse seisundi',
      itemDefaultObject: 'Objekt',
      itemDefaultView: 'Foto',
      picZoomIn: 'Suurenda',
      picZoomOut: 'Väiksemaks teha',
      gyroEnable: 'Luba liikumisnavigatsioon',
      gyroDisable: 'Liikumisnavigatsiooni keelamine',
      gyroUnavailable: 'Sellel seadmel puudub güroskoop.',
      openStandalone: 'Ava kogu külastus uues vahekaardis ↗'
    },
    fi: {
      splashBadge: 'JIMBOLIA • 360° VIRTUAALIKIERROS',
      splashTitle: 'Kun kaikki kattotiilet ovat paikoillaan',
      splashDesc: 'Tervetuloa Jimbolian väliaikaisen näyttelyn ”With All the Tiles on the Roof” (Cu toate țiglele pe casă) interaktiiviseen virtuaaliesittelyyn. Tutustu huoneisiin 360°-näkymässä, tarkastele esineitä yksityiskohtaisesti ja selaa näyttelyn asiakirjoja.',
      seoTitle: 'Katto täynnä tiiliä | 360° virtuaalikierros',
      seoDescription: 'Tutustu Jimbolian väliaikaiseen näyttelyyn ”Cu toate țiglele pe casă”: 360°:n virtuaalikierros, interaktiivisia esineitä ja keramiikkateollisuuden arkistoja.',
      cta: 'Napsauta avataksesi asiakirjan (PDF)',
      ctaVideo: 'Napsauta toistaaksesi videon',
      openNewTab: 'Avaa uudessa välilehdessä ↗',
      close: 'Sulje',
      itemZoomHover: 'Napsauta zoomataksesi',
      itemViewsSuffix: 'näkemykset',
      itemObjectsSuffix: 'esineet',
      itemHintZoomIn: 'Napsauta kohdetta zoomataksesi ×2',
      itemHintZoomOut: 'Vedä kuvan siirtämiseksi • Napsauta nollataksesi',
      itemDefaultObject: 'Kohde',
      itemDefaultView: 'Kuva',
      picZoomIn: 'Lähentää',
      picZoomOut: 'Pienennä näkymää',
      gyroEnable: 'Ota liikkeenavigointi käyttöön',
      gyroDisable: 'Poista liikkeenavigointi käytöstä',
      gyroUnavailable: 'Gyroskooppia ei ole käytettävissä tässä laitteessa.',
      openStandalone: 'Avaa koko vierailu uudessa välilehdessä ↗'
    },
    ga: {
      splashBadge: 'JIMBOLIA • Turas Fíorúil 360°',
      splashTitle: 'Leis na Tíleanna Uile ar an nDíon',
      splashDesc: 'Fáilte go dtí an léiriú fíorúil idirghníomhach den taispeántas sealadach "With All the Tiles on the Roof" (Cu toate țiglele pe casă) in Jimbolia. Déan taiscéaladh ar na seomraí i 360°, scrúdaigh na déantáin go mion, agus brabhsáil doiciméid an taispeántais.',
      seoTitle: 'Na tíleanna go léir ar an teach | Turas Fíorúil 360°',
      seoDescription: 'Faigh amach an taispeántas sealadach "Cu toate țiglele pe casă" i Jimbolia: turas fíorúil 360°, réada idirghníomhacha, agus cartlanna thionscal na ceirmeach.',
      cta: 'Cliceáil chun an doiciméad (PDF) a oscailt',
      ctaVideo: 'Cliceáil chun an físeán a sheinm',
      openNewTab: 'Oscail i dtáb nua ↗',
      close: 'Dún',
      itemZoomHover: 'Cliceáil chun zúmáil',
      itemViewsSuffix: 'radhairc',
      itemObjectsSuffix: 'rudaí',
      itemHintZoomIn: 'Cliceáil ar an réad chun zúmáil ×2',
      itemHintZoomOut: 'Sláccaigh chun an phanna a rothlú • Cliceáil chun athshocrú',
      itemDefaultObject: 'Rud',
      itemDefaultView: 'Grianghraf',
      picZoomIn: 'Zúmaigh isteach',
      picZoomOut: 'Zúmáil amach',
      gyroEnable: 'Cumasaigh nascleanúint gluaisne',
      gyroDisable: 'Cuir an nascleanúint ghluaiseachta ó mhaith',
      gyroUnavailable: 'Níl an giorascóp ar fáil ar an ngléas seo.',
      openStandalone: 'Oscail an cuairt iomlán i gcluaisín nua ↗'
    },
    hi: {
      splashBadge: 'जिम्बोलिया • 360° वर्चुअल टूर',
      splashTitle: 'छत पर सभी टाइलों के साथ',
      splashDesc: 'जिम्बोलिया में अस्थायी प्रदर्शनी "With All the Tiles on the Roof" (Cu toate țiglele pe casă) के इंटरैक्टिव वर्चुअल प्रस्तुतीकरण में आपका स्वागत है। कमरों को 360° में अन्वेषण करें, कलाकृतियों का विस्तार से निरीक्षण करें, और प्रदर्शनी के दस्तावेज़ ब्राउज़ करें।',
      seoTitle: 'घर की सभी टाइल्स | 360° वर्चुअल टूर',
      seoDescription: 'जिम्बोलिया में अस्थायी प्रदर्शनी "Cu toate țiglele pe casă" की खोज करें: एक 360° वर्चुअल टूर, इंटरैक्टिव वस्तुएँ, और सिरेमिक उद्योग के अभिलेखागार।',
      cta: 'दस्तावेज़ (पीडीएफ) खोलने के लिए क्लिक करें',
      ctaVideo: 'वीडियो चलाने के लिए क्लिक करें',
      openNewTab: 'नई टैब में खोलें ↗',
      close: 'बंद करें',
      itemZoomHover: 'ज़ूम करने के लिए क्लिक करें',
      itemViewsSuffix: 'दृश्य',
      itemObjectsSuffix: 'वस्तुएँ',
      itemHintZoomIn: 'वस्तु पर क्लिक करके दो गुना ज़ूम करें',
      itemHintZoomOut: 'घुमाने के लिए खींचें • रीसेट करने के लिए क्लिक करें',
      itemDefaultObject: 'वस्तु',
      itemDefaultView: 'फोटो',
      picZoomIn: 'ज़ूम इन',
      picZoomOut: 'आउट करें',
      gyroEnable: 'मोशन नेविगेशन सक्षम करें',
      gyroDisable: 'मोशन नेविगेशन अक्षम करें',
      gyroUnavailable: 'इस डिवाइस पर जाइरोस्कोप उपलब्ध नहीं है।',
      openStandalone: 'पूर्ण विज़िट को एक नई टैब में खोलें ↗'
    },
    hr: {
      splashBadge: 'JIMBOLIA • 360° VIRTUALNI OBILAZAK',
      splashTitle: 'Sa svim krovnim pločama na krovu',
      splashDesc: 'Dobrodošli na interaktivnu virtualnu prezentaciju privremene izložbe "With All the Tiles on the Roof" (Cu toate țiglele pe casă) u Jimboliji. Istražite prostorije u 360°, detaljno pregledajte artefakte i pregledajte dokumente izložbe.',
      seoTitle: 'Sve pločice na kući | 360° virtualna tura',
      seoDescription: 'Otkrijte privremenu izložbu "Cu toate țiglele pe casă" u Jimboliji: virtualnu turu od 360°, interaktivne objekte i arhive keramičke industrije.',
      cta: 'Kliknite za otvaranje dokumenta (PDF)',
      ctaVideo: 'Kliknite za reprodukciju videa',
      openNewTab: 'Otvori u novoj kartici ↗',
      close: 'Zatvori',
      itemZoomHover: 'Kliknite za uvećanje',
      itemViewsSuffix: 'pogledi',
      itemObjectsSuffix: 'predmeti',
      itemHintZoomIn: 'Kliknite objekt za dvostruko povećanje',
      itemHintZoomOut: 'Povuci za pomicanje • Klikni za resetiranje',
      itemDefaultObject: 'Predmet',
      itemDefaultView: 'Fotografija',
      picZoomIn: 'Približi',
      picZoomOut: 'Odmakni',
      gyroEnable: 'Omogući navigaciju pokretom',
      gyroDisable: 'Onemogući navigaciju pokretom',
      gyroUnavailable: 'Žiroskop nije dostupan na ovom uređaju.',
      openStandalone: 'Otvori cijelu posjetu u novoj kartici ↗'
    },
    hu: {
      splashBadge: 'JIMBOLIA • 360°-os virtuális túra',
      splashTitle: 'A tetőn lévő összes cseréppel',
      splashDesc: 'Üdvözöljük a „Minden cserép a tetőn” (Cu toate țiglele pe casă) című ideiglenes kiállítás interaktív virtuális bemutatóján Jimbolia városában. Fedezze fel a termeket 360°-os nézetben, vizsgálja meg részletesen a kiállítási tárgyakat, és böngésszen a kiállítás dokumentumai között.',
      seoTitle: 'A ház teljes tetőfedése | 360°-os virtuális túra',
      seoDescription: 'Fedezze fel a „Cu toate țiglele pe casă” című ideiglenes kiállítást Jimboliában: 360°-os virtuális túra, interaktív tárgyak és a kerámiaipar archívumai.',
      cta: 'Kattintson a dokumentum megnyitásához (PDF)',
      ctaVideo: 'Kattintson a videó lejátszásához',
      openNewTab: 'Új lapon megnyitás ↗',
      close: 'Bezárás',
      itemZoomHover: 'Kattintson a nagyításhoz',
      itemViewsSuffix: 'megtekintések',
      itemObjectsSuffix: 'tárgyak',
      itemHintZoomIn: 'Kattintson az objektumra a kétszeres nagyításhoz',
      itemHintZoomOut: 'Húzással mozgatható • Kattintással visszaállítható',
      itemDefaultObject: 'Tárgy',
      itemDefaultView: 'Fotó',
      picZoomIn: 'Nagyítás',
      picZoomOut: 'Kicsinyítés',
      gyroEnable: 'Mozgásalapú navigáció engedélyezése',
      gyroDisable: 'A mozgásalapú navigáció letiltása',
      gyroUnavailable: 'Ezen a készüléken a giroszkóp nem áll rendelkezésre.',
      openStandalone: 'A teljes látogatás megnyitása új lapon ↗'
    },
    id: {
      splashBadge: 'JIMBOLIA • TUR VIRTUAL 360°',
      splashTitle: 'Dengan Semua Genteng di Atap',
      splashDesc: 'Selamat datang di representasi virtual interaktif dari pameran sementara "With All the Tiles on the Roof" (Cu toate țiglele pe casă) di Jimbolia. Jelajahi ruangan-ruangan dalam tampilan 360°, amati artefak-artefak secara mendetail, dan telusuri dokumen-dokumen pameran ini.',
      seoTitle: 'Rumah yang sudah dilengkapi dengan genteng | Tur Virtual 360°',
      seoDescription: 'Jelajahi pameran sementara “Cu toate țiglele pe casă” di Jimbolia: tur virtual 360°, objek interaktif, dan arsip industri keramik.',
      cta: 'Klik untuk membuka dokumen (PDF)',
      ctaVideo: 'Klik untuk memutar video',
      openNewTab: 'Buka di tab baru ↗',
      close: 'Tutup',
      itemZoomHover: 'Klik untuk memperbesar',
      itemViewsSuffix: 'tayangan',
      itemObjectsSuffix: 'benda-benda',
      itemHintZoomIn: 'Klik objek untuk memperbesar ×2',
      itemHintZoomOut: 'Seret untuk menggeser tampilan • Klik untuk mengatur ulang',
      itemDefaultObject: 'Objek',
      itemDefaultView: 'Foto',
      picZoomIn: 'Perbesar',
      picZoomOut: 'Perbesar tampilan',
      gyroEnable: 'Aktifkan navigasi gerak',
      gyroDisable: 'Nonaktifkan navigasi gerak',
      gyroUnavailable: 'Giroskop tidak tersedia pada perangkat ini.',
      openStandalone: 'Buka halaman kunjungan selengkapnya di tab baru ↗'
    },
    it: {
      splashBadge: 'JIMBOLIA • TOUR VIRTUALE A 360°',
      splashTitle: 'Con tutte le tegole sul tetto',
      splashDesc: 'Benvenuti alla rappresentazione virtuale interattiva della mostra temporanea "With All the Tiles on the Roof" (Cu toate țiglele pe casă) a Jimbolia. Esplorate le sale a 360°, osservate i reperti nei minimi dettagli e sfogliate i documenti della mostra.',
      seoTitle: 'Con tutte le tegole sul tetto | Tour virtuale a 360°',
      seoDescription: 'Scopri la mostra temporanea “Cu toate țiglele pe casă” a Jimbolia: un tour virtuale a 360°, oggetti interattivi e archivi dell’industria ceramica.',
      cta: 'Clicca qui per aprire il documento (PDF)',
      ctaVideo: 'Clicca per riprodurre il video',
      openNewTab: 'Apri in una nuova scheda ↗',
      close: 'Chiudi',
      itemZoomHover: 'Clicca per ingrandire',
      itemViewsSuffix: 'visualizzazioni',
      itemObjectsSuffix: 'oggetti',
      itemHintZoomIn: 'Clicca sull\'oggetto per ingrandire di 2 volte',
      itemHintZoomOut: 'Trascina per spostare la visuale • Clicca per ripristinare',
      itemDefaultObject: 'Oggetto',
      itemDefaultView: 'Foto',
      picZoomIn: 'Ingrandisci',
      picZoomOut: 'Riduci l\'ingrandimento',
      gyroEnable: 'Abilita la navigazione tramite movimenti',
      gyroDisable: 'Disattiva la navigazione tramite movimenti',
      gyroUnavailable: 'Il giroscopio non è disponibile su questo dispositivo.',
      openStandalone: 'Apri la pagina completa della visita in una nuova scheda ↗'
    },
    lt: {
      splashBadge: 'JIMBOLIA • 360° VIRTUALUS TURAS',
      splashTitle: 'Kai ant stogo yra visos čerpės',
      splashDesc: 'Sveiki atvykę į interaktyvią virtualią laikinosios parodos „Su visomis čerpėmis ant stogo“ (Cu toate țiglele pe casă) Jimbolijoje ekspoziciją. Apžiūrėkite sales 360° kampu, išsamiai išnagrinėkite eksponatus ir peržiūrėkite parodos dokumentus.',
      seoTitle: 'Namai su visomis čerpių stogo dangomis | 360° virtualus turas',
      seoDescription: 'Atraskite laikinę parodą „Cu toate țiglele pe casă“ Jimbolijoje: 360° virtualus turas, interaktyvūs eksponatai ir keramikos pramonės archyvai.',
      cta: 'Spustelėkite, kad atidarytumėte dokumentą (PDF)',
      ctaVideo: 'Spustelėkite, kad paleistumėte vaizdo įrašą',
      openNewTab: 'Atidaryti naujame skirtuke ↗',
      close: 'Uždaryti',
      itemZoomHover: 'Spustelėkite, kad padidintumėte vaizdą',
      itemViewsSuffix: 'peržiūros',
      itemObjectsSuffix: 'objektai',
      itemHintZoomIn: 'Spustelėkite objektą, kad padidintumėte vaizdą 2 kartus',
      itemHintZoomOut: 'Pavelkite, kad peržiūrėtumėte • Spustelėkite, kad atstatytumėte',
      itemDefaultObject: 'Objektas',
      itemDefaultView: 'Nuotrauka',
      picZoomIn: 'Padidinti',
      picZoomOut: 'Sumažinti vaizdą',
      gyroEnable: 'Įjungti judesio navigaciją',
      gyroDisable: 'Išjungti judesio navigaciją',
      gyroUnavailable: 'Šiame įrenginyje nėra giroskopo.',
      openStandalone: 'Atidaryti visą apsilankymo puslapį naujame skirtuke ↗'
    },
    lv: {
      splashBadge: 'JIMBOLIA • 360° VIRTUĀLA EKSKURSIJA',
      splashTitle: 'Kad visas dakstiņas ir uzliktas uz jumta',
      splashDesc: 'Laipni lūdzam interaktīvajā virtuālajā ekspozīcijā „Ar visām dakstiņām uz jumta” (Cu toate țiglele pe casă) Džimbolijā. Izpētiet telpas 360° skatā, sīki apskatiet eksponātus un pārlūkojiet izstādes dokumentus.',
      seoTitle: 'Māja ar pilnu jumtu | 360° virtuālā ekskursija',
      seoDescription: 'Iepazīstieties ar Jimbolijā rīkoto pagaidu izstādi „Cu toate țiglele pe casă”: 360° virtuāla ekskursija, interaktīvi eksponāti un keramikas rūpniecības arhīvi.',
      cta: 'Noklikšķiniet, lai atvērtu dokumentu (PDF)',
      ctaVideo: 'Noklikšķiniet, lai atskaņotu video',
      openNewTab: 'Atvērt jaunā cilnē ↗',
      close: 'Aizvērt',
      itemZoomHover: 'Noklikšķiniet, lai palielinātu attēlu',
      itemViewsSuffix: 'skatījumi',
      itemObjectsSuffix: 'objekti',
      itemHintZoomIn: 'Noklikšķiniet uz objekta, lai palielinātu attēlu 2 reizes',
      itemHintZoomOut: 'Velciet, lai pārvietotu skatu • Noklikšķiniet, lai atjaunotu sākotnējo stāvokli',
      itemDefaultObject: 'Objekts',
      itemDefaultView: 'Foto',
      picZoomIn: 'Palielināt',
      picZoomOut: 'Samazināt attēlu',
      gyroEnable: 'Ieslēgt navigāciju ar kustībām',
      gyroDisable: 'Atspējot navigāciju ar kustību',
      gyroUnavailable: 'Šajā ierīcē žiroskops nav pieejams.',
      openStandalone: 'Atveriet pilno apmeklējuma lapu jaunā cilnē ↗'
    },
    mt: {
      splashBadge: 'JIMBOLIA • Vjaġġ Virtwali ta\' 360°',
      splashTitle: 'Bil-pjasti kollha fuq il-bejt',
      splashDesc: 'Merħba għar-rappreżentazzjoni virtwali interattiva tal-wirja temporanja "With All the Tiles on the Roof" (Cu toate țiglele pe casă) f\'Jimbolia. Esplora l-kmamar f\'360°, iċċekkja l-artifatti fid-dettall, u skopri d-dokumenti tal-wirja.',
      seoTitle: 'Il-pjasti kollha tad-dar | Vjaġġ Virtwali 360°',
      seoDescription: 'Skopri l-wirja temporanja "Cu toate țiglele pe casă" f\'Jimbolia: tour virtwali ta\' 360°, oġġetti interattivi u arkivi tal-industrija tal-keramika.',
      cta: 'Ikklikkja biex tiftaħ id-dokument (PDF)',
      ctaVideo: 'Ikklikkja biex tilgħab il-vidjo',
      openNewTab: 'Ftaħ f\'tab ġdid ↗',
      close: 'Għalaq',
      itemZoomHover: 'Ikklikkja biex iżżumja',
      itemViewsSuffix: 'veduti',
      itemObjectsSuffix: 'oġġetti',
      itemHintZoomIn: 'Ikklikkja l-oġġett biex iżżumja ×2',
      itemHintZoomOut: 'Iġbed biex tippana • Ikklikkja biex tirrisetta',
      itemDefaultObject: 'Oġġett',
      itemDefaultView: 'Ritratt',
      picZoomIn: 'Żum \'il ġewwa',
      picZoomOut: 'Irriċedi \'l barra',
      gyroEnable: 'Akkattiva n-navigazzjoni bil-moviment',
      gyroDisable: 'Diżattiva n-navigazzjoni tal-moviment',
      gyroUnavailable: 'Il-ġiroskopu mhuwiex disponibbli fuq dan l-apparat.',
      openStandalone: 'Iftaħ il-viżta sħiħa f\'tab ġdid ↗'
    },
    nl: {
      splashBadge: 'JIMBOLIA • 360° VIRTUELE RONDLEIDING',
      splashTitle: 'Met alle dakpannen op het dak',
      splashDesc: 'Welkom bij de interactieve virtuele weergave van de tijdelijke tentoonstelling „With All the Tiles on the Roof” (Cu toate țiglele pe casă) in Jimbolia. Verken de zalen in 360°, bekijk de voorwerpen van dichtbij en blader door de documenten van de tentoonstelling.',
      seoTitle: 'Het huis is helemaal betegeld | 360° virtuele rondleiding',
      seoDescription: 'Ontdek de tijdelijke tentoonstelling „Cu toate țiglele pe casă” in Jimbolia: een virtuele 360°-rondleiding, interactieve objecten en archieven over de keramiekindustrie.',
      cta: 'Klik om het document te openen (PDF)',
      ctaVideo: 'Klik om de video af te spelen',
      openNewTab: 'In een nieuw tabblad openen ↗',
      close: 'Sluiten',
      itemZoomHover: 'Klik om in te zoomen',
      itemViewsSuffix: 'weergaven',
      itemObjectsSuffix: 'voorwerpen',
      itemHintZoomIn: 'Klik op het object om 2x in te zoomen',
      itemHintZoomOut: 'Sleep om te verschuiven • Klik om te resetten',
      itemDefaultObject: 'Voorwerp',
      itemDefaultView: 'Foto',
      picZoomIn: 'Zoom in',
      picZoomOut: 'Uitzoomen',
      gyroEnable: 'Bewegingsnavigatie inschakelen',
      gyroDisable: 'Bewegingsnavigatie uitschakelen',
      gyroUnavailable: 'De gyroscoop is op dit apparaat niet beschikbaar.',
      openStandalone: 'Open het volledige bezoek in een nieuw tabblad ↗'
    },
    pl: {
      splashBadge: 'JIMBOLIA • WIRTUALNA WYCIECZKA 360°',
      splashTitle: 'Gdy wszystkie dachówki są już na dachu',
      splashDesc: 'Witamy w interaktywnej wirtualnej prezentacji wystawy czasowej „With All the Tiles on the Roof” (Cu toate țiglele pe casă) w Jimbolii. Zapraszamy do zwiedzania sal w widoku 360°, szczegółowego oglądania eksponatów oraz przeglądania dokumentów związanych z wystawą.',
      seoTitle: 'Dom w pełni pokryty dachówką | Wirtualna wycieczka 360°',
      seoDescription: 'Zapraszamy do obejrzenia wystawy czasowej „Cu toate țiglele pe casă” w Jimbolii: wirtualna wycieczka 360°, interaktywne eksponaty oraz archiwa przemysłu ceramicznego.',
      cta: 'Kliknij, aby otworzyć dokument (PDF)',
      ctaVideo: 'Kliknij, aby odtworzyć film',
      openNewTab: 'Otwórz w nowej karcie ↗',
      close: 'Zamknij',
      itemZoomHover: 'Kliknij, aby powiększyć',
      itemViewsSuffix: 'wyświetlenia',
      itemObjectsSuffix: 'obiekty',
      itemHintZoomIn: 'Kliknij obiekt, aby powiększyć ×2',
      itemHintZoomOut: 'Przeciągnij, aby przesuwać widok • Kliknij, aby zresetować',
      itemDefaultObject: 'Przedmiot',
      itemDefaultView: 'Zdjęcie',
      picZoomIn: 'Powiększ',
      picZoomOut: 'Zmniejszyć widok',
      gyroEnable: 'Włącz nawigację ruchem',
      gyroDisable: 'Wyłącz nawigację ruchową',
      gyroUnavailable: 'W tym urządzeniu nie ma żyroskopu.',
      openStandalone: 'Otwórz pełną wersję strony w nowej karcie ↗'
    },
    pt: {
      splashBadge: 'JIMBOLIA • TOUR VIRTUAL EM 360°',
      splashTitle: 'Com todas as telhas no telhado',
      splashDesc: 'Bem-vindo à representação virtual interativa da exposição temporária “Com todas as telhas no telhado” (Cu toate țiglele pe casă) em Jimbolia. Explore as salas em 360°, examine os artefatos em detalhes e consulte os documentos da exposição.',
      seoTitle: 'Com todas as telhas no telhado | Tour virtual em 360°',
      seoDescription: 'Descubra a exposição temporária “Cu toate țiglele pe casă” em Jimbolia: um tour virtual em 360°, objetos interativos e arquivos da indústria cerâmica.',
      cta: 'Clique para abrir o documento (PDF)',
      ctaVideo: 'Clique para reproduzir o vídeo',
      openNewTab: 'Abrir em uma nova aba ↗',
      close: 'Fechar',
      itemZoomHover: 'Clique para ampliar',
      itemViewsSuffix: 'visualizações',
      itemObjectsSuffix: 'objetos',
      itemHintZoomIn: 'Clique no objeto para ampliar em 2 vezes',
      itemHintZoomOut: 'Arraste para deslocar a imagem • Clique para reiniciar',
      itemDefaultObject: 'Objeto',
      itemDefaultView: 'Foto',
      picZoomIn: 'Ampliar',
      picZoomOut: 'Amenizar o zoom',
      gyroEnable: 'Ativar navegação por gestos',
      gyroDisable: 'Desativar a navegação por movimento',
      gyroUnavailable: 'O giroscópio não está disponível neste aparelho.',
      openStandalone: 'Abrir a visita completa em uma nova aba ↗'
    },
    sk: {
      splashBadge: 'JIMBOLIA • 360° VIRTUÁLNA PREHLIADKA',
      splashTitle: 'Keď sú na streche všetky tašky',
      splashDesc: 'Vitajte v interaktívnej virtuálnej prehliadke dočasnej výstavy „So všetkými taškami na streche“ (Cu toate țiglele pe casă) v Jimbolii. Prezrite si miestnosti v 360°, podrobne si prezrite exponáty a prehliadnite si dokumenty k výstave.',
      seoTitle: 'S kompletnou strešnou krytinou | Virtuálna prehliadka 360°',
      seoDescription: 'Objavte dočasnú výstavu „Cu toate țiglele pe casă“ v Jimbolii: virtuálnu prehliadku v 360°, interaktívne exponáty a archívy keramického priemyslu.',
      cta: 'Kliknutím otvoríte dokument (PDF)',
      ctaVideo: 'Kliknite na prehrávanie videa',
      openNewTab: 'Otvoriť v novej karte ↗',
      close: 'Zatvoriť',
      itemZoomHover: 'Kliknite pre zväčšenie',
      itemViewsSuffix: 'počet zobrazení',
      itemObjectsSuffix: 'objekty',
      itemHintZoomIn: 'Kliknutím na objekt zväčšíte obraz 2×',
      itemHintZoomOut: 'Pretiahnutím posúvate zobrazenie • Kliknutím vynulujete',
      itemDefaultObject: 'Predmet',
      itemDefaultView: 'Fotografia',
      picZoomIn: 'Zväčšiť',
      picZoomOut: 'Zmenšiť zobrazenie',
      gyroEnable: 'Zapnúť navigáciu pohybom',
      gyroDisable: 'Vypnúť navigáciu pohybom',
      gyroUnavailable: 'Na tomto zariadení nie je k dispozícii gyroskop.',
      openStandalone: 'Otvorte celú stránku v novej karte ↗'
    },
    sl: {
      splashBadge: 'JIMBOLIA • 360° VIRTUALNI OGLED',
      splashTitle: 'Ko so vse strešnike položene na streho',
      splashDesc: 'Dobrodošli v interaktivni virtualni predstavitvi začasne razstave »Z vsemi strešniki na strehi« (Cu toate țiglele pe casă) v Jimboliji. Raziskujte prostore v 360°, si podrobno oglejte eksponate in prebrskajte razstavne dokumente.',
      seoTitle: 'Hiša v celoti pokrita s strešniki | 360° virtualni ogled',
      seoDescription: 'Odkrijte začasno razstavo »Cu toate țiglele pe casă« v Jimboliji: virtualni ogled v 360°, interaktivni eksponati in arhivi keramične industrije.',
      cta: 'Kliknite, da odprete dokument (PDF)',
      ctaVideo: 'Klikni za predvajanje videa',
      openNewTab: 'Odpri v novem zavihku ↗',
      close: 'Zapri',
      itemZoomHover: 'Kliknite za povečavo',
      itemViewsSuffix: 'ogledi',
      itemObjectsSuffix: 'predmeti',
      itemHintZoomIn: 'Kliknite na predmet za povečavo ×2',
      itemHintZoomOut: 'Povleci za premikanje • Klikni za ponastavitev',
      itemDefaultObject: 'Predmet',
      itemDefaultView: 'Fotografija',
      picZoomIn: 'Povečaj',
      picZoomOut: 'Pomanjšaj prikaz',
      gyroEnable: 'Omogoči navigacijo z gibanjem',
      gyroDisable: 'Onemogoči navigacijo z gibanjem',
      gyroUnavailable: 'Na tej napravi ni na voljo žiroskop.',
      openStandalone: 'Odpri celoten ogled v novem zavihku ↗'
    },
    sv: {
      splashBadge: 'JIMBOLIA • 360° VIRTUELL RUNDTUR',
      splashTitle: 'Med alla takpannor på plats',
      splashDesc: 'Välkommen till den interaktiva virtuella presentationen av tillfälliga utställningen ”With All the Tiles on the Roof” (Cu toate țiglele pe casă) i Jimbolia. Utforska rummen i 360°, titta närmare på föremålen och bläddra bland utställningens dokument.',
      seoTitle: 'Med alla takpannor på plats | 360° virtuell rundtur',
      seoDescription: 'Upptäck tillfälliga utställningen ”Cu toate țiglele pe casă” i Jimbolia: en virtuell 360°-rundtur, interaktiva föremål och arkiv från keramikindustrin.',
      cta: 'Klicka för att öppna dokumentet (PDF)',
      ctaVideo: 'Klicka för att spela upp videon',
      openNewTab: 'Öppna i en ny flik ↗',
      close: 'Stäng',
      itemZoomHover: 'Klicka för att zooma',
      itemViewsSuffix: 'visningar',
      itemObjectsSuffix: 'objekt',
      itemHintZoomIn: 'Klicka på objektet för att zooma in ×2',
      itemHintZoomOut: 'Dra för att panorera • Klicka för att återställa',
      itemDefaultObject: 'Syfte',
      itemDefaultView: 'Foto',
      picZoomIn: 'Zooma in',
      picZoomOut: 'Zooma ut',
      gyroEnable: 'Aktivera rörelsenavigering',
      gyroDisable: 'Inaktivera rörelsenavigering',
      gyroUnavailable: 'Gyroskopet är inte tillgängligt på den här enheten.',
      openStandalone: 'Öppna hela besöket i en ny flik ↗'
    },
    ur: {
      splashBadge: 'جمبولیہ • 360° ورچوئل ٹور',
      splashTitle: 'چھت پر تمام ٹائلیں ہونے کے ساتھ',
      splashDesc: 'جمبولیہ میں عارضی نمائش "چھت پر تمام ٹائلیں" (Cu toate țiglele pe casă) کی انٹرایکٹو ورچوئل نمائندگی میں خوش آمدید۔  کمرے 360° میں دریافت کریں، نوادرات کو تفصیل سے دیکھیں، اور نمائش کے دستاویزات براؤز کریں۔',
      seoTitle: 'گھر کی تمام ٹائلیں | 360° ورچوئل ٹور',
      seoDescription: 'جمبولیہ میں عارضی نمائش "Cu toate țiglele pe casă" دریافت کریں: ایک 360° ورچوئل ٹور، انٹرایکٹو اشیاء، اور سیرامک صنعت کے آرکائیوز۔',
      cta: 'دستاویز (پی ڈی ایف) کھولنے کے لیے کلک کریں۔',
      ctaVideo: 'ویڈیو چلانے کے لیے کلک کریں',
      openNewTab: 'نئی ٹیب میں کھولیں ↗',
      close: 'بند کریں',
      itemZoomHover: 'بڑھانے کے لیے کلک کریں',
      itemViewsSuffix: 'نظارے',
      itemObjectsSuffix: 'اشیاء',
      itemHintZoomIn: 'اشیاء پر کلک کریں دوگنا زوم کے لیے',
      itemHintZoomOut: 'پین کرنے کے لیے ڈریگ کریں • ری سیٹ کرنے کے لیے کلک کریں',
      itemDefaultObject: 'شے',
      itemDefaultView: 'تصویر',
      picZoomIn: 'قریب کریں',
      picZoomOut: 'پیچھے زوم کریں',
      gyroEnable: 'موشن نیویگیشن کو فعال کریں',
      gyroDisable: 'موشن نیویگیشن کو غیر فعال کریں',
      gyroUnavailable: 'اس آلے پر جائروسکوپ دستیاب نہیں ہے۔',
      openStandalone: 'پورے دورے کو نئی ٹیب میں کھولیں ↗'
    },
    zh: {
      splashBadge: '吉姆博利亚 • 360° 虚拟游览',
      splashTitle: '屋顶上铺满了瓦片',
      splashDesc: '欢迎来到吉姆博利亚“屋顶上的所有瓦片”（Cu toate țiglele pe casă）特展的互动式虚拟展厅。您可以以360°视角探索各个展厅，详细观察展品，并浏览展览相关资料。',
      seoTitle: '屋顶瓦片完好无缺 | 360° 虚拟游览',
      seoDescription: '探索吉姆博利亚的临时展览“Cu toate țiglele pe casă”：360°虚拟导览、互动展品以及陶瓷工业档案。',
      cta: '点击打开文档（PDF）',
      ctaVideo: '点击播放视频',
      openNewTab: '在新标签页中打开 ↗',
      close: '关闭',
      itemZoomHover: '点击放大',
      itemViewsSuffix: '浏览量',
      itemObjectsSuffix: '对象',
      itemHintZoomIn: '点击对象可放大2倍',
      itemHintZoomOut: '拖动以平移 • 点击重置',
      itemDefaultObject: '对象',
      itemDefaultView: '照片',
      picZoomIn: '放大',
      picZoomOut: '缩小',
      gyroEnable: '启用手势导航',
      gyroDisable: '禁用手势导航',
      gyroUnavailable: '该设备不支持陀螺仪。',
      openStandalone: '在新标签页中打开完整访问内容 ↗'
    },
    ru: {
          "splashBadge": "ДЖИМБОЛИЯ • ВИРТУАЛЬНЫЙ ТУР 360°",
          "splashTitle": "Когда на крыше все черепицы на месте",
          "splashDesc": "Добро пожаловать в интерактивную виртуальную экспозицию временной выставки «С полной крышей» (Cu toate țiglele pe casă) в Джимболии. Осмотрите залы в формате 360°, подробно изучите экспонаты и ознакомьтесь с документами выставки.",
          "seoTitle": "Всё как надо | Виртуальный тур 360°",
          "seoDescription": "Познакомьтесь с временной выставкой «Cu toate țiglele pe casă» в Джимболии: виртуальный тур с обзором на 360°, интерактивные экспонаты и архивы керамической промышленности.",
          "cta": "Нажмите, чтобы открыть документ (PDF)",
          "ctaVideo": "Нажмите, чтобы воспроизвести видео",
          "openNewTab": "Открыть в новой вкладке ↗",
          "close": "Закрыть",
          "itemZoomHover": "Нажмите, чтобы увеличить",
          "itemViewsSuffix": "просмотры",
          "itemObjectsSuffix": "объекты",
          "itemHintZoomIn": "Нажмите на объект, чтобы увеличить изображение в 2 раза",
          "itemHintZoomOut": "Перетащите, чтобы переместить изображение • Нажмите, чтобы сбросить настройки",
          "itemDefaultObject": "Объект",
          "itemDefaultView": "Фото",
          "picZoomIn": "Увеличить",
          "picZoomOut": "Уменьшить масштаб",
          "gyroEnable": "Включить навигацию с помощью жестов",
          "gyroDisable": "Отключить навигацию по движению",
          "gyroUnavailable": "На этом устройстве гироскоп недоступен.",
          "openStandalone": "Открыть полную версию страницы в новой вкладке ↗"
    },
    ja: {
          "splashBadge": "ジムボリア • 360°バーチャルツアー",
          "splashTitle": "屋根の瓦がすべて揃った状態で",
          "splashDesc": "ジムボリアで開催中の特別展「屋根の瓦をすべて載せて（Cu toate țiglele pe casă）」のインタラクティブなバーチャル展示へようこそ。360°で各展示室を探索し、展示品を詳細に観察し、展覧会関連の資料を閲覧してください。",
          "seoTitle": "家全体を隅々まで | 360°バーチャルツアー",
          "seoDescription": "ジムボリアで開催中の特別展「Cu toate țiglele pe casă」をご覧ください。360°バーチャルツアー、インタラクティブな展示物、そして陶磁器産業のアーカイブをお楽しみいただけます。",
          "cta": "クリックしてドキュメント（PDF）を開く",
          "ctaVideo": "クリックして動画を再生",
          "openNewTab": "新しいタブで開く ↗",
          "close": "閉じる",
          "itemZoomHover": "クリックして拡大",
          "itemViewsSuffix": "閲覧数",
          "itemObjectsSuffix": "オブジェクト",
          "itemHintZoomIn": "オブジェクトをクリックすると2倍に拡大されます",
          "itemHintZoomOut": "ドラッグしてパン • クリックしてリセット",
          "itemDefaultObject": "目的",
          "itemDefaultView": "写真",
          "picZoomIn": "拡大する",
          "picZoomOut": "ズームアウト",
          "gyroEnable": "モーションナビゲーションを有効にする",
          "gyroDisable": "モーションナビゲーションを無効にする",
          "gyroUnavailable": "このデバイスではジャイロスコープは利用できません。",
          "openStandalone": "新しいタブで記事全文を開く ↗"
    },
    ko: {
          "splashBadge": "짐볼리아 • 360° 가상 투어",
          "splashTitle": "지붕 위의 모든 기와를 다 얹고",
          "splashDesc": "짐볼리아에서 열리는 특별전 “지붕 위의 모든 기와(Cu toate țiglele pe casă)”의 인터랙티브 가상 전시 공간에 오신 것을 환영합니다. 360°로 전시실을 둘러보고, 전시품을 자세히 살펴보며, 전시 관련 자료를 살펴보세요.",
          "seoTitle": "집 전체를 한눈에 | 360° 가상 투어",
          "seoDescription": "짐볼리아에서 열리는 특별전 “Cu toate țiglele pe casă”를 만나보세요: 360° 가상 투어, 인터랙티브 전시물, 도자기 산업 아카이브 등이 준비되어 있습니다.",
          "cta": "클릭하여 문서(PDF) 열기",
          "ctaVideo": "클릭하여 동영상 재생",
          "openNewTab": "새 탭에서 열기 ↗",
          "close": "닫기",
          "itemZoomHover": "클릭하면 확대됩니다",
          "itemViewsSuffix": "조회수",
          "itemObjectsSuffix": "객체",
          "itemHintZoomIn": "개체를 클릭하면 2배로 확대됩니다.",
          "itemHintZoomOut": "드래그하여 이동 • 클릭하여 초기화",
          "itemDefaultObject": "목적",
          "itemDefaultView": "사진",
          "picZoomIn": "확대하기",
          "picZoomOut": "축소하기",
          "gyroEnable": "모션 탐색 활성화",
          "gyroDisable": "모션 내비게이션 비활성화",
          "gyroUnavailable": "이 기기에서는 자이로스코프를 사용할 수 없습니다.",
          "openStandalone": "새 탭에서 전체 방문 기록 열기 ↗"
    },
    tr: {
          "splashBadge": "JIMBOLIA • 360° SANAL TUR",
          "splashTitle": "Çatıda Tüm Kiremitler Yerindeyken",
          "splashDesc": "Jimbolia’da düzenlenen “With All the Tiles on the Roof” (Cu toate țiglele pe casă) adlı geçici serginin etkileşimli sanal sunumuna hoş geldiniz. Odaları 360° olarak keşfedin, eserleri ayrıntılı olarak inceleyin ve serginin belgelerine göz atın.",
          "seoTitle": "Evdeki tüm kiremitler | 360° Sanal Tur",
          "seoDescription": "Jimbolia’daki “Cu toate țiglele pe casă” adlı geçici sergiyi keşfedin: 360° sanal tur, etkileşimli nesneler ve seramik endüstrisi arşivleri.",
          "cta": "Belgeyi açmak için tıklayın (PDF)",
          "ctaVideo": "Videoyu oynatmak için tıklayın",
          "openNewTab": "Yeni sekmede aç ↗",
          "close": "Kapat",
          "itemZoomHover": "Büyütmek için tıklayın",
          "itemViewsSuffix": "görüntüleme sayısı",
          "itemObjectsSuffix": "nesneler",
          "itemHintZoomIn": "Nesneye tıklayarak 2 kat büyütün",
          "itemHintZoomOut": "Kaydırarak görüntüye yakınlaştırın • Sıfırlamak için tıklayın",
          "itemDefaultObject": "Konu",
          "itemDefaultView": "Fotoğraf",
          "picZoomIn": "Yakınlaştır",
          "picZoomOut": "Uzaklaştır",
          "gyroEnable": "Hareketle gezinmeyi etkinleştir",
          "gyroDisable": "Hareketle gezinme özelliğini devre dışı bırak",
          "gyroUnavailable": "Bu cihazda jiroskop özelliği mevcut değildir.",
          "openStandalone": "Ziyaretin tamamını yeni bir sekmede aç ↗"
    },
    uk: {
          "splashBadge": "ДЖИМБОЛІЯ • ВІРТУАЛЬНА ЕКСКУРСІЯ НА 360°",
          "splashTitle": "Коли на даху всі черепиці на місці",
          "splashDesc": "Ласкаво просимо до інтерактивної віртуальної екскурсії по тимчасовій виставці «З усіма черепицями на даху» (Cu toate țiglele pe casă) у Джимболії. Огляньте зали у форматі 360°, детально розгляньте експонати та ознайомтеся з документами виставки.",
          "seoTitle": "Усе як слід | Віртуальний тур 360°",
          "seoDescription": "Відвідайте тимчасову виставку «Cu toate țiglele pe casă» у Джимболії: віртуальний тур на 360°, інтерактивні експонати та архіви керамічної промисловості.",
          "cta": "Натисніть, щоб відкрити документ (PDF)",
          "ctaVideo": "Натисніть, щоб переглянути відео",
          "openNewTab": "Відкрити в новій вкладці ↗",
          "close": "Закрити",
          "itemZoomHover": "Натисніть, щоб збільшити зображення",
          "itemViewsSuffix": "перегляди",
          "itemObjectsSuffix": "об'єкти",
          "itemHintZoomIn": "Натисніть на об’єкт, щоб збільшити зображення у 2 рази",
          "itemHintZoomOut": "Перетягніть, щоб перемістити зображення • Натисніть, щоб скинути налаштування",
          "itemDefaultObject": "Об’єкт",
          "itemDefaultView": "Фото",
          "picZoomIn": "Збільшити",
          "picZoomOut": "Зменшити масштаб",
          "gyroEnable": "Увімкнути навігацію за рухами",
          "gyroDisable": "Вимкнути навігацію за рухами",
          "gyroUnavailable": "На цьому пристрої гіроскоп недоступний.",
          "openStandalone": "Відкрити повну версію сторінки у новій вкладці ↗"
    },
    vi: {
          "splashBadge": "JIMBOLIA • THAM QUAN ẢO 360°",
          "splashTitle": "Khi tất cả các viên ngói đã được lợp lên mái nhà",
          "splashDesc": "Chào mừng quý vị đến với bản trình bày ảo tương tác của triển lãm tạm thời “With All the Tiles on the Roof” (Cu toate țiglele pe casă) tại Jimbolia. Hãy khám phá các phòng triển lãm với góc nhìn 360°, xem xét kỹ lưỡng các hiện vật và tham khảo các tài liệu của triển lãm.",
          "seoTitle": "Toàn bộ mái ngói của ngôi nhà | Tour ảo 360°",
          "seoDescription": "Khám phá triển lãm tạm thời “Cu toate țiglele pe casă” tại Jimbolia: chuyến tham quan ảo 360°, các hiện vật tương tác và kho lưu trữ về ngành gốm sứ.",
          "cta": "Nhấp vào đây để mở tài liệu (PDF)",
          "ctaVideo": "Nhấp vào đây để phát video",
          "openNewTab": "Mở trong tab mới ↗",
          "close": "Đóng",
          "itemZoomHover": "Nhấp để phóng to",
          "itemViewsSuffix": "lượt xem",
          "itemObjectsSuffix": "đối tượng",
          "itemHintZoomIn": "Nhấp vào đối tượng để phóng to gấp 2 lần",
          "itemHintZoomOut": "Kéo để di chuyển • Nhấp để khôi phục lại",
          "itemDefaultObject": "Đối tượng",
          "itemDefaultView": "Ảnh",
          "picZoomIn": "Phóng to",
          "picZoomOut": "Thu nhỏ",
          "gyroEnable": "Bật tính năng điều hướng bằng cử chỉ",
          "gyroDisable": "Tắt điều hướng bằng cử chỉ",
          "gyroUnavailable": "Thiết bị này không hỗ trợ cảm biến con quay hồi chuyển.",
          "openStandalone": "Mở toàn bộ nội dung bài viết trong một tab mới ↗"
    },
    he: {
          "splashBadge": "ג'ימבוליה • סיור וירטואלי ב-360°",
          "splashTitle": "כשכל הרעפים מונחים על הגג",
          "splashDesc": "ברוכים הבאים לייצוג הווירטואלי האינטראקטיבי של התערוכה הזמנית \"עם כל הרעפים על הגג\" (Cu toate țiglele pe casă) בג'ימבוליה. סיירו בחדרים ב-360°, התבוננו בממצאים בפירוט ועיינו במסמכי התערוכה.",
          "seoTitle": "עם כל הרעפים על הגג | סיור וירטואלי ב-360°",
          "seoDescription": "גלו את התערוכה הזמנית \"Cu toate țiglele pe casă\" בג'ימבוליה: סיור וירטואלי ב-360°, חפצים אינטראקטיביים וארכיונים של תעשיית הקרמיקה.",
          "cta": "לחץ כדי לפתוח את המסמך (PDF)",
          "ctaVideo": "לחץ כדי להפעיל את הסרטון",
          "openNewTab": "פתח בכרטיסייה חדשה ↗",
          "close": "סגור",
          "itemZoomHover": "לחץ להגדלה",
          "itemViewsSuffix": "צפיות",
          "itemObjectsSuffix": "אובייקטים",
          "itemHintZoomIn": "לחץ על האובייקט כדי להגדיל פי 2",
          "itemHintZoomOut": "גרור כדי להזיז את התצוגה • לחץ כדי לאפס",
          "itemDefaultObject": "אובייקט",
          "itemDefaultView": "תמונה",
          "picZoomIn": "התקרב",
          "picZoomOut": "להתרחק",
          "gyroEnable": "הפעל ניווט באמצעות תנועה",
          "gyroDisable": "השבת ניווט באמצעות תנועה",
          "gyroUnavailable": "הג'ירוסקופ אינו זמין במכשיר זה.",
          "openStandalone": "פתח את הביקור המלא בלשונית חדשה ↗"
    },
    fa: {
          "splashBadge": "جیمبولیای • تور مجازی ۳۶۰ درجه",
          "splashTitle": "با تمام کاشی‌های روی بام",
          "splashDesc": "به نمایش مجازی تعاملی نمایشگاه موقت «با تمام کاشی‌های روی سقف» (Cu toate țiglele pe casă) در جیمبولییا خوش آمدید.  اتاق‌ها را به صورت ۳۶۰ درجه کاوش کنید، اشیاء را با جزئیات بررسی کنید و اسناد نمایشگاه را مرور کنید.",
          "seoTitle": "با تمام سفال‌های روی خانه | تور مجازی ۳۶۰ درجه",
          "seoDescription": "نمایشگاه موقت «Cu toate țiglele pe casă» را در جیمبولییا کشف کنید: یک تور مجازی ۳۶۰ درجه، اشیاء تعاملی و آرشیوهای صنعت سرامیک.",
          "cta": "برای باز کردن سند (PDF) کلیک کنید",
          "ctaVideo": "برای پخش ویدیو کلیک کنید",
          "openNewTab": "در زبانهٔ جدید باز کنید ↗",
          "close": "بستن",
          "itemZoomHover": "برای بزرگ‌نمایی کلیک کنید",
          "itemViewsSuffix": "دیدگاه‌ها",
          "itemObjectsSuffix": "اشیا",
          "itemHintZoomIn": "برای بزرگنمایی ×۲ روی شیء کلیک کنید",
          "itemHintZoomOut": "برای چرخاندن بکشید • برای بازنشانی کلیک کنید",
          "itemDefaultObject": "شیء",
          "itemDefaultView": "عکس",
          "picZoomIn": "زوم به جلو",
          "picZoomOut": "دور شدن",
          "gyroEnable": "ناوبری حرکتی را فعال کنید",
          "gyroDisable": "ناوبری حرکتی را غیرفعال کنید",
          "gyroUnavailable": "ژیروسکوپ در این دستگاه در دسترس نیست.",
          "openStandalone": "باز کردن بازدید کامل در یک زبانه جدید ↗"
    },
    ms: {
          "splashBadge": "JIMBOLIA • Lawatan Maya 360°",
          "splashTitle": "Dengan Semua Jubin di Atas Bumbung",
          "splashDesc": "Selamat datang ke representasi maya interaktif pameran sementara \"With All the Tiles on the Roof\" (Cu toate țiglele pe casă) di Jimbolia. Terokai bilik-bilik dalam 360°, periksa artifak dengan terperinci, dan layari dokumen pameran.",
          "seoTitle": "Dengan semua sirap di rumah | Lawatan Maya 360°",
          "seoDescription": "Terokai pameran sementara \"Cu toate țiglele pe casă\" di Jimbolia: lawatan maya 360°, objek interaktif, dan arkib industri seramik.",
          "cta": "Klik untuk membuka dokumen (PDF)",
          "ctaVideo": "Klik untuk main video",
          "openNewTab": "Buka dalam tab baru ↗",
          "close": "Tutup",
          "itemZoomHover": "Klik untuk membesarkan",
          "itemViewsSuffix": "pandangan",
          "itemObjectsSuffix": "benda",
          "itemHintZoomIn": "Klik objek untuk membesarkan ×2",
          "itemHintZoomOut": "Seret untuk mengalih • Klik untuk menetapkan semula",
          "itemDefaultObject": "Objek",
          "itemDefaultView": "Foto",
          "picZoomIn": "Zom masuk",
          "picZoomOut": "Zom keluar",
          "gyroEnable": "Aktifkan navigasi gerakan",
          "gyroDisable": "Lumpuhkan navigasi gerakan",
          "gyroUnavailable": "Giroskop tidak tersedia pada peranti ini.",
          "openStandalone": "Buka lawatan penuh dalam tab baru ↗"
    },
    nb: {
          "splashBadge": "JIMBOLIA • 360° VIRTUELL OMVISNING",
          "splashTitle": "Med alle taksteinene på taket",
          "splashDesc": "Velkommen til den interaktive virtuelle presentasjonen av den midlertidige utstillingen «With All the Tiles on the Roof» (Cu toate țiglele pe casă) i Jimbolia. Utforsk rommene i 360°, se nærmere på gjenstandene og bla gjennom utstillingens dokumenter.",
          "seoTitle": "Med alle taksteinene på plass | 360° virtuell omvisning",
          "seoDescription": "Opplev den midlertidige utstillingen «Cu toate țiglele pe casă» i Jimbolia: en virtuell 360°-omvisning, interaktive gjenstander og arkiver fra keramikkindustrien.",
          "cta": "Klikk for å åpne dokumentet (PDF)",
          "ctaVideo": "Klikk for å spille av videoen",
          "openNewTab": "Åpne i ny fane ↗",
          "close": "Lukk",
          "itemZoomHover": "Klikk for å forstørre",
          "itemViewsSuffix": "visninger",
          "itemObjectsSuffix": "objekter",
          "itemHintZoomIn": "Klikk på objektet for å zoome inn ×2",
          "itemHintZoomOut": "Dra for å panorere • Klikk for å tilbakestille",
          "itemDefaultObject": "Objekt",
          "itemDefaultView": "Foto",
          "picZoomIn": "Zoom inn",
          "picZoomOut": "Zoom ut",
          "gyroEnable": "Aktiver bevegelsesnavigering",
          "gyroDisable": "Deaktiver bevegelsesnavigering",
          "gyroUnavailable": "Gyroskopet er ikke tilgjengelig på denne enheten.",
          "openStandalone": "Åpne hele besøket i en ny fane ↗"
    },
    th: {
          "splashBadge": "JIMBOLIA • ทัวร์เสมือน 360°",
          "splashTitle": "เมื่อมีกระเบื้องทั้งหมดบนหลังคา",
          "splashDesc": "ยินดีต้อนรับสู่การจัดแสดงเสมือนจริงแบบโต้ตอบของนิทรรศการชั่วคราว \"With All the Tiles on the Roof\" (Cu toate țiglele pe casă) ที่เมืองจิมโบเลีย สำรวจห้องต่าง ๆ ในมุมมอง 360° ตรวจสอบวัตถุจัดแสดงอย่างละเอียด และดูเอกสารที่เกี่ยวข้องกับนิทรรศการ",
          "seoTitle": "ทุกมุมของบ้าน | ทัวร์เสมือน 360°",
          "seoDescription": "มาค้นพบนิทรรศการชั่วคราว “Cu toate țiglele pe casă” ที่เมืองจิมโบเลีย: ทัวร์เสมือน 360° วัตถุโต้ตอบ และเอกสารประวัติศาสตร์อุตสาหกรรมเซรามิก",
          "cta": "คลิกเพื่อเปิดเอกสาร (PDF)",
          "ctaVideo": "คลิกเพื่อดูวิดีโอ",
          "openNewTab": "เปิดในแท็บใหม่ ↗",
          "close": "ปิด",
          "itemZoomHover": "คลิกเพื่อขยายภาพ",
          "itemViewsSuffix": "จำนวนการดู",
          "itemObjectsSuffix": "วัตถุ",
          "itemHintZoomIn": "คลิกที่วัตถุเพื่อขยายภาพ ×2",
          "itemHintZoomOut": "ลากเพื่อเลื่อน • คลิกเพื่อตั้งใหม่",
          "itemDefaultObject": "วัตถุ",
          "itemDefaultView": "รูปภาพ",
          "picZoomIn": "ซูมเข้า",
          "picZoomOut": "ซูมออก",
          "gyroEnable": "เปิดใช้งานการนำทางด้วยท่าทาง",
          "gyroDisable": "ปิดการนำทางด้วยการเคลื่อนไหว",
          "gyroUnavailable": "อุปกรณ์นี้ไม่มีเซ็นเซอร์ไจโรสโคป",
          "openStandalone": "เปิดหน้าเยี่ยมชมแบบเต็มในแท็บใหม่ ↗"
    },
    sw: {
          "splashBadge": "JIMBOLIA • ZIARA YA MTANDAONI YA 360°",
          "splashTitle": "Pamoja na vigae vyote juu ya paa",
          "splashDesc": "Karibu kwenye uwasilishaji wa kidijitali shirikishi wa maonyesho ya muda \"With All the Tiles on the Roof\" (Cu toate țiglele pe casă) huko Jimbolia. Chunguza vyumba kwa digrii 360°, angalia vifaa vya kale kwa undani, na pitia nyaraka za maonyesho.",
          "seoTitle": "Pamoja na matofali yote kwenye nyumba | Ziara ya Mtandaoni ya 360°",
          "seoDescription": "Gundua maonyesho ya muda mfupi \"Cu toate țiglele pe casă\" huko Jimbolia: ziara ya mtandaoni ya 360°, vitu vinavyoingiliana, na kumbukumbu za tasnia ya keramiki.",
          "cta": "Bofya kufungua hati (PDF)",
          "ctaVideo": "Bofya kucheza video",
          "openNewTab": "Fungua kwenye kichupo kipya ↗",
          "close": "Funga",
          "itemZoomHover": "Bofya ili kukuzia",
          "itemViewsSuffix": "maoni",
          "itemObjectsSuffix": "vitu",
          "itemHintZoomIn": "Bofya kitu ili kukuzia mara mbili",
          "itemHintZoomOut": "Buruta ili kusogeza • Bofya ili kuweka upya",
          "itemDefaultObject": "Kitu",
          "itemDefaultView": "Picha",
          "picZoomIn": "Kuzumisha",
          "picZoomOut": "Punguza zoom",
          "gyroEnable": "Wezesha urambazaji wa mwendo",
          "gyroDisable": "Zima urambazaji wa mwendo",
          "gyroUnavailable": "Giroskopu haipatikani kwenye kifaa hiki.",
          "openStandalone": "Fungua ziara kamili katika kichupo kipya ↗"
    },
    ta: {
          "splashBadge": "ஜிம்போலியா • 360° மெய்நிகர் சுற்றுப்பயணம்",
          "splashTitle": "கூரையில் எல்லா ஓடுகளுடனும்",
          "splashDesc": "ஜிம்போலியாவில் நடைபெறும் \"கூரையின் மீதான அனைத்து ஓடுகளுடன்\" (Cu toate țiglele pe casă) என்ற தற்காலிகக் கண்காட்சியின் ஊடாடும் மெய்நிகர் காட்சிக்கான வரவேற்கிறோம். அறைகளை 360°-ல் ஆராயுங்கள், கலைப்பொருட்களை விரிவாகப் பாருங்கள், மற்றும் கண்காட்சியின் ஆவணங்களைப் புரட்டுங்கள்.",
          "seoTitle": "வீடு முழுவதும் ஓடுகளுடன் | 360° மெய்நிகர் சுற்றுப்பயணம்",
          "seoDescription": "ஜிம்போலியாவில் உள்ள \"Cu toate țiglele pe casă\" என்ற தற்காலிகக் கண்காட்சியைக் கண்டறியுங்கள்: ஒரு 360° மெய்நிகர் சுற்றுப்பயணம், ஊடாடும் பொருட்கள் மற்றும் செராமிக் தொழில்துறை ஆவணக்காப்பகங்கள்.",
          "cta": "ஆவணத்தைத் திறக்க கிளிக் செய்யவும் (PDF)",
          "ctaVideo": "காணொளியை இயக்க கிளிக் செய்யவும்",
          "openNewTab": "புதிய தாவலில் திற ↗",
          "close": "மூடுக",
          "itemZoomHover": "பெரிதாக்க கிளிக் செய்யவும்",
          "itemViewsSuffix": "கருத்துகள்",
          "itemObjectsSuffix": "பொருட்கள்",
          "itemHintZoomIn": "பொருளைச் சொடுக்கி 2× பெரிதாக்கவும்",
          "itemHintZoomOut": "சுழற்ற இழுக்கவும் • மீட்டமைக்க கிளிக் செய்யவும்",
          "itemDefaultObject": "பொருள்",
          "itemDefaultView": "புகைப்படம்",
          "picZoomIn": "பெரிதாக்கு",
          "picZoomOut": "தள்ளிப் பார்",
          "gyroEnable": "இயக்க வழிசெலுத்தலை இயக்கவும்",
          "gyroDisable": "இயக்க வழிசெலுத்தலை முடக்கு",
          "gyroUnavailable": "இந்தச் சாதனத்தில் ஜைரோஸ்கோப் கிடைக்கவில்லை.",
          "openStandalone": "முழு வருகையையும் ஒரு புதிய தாவலில் திறக்கவும் ↗"
    },
    te: {
          "splashBadge": "జింబోలియా • 360° వర్చువల్ టూర్",
          "splashTitle": "పైకప్పు మీద ఉన్న అన్ని టైల్స్‌తో",
          "splashDesc": "జింబోలియాలో జరిగే \"విత్ ఆల్ ది టైల్స్ ఆన్ ది రూఫ్\" (Cu toate țiglele pe casă) అనే తాత్కాలిక ప్రదర్శన యొక్క ఇంటరాక్టివ్ వర్చువల్ ప్రదర్శనకు స్వాగతం. గదులను 360° కోణంలో అన్వేషించండి, కళాఖండాలను వివరంగా పరిశీలించండి, మరియు ప్రదర్శన యొక్క పత్రాలను బ్రౌజ్ చేయండి.",
          "seoTitle": "ఇంటిపై అన్ని టిల్లులతో | 360° వర్చువల్ టూర్",
          "seoDescription": "జింబోలియాలో \"Cu toate țiglele pe casă\" అనే తాత్కాలిక ప్రదర్శనను కనుగొనండి: 360° వర్చువల్ టూర్, ఇంటరాక్టివ్ వస్తువులు, మరియు సిరామిక్ పరిశ్రమ ఆర్కైవ్‌లు.",
          "cta": "పత్రాన్ని (PDF) తెరవడానికి క్లిక్ చేయండి",
          "ctaVideo": "వీడియో ప్లే చేయడానికి క్లిక్ చేయండి",
          "openNewTab": "కొత్త ట్యాబ్‌లో తెరవండి ↗",
          "close": "మూసివేయండి",
          "itemZoomHover": "పెద్దదిగా చూడటానికి క్లిక్ చేయండి",
          "itemViewsSuffix": "దృక్కోణాలు",
          "itemObjectsSuffix": "వస్తువులు",
          "itemHintZoomIn": "వస్తువును జూమ్ ×2 చేయడానికి క్లిక్ చేయండి",
          "itemHintZoomOut": "ప్యాన్ చేయడానికి లాగండి • రీసెట్ చేయడానికి క్లిక్ చేయండి",
          "itemDefaultObject": "వస్తువు",
          "itemDefaultView": "ఫోటో",
          "picZoomIn": "దగ్గరకు తీసుకురా",
          "picZoomOut": "దూరం పెంచు",
          "gyroEnable": "మోషన్ నావిగేషన్‌ను ప్రారంభించండి",
          "gyroDisable": "మోషన్ నావిగేషన్‌ను నిలిపివేయండి",
          "gyroUnavailable": "ఈ పరికరంలో జైరోస్కోప్ అందుబాటులో లేదు.",
          "openStandalone": "పూర్తి సందర్శనను కొత్త ట్యాబ్‌లో తెరవండి ↗"
    }
  };

  Object.keys(SUPPORTED_LANGUAGES).forEach(function(code) {
    if (!UI_TRANSLATIONS[code]) UI_TRANSLATIONS[code] = UI_TRANSLATIONS.en;
  });

  function getUi(lang) {
    return UI_TRANSLATIONS[lang] || UI_TRANSLATIONS.en;
  }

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
    'On 31 October 1972, excavator operator Hans Becker and Filip Stuprich struck a hard object in Ceramica’s new clay pit, unearthing the skull of a five-tonne woolly mammoth.\nFrom 1953 to 1987, biology teacher Karl-Hans Gross rescued fossils from blue clay layers up to 25 metres deep, restoring them with his students for the Jimbolia Technological High School museum.': 'Le 31 octobre 1972, l’excavateur Hans Becker et Filip Stuprich heurtèrent un objet dur dans la nouvelle carrière d’argile de Ceramica : le crâne d’un mammouth laineux de cinq tonnes.\nDe 1953 à 1987, le professeur de biologie Karl-Hans Gross sauva des fossiles issus de couches d’argile bleue profondes de 25 mètres, puis les restaura avec ses élèves pour le musée du lycée technologique de Jimbolia.',
    'Starting in the 1860s, Stefan Bohn overcame early debt auctions to build a network of over 3,000 workers across Banat.\nMichael Bohn senior electrified and modernized the Jimbolia plants, securing patents and international exports before dividing the empire in 1920.\nVienna-educated Michael Bohn junior expanded exports to Egypt and backed local causes until his untimely death at 32 in 1925.': 'Dès les années 1860, Stefan Bohn surmonta les premières ventes aux enchères liées à ses dettes et bâtit un réseau de plus de 3 000 ouvriers dans le Banat.\nMichael Bohn père électrifia et modernisa les usines de Jimbolia, obtint des brevets et développa les exportations internationales avant de partager l’empire en 1920.\nFormé à Vienne, Michael Bohn fils étendit les exportations jusqu’en Égypte et soutint des causes locales jusqu’à sa mort prématurée, à 32 ans, en 1925.',
    'Bohn’s general director from 1925, Michael Undisz backed Futok’s church, sports, and workers\' families despite tense 1929 wage talks. Fleeing the Soviet advance in 1944, he survived a convoy attack that killed his wife and later led Wienerberger in Vienna.\nEarlier, on 27 May 1940, hungry former worker Andreas Liptay stabbed Undisz in the chest during a court wage dispute; Undisz recovered at Dr. Schwarz’s sanatorium.': 'Directeur général de Bohn à partir de 1925, Michael Undisz soutint l’église de Futok, le sport et les familles ouvrières malgré les négociations salariales tendues de 1929. Fuyant l’avancée soviétique en 1944, il survécut à une attaque contre son convoi qui coûta la vie à son épouse, puis dirigea Wienerberger à Vienne.\nPlus tôt, le 27 mai 1940, l’ancien ouvrier Andreas Liptay, affamé, le poignarda à la poitrine lors d’un litige salarial au tribunal ; Undisz se rétablit au sanatorium du Dr Schwarz.',
    'United by business and double marriages, Michael Bohn senior and Jakob Muschong split after Stefan Bohn’s death. Under “Muschong divides and Bohn chooses,” Bohn claimed two-thirds—including Jimbolia—sparking a market rivalry between Bohn’s lion and Muschong’s elephant.\nHaving modernized Jimbolia’s plants, Muschong deeply felt their loss in 1907, focusing on the Lugoj factory and Buziaș spa resort until his sudden death at 54 in 1923.': 'Liés par les affaires et des mariages croisés, Michael Bohn père et Jakob Muschong se séparèrent après la mort de Stefan Bohn. Selon la règle « Muschong partage et Bohn choisit », Bohn obtint les deux tiers, dont Jimbolia ; une rivalité commerciale s’engagea entre le lion de Bohn et l’éléphant de Muschong.\nAprès avoir modernisé les usines de Jimbolia, Muschong vécut douloureusement leur perte en 1907. Il se consacra à la fabrique de Lugoj et à la station thermale de Buziaș jusqu’à sa mort soudaine, à 54 ans, en 1923.',
    'Farmer and Jimbolia mayor (1896–1902), Josef Treiss founded the “Hungária” brickworks in 1903 and backed local agriculture and the Jesuleum.\nHis son Michael took over after 1918, defending local heritage amid post-war border shifts and debt.\nIn June 1929, after a bank seized the plant and evicted his family, a desperate Michael drove to Timișoara with an unloaded hunting rifle to threaten officials, receiving 15 days in jail in 1931.': 'Agriculteur et maire de Jimbolia de 1896 à 1902, Josef Treiss fonda la briqueterie « Hungária » en 1903 et soutint l’agriculture locale ainsi que le Jesuleum.\nSon fils Michael prit la relève après 1918, défendant le patrimoine local au milieu des changements de frontières d’après-guerre et des dettes.\nEn juin 1929, après la saisie de l’usine par une banque et l’expulsion de sa famille, Michael, désespéré, se rendit à Timișoara avec un fusil de chasse non chargé pour menacer des responsables ; il fut condamné à quinze jours de prison en 1931.',
    'In January 1972, 60-year-old Ceramica worker Peter Klein went to war-torn Vietnam to equip two factories with brick presses, sending home rare letters and gifts bought with unexchangeable pay.\nEvacuated after six months via bus and train across China and the USSR, he returned exhausted, white-haired, and trembling, recovering only after surviving dysentery.': 'En janvier 1972, Peter Klein, ouvrier de Ceramica âgé de 60 ans, partit au Vietnam en guerre pour équiper deux usines de presses à briques. Il envoya à sa famille de rares lettres et des cadeaux achetés avec une rémunération non convertible.\nÉvacué après six mois en bus et en train à travers la Chine et l’URSS, il revint épuisé, les cheveux blancs et tremblant ; il ne se rétablit qu’après avoir survécu à une dysenterie.',
    'Designed by architect Ioan Traianescu and begun in 1936, Timișoara’s 11-towered Metropolitan Cathedral features exposed bricks, decorative ceramics, and colourful glazed roof tiles made in Jimbolia. Damaged in 1944 bombings, it was consecrated in October 1946 with King Michael I attending.': 'Conçue par l’architecte Ioan Traianescu et commencée en 1936, la cathédrale métropolitaine de Timișoara, avec ses onze tours, associe briques apparentes, céramiques décoratives et tuiles vernissées colorées fabriquées à Jimbolia. Endommagée lors des bombardements de 1944, elle fut consacrée en octobre 1946 en présence du roi Michel Ier.',
    'Funded entirely by the Bohn family in memory of Michael Bohn junior, this Gothic church in the Futok workers\' district was consecrated in 1929. Built from Bohn bricks, glazed tiles, and ceramic altar elements—with paintings from Stefan Jäger’s workshop—it remains a lasting landmark of the factory.': 'Entièrement financée par la famille Bohn à la mémoire de Michael Bohn fils, cette église gothique du quartier ouvrier de Futok fut consacrée en 1929. Construite avec des briques Bohn, des tuiles vernissées et des éléments d’autel en céramique, avec des peintures issues de l’atelier de Stefan Jäger, elle demeure un témoignage durable de la fabrique.',
    'Extracted by bucket excavators (baggere) and hauled on narrow-gauge trains, yellow, sandy, and blue clays were cleaned of roots before shaping—bricks in one press, roof tiles in two stages via a revolver press.\nDried above the furnaces and lowered by sancă lifts, items entered a continuous oval tunnel kiln where loading, firing, and unloading ran simultaneously before outdoor storage and standard-gauge shipping.': 'Extraite par des excavatrices à godets (baggere) puis transportée sur des trains à voie étroite, l’argile jaune, sableuse et bleue était débarrassée de ses racines avant le façonnage : les briques dans une presse, les tuiles en deux étapes avec une presse revolver.\nSéchées au-dessus des fours et descendues par des monte-charges sancă, les pièces entraient dans un four-tunnel ovale continu où chargement, cuisson et déchargement se déroulaient simultanément, avant le stockage extérieur et l’expédition sur voie normale.',
    ' The kiln took the form of a brick-built, vaulted tunnel following an oval circuit. This arrangement allowed firing, the removal of fired products and the loading of unfired items to take place simultaneously in different sections.': 'Le four prenait la forme d’un tunnel voûté en briques suivant un circuit ovale. Cette disposition permettait d’effectuer simultanément, dans des zones distinctes, la cuisson, le retrait des produits cuits et le chargement des pièces non cuites.',
    'Pages 12 - 18': 'Pages 12 à 18',
    'Pages 19 - 31': 'Pages 19 à 31',
    'Pages 32 - 33': 'Pages 32 à 33',
    'Title page and Pages 3 - 11': 'Page de titre et pages 3 à 11',
    'Published in 1934 to mark 70 years since the Bohn factories\' founding (1864–1934), this illustrated catalogue and price list featured award medals, industrial complexes, and the company\'s lion trademark on its cover. Written in Romanian, German, and Hungarian, it guided customer orders while showcasing seven decades of scale and prestige.': 'Publié en 1934 pour marquer les 70 ans des fabriques Bohn (1864–1934), ce catalogue illustré et tarifaire présentait en couverture des médailles, des complexes industriels et le lion, marque de l’entreprise. Rédigé en roumain, en allemand et en hongrois, il guidait les commandes des clients tout en mettant en valeur sept décennies d’essor et de prestige.',
    'Every brick and roof tile passed through specialized teams speaking a distinct factory jargon rooted in Hungarian and German—from Csapó and Vágó shaping tiles in the press room to Ufșticălăi and Robașii managing the drying sheds.\nMeanwhile, firemen tended the tunnel kilns while excavator operators and Halo signalmen kept the Decauville clay trains moving.': 'Chaque brique et chaque tuile passaient entre les mains d’équipes spécialisées utilisant un jargon propre à la fabrique, issu du hongrois et de l’allemand : des Csapó et Vágó qui façonnaient les tuiles dans l’atelier de pressage aux Ufșticălăi et Robașii qui géraient les séchoirs.\nPendant ce temps, les chauffeurs surveillaient les fours-tunnels, tandis que les conducteurs d’excavatrices et les signaleurs Halo maintenaient les trains Decauville d’argile en mouvement.',
    'Published in newspapers from Timișoara to Košice, ceramic ads sold trust through free samples, wagon discounts, and distinct identities: Bohn boasted scale with its lion trademark and “Patent 253” tile, while Treiss detailed its product range.\nAfter their 1907 split, Muschong stamped an elephant on Lugoj goods, famously sharing a 1908 newspaper page with Bohn.': 'Publiées dans les journaux de Timișoara à Košice, les publicités pour la céramique inspiraient confiance grâce aux échantillons gratuits, aux réductions par wagon et à des identités distinctes : Bohn mettait en avant sa puissance avec son lion et la tuile « Brevet 253 », tandis que Treiss détaillait sa gamme de produits.\nAprès leur séparation en 1907, Muschong apposa un éléphant sur les produits de Lugoj ; les deux marques partagèrent notamment une même page de journal en 1908.',
    'Thank you very much for visiting the virtual tour of the exhibition!': 'Merci beaucoup d’avoir visité l’exposition virtuelle !',
    'Dependent on warm weather, factories housed seasonal workers in barracks for sunrise-to-sunset shifts, with harsh conditions leading to fatal accidents like those of young workers Michael Art (1903) and Mathias Eichert (1940).\nRepeated strikes—including a 2,000-worker protest in 1905 and walkouts in 1921 and 1929—eventually won protective gear, weekly cash pay instead of grain, 25% overtime rates, and official worker representation.': 'Dépendantes des beaux jours, les fabriques logeaient les ouvriers saisonniers dans des baraquements pour des journées allant du lever au coucher du soleil. Ces conditions difficiles causèrent des accidents mortels, comme ceux des jeunes ouvriers Michael Art en 1903 et Mathias Eichert en 1940.\nLes grèves répétées, dont la protestation de 2 000 ouvriers en 1905 et les arrêts de travail de 1921 et 1929, obtinrent finalement des équipements de protection, un salaire hebdomadaire en espèces plutôt qu’en céréales, une majoration de 25 % pour les heures supplémentaires et une représentation ouvrière officielle.',
    'Emerging in the 1850s for Tisza and Danube embankment works, nomadic kubikos diggers worked sunrise to sunset in blue-cloth uniforms, excavating 10–12 cubic metres daily with heavy wheelbarrows hauled up ramps using neck harnesses (nyakló) and young helpers (csikó).\nFollowing the 1879 floods, Bohn recruited raw-ceramics specialists from Dorozsma; many abandoned nomadism to settle in Jimbolia, leaving a lasting regional dialect.': 'Apparus dans les années 1850 pour les travaux d’endiguement de la Tisza et du Danube, les kubikos, terrassiers itinérants, travaillaient du lever au coucher du soleil en uniforme de toile bleue. Ils excavaient chaque jour 10 à 12 mètres cubes de terre à l’aide de lourdes brouettes remontées sur des rampes avec des harnais de cou (nyakló) et de jeunes aides (csikó).\nAprès les inondations de 1879, Bohn recruta à Dorozsma des spécialistes de la céramique brute ; beaucoup abandonnèrent le nomadisme pour s’installer à Jimbolia, laissant une empreinte durable sur le parler régional.',
    'The cube represents one cubic meter of earth, illustrating the amount of manual labour performed by the clay diggers. It is estimated that a single worker excavated an impressive 10–12 cubic metres of earth each day.': 'Le cube représente un mètre cube de terre et illustre l’ampleur du travail manuel accompli par les terrassiers. On estime qu’un seul ouvrier excavait chaque jour l’impressionnante quantité de 10 à 12 mètres cubes de terre.',
    'Wooden wheelbarrow similar to those used by clay diggers.': 'Brouette en bois semblable à celles utilisées par les terrassiers.',
    'Published in 1931—a year after Michael Bohn senior’s death and two years before the 1933 crisis merger—the Bohn’sche Volkskalender doubled as an illustrated advertising booklet with promotional mottos.\nIt showcased Bohn’s vast catalog, from numbered and fish-scale roof tiles to ornate ridge tiles, 60 cm perforated bricks, patterned paving tiles, clinker pavers, and flowerpots.': 'Publié en 1931, un an après la mort de Michael Bohn père et deux ans avant la fusion de crise de 1933, le Bohn’sche Volkskalender faisait à la fois office de livret publicitaire illustré et de support de slogans promotionnels.\nIl présentait le vaste catalogue Bohn : tuiles numérotées et écailles, tuiles faîtières ornées, briques perforées de 60 cm, dalles de pavement à motifs, pavés de clinker et pots de fleurs.'
  };

  var FRENCH_EXHIBIT_TITLES = {
    'With All Tiles on the Roof – Living Heritage': 'Cu toate țiglele pe casă – Patrimoine vivant',
    'T 3: With All Tiles on the Roof – Living Heritage': 'T 3 : Cu toate țiglele pe casă – Patrimoine vivant',
    'T 4: The Josef Quint Brick Factory': 'T 4 : La briqueterie Josef Quint',
    'The Josef Quint Brick Factory': 'La briqueterie Josef Quint',
    'The Farkas Tiled Stove Factory': 'La fabrique de poêles en faïence Farkas',
    'T 4: The Farkas Tiled Stove Factory': 'T 4 : La fabrique de poêles en faïence Farkas',
    'T 4: Establishment of the Feldioara Branch': 'T 4 : Création de la succursale de Feldioara',
    'Establishment of the Feldioara Branch': 'Création de la succursale de Feldioara',
    'T 4: The Two Bohn Factories': 'T 4 : Les deux fabriques Bohn',
    'T 4: With All Tiles on the Roof – History of the Jimbolia Ceramic Industry': 'T 4 : Cu toate țiglele pe casă – Histoire de l’industrie céramique de Jimbolia',
    'T 4: The History of the Jimbolia Steam Brick Factory': 'T 4 : Histoire de la briqueterie à vapeur de Jimbolia',
    'The History of the Jimbolia Steam Brick Factory': 'Histoire de la briqueterie à vapeur de Jimbolia',
    'T 4: Josef Leitheim\'s Pottery Workshop': 'T 4 : L’atelier de poterie de Josef Leitheim',
    'Josef Leitheim\'s Pottery Workshop': 'L’atelier de poterie de Josef Leitheim',
    'T 5: Establishment and Profile of the “Hungária” Company': 'T 5 : Création et profil de la société « Hungária »',
    'Johann Koch\'s Brick Factory': 'La briqueterie Johann Koch',
    'T 5: Johann Koch\'s Brick Factory': 'T 5 : La briqueterie Johann Koch',
    'T 6: The Bohn Dynasty – Three Generations': 'T 6 : La dynastie Bohn – trois générations',
    'Bohn rooflight': 'Lanterneau Bohn',
    'Postcard - Muschong Palace': 'Carte postale – Palais Muschong',
    'Workers': 'Ouvriers',
    'Michael Undisz': 'Michael Undisz',
    'Jakob Muschong & the Bohn–Muschong Split': 'Jakob Muschong et la séparation Bohn–Muschong',
    'T 6: Michael Undisz & the 1940 Court Attack': 'T 6 : Michael Undisz et l’attaque au tribunal de 1940',
    'T 6: Jakob Muschong & the Bohn–Muschong Split': 'T 6 : Jakob Muschong et la séparation Bohn–Muschong',
    'I 6: Mixed medium suitcase artwork': 'I 6 : Œuvre en techniques mixtes, valise',
    'Michael Bohn Sr.': 'Michael Bohn père',
    'Excerpt from the General Geological Map - Sheet 23 Jimbolia (Stratigraphic Succession)': 'Extrait de la carte géologique générale – feuille 23 Jimbolia (succession stratigraphique)',
    'Traces in Clay': 'Empreintes dans l’argile',
    'T 7: Traces in Clay': 'T 7 : Empreintes dans l’argile',
    'Wagons, Baggers, “Mucki”': 'Wagonnets, excavatrices, « Mucki »',
    'T 8: Wagons, Baggers, “Mucki”': 'T 8 : Wagonnets, excavatrices, « Mucki »',
    'Management board of the Steam and Roller Mill in Jimbolia and Michael Treiss': 'Conseil d’administration du moulin à vapeur et à cylindres de Jimbolia, avec Michael Treiss',
    'T 10: Josef & Michael Treiss – The Hunting Rifle': 'T 10 : Josef et Michael Treiss – le fusil de chasse',
    'Mission to Vietnam': 'Mission au Vietnam',
    'T 10: Mission to Vietnam': 'T 10 : Mission au Vietnam',
    'Ceramic Mammoth': 'Mammouth en céramique',
    'Mammoth Bones from the Ceramica Clay Pits': 'Ossements de mammouth des carrières d’argile de Ceramica',
    'T 11: Mammoth Bones from the Ceramica Clay Pits': 'T 11 : Ossements de mammouth des carrières d’argile de Ceramica',
    'Mammoth bones (left)': 'Ossements de mammouth (à gauche)',
    'Mammoth bones (right)': 'Ossements de mammouth (à droite)',
    'Mammoth mandible': 'Mandibule de mammouth',
    'Mammoth tusk': 'Défense de mammouth',
    'I 12: Top left shelf': 'I 12 : étagère supérieure gauche',
    'I 12: Middle left shelf': 'I 12 : étagère centrale gauche',
    'I 12: Lower left shelf': 'I 12 : étagère inférieure gauche',
    'I 12: Top right shelf': 'I 12 : étagère supérieure droite',
    'I 12: Middle right shelf': 'I 12 : étagère centrale droite',
    'I 12: Lower right shelf': 'I 12 : étagère inférieure droite',
    'T 13: Timișoara Metropolitan Cathedral': 'T 13 : Cathédrale métropolitaine de Timișoara',
    'Timișoara Metropolitan Cathedral': 'Cathédrale métropolitaine de Timișoara',
    'St. Michael’s Church': 'Église Saint-Michel',
    'T 13: St. Michael’s Church': 'T 13 : Église Saint-Michel',
    'T 14: The Production Process from A to Z': 'T 14 : Le processus de production de A à Z',
    'The Production Process from A to Z': 'Le processus de production de A à Z',
    'Oven': 'Four',
    'Monograph on the Jimbolia Ceramic Products Enterprise by Professor Thomas Breier': 'Monographie de l’entreprise de produits céramiques de Jimbolia, par le professeur Thomas Breier',
    'I 18: 4 items, last shelf from stage left side': 'I 18 : quatre objets, dernière étagère à gauche de l’estrade',
    'I 18: 4 items, last shelf from stage right side': 'I 18 : quatre objets, dernière étagère à droite de l’estrade',
    'I 18: 4 items, middle shelves from stage right side': 'I 18 : quatre objets, étagères centrales à droite de l’estrade',
    'I 18: 4 items, middle shelf from stage left side': 'I 18 : quatre objets, étagère centrale à gauche de l’estrade',
    'I 18: 4 items, first shelves from stage, left side': 'I 18 : quatre objets, premières étagères à gauche de l’estrade',
    'I 18: 4 items, first shelves from stage right side': 'I 18 : quatre objets, premières étagères à droite de l’estrade',
    'Roof tile': 'Tuile de toiture',
    'I 20: Top shelf right': 'I 20 : étagère supérieure droite',
    'I 20: Middle top shelf right': 'I 20 : étagère médiane supérieure droite',
    'Ceramic ridge': 'Faîtière en céramique',
    'I 20: Middle bottom shelf left': 'I 20 : étagère médiane inférieure gauche',
    'Paving tile': 'Dalle de pavement',
    'Brick': 'Brique',
    'I 20: Bottom shelf right': 'I 20 : étagère inférieure droite',
    'The 1934 Bohn Jubilee Catalogue': 'Le catalogue jubilaire Bohn de 1934',
    'T 20: The 1934 Bohn Jubilee Catalogue': 'T 20 : Le catalogue jubilaire Bohn de 1934',
    'Bohn catalogue pages': 'Pages du catalogue Bohn',
    'T 21: Roles at Ceramica Jimbolia': 'T 21 : Les métiers de Ceramica Jimbolia',
    'Roles at Ceramica Jimbolia': 'Les métiers de Ceramica Jimbolia',
    'I 21: Bottom middle shelf': 'I 21 : étagère centrale inférieure',
    'I 21: Top middle shelf': 'I 21 : étagère centrale supérieure',
    'I 21: Bottom shelf': 'I 21 : étagère inférieure',
    'I 21: Top shelf': 'I 21 : étagère supérieure',
    'T 22: Advertisements': 'T 22 : Publicités',
    'Advertisements': 'Publicités',
    'I 22: Top left shelf': 'I 22 : étagère supérieure gauche',
    'I 22: Top right shelf': 'I 22 : étagère supérieure droite',
    'I 22: Top middle right shelf': 'I 22 : étagère centrale supérieure droite',
    'I 22: Top middle left shelf': 'I 22 : étagère centrale supérieure gauche',
    'I 22: Bottom middle left shelf': 'I 22 : étagère centrale inférieure gauche',
    'I 22: Bottom middle right shelf': 'I 22 : étagère centrale inférieure droite',
    'I 22: Bottom right shelf': 'I 22 : étagère inférieure droite',
    'I 22: Bottom left shelf': 'I 22 : étagère inférieure gauche',
    'End of the Exhibition': 'Fin de l’exposition',
    'Hourglass': 'Sablier',
    'T 24: Working Conditions & Strikes': 'T 24 : Conditions de travail et grèves',
    'Working Conditions & Strikes': 'Conditions de travail et grèves',
    'I 24: Top left shelf': 'I 24 : étagère supérieure gauche',
    'I 24: Top right shelf': 'I 24 : étagère supérieure droite',
    'I 24: Top middle right shelf': 'I 24 : étagère centrale supérieure droite',
    'I 24: Top middle left shelf': 'I 24 : étagère centrale supérieure gauche',
    'I 24: Bottom middle left shelf': 'I 24 : étagère centrale inférieure gauche',
    'I 24: Bottom middle right shelf': 'I 24 : étagère centrale inférieure droite',
    'I 24: Bottom left shelf': 'I 24 : étagère inférieure gauche',
    'I 24: Bottom right shelf': 'I 24 : étagère inférieure droite',
    'T 25: The Kubikos Workers': 'T 25 : Les ouvriers kubikos',
    'The Kubikos Workers': 'Les ouvriers kubikos',
    'Cubic meter of earth': 'Mètre cube de terre',
    'Wooden wheelbarrow': 'Brouette en bois',
    'Glass fish scale': 'Écaille de verre',
    'I 25: Top middle shelf': 'I 25 : étagère centrale supérieure',
    'I 25: Bottom shelf': 'I 25 : étagère inférieure',
    'I 25: Bottom middle shelf': 'I 25 : étagère centrale inférieure',
    'Fish-scale roof tile': 'Tuile écaille',
    'Hollow brick': 'Brique creuse',
    'Fused bricks and roof tiles': 'Briques et tuiles fusionnées',
    'Brick used for constructing floors': 'Brique utilisée pour les planchers',
    'Fused ceramic block': 'Bloc de céramique fusionné',
    'Bohn Factory': 'Fabrique Bohn',
    'T 26: Bohn’sche Volkskalender 1931': 'T 26 : Bohn’sche Volkskalender 1931',
    'Bohn’sche Volkskalender 1931': 'Bohn’sche Volkskalender 1931'
  };


  // Grab elements from DOM.
  var panoElement = document.querySelector('#pano');
  var sceneNameElement = document.querySelector('#titleBar .sceneName');
  var sceneListElement = document.querySelector('#sceneList');
  var sceneElements = document.querySelectorAll('#sceneList .scene');
  var sceneListToggleElement = document.querySelector('#sceneListToggle');

  var SCENE_ICON_TYPES = {
    '0-1-outside-pano-1-final': 'compass',
    '1-2-outside-pano-2-final': 'compass',
    '2-3-downstairs-pano-1-final': 'door',
    '3-4-midstairs-pano-1-final': 'factory',
    '4-5-upstairs-pano-1-final': 'factory',
    '5-6-room-1-pano-1-final': 'factory',
    '6-7-room-1-pano-2-final': 'layers',
    '7-8-room-1-pano-3-final': 'rail',
    '8-9-room-1-pano-4-final': 'rail',
    '9-10-room-1-pano-5-final': 'people',
    '10-11-room-1-pano-6-final': 'fossil',
    '11-12-upstairs-pano-2-final': 'vase',
    '12-13-midstairs-pano-2-final': 'building',
    '13-14-downstairs-pano-2-final': 'process',
    '14-15-tunnel-pano-1-final': 'kiln',
    '15-16-room-2-pano-1-final': 'screen',
    '16-17-room-2-pano-2-clean-final': 'book',
    '17-18-room-2-pano-3-final': 'tile',
    '18-19-room-3-pano-1-final': 'door',
    '19-20-room-3-pano-2-clean-final': 'factory',
    '20-21-room-3-pano-3-final': 'vase',
    '21-22-room-3-pano-4-final': 'poster',
    '22-23-room-3-pano-5-final': 'layers',
    '23-24-room-3-pano-6-final': 'tools',
    '24-25-room-3-pano-7-final': 'people',
    '25-26-room-3-pano-8-final': 'factory'
  };

  var SCENE_ICON_PATHS = {
    compass: '<circle cx="12" cy="12" r="8"></circle><path d="m14.5 9.5-1.8 4.4-4.4 1.8 1.8-4.4z"></path>',
    door: '<path d="M5 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17"></path><path d="M9 21v-5h6v5"></path><circle cx="14" cy="10" r=".7" fill="currentColor" stroke="none"></circle>',
    factory: '<path d="M3 21V10l6 3v-3l6 3V5h3v16z"></path><path d="M5 21h14"></path><path d="M17 5V2"></path>',
    layers: '<path d="M3 7l9-4 9 4-9 4z"></path><path d="m3 12 9 4 9-4"></path><path d="m3 17 9 4 9-4"></path>',
    rail: '<path d="M5 4h14l-1 11H6z"></path><path d="M8 4v11M16 4v11M4 20h16"></path><circle cx="8" cy="18" r="1.5"></circle><circle cx="16" cy="18" r="1.5"></circle>',
    people: '<circle cx="9" cy="8" r="3"></circle><circle cx="17" cy="9" r="2"></circle><path d="M3 20c.5-4 2.7-6 6-6s5.5 2 6 6M15 15c3 0 4.7 1.7 5 5"></path>',
    fossil: '<path d="M7 8a3 3 0 1 1 3-3l4 4a3 3 0 1 1-3 3l-4-4z"></path><path d="M17 16a3 3 0 1 1-3 3l-4-4a3 3 0 1 1 3-3l4 4z"></path>',
    vase: '<path d="M9 3h6"></path><path d="M10 3c0 4-3 5-3 10 0 5 2 8 5 8s5-3 5-8c0-5-3-6-3-10"></path><path d="M8 13h8"></path>',
    building: '<path d="M4 21V7l8-4 8 4v14z"></path><path d="M9 21v-6h6v6M8 9h1M15 9h1M8 12h1M15 12h1"></path>',
    process: '<circle cx="12" cy="12" r="3"></circle><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"></path>',
    kiln: '<path d="M5 21V9h14v12z"></path><path d="M8 9V4h8v5M9 21v-6h6v6"></path><path d="M12 12c-1.5 1.4-1 2.5 0 3.3 1-1 1.5-2 .5-3.3"></path>',
    screen: '<rect x="3" y="4" width="18" height="13" rx="1"></rect><path d="M8 21h8M12 17v4M10 8l5 2.5-5 2.5z"></path>',
    book: '<path d="M4 4.5A3.5 3.5 0 0 1 8 4h4v16H8a3.5 3.5 0 0 0-4 1z"></path><path d="M20 4.5A3.5 3.5 0 0 0 16 4h-4v16h4a3.5 3.5 0 0 1 4 1z"></path>',
    tile: '<path d="M5 3h14v18H5z"></path><path d="M5 9h14M5 15h14M12 3v18"></path>',
    poster: '<path d="M6 3h12v18H6z"></path><path d="M9 7h6M9 11h6M9 15h4"></path>',
    tools: '<path d="M14 6a4 4 0 0 0-5 5L3 17l4 4 6-6a4 4 0 0 0 5-5l-3 3-2-2z"></path><path d="m15 5 4-2 2 2-2 4"></path>'
  };

  function addSceneIcons() {
    var sceneLinks = document.querySelectorAll('#sceneList .scene');
    for (var i = 0; i < sceneLinks.length; i++) {
      var sceneLink = sceneLinks[i];
      if (sceneLink.querySelector('.scene-icon')) continue;
      var iconType = SCENE_ICON_TYPES[sceneLink.getAttribute('data-id')] || 'door';
      var icon = document.createElement('span');
      icon.className = 'scene-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">' + SCENE_ICON_PATHS[iconType] + '</svg>';
      var text = sceneLink.querySelector('.text');
      sceneLink.insertBefore(icon, text);
    }
  }

  addSceneIcons();
  var autorotateToggleElement = document.querySelector('#autorotateToggle');
  var autoTourToggleElement = document.querySelector('#autoTourToggle');
  var gyroscopeToggleElement = document.querySelector('#gyroscopeToggle');
  var fullscreenToggleElement = document.querySelector('#fullscreenToggle');
  var gyroscopeEnabled = false;
  var gyroscopeCalibration = null;
  var presentationDisplayQuery = window.matchMedia ? window.matchMedia('(min-width: 1440px) and (min-height: 800px)') : null;
  var presentationMenuTimer = null;
  var autoTourActive = false;
  var autoTourTimer = null;
  var autoTourAnimation = null;
  var autoTourOpenedHotspot = null;
  var autoTourHotspots = {};
  var autoTourHotspotIndex = 0;

  function isPresentationDisplay() {
    return Boolean(presentationDisplayQuery && presentationDisplayQuery.matches && !document.body.classList.contains('mobile'));
  }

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
      { cubeMapPreviewUrl: urlPrefix + "/" + data.id + "/preview-low.jpg" });
    // Every scene first paints an ultra-light 64px-per-face preview (about 4 KB).
    // Then Marzipano refines the visible area through the regular tile pyramid.
    // On 2G or data-saver mode, stop at the 256px fallback; on 3G, stop at
    // the 512px intermediate level; high definition remains for stronger links.
    var panoramaLevels = isPresentationDisplay() && hasFastLocalConnection() ? data.levels :
      (hasVeryConstrainedConnection() ? data.levels.slice(0, 1) :
        (hasConstrainedConnection() ? data.levels.slice(0, 2) : data.levels));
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
      if (!autoTourHotspots[data.id]) autoTourHotspots[data.id] = [];
      autoTourHotspots[data.id].push({ hotspot: hotspot, element: element });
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
  if (autoTourToggleElement) {
    autoTourToggleElement.addEventListener('click', toggleAutoTour);
    updateAutoTourButton();
  }
  panoElement.addEventListener('pointerdown', function() {
    if (autoTourActive) stopAutoTour();
  });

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

  function updatePresentationMode() {
    clearTimeout(presentationMenuTimer);
    if (isPresentationDisplay()) {
      document.body.classList.add('presentation-display');
      showSceneList();
    } else {
      document.body.classList.remove('presentation-display');
    }
  }

  if (presentationDisplayQuery) {
    if (presentationDisplayQuery.addEventListener) {
      presentationDisplayQuery.addEventListener('change', updatePresentationMode);
    } else {
      presentationDisplayQuery.addListener(updatePresentationMode);
    }
  }
  sceneListElement.addEventListener('mouseenter', function() {
    clearTimeout(presentationMenuTimer);
  });
  sceneListElement.addEventListener('mouseleave', schedulePresentationMenuHide);
  updatePresentationMode();

  // Set handler for scene switch.
  scenes.forEach(function(scene) {
    var el = document.querySelector('#sceneList .scene[data-id="' + scene.data.id + '"]');
    if (el) {
      el.addEventListener('click', function() {
        if (autoTourActive) stopAutoTour();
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
    if (lang === 'fr' && typeof sceneData.nameFr === 'string' && sceneData.nameFr.trim() !== '') {
      return sceneData.nameFr.trim();
    }
    var localizedName = sceneData['name_' + lang];
    if (typeof localizedName === 'string' && localizedName.trim() !== '') {
      return localizedName.trim();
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
      var englishValue = source[field + '_en'] || source[field];
      if (field === 'title' && FRENCH_EXHIBIT_TITLES[englishValue]) {
        return FRENCH_EXHIBIT_TITLES[englishValue];
      }
      if (field === 'text' && FRENCH_EXHIBIT_TEXTS[englishValue]) {
        return FRENCH_EXHIBIT_TEXTS[englishValue];
      }
      // French content must be explicitly translated. The English fallback below
      // only protects against incomplete future data.
    }
    if (lang !== 'ro') {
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
    if (!autoTourActive) startAutorotate();
    updateSceneName(scene);
    updateSceneList(scene);
    schedulePanoramaPreload(scene);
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
    schedulePresentationMenuHide();
  }

  function hideSceneList() {
    sceneListElement.classList.remove('enabled');
    sceneListToggleElement.classList.remove('enabled');
    clearTimeout(presentationMenuTimer);
  }

  function toggleSceneList() {
    sceneListElement.classList.toggle('enabled');
    sceneListToggleElement.classList.toggle('enabled');
    if (sceneListElement.classList.contains('enabled')) {
      schedulePresentationMenuHide();
    } else {
      clearTimeout(presentationMenuTimer);
    }
  }

  function schedulePresentationMenuHide() {
    clearTimeout(presentationMenuTimer);
    if (!isPresentationDisplay()) {
      return;
    }
    presentationMenuTimer = setTimeout(function() {
      hideSceneList();
    }, 5500);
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

  function getAutoTourLabel() {
    var labels = {
      fr: autoTourActive ? 'Arrêter la visite automatique' : 'Démarrer la visite automatique',
      ro: autoTourActive ? 'Oprește turul automat' : 'Pornește turul automat',
      en: autoTourActive ? 'Stop automatic tour' : 'Start automatic tour'
    };
    return labels[currentLang] || labels.en;
  }

  function updateAutoTourButton() {
    if (!autoTourToggleElement) return;
    autoTourToggleElement.classList.toggle('enabled', autoTourActive);
    autoTourToggleElement.setAttribute('aria-pressed', autoTourActive ? 'true' : 'false');
    autoTourToggleElement.setAttribute('title', getAutoTourLabel());
    autoTourToggleElement.setAttribute('aria-label', getAutoTourLabel());
  }

  function animateAutoTourView(view, target, duration, done) {
    if (!view) return;
    if (autoTourAnimation) cancelAnimationFrame(autoTourAnimation);
    var start = view.parameters();
    var destination = view.normalizeToClosest({ yaw: target.yaw, pitch: target.pitch });
    destination.fov = target.fov || start.fov;
    var startedAt = Date.now();
    function frame() {
      if (!autoTourActive) return;
      var progress = Math.min(1, (Date.now() - startedAt) / duration);
      var eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      view.setParameters({
        yaw: start.yaw + (destination.yaw - start.yaw) * eased,
        pitch: start.pitch + (destination.pitch - start.pitch) * eased,
        fov: start.fov + (destination.fov - start.fov) * eased
      });
      if (progress < 1) {
        autoTourAnimation = requestAnimationFrame(frame);
      } else if (done) {
        autoTourAnimation = null;
        done();
      }
    }
    autoTourAnimation = requestAnimationFrame(frame);
  }

  function animateAutoTourFullTurn(view, done) {
    if (!view) return;
    if (autoTourAnimation) cancelAnimationFrame(autoTourAnimation);
    var start = view.parameters();
    var startedAt = Date.now();
    var duration = 8200;
    function frame() {
      if (!autoTourActive) return;
      var progress = Math.min(1, (Date.now() - startedAt) / duration);
      var eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      view.setParameters({ yaw: start.yaw + Math.PI * 2 * eased, pitch: start.pitch, fov: start.fov });
      if (progress < 1) {
        autoTourAnimation = requestAnimationFrame(frame);
      } else {
        autoTourAnimation = null;
        if (done) done();
      }
    }
    autoTourAnimation = requestAnimationFrame(frame);
  }

  function closeAutoTourHotspot() {
    if (!autoTourOpenedHotspot) return;
    var entry = autoTourOpenedHotspot;
    entry.element.classList.remove('auto-tour-hotspot-open');
    entry.element.classList.remove('auto-tour-hotspot-focus');
    if (/^T\s*\d*:/i.test(entry.hotspot.title || '') || /^V\s*\d*:/i.test(entry.hotspot.title || '')) {
      pdfCloseModal();
    } else if (/^I\s*\d*:/i.test(entry.hotspot.title || '')) {
      itemCloseModal();
    } else if (/^P\s*\d*:/i.test(entry.hotspot.title || '')) {
      picCloseModal();
    } else if (entry.infoHeader) {
      entry.infoHeader.click();
    }
    autoTourOpenedHotspot = null;
  }

  function openAutoTourHotspot(entry) {
    if (!entry || !autoTourActive) return;
    autoTourOpenedHotspot = entry;
    entry.element.classList.add('auto-tour-hotspot-focus');
    var title = entry.hotspot.title || '';
    if (/^T\s*\d*:/i.test(title) || /^V\s*\d*:/i.test(title)) {
      pdfOpenModal(entry.hotspot);
    } else if (/^I\s*\d*:/i.test(title)) {
      itemOpenModal(entry.hotspot);
    } else if (/^P\s*\d*:/i.test(title)) {
      picOpenModal(entry.hotspot);
    } else if (/^C\s*\d*:/i.test(title)) {
      entry.element.classList.add('auto-tour-hotspot-open');
    } else {
      entry.infoHeader = entry.element.querySelector('.info-hotspot-header');
      if (entry.infoHeader) entry.infoHeader.click();
    }
  }

  function autoTourAdvance() {
    if (!autoTourActive || !activeScene) return;
    closeAutoTourHotspot();
    var currentIndex = scenes.indexOf(activeScene);
    var nextScene = scenes[(currentIndex + 1) % scenes.length];
    var navigationHotspot = null;
    var links = activeScene.data.linkHotspots || [];
    for (var i = 0; i < links.length; i++) {
      if (links[i].target === nextScene.data.id) {
        navigationHotspot = links[i];
        break;
      }
    }
    var continueToNextScene = function() {
      if (!autoTourActive) return;
      switchScene(nextScene);
      autoTourTimer = setTimeout(runAutoTourScene, 1200);
    };
    if (navigationHotspot) {
      animateAutoTourView(activeScene.view, navigationHotspot, 1800, function() {
        autoTourTimer = setTimeout(continueToNextScene, 650);
      });
    } else {
      autoTourTimer = setTimeout(continueToNextScene, 650);
    }
  }

  function runAutoTourHotspot() {
    if (!autoTourActive || !activeScene) return;
    var hotspots = autoTourHotspots[activeScene.data.id] || [];
    if (autoTourHotspotIndex >= hotspots.length) {
      autoTourTimer = setTimeout(autoTourAdvance, 700);
      return;
    }
    var entry = hotspots[autoTourHotspotIndex];
    animateAutoTourView(activeScene.view, entry.hotspot, 1500, function() {
      if (!autoTourActive) return;
      openAutoTourHotspot(entry);
      autoTourTimer = setTimeout(function() {
        closeAutoTourHotspot();
        autoTourHotspotIndex += 1;
        autoTourTimer = setTimeout(runAutoTourHotspot, 450);
      }, 4400);
    });
  }

  function runAutoTourScene() {
    if (!autoTourActive || !activeScene) return;
    autoTourHotspotIndex = 0;
    // A full slow rotation makes every point in the room discoverable before
    // opening them one by one.
    animateAutoTourFullTurn(activeScene.view, function() {
      if (!autoTourActive) return;
      autoTourTimer = setTimeout(runAutoTourHotspot, 450);
    });
  }

  function startAutoTour() {
    if (!activeScene) return;
    autoTourActive = true;
    stopAutorotate();
    updateAutoTourButton();
    runAutoTourScene();
  }

  function stopAutoTour() {
    autoTourActive = false;
    clearTimeout(autoTourTimer);
    autoTourTimer = null;
    if (autoTourAnimation) cancelAnimationFrame(autoTourAnimation);
    autoTourAnimation = null;
    closeAutoTourHotspot();
    updateAutoTourButton();
    startAutorotate();
  }

  function toggleAutoTour() {
    if (autoTourActive) stopAutoTour(); else startAutoTour();
  }

  function degreesToRadians(degrees) {
    return degrees * Math.PI / 180;
  }

  function normalizeGyroscopeAngle(angle) {
    return ((angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  }

  function getScreenOrientationAngle() {
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
      return window.screen.orientation.angle;
    }
    return typeof window.orientation === 'number' ? window.orientation : 0;
  }

  function multiplyQuaternions(a, b) {
    return {
      x: a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y,
      y: a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z,
      z: a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x,
      w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
    };
  }

  function rotateVectorByQuaternion(vector, quaternion) {
    var ix = quaternion.w * vector.x + quaternion.y * vector.z - quaternion.z * vector.y;
    var iy = quaternion.w * vector.y + quaternion.z * vector.x - quaternion.x * vector.z;
    var iz = quaternion.w * vector.z + quaternion.x * vector.y - quaternion.y * vector.x;
    var iw = -quaternion.x * vector.x - quaternion.y * vector.y - quaternion.z * vector.z;

    return {
      x: ix * quaternion.w + iw * -quaternion.x + iy * -quaternion.z - iz * -quaternion.y,
      y: iy * quaternion.w + iw * -quaternion.y + iz * -quaternion.x - ix * -quaternion.z,
      z: iz * quaternion.w + iw * -quaternion.z + ix * -quaternion.y - iy * -quaternion.x
    };
  }

  function getGyroscopePose(event) {
    if (![event.alpha, event.beta, event.gamma].every(function(value) { return typeof value === 'number'; })) {
      return null;
    }

    // DeviceOrientation reports the physical device axes. Convert them to a
    // world direction, then compensate for portrait/landscape screen rotation.
    // This is the same coordinate conversion used by established WebGL device
    // orientation controls, expressed locally to keep Marzipano dependency-free.
    var beta = degreesToRadians(event.beta);
    var alpha = degreesToRadians(event.alpha);
    var gamma = degreesToRadians(-event.gamma);
    var c1 = Math.cos(beta / 2);
    var c2 = Math.cos(alpha / 2);
    var c3 = Math.cos(gamma / 2);
    var s1 = Math.sin(beta / 2);
    var s2 = Math.sin(alpha / 2);
    var s3 = Math.sin(gamma / 2);
    var deviceQuaternion = {
      x: s1 * c2 * c3 + c1 * s2 * s3,
      y: c1 * s2 * c3 - s1 * c2 * s3,
      z: c1 * c2 * s3 - s1 * s2 * c3,
      w: c1 * c2 * c3 + s1 * s2 * s3
    };
    var cameraAlignment = {
      x: -Math.SQRT1_2,
      y: 0,
      z: 0,
      w: Math.SQRT1_2
    };
    var screenRotation = degreesToRadians(getScreenOrientationAngle());
    var screenAlignment = {
      x: 0,
      y: 0,
      z: Math.sin(-screenRotation / 2),
      w: Math.cos(screenRotation / 2)
    };
    var orientation = multiplyQuaternions(multiplyQuaternions(deviceQuaternion, cameraAlignment), screenAlignment);
    var direction = rotateVectorByQuaternion({ x: 0, y: 0, z: -1 }, orientation);

    return {
      yaw: Math.atan2(direction.x, -direction.z),
      pitch: Math.asin(Math.max(-1, Math.min(1, direction.y)))
    };
  }

  function updateGyroscopeButton() {
    if (!gyroscopeToggleElement) {
      return;
    }
    var ui = UI_TRANSLATIONS[currentLang];
    var label = gyroscopeEnabled ? ui.gyroDisable : ui.gyroEnable;
    gyroscopeToggleElement.classList.toggle('enabled', gyroscopeEnabled);
    gyroscopeToggleElement.setAttribute('aria-pressed', gyroscopeEnabled ? 'true' : 'false');
    gyroscopeToggleElement.setAttribute('aria-label', label);
    gyroscopeToggleElement.setAttribute('title', label);
  }

  function handleGyroscopeOrientation(event) {
    if (!gyroscopeEnabled || !activeScene) {
      return;
    }
    var pose = getGyroscopePose(event);
    if (!pose) {
      return;
    }
    if (!gyroscopeCalibration) {
      gyroscopeCalibration = {
        deviceYaw: pose.yaw,
        devicePitch: pose.pitch,
        yaw: activeScene.view.yaw(),
        pitch: activeScene.view.pitch()
      };
      return;
    }
    activeScene.view.setParameters({
      yaw: normalizeGyroscopeAngle(gyroscopeCalibration.yaw + pose.yaw - gyroscopeCalibration.deviceYaw),
      pitch: gyroscopeCalibration.pitch + pose.pitch - gyroscopeCalibration.devicePitch
    });
  }

  function disableGyroscope() {
    gyroscopeEnabled = false;
    gyroscopeCalibration = null;
    window.removeEventListener('deviceorientation', handleGyroscopeOrientation, true);
    updateGyroscopeButton();
  }

  function enableGyroscope() {
    gyroscopeEnabled = true;
    gyroscopeCalibration = null;
    stopAutorotate();
    window.addEventListener('deviceorientation', handleGyroscopeOrientation, true);
    updateGyroscopeButton();
  }

  function initGyroscopeControl() {
    if (!gyroscopeToggleElement) {
      return;
    }
    if (!window.DeviceOrientationEvent) {
      gyroscopeToggleElement.hidden = true;
      return;
    }
    gyroscopeToggleElement.addEventListener('click', function() {
      if (gyroscopeEnabled) {
        disableGyroscope();
        return;
      }
      var requestPermission = window.DeviceOrientationEvent.requestPermission;
      if (typeof requestPermission === 'function') {
        requestPermission.call(window.DeviceOrientationEvent).then(function(state) {
          if (state === 'granted') {
            enableGyroscope();
          } else {
            window.alert(UI_TRANSLATIONS[currentLang].gyroUnavailable);
          }
        }).catch(function() {
          window.alert(UI_TRANSLATIONS[currentLang].gyroUnavailable);
        });
      } else {
        enableGyroscope();
      }
    });
    var recalibrateGyroscope = function() {
      gyroscopeCalibration = null;
    };
    window.addEventListener('orientationchange', recalibrateGyroscope);
    if (window.screen && window.screen.orientation && window.screen.orientation.addEventListener) {
      window.screen.orientation.addEventListener('change', recalibrateGyroscope);
    }
    updateGyroscopeButton();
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
      if (autoTourActive) stopAutoTour();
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

    // Video hotspots reuse the text/PDF modal with an embedded YouTube player.
    if (hotspot.title && /^V\s*\d*\s*:/i.test(hotspot.title.trim())) {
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
    var ui = UI_TRANSLATIONS[lang] || UI_TRANSLATIONS.en;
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

  function populateLanguageSelect(select) {
    if (!select || select.options.length) return;
    Object.keys(SUPPORTED_LANGUAGES).forEach(function(code) {
      var option = document.createElement('option');
      option.value = code;
      option.textContent = SUPPORTED_LANGUAGES[code];
      select.appendChild(option);
    });
    select.value = currentLang;
  }

  function splashInitModal() {
    var splash = document.getElementById('splash-modal');
    if (!splash) {
      return;
    }
    var select = document.getElementById('splash-language-select');
    var startButton = document.getElementById('splash-start');
    populateLanguageSelect(select);
    if (select) select.addEventListener('change', function() { langSetLanguage(select.value); });
    if (startButton) startButton.addEventListener('click', function() { splash.classList.add('splash-hidden'); });
    stopTouchAndScrollEventPropagation(splash);
    splashUpdateContent(currentLang);
  }

  function langInitSwitcher() {
    var switcher = document.getElementById('lang-switcher');
    if (!switcher) {
      return;
    }
    var select = document.getElementById('language-select');
    var toggle = document.getElementById('language-toggle');
    var menu = document.getElementById('language-menu');
    populateLanguageSelect(select);
    if (toggle && menu) {
      toggle.addEventListener('click', function(event) {
        event.stopPropagation();
        var isOpen = menu.hidden === false;
        menu.hidden = isOpen;
        toggle.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
      });
    }
    if (select) select.addEventListener('change', function() {
      langSetLanguage(select.value);
      if (menu) menu.hidden = true;
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
    });
    stopTouchAndScrollEventPropagation(switcher);
    langSetLanguage(currentLang);
  }

  function langSetLanguage(lang) {
    if (!SUPPORTED_LANGUAGES[lang]) {
      return;
    }
    currentLang = lang;
    document.documentElement.lang = lang;
    // Keep the panorama's coordinate system left-to-right. Applying dir="rtl"
    // to the root element changes Marzipano's absolute hotspot positioning.
    document.documentElement.dir = 'ltr';
    document.body.classList.toggle('rtl-language', Boolean(RTL_LANGUAGES[lang]));

    var switcher = document.getElementById('lang-switcher');
    if (switcher) {
      var switcherSelect = document.getElementById('language-select');
      if (switcherSelect) switcherSelect.value = lang;
      var currentLabel = document.getElementById('language-current');
      if (currentLabel) currentLabel.textContent = SUPPORTED_LANGUAGES[lang];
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

    var ui = UI_TRANSLATIONS[lang] || UI_TRANSLATIONS.en;
    updateAutoTourButton();
    updateGyroscopeButton();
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
      item.ctaTextEl.textContent = item.hotspot.youtube ? ui.ctaVideo : ui.cta;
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
        picCloseBtn.setAttribute('title', getUi(lang).close);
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

  function usesTouchInterface() {
    return document.body.classList.contains('touch') ||
      (window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches);
  }

  function showTouchTooltip(wrapper, tooltip) {
    var expanded = document.querySelectorAll('.hotspot.touch-tooltip-visible');
    for (var i = 0; i < expanded.length; i++) {
      if (expanded[i] !== wrapper) expanded[i].classList.remove('touch-tooltip-visible');
    }
    wrapper.classList.add('touch-tooltip-visible');
    positionTooltipSmart(wrapper, tooltip);
  }

  function txtCreateHotspot(hotspot) {
    var wrapper = document.createElement('div');
    wrapper.classList.add('hotspot');
    wrapper.classList.add('txt-hotspot');

    // Cercle avec icone document ou lecture video blanche SVG
    var circle = document.createElement('div');
    circle.classList.add('txt-hotspot-circle');
    circle.innerHTML = hotspot.youtube ?
      '<svg class="txt-hotspot-icon" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="3" y="5" width="18" height="14" rx="3"></rect><path d="M10 9l5 3-5 3z"></path>' +
      '</svg>' :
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
    ctaTextEl.textContent = hotspot.youtube ? UI_TRANSLATIONS[currentLang].ctaVideo : UI_TRANSLATIONS[currentLang].cta;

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

    // On tactile, le premier toucher révèle la fiche; le second ouvre le document.
    wrapper.addEventListener('click', function(event) {
      event.stopPropagation();
      if (usesTouchInterface() && !wrapper.classList.contains('touch-tooltip-visible')) {
        event.preventDefault();
        showTouchTooltip(wrapper, tooltip);
        return;
      }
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
      newTabEl.setAttribute('aria-label', ui.openNewTab);
    }
    if (closeBtn) {
      closeBtn.setAttribute('title', ui.close);
    }

    var videoId = typeof hotspot.youtube === 'string' ? hotspot.youtube.trim() : '';
    var pdfUrl = hotspot.pdf;
    if (videoId) {
      var videoUrl = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(videoId) + '?autoplay=1&rel=0';
      frameEl.src = videoUrl;
      frameEl.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
      frameEl.setAttribute('allowfullscreen', '');
      frameEl.style.display = 'block';
      fallbackEl.style.display = 'none';
      newTabEl.href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(videoId);
      newTabEl.style.display = 'inline-block';
    } else if (pdfUrl && typeof pdfUrl === 'string' && pdfUrl.trim() !== '') {
      frameEl.removeAttribute('allow');
      frameEl.removeAttribute('allowfullscreen');
      // Ask compatible PDF viewers to fit the page width, especially in the
      // constrained iframe on phones. The original URL remains available.
      frameEl.src = pdfUrl + '#view=FitH&zoom=page-width';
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

  function getLowPolyModelPath(modelPath) {
    return LOW_POLY_MODELS[modelPath] || '';
  }

  // Keep the archival images untouched for the modal, but use a compact WebP
  // derivative for hover cards and thumbnail grids whenever it is available.
  function getPreviewImageSource(source) {
    if (typeof source !== 'string') {
      return source;
    }
    var match = source.match(/^(assets\/items|pictures)\/([^/]+)\.(png|jpe?g)$/i);
    if (!match) {
      return source;
    }
    var group = match[1] === 'assets/items' ? 'items' : 'pictures';
    return 'assets/previews/' + group + '/' + match[2] + '.webp';
  }

  function setPreviewImageSource(image, source) {
    var previewSource = getPreviewImageSource(source);
    image.src = previewSource;
    if (previewSource !== source) {
      image.addEventListener('error', function() {
        image.src = source;
      }, { once: true });
    }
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
      setPreviewImageSource(previewImg, objects[0].images[0].src);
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
          var lowPolySource = model.dataset.lowPolyModelSrc;
          var highDefinitionSource = model.dataset.modelSrc;
          if (lowPolySource) {
            model.addEventListener('load', function loadHighDefinitionModel() {
              if (model.dataset.modelSrc === highDefinitionSource) {
                model.setAttribute('src', highDefinitionSource);
              }
            }, { once: true });
            model.setAttribute('src', lowPolySource);
          } else {
            model.setAttribute('src', highDefinitionSource);
          }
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
          setPreviewImageSource(thumbImg, images[imgIdx].src);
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
      model.dataset.lowPolyModelSrc = getLowPolyModelPath(model.dataset.modelSrc);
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
      setPreviewImageSource(gridImg, imageUrls[j]);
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
      if (usesTouchInterface() && !wrapper.classList.contains('touch-tooltip-visible')) {
        event.preventDefault();
        showTouchTooltip(wrapper, tooltip);
        return;
      }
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
          images.push({ src: imgItem });
        } else if (imgItem && typeof imgItem.src === 'string') {
          var normalizedImage = { src: imgItem.src };
          Object.keys(imgItem).forEach(function(key) {
            if (key.indexOf('desc_') === 0) normalizedImage[key] = imgItem[key];
          });
          images.push(normalizedImage);
        }
      }
    } else if (hotspot.image && typeof hotspot.image === 'string' && hotspot.image.trim() !== '') {
      images.push({ src: hotspot.image });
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
          zoomBtn.setAttribute('title', getUi(currentLang).picZoomOut);
          zoomBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" stroke="#ffffff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
            '<circle cx="11" cy="11" r="8"></circle>' +
            '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
            '<line x1="8" y1="11" x2="14" y2="11"></line>' +
            '</svg>';
        } else {
          zoomBtn.classList.remove('zoomed');
          zoomBtn.setAttribute('title', getUi(currentLang).picZoomIn);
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
      zoomBtn.setAttribute('title', getUi(currentLang).picZoomIn);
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

    wrapper.addEventListener('click', function(event) {
      event.stopPropagation();
      if (!usesTouchInterface()) return;
      if (wrapper.classList.contains('touch-tooltip-visible')) {
        wrapper.classList.remove('touch-tooltip-visible');
      } else {
        showTouchTooltip(wrapper, tooltip);
      }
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
    initGyroscopeControl();
    initNetworkAwareness();
    registerOfflineCache();
    switchScene(scenes[0]);
  }

})();
