/**
 * QUANTBET TERMINAL v2.0 — UNIVERSO 3D INTERACTIVO (THREE.JS WEBGL)
 * - Constelación cuantitativa oro/esmeralda + poliedro holográfico flotante
 * - Reacciona en tiempo real al giroscopio, cursor y scroll vertical
 * - GPU-safe: cap pixelRatio 1.5, pausa en segundo plano y respeto total a ECO
 */

(function () {
  const bg = {
    renderer: null,
    scene: null,
    camera: null,
    group: null,
    coreMesh: null,
    outerRing: null,
    particles: null,
    canvas: null,
    rafId: null,
    running: false,
    targetX: 0,
    targetY: 0,
    currX: 0,
    currY: 0,
    scrollTarget: 0,
    scrollCurr: 0,
    pulseEnergy: 0,
    baseBeta: null,
    baseGamma: null
  };

  function isEcoActive() {
    return document.body.classList.contains('eco-mode') ||
      (window.QuantMotion && window.QuantMotion.isEco());
  }

  function initWebGL() {
    if (typeof window.THREE === 'undefined') return;

    try {
      const canvas = document.createElement('canvas');
      canvas.id = 'webgl-bg-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.insertBefore(canvas, document.body.firstChild);
      bg.canvas = canvas;

      const renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power'
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(window.innerWidth, window.innerHeight);
      bg.renderer = renderer;

      const scene = new THREE.Scene();
      bg.scene = scene;

      const camera = new THREE.PerspectiveCamera(
        52,
        window.innerWidth / window.innerHeight,
        0.1,
        100
      );
      camera.position.z = 16;
      bg.camera = camera;

      const group = new THREE.Group();
      scene.add(group);
      bg.group = group;

      // 1) Poliedro Cuantitativo Holográfico (superior derecha, estética FinTech)
      const icoGeo = new THREE.IcosahedronGeometry(3.4, 1);
      const wireGeo = new THREE.WireframeGeometry(icoGeo);
      const wireMat = new THREE.LineBasicMaterial({
        color: 0xDFC066,
        transparent: true,
        opacity: 0.22
      });
      const coreMesh = new THREE.LineSegments(wireGeo, wireMat);
      coreMesh.position.set(2.8, 3.2, -3.5);
      group.add(coreMesh);
      bg.coreMesh = coreMesh;

      // 2) Anillo Orbital Esmeralda inclinado
      const ringGeo = new THREE.TorusGeometry(4.6, 0.02, 8, 72);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x00E676,
        transparent: true,
        opacity: 0.24
      });
      const outerRing = new THREE.Mesh(ringGeo, ringMat);
      outerRing.position.set(2.8, 3.2, -3.5);
      outerRing.rotation.x = Math.PI * 0.38;
      outerRing.rotation.y = Math.PI * 0.18;
      group.add(outerRing);
      bg.outerRing = outerRing;

      // 3) Constelación de Nodos 3D (Oro y Esmeralda) + Red de Conexiones
      const nodeCount = window.innerWidth < 600 ? 75 : 115;
      const positions = new Float32Array(nodeCount * 3);
      const colors = new Float32Array(nodeCount * 3);
      const nodes = [];

      const cGold = new THREE.Color(0xDFC066);
      const cEmerald = new THREE.Color(0x00E676);
      const cSteel = new THREE.Color(0x526580);

      for (let i = 0; i < nodeCount; i++) {
        const x = (Math.random() - 0.5) * 24;
        const y = (Math.random() - 0.5) * 26;
        const z = (Math.random() - 0.5) * 14 - 2;
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;
        nodes.push({ x, y, z });

        const pickColor = i % 5 === 0 ? cGold : (i % 3 === 0 ? cEmerald : cSteel);
        colors[i * 3] = pickColor.r;
        colors[i * 3 + 1] = pickColor.g;
        colors[i * 3 + 2] = pickColor.b;
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const pMat = new THREE.PointsMaterial({
        size: 0.14,
        vertexColors: true,
        transparent: true,
        opacity: 0.78
      });
      const particles = new THREE.Points(pGeo, pMat);
      group.add(particles);
      bg.particles = particles;

      // Conexiones finas entre nodos cercanos (efecto red cuantitativa)
      const lineVerts = [];
      const maxDistSq = 12.5;
      for (let i = 0; i < nodes.length; i++) {
        let links = 0;
        for (let j = i + 1; j < nodes.length && links < 2; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dz = nodes[i].z - nodes[j].z;
          if ((dx * dx + dy * dy + dz * dz) < maxDistSq) {
            lineVerts.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[j].x, nodes[j].y, nodes[j].z);
            links++;
          }
        }
      }

      if (lineVerts.length) {
        const lGeo = new THREE.BufferGeometry();
        lGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
        const lMat = new THREE.LineBasicMaterial({
          color: 0x00E676,
          transparent: true,
          opacity: 0.10
        });
        group.add(new THREE.LineSegments(lGeo, lMat));
      }

      bindInputs();
      observeEcoToggle();
      if (!isEcoActive()) startLoop();
    } catch (e) {
      // Degradación limpia si el navegador no soporta WebGL
    }
  }

  function bindInputs() {
    window.addEventListener('resize', () => {
      if (!bg.renderer || !bg.camera) return;
      bg.camera.aspect = window.innerWidth / window.innerHeight;
      bg.camera.updateProjectionMatrix();
      bg.renderer.setSize(window.innerWidth, window.innerHeight);
    }, { passive: true });

    window.addEventListener('scroll', () => {
      bg.scrollTarget = window.scrollY * 0.0014;
    }, { passive: true });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      bg.targetX = (e.clientX / window.innerWidth - 0.5) * 2.2;
      bg.targetY = (e.clientY / window.innerHeight - 0.5) * 1.8;
    }, { passive: true });

    window.addEventListener('deviceorientation', (e) => {
      if (e.beta === null || e.gamma === null || isEcoActive()) return;
      if (bg.baseBeta === null) {
        bg.baseBeta = e.beta;
        bg.baseGamma = e.gamma;
      }
      const dG = Math.max(-25, Math.min(25, e.gamma - bg.baseGamma));
      const dB = Math.max(-25, Math.min(25, e.beta - bg.baseBeta));
      bg.targetX = dG * 0.09;
      bg.targetY = dB * 0.07;
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else if (!isEcoActive()) startLoop();
    });
  }

  function observeEcoToggle() {
    const obs = new MutationObserver(() => {
      if (isEcoActive()) stopLoop();
      else startLoop();
    });
    obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  function startLoop() {
    if (bg.running || !bg.renderer) return;
    bg.running = true;

    const animate = () => {
      if (!bg.running || document.hidden || isEcoActive()) {
        bg.running = false;
        bg.rafId = null;
        return;
      }

      bg.currX += (bg.targetX - bg.currX) * 0.045;
      bg.currY += (bg.targetY - bg.currY) * 0.045;
      bg.scrollCurr += (bg.scrollTarget - bg.scrollCurr) * 0.07;
      bg.pulseEnergy *= 0.94;

      const boost = 1 + bg.pulseEnergy * 4.5;

      if (bg.coreMesh) {
        bg.coreMesh.rotation.x += 0.0018 * boost;
        bg.coreMesh.rotation.y += 0.0026 * boost;
      }
      if (bg.outerRing) {
        bg.outerRing.rotation.z -= 0.0032 * boost;
      }
      if (bg.group) {
        bg.group.rotation.y = bg.currX * 0.24 + bg.scrollCurr * 0.55;
        bg.group.rotation.x = bg.currY * 0.18 + bg.scrollCurr * 0.25;
      }

      bg.renderer.render(bg.scene, bg.camera);
      bg.rafId = requestAnimationFrame(animate);
    };

    bg.rafId = requestAnimationFrame(animate);
  }

  function stopLoop() {
    bg.running = false;
    if (bg.rafId) {
      cancelAnimationFrame(bg.rafId);
      bg.rafId = null;
    }
  }

  function pulse(hexColor) {
    if (isEcoActive() || !bg.coreMesh) return;
    bg.pulseEnergy = 1.0;
    if (hexColor && bg.coreMesh.material) {
      bg.coreMesh.material.color.setHex(hexColor);
      bg.coreMesh.material.opacity = 0.48;
      setTimeout(() => {
        if (bg.coreMesh && bg.coreMesh.material) {
          bg.coreMesh.material.color.setHex(0xDFC066);
          bg.coreMesh.material.opacity = 0.22;
        }
      }, 950);
    }
  }

  document.addEventListener('DOMContentLoaded', initWebGL);

  window.QuantWebGL = { pulse };
})();