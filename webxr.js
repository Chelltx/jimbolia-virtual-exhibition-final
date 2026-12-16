/* Immersive 360° mode. The classic Marzipano viewer remains the fallback. */
(function () {
  'use strict';

  var button = document.getElementById('webxrToggle');
  if (!button || !navigator.xr) return;

  var activeScene = null;
  var session = null;
  var renderer = null;
  var scene = null;
  var camera = null;
  var panorama = null;
  var THREE = null;

  navigator.xr.isSessionSupported('immersive-vr').then(function (supported) {
    if (supported) button.hidden = false;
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
    var loader = new THREE.CubeTextureLoader();
    panorama = loader.load(textureUrls(sceneData));
    scene.background = panorama;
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
