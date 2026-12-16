/* Immersive 360° mode. The classic Marzipano viewer remains the fallback. */
(function () {
  'use strict';

  var button = document.getElementById('webxrToggle');
  if (!button) return;

  // Keep the control visible so desktop users can see whether WebXR is ready.
  if (!navigator.xr) {
    button.textContent = 'WebXR indisponible';
    button.disabled = true;
    button.title = 'Activez l’émulation WebXR dans Chrome DevTools ou utilisez un casque compatible';
    return;
  }

  var activeScene = null;
  var session = null;
  var renderer = null;
  var scene = null;
  var camera = null;
  var panoramaMesh = null;
  var THREE = null;
  var hotspotGroup = null;
  var controller = null;
  var raycaster = null;
  var panoramaCache = new Map();
  var maxCachedPanoramas = 2;
  var immersiveVrSupported = false;

  navigator.xr.isSessionSupported('immersive-vr').then(function (supported) {
    immersiveVrSupported = supported;
    if (!supported) {
      button.textContent = 'Activez l’émulateur WebXR';
      button.disabled = true;
      button.title = 'Activez un casque virtuel dans IWER puis rechargez cette page';
    }
  }).catch(function () {
    button.textContent = 'WebXR indisponible';
    button.disabled = true;
  });

  function loadThree() {
    return import('https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js');
  }

  function loadImage(url) {
    return new Promise(function(resolve, reject) {
      var image = new Image();
      image.onload = function() { resolve(image); };
      image.onerror = function() { reject(new Error('Panorama tile unavailable: ' + url)); };
      image.src = url;
    });
  }

  function loadPanoramaFaces(sceneData) {
    if (panoramaCache.has(sceneData.id)) return Promise.resolve(panoramaCache.get(sceneData.id));

    var levelIndex = sceneData.levels.length - 1;
    var level = sceneData.levels[levelIndex];
    var gridSize = Math.ceil(level.size / level.tileSize);
    var faces = ['r', 'l', 'u', 'd', 'f', 'b'];
    var facePromises = faces.map(function(face) {
      var canvas = document.createElement('canvas');
      canvas.width = level.size;
      canvas.height = level.size;
      var context = canvas.getContext('2d');
      var tiles = [];
      for (var y = 0; y < gridSize; y++) {
        for (var x = 0; x < gridSize; x++) {
          (function(tileX, tileY) {
            var url = 'tiles/' + sceneData.id + '/' + levelIndex + '/' + face + '/' + tileY + '/' + tileX + '.jpg';
            tiles.push(loadImage(url).then(function(image) {
              context.drawImage(image, tileX * level.tileSize, tileY * level.tileSize);
            }));
          }(x, y));
        }
      }
      return Promise.all(tiles).then(function() { return canvas; });
    });

    return Promise.all(facePromises).then(function(canvases) {
      panoramaCache.set(sceneData.id, canvases);
      while (panoramaCache.size > maxCachedPanoramas) {
        panoramaCache.delete(panoramaCache.keys().next().value);
      }
      return canvases;
    });
  }

  async function buildScene(sceneData) {
    var canvases = await loadPanoramaFaces(sceneData);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
    var materials = canvases.map(function(canvas) {
      var texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide });
    });
    panoramaMesh = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), materials);
    // The camera is inside this mesh. Its center is behind the near plane, so
    // Three.js must not remove it during frustum culling.
    panoramaMesh.frustumCulled = false;
    scene.add(panoramaMesh);
    hotspotGroup = new THREE.Group();
    scene.add(hotspotGroup);
    sceneData.linkHotspots.forEach(function (hotspot) {
      var marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xf5c28a, depthTest: false })
      );
      var radius = 4.5;
      var horizontal = Math.cos(hotspot.pitch) * radius;
      marker.position.set(
        Math.sin(hotspot.yaw) * horizontal,
        Math.sin(hotspot.pitch) * radius,
        -Math.cos(hotspot.yaw) * horizontal
      );
      marker.renderOrder = 10;
      marker.userData.target = hotspot.target;
      hotspotGroup.add(marker);
    });
    if (controller) scene.add(controller);
  }

  function render() {
    if (renderer && session) renderer.render(scene, camera);
  }

  async function enter() {
    if (session) {
      await session.end();
      return;
    }
    if (!activeScene) return;
    immersiveVrSupported = await navigator.xr.isSessionSupported('immersive-vr');
    if (!immersiveVrSupported) {
      button.textContent = 'Activez l’émulateur WebXR';
      button.disabled = true;
      button.title = 'IWER ne fournit pas encore de casque VR virtuel à cette page';
      return;
    }
    if (!THREE) THREE = await loadThree();
    button.disabled = true;
    button.textContent = 'Chargement de la VR…';
    await buildScene(activeScene);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.xr.enabled = true;
    document.body.appendChild(renderer.domElement);
    raycaster = new THREE.Raycaster();
    controller = renderer.xr.getController(0);
    controller.addEventListener('select', function () {
      if (!hotspotGroup) return;
      raycaster.setFromXRController(controller);
      var hits = raycaster.intersectObjects(hotspotGroup.children, false);
      if (hits.length && window.webxrNavigateTo) {
        window.webxrNavigateTo(hits[0].object.userData.target);
      }
    });
    scene.add(controller);
    session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
    renderer.xr.setSession(session);
    session.addEventListener('end', function () {
      session = null;
      if (renderer && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      if (renderer) renderer.dispose();
      renderer = null;
      button.disabled = false;
      button.textContent = 'Entrer en VR';
    });
    button.disabled = false;
    button.textContent = 'Quitter la VR';
    renderer.setAnimationLoop(render);
  }

  button.addEventListener('click', function () { enter().catch(function (error) {
    button.disabled = false;
    button.textContent = 'Entrer en VR';
    console.error('WebXR unavailable:', error);
  }); });

  window.webxrTour = {
    setScene: function (sceneData) {
      activeScene = sceneData;
      if (session && THREE) {
        buildScene(sceneData).catch(function(error) {
          console.error('WebXR panorama update failed:', error);
        });
      }
    }
  };
}());
