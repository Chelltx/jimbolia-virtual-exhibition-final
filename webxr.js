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
  var panorama = null;
  var panoramaMesh = null;
  var THREE = null;
  var hotspotGroup = null;
  var controller = null;
  var raycaster = null;

  navigator.xr.isSessionSupported('immersive-vr').then(function (supported) {
    if (!supported) {
      button.textContent = 'WebXR indisponible';
      button.disabled = true;
      button.title = 'Ce navigateur ne propose pas de session VR immersive';
    }
  }).catch(function () {});

  function loadThree() {
    return import('https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js');
  }

  function textureUrls(sceneData) {
    var base = 'tiles/' + sceneData.id + '/1/';
    // Marzipano cube-map face names are compatible with Three.js after this ordering.
    return ['r', 'l', 'u', 'd', 'f', 'b'].map(function (face) {
      return base + face + '/0/0.jpg';
    });
  }

  function buildScene(sceneData) {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
    var loader = new THREE.TextureLoader();
    var materials = textureUrls(sceneData).map(function (url) {
      var texture = loader.load(url);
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
    if (!THREE) THREE = await loadThree();
    buildScene(activeScene);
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
      button.textContent = 'Entrer en VR';
    });
    button.textContent = 'Quitter la VR';
    renderer.setAnimationLoop(render);
  }

  button.addEventListener('click', function () { enter().catch(function (error) {
    console.error('WebXR unavailable:', error);
  }); });

  window.webxrTour = {
    setScene: function (sceneData) {
      activeScene = sceneData;
      if (session && THREE) buildScene(sceneData);
    }
  };
}());
