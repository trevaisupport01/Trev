/*
 * TREV AI study buddy in real 3D (three.js r128, loaded by portal-buddy.js).
 * Amara (girl) and Tobi (boy) are built in code with joints for the head,
 * eyes, eyelids, arms and fingers, so they can turn, look at the mouse,
 * blink, breathe, wave, hop, spin and talk.
 *
 *   const buddy = TrevBuddy3D.create(canvas, 'girl' | 'boy');
 *   buddy.update(seconds, lookX, lookY)  // lookX/lookY from -1 to 1, call every frame
 *   buddy.wave(); buddy.hop(); buddy.talk(seconds); buddy.resize(w, h); buddy.dispose();
 */
(() => {
  'use strict';

  const LOOKS = {
    girl: {
      skin: 0x6b3f27, skinShade: 0x55301d, lip: 0x4e2219, hair: 0x18110d, iris: 0x4a2716,
      hoodie: 0x1d1d24, rib: 0x17171c, accent: 0xF2B705, legs: 0x2d3d60, shoeAccent: 0xF2B705,
      platform: 0xF2B705, rim: 0xffd54a, patchBg: '#F2B705', patchInk: '#111111'
    },
    boy: {
      skin: 0x784729, skinShade: 0x5f3720, lip: 0x55301f, hair: 0x17110d, iris: 0x3d2213,
      hoodie: 0xF2B705, rib: 0xdc9f00, accent: 0x1d1d24, legs: 0x3a4152, shoeAccent: 0x8B5CF6,
      platform: 0x8B5CF6, rim: 0xc4b0ff, patchBg: '#1d1d24', patchInk: '#F2B705'
    }
  };

  // Small seeded random so the hair curls look the same every time.
  const seeded = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  const create = (canvas, avatar) => {
    const THREE = window.THREE;
    const look = LOOKS[avatar] || LOOKS.girl;
    const isGirl = avatar !== 'boy';
    const rand = seeded(isGirl ? 7 : 11);

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.NoToneMapping; // keeps the brand yellow and purple true
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);

    const disposables = [];
    const keep = (x) => { disposables.push(x); return x; };
    const color = (hex) => new THREE.Color(hex).convertSRGBToLinear();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 0.75, 0.1, 50);
    camera.position.set(0, 1.75, 10.2);
    camera.lookAt(0, 1.45, 0);

    /* ---- Lighting: a soft studio environment, a warm key with shadows, a coloured rim ---- */
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(10, 32, 16);
    const envCols = [];
    const top = new THREE.Color(0x9a948c), bottom = new THREE.Color(0x2e2620), tmp = new THREE.Color();
    for (let i = 0; i < envGeo.attributes.position.count; i++) {
      const k = (envGeo.attributes.position.getY(i) / 10 + 1) / 2;
      tmp.copy(bottom).lerp(top, k);
      envCols.push(tmp.r, tmp.g, tmp.b);
    }
    envGeo.setAttribute('color', new THREE.Float32BufferAttribute(envCols, 3));
    const envMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(envGeo, envMat));
    const softbox = (x, y, z, w, h, hex, power) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m);
    };
    softbox(4, 5, 6, 5, 4, 0xffffff, 1.6);
    softbox(-6, 3, -4, 3, 5, look.rim, 1.6);
    softbox(-5, 0, 5, 3, 3, 0xdfe8ff, 0.6);
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    envScene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x6b5a48, 0.3));
    const key = new THREE.DirectionalLight(0xfff0dd, 1.05);
    key.position.set(2.2, 5, 4.5);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    Object.assign(key.shadow.camera, { left: -1.8, right: 1.8, top: 3.4, bottom: -0.6, near: 1, far: 14 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    const rim = new THREE.DirectionalLight(look.rim, 1.1);
    rim.position.set(-3, 3.5, -4);
    scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffffff, 0.45);
    rim2.position.set(3.5, 2, -3);
    scene.add(rim2);

    /* ---- Helpers ---- */
    const std = (hex, opts) => keep(new THREE.MeshStandardMaterial(Object.assign({ color: color(hex), roughness: 0.6, metalness: 0 }, opts || {})));
    const phys = (hex, opts) => keep(new THREE.MeshPhysicalMaterial(Object.assign({ color: color(hex), roughness: 0.4, metalness: 0 }, opts || {})));
    const mesh = (geo, material, parent, x, y, z) => {
      const m = new THREE.Mesh(keep(geo), material);
      m.position.set(x || 0, y || 0, z || 0);
      if (parent) parent.add(m);
      return m;
    };
    const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; };
    const sphere = (r, w, h) => new THREE.SphereGeometry(r, w || 32, h || 20);
    const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg || 36);
    // Rounded limb from y=0 (radius r1) down to y=-len (radius r2).
    const limb = (r1, r2, len, seg) => {
      const pts = [];
      for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2); pts.push([Math.max(0.0001, Math.cos(a) * r2), -len + Math.sin(a) * r2]); }
      for (let i = 1; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push([Math.max(0.0001, Math.cos(a) * r1), Math.sin(a) * r1]); }
      return lathe(pts, seg || 20);
    };
    const roundRect = (w, h, r) => {
      const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
      s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
      s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
      s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
      return s;
    };
    const slab = (w, h, d, r, bev) => {
      const g = new THREE.ExtrudeGeometry(roundRect(w, h, r), { depth: d, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 8 });
      g.translate(0, 0, -d / 2);
      return g;
    };
    const tube = (points, radius, seg) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), seg || 24, radius, 8, false);
    const texture = (w, h, draw, srgb, repeat) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = keep(new THREE.CanvasTexture(c));
      if (srgb) t.encoding = THREE.sRGBEncoding;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (repeat) t.repeat.set(repeat[0], repeat[1]);
      t.anisotropy = 4;
      return t;
    };
    const grain = (c, w, h, amount) => {
      const img = c.getImageData(0, 0, w, h), d = img.data;
      for (let i = 0; i < d.length; i += 4) { const n = (rand() - 0.5) * amount; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
      c.putImageData(img, 0, 0);
    };

    // Bump textures: knitted fabric, ribbed cuffs, denim, short hair, curls.
    const knitBump = texture(256, 256, (c, w, h) => {
      c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 6) { c.fillStyle = (x / 6 + y / 6) % 2 ? '#8c8c8c' : '#747474'; c.fillRect(x, y, 5, 5); }
      grain(c, w, h, 40);
    }, false, [6, 3]);
    const ribBump = texture(128, 16, (c, w, h) => {
      for (let x = 0; x < w; x += 4) { c.fillStyle = x % 8 ? '#a0a0a0' : '#505050'; c.fillRect(x, 0, 4, h); }
    }, false, [12, 1]);
    const denimBump = texture(128, 128, (c, w, h) => {
      c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#a8a8a8'; c.lineWidth = 1.5;
      for (let i = -h; i < w; i += 5) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h, h); c.stroke(); }
      grain(c, w, h, 50);
    }, false, [4, 4]);
    const hairBump = texture(256, 256, (c, w, h) => {
      c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) { c.fillStyle = rand() > 0.5 ? '#c0c0c0' : '#404040'; c.beginPath(); c.arc(rand() * w, rand() * h, 1 + rand() * 2.2, 0, Math.PI * 2); c.fill(); }
    }, false, [5, 5]);

    /* ---- Materials ---- */
    const skin = phys(look.skin, { roughness: 0.46, clearcoat: 0.08, clearcoatRoughness: 0.6 });
    const skinShade = std(look.skinShade, { roughness: 0.55 });
    const hair = std(look.hair, { roughness: 0.88, bumpMap: hairBump, bumpScale: 0.012 });
    const curlMat = std(look.hair, { roughness: 0.45, metalness: 0.05 });
    const white = std(0xf8f8f6, { roughness: 0.35 });
    const ink = std(0x121212, { roughness: 0.35 });
    const accent = std(look.accent, { roughness: 0.55 });
    const metal = std(0xd9d9d9, { roughness: 0.25, metalness: 0.9 });
    const gold = std(0xe8b923, { roughness: 0.22, metalness: 1 });
    const rib = std(look.rib, { roughness: 0.85, bumpMap: ribBump, bumpScale: 0.01 });
    let hoodie;
    if (isGirl) {
      const bolts = texture(512, 256, (c, w, h) => {
        c.fillStyle = '#1d1d24'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#F2B705';
        const bolt = (x, y, s, r) => {
          c.save(); c.translate(x, y); c.rotate(r); c.scale(s, s);
          c.beginPath(); c.moveTo(4, -22); c.lineTo(-10, 2); c.lineTo(0, 2); c.lineTo(-6, 22); c.lineTo(10, -4); c.lineTo(0, -4); c.closePath(); c.fill();
          c.restore();
        };
        for (let i = 0; i < 26; i++) bolt((i * 197) % w, 18 + ((i * 89) % (h - 36)), 0.55 + (i % 3) * 0.22, i % 2 ? 0.35 : -0.3);
      }, true);
      hoodie = std(0xffffff, { map: bolts, roughness: 0.82, bumpMap: knitBump, bumpScale: 0.008 });
    } else {
      hoodie = std(look.hoodie, { roughness: 0.82, bumpMap: knitBump, bumpScale: 0.008 });
    }
    const hoodieInner = std(isGirl ? 0x121216 : 0xc98f00, { roughness: 0.9 });
    const denim = std(look.legs, { roughness: 0.85, bumpMap: denimBump, bumpScale: 0.012 });

    /* ---- Platform with a glowing rim and floating sparkles ---- */
    const world = group(scene);
    const platform = mesh(lathe([[0, -0.22], [1.0, -0.22], [1.1, -0.18], [1.13, -0.08], [1.1, -0.02], [1.04, 0], [0, 0]], 64),
      phys(look.platform, { roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15, emissive: color(look.platform), emissiveIntensity: 0.12 }), world);
    platform.receiveShadow = true;
    const inset = mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.012, 64), phys(look.platform, { roughness: 0.5, clearcoat: 0.4, emissive: color(look.rim), emissiveIntensity: 0.08 }), world, 0, 0.006, 0);
    inset.receiveShadow = true;
    const glowRing = mesh(new THREE.TorusGeometry(1.08, 0.022, 10, 80), keep(new THREE.MeshBasicMaterial({ color: color(0xffffff).lerp(color(look.rim), 0.5), toneMapped: false })), world, 0, -0.03, 0);
    glowRing.rotation.x = Math.PI / 2;
    const halo = texture(128, 128, (c, w, h) => {
      const g = c.createRadialGradient(64, 64, 30, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.62, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, false);
    const haloMesh = mesh(new THREE.PlaneGeometry(2.6, 2.6), keep(new THREE.MeshBasicMaterial({ map: halo, color: color(look.rim), transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false })), world, 0, -0.21, 0);
    haloMesh.rotation.x = -Math.PI / 2;
    const sparkMat = keep(new THREE.MeshBasicMaterial({ color: color(0xffffff).lerp(color(look.rim), 0.35), toneMapped: false, transparent: true }));
    const sparks = [];
    for (let i = 0; i < 9; i++) {
      const s = mesh(new THREE.OctahedronGeometry(0.03, 0), sparkMat, world);
      sparks.push({ s, a: (i / 9) * Math.PI * 2, r: 0.95 + rand() * 0.35, h: rand() * 2.4, sp: 0.25 + rand() * 0.35 });
    }

    /* ---- Legs and sneakers ---- */
    const char = group(world);
    const hips = group(char);
    [-1, 1].forEach((s) => {
      const leg = mesh(limb(0.145, 0.12, 0.44, 22), denim, hips, s * 0.17, 0.62, 0);
      leg.scale.set(1, 1, 0.95);
      const cuff = mesh(new THREE.TorusGeometry(0.118, 0.028, 10, 26), denim, hips, s * 0.17, 0.2, 0);
      cuff.rotation.x = Math.PI / 2;
      const shoe = group(hips, s * 0.18, 0, 0.05);
      const sole = mesh(slab(0.2, 0.36, 0.035, 0.09, 0.012), std(0xf1f1ee, { roughness: 0.7 }), shoe, 0, 0.026, 0);
      sole.rotation.x = -Math.PI / 2;
      const mid = mesh(slab(0.205, 0.365, 0.014, 0.09, 0.006), std(look.shoeAccent, { roughness: 0.5 }), shoe, 0, 0.058, 0);
      mid.rotation.x = -Math.PI / 2;
      const upper = mesh(sphere(0.12, 28, 18), white, shoe, 0, 0.1, 0.0);
      upper.scale.set(0.84, 0.72, 1.42);
      const toe = mesh(sphere(0.085, 20, 14), std(0xe9e9e4, { roughness: 0.5 }), shoe, 0, 0.085, 0.1);
      toe.scale.set(1.05, 0.62, 1);
      const collar = mesh(new THREE.TorusGeometry(0.075, 0.026, 10, 24), std(look.shoeAccent, { roughness: 0.6 }), shoe, 0, 0.165, -0.06);
      collar.rotation.x = Math.PI / 2 + 0.25;
      for (let k = 0; k < 3; k++) {
        const lace = mesh(new THREE.BoxGeometry(0.075, 0.012, 0.018), white, shoe, 0, 0.17 - k * 0.018, 0.0 + k * 0.04);
        lace.rotation.x = -0.45;
      }
      const stripe = mesh(new THREE.TorusGeometry(0.085, 0.011, 6, 20, Math.PI * 0.75), std(look.shoeAccent, { roughness: 0.5 }), shoe, s * 0.098, 0.1, 0.0);
      stripe.rotation.set(0, s * Math.PI / 2, -0.3);
    });

    /* ---- Torso: hoodie with hood, ribbed hem, pocket, drawstrings and a TREV patch ---- */
    const torso = group(char, 0, 0.55, 0);
    const body = mesh(lathe([[0, 0.04], [0.42, 0.04], [0.455, 0.12], [0.465, 0.3], [0.45, 0.5], [0.43, 0.68], [0.39, 0.82], [0.3, 0.9], [0.17, 0.95], [0, 0.96]], 48), hoodie, torso);
    body.scale.set(1, 1, 0.82);
    const hem = mesh(new THREE.CylinderGeometry(0.445, 0.43, 0.11, 48, 1, true), rib, torso, 0, 0.055, 0);
    hem.scale.set(1, 1, 0.83);
    const pocket = mesh(new THREE.ExtrudeGeometry((() => {
      const s = new THREE.Shape();
      s.moveTo(-0.26, 0); s.lineTo(0.26, 0); s.quadraticCurveTo(0.29, 0, 0.27, 0.04); s.lineTo(0.19, 0.2); s.lineTo(-0.19, 0.2); s.lineTo(-0.27, 0.04); s.quadraticCurveTo(-0.29, 0, -0.26, 0);
      return s;
    })(), { depth: 0.015, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }), hoodie, torso, 0, 0.14, 0.355);
    pocket.rotation.x = -0.06;
    const hood = mesh(new THREE.TorusGeometry(0.27, 0.1, 14, 40), hoodie, torso, 0, 0.9, -0.04);
    hood.rotation.x = Math.PI / 2 - 0.28;
    hood.scale.set(1.08, 0.95, 1);
    const hoodBack = mesh(sphere(0.3, 28, 16, 0), hoodie, torso, 0, 0.86, -0.22);
    hoodBack.scale.set(1.05, 0.62, 0.62);
    mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 28), hoodieInner, torso, 0, 0.91, 0.03).scale.set(1, 1, 0.8);
    [-1, 1].forEach((s) => {
      mesh(tube([[s * 0.085, 0.86, 0.29], [s * 0.095, 0.76, 0.345], [s * 0.1 + s * 0.01, 0.6, 0.37]], 0.012, 16), isGirl ? accent : std(0x111111, { roughness: 0.6 }), torso);
      mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.055, 10), metal, torso, s * 0.11, 0.565, 0.372);
    });
    const patchTex = texture(128, 128, (c, w, h) => {
      c.fillStyle = look.patchBg; c.beginPath(); c.arc(64, 64, 62, 0, Math.PI * 2); c.fill();
      c.strokeStyle = look.patchInk; c.lineWidth = 5; c.beginPath(); c.arc(64, 64, 54, 0, Math.PI * 2); c.stroke();
      c.fillStyle = look.patchInk; c.textAlign = 'center'; c.font = 'bold 30px Arial, sans-serif'; c.fillText('TREV', 64, 66);
      c.font = 'bold 22px Arial, sans-serif'; c.fillText('AI', 64, 92);
    }, true);
    const patch = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 32), [std(0x333333), std(0xffffff, { map: patchTex, roughness: 0.8 }), std(0x333333)], torso, -0.21, 0.66, 0.318);
    patch.rotation.set(Math.PI / 2 - 0.12, 0, 0);
    patch.rotateZ(0.48);
    patch.material.forEach((m) => keep(m));

    /* ---- Hands with fingers ---- */
    const makeHand = (parent, side) => {
      const hand = group(parent, 0, -0.42, 0);
      const palm = mesh(sphere(0.085, 22, 16), skin, hand, 0, -0.065, 0);
      palm.scale.set(0.55, 1.0, 1.0);
      const fingers = [];
      [0.05, 0.062, 0.058, 0.046].forEach((len, k) => {
        const z = 0.046 - k * 0.031;
        const base = group(hand, -side * 0.005, -0.135, z);
        mesh(limb(0.022, 0.021, len, 12), skin, base);
        const tip = group(base, 0, -len - 0.004, 0);
        mesh(limb(0.021, 0.019, len * 0.75, 12), skin, tip);
        fingers.push({ base, tip, spread: (k - 1.5) * 0.08 });
      });
      const thumbBase = group(hand, -side * 0.03, -0.045, 0.062);
      mesh(limb(0.026, 0.024, 0.045, 12), skin, thumbBase);
      const thumbTip = group(thumbBase, 0, -0.05, 0);
      mesh(limb(0.024, 0.021, 0.035, 12), skin, thumbTip);
      // curl 0 (flat) .. 1.6 (fist); thumb: 'up', 'wrap' or 'relaxed'.
      const setPose = (curl, thumb, spreadAmt) => {
        fingers.forEach((f) => {
          f.base.rotation.set(f.spread * (spreadAmt || 0), 0, -side * curl);
          f.tip.rotation.z = -side * curl * 1.1;
        });
        if (thumb === 'up') { thumbBase.rotation.set(0, 0, side * 0.15); thumbTip.rotation.set(0, 0, 0); thumbBase.position.set(-side * 0.035, -0.1, 0.05); }
        else if (thumb === 'wrap') { thumbBase.rotation.set(-0.9, 0, -side * 0.7); thumbTip.rotation.set(0, 0, -side * 0.6); thumbBase.position.set(-side * 0.03, -0.045, 0.062); }
        else { thumbBase.rotation.set(-0.75 - curl * 0.2, 0, side * 0.35 - side * curl * 0.25); thumbTip.rotation.set(0, 0, -side * curl * 0.3); thumbBase.position.set(-side * 0.03, -0.045, 0.062); }
      };
      return { hand, setPose };
    };

    /* ---- Arms (shoulder > elbow > hand) ---- */
    const makeArm = (side) => {
      const shoulder = group(torso, side * 0.4, 0.8, 0);
      mesh(sphere(0.14, 22, 16), hoodie, shoulder);
      mesh(limb(0.13, 0.115, 0.42, 22), hoodie, shoulder);
      const elbow = group(shoulder, 0, -0.42, 0);
      mesh(limb(0.115, 0.105, 0.29, 22), hoodie, elbow);
      mesh(new THREE.CylinderGeometry(0.1, 0.096, 0.075, 22, 1, true), rib, elbow, 0, -0.335, 0);
      mesh(limb(0.055, 0.05, 0.06, 12), skin, elbow, 0, -0.36, 0);
      const h = makeHand(elbow, side);
      return { shoulder, elbow, hand: h.hand, setPose: h.setPose, side };
    };
    const armR = makeArm(1), armL = makeArm(-1);

    /* ---- Props: Amara's phone and Tobi's tablet, with glowing screens ---- */
    let freeArm, holdArm, propHolder = null;
    if (isGirl) {
      freeArm = armL; holdArm = armR;
      const phoneTex = texture(128, 256, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#7b6bff'); g.addColorStop(1, '#2a1d6e');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.fillStyle = '#F2B705'; c.font = 'bold 18px Arial'; c.fillText('TREV AI', 12, 30);
        const bubble = (x, y, bw, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(x + 8, y); c.arcTo(x + bw, y, x + bw, y + 26, 8); c.arcTo(x + bw, y + 26, x, y + 26, 8); c.arcTo(x, y + 26, x, y, 8); c.arcTo(x, y, x + bw, y, 8); c.fill(); };
        bubble(10, 50, 86, 'rgba(255,255,255,.9)'); bubble(32, 88, 86, '#F2B705'); bubble(10, 126, 70, 'rgba(255,255,255,.9)'); bubble(40, 164, 78, '#F2B705');
        c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(10, 220, 108, 22);
      }, true);
      propHolder = group(armR.hand, -0.065, -0.11, 0);
      propHolder.rotation.set(-1, 0.25, 3); // screen turned toward the viewer
      const phone = mesh(slab(0.15, 0.3, 0.016, 0.028, 0.006), phys(0x18181d, { roughness: 0.25, metalness: 0.5, clearcoat: 1 }), propHolder);
      const screen = mesh(new THREE.PlaneGeometry(0.135, 0.28), keep(new THREE.MeshBasicMaterial({ map: phoneTex, toneMapped: false })), phone, 0, 0, -0.0145);
      screen.rotation.y = Math.PI;
      mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 12), ink, phone, 0.04, 0.11, 0.015).rotation.x = Math.PI / 2;
    } else {
      freeArm = armR; holdArm = armL;
      const tabTex = texture(256, 180, (c, w, h) => {
        c.fillStyle = '#16213a'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#F2B705'; c.font = 'bold 54px Arial'; c.fillText('AI', 22, 72);
        c.fillStyle = '#8B5CF6'; c.fillRect(22, 92, 150, 12); c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(22, 114, 190, 9); c.fillRect(22, 132, 160, 9);
        c.fillStyle = '#F2B705'; c.beginPath(); c.arc(196, 52, 30, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#16213a'; c.beginPath(); c.arc(186, 48, 5, 0, Math.PI * 2); c.arc(206, 48, 5, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#16213a'; c.lineWidth = 4; c.beginPath(); c.arc(196, 56, 12, 0.2, Math.PI - 0.2); c.stroke();
      }, true);
      propHolder = group(armL.hand, 0.2, -0.02, 0.06);
      propHolder.rotation.set(1.2, 0, 0.12);
      const tablet = mesh(slab(0.5, 0.36, 0.02, 0.04, 0.008), phys(0x2b2f38, { roughness: 0.3, metalness: 0.5, clearcoat: 0.6 }), propHolder);
      mesh(new THREE.PlaneGeometry(0.44, 0.3), keep(new THREE.MeshBasicMaterial({ map: tabTex, toneMapped: false })), tablet, 0, 0, 0.0185);
    }

    // Rest poses (radians): sx/sz = shoulder forward/out, ex/ez = elbow, hy = wrist twist.
    const POSES = isGirl
      ? { free: { sx: 0.05, sz: -0.16, ex: -0.18, ez: 0, hy: 0 }, hold: { sx: -0.55, sz: 0.3, ex: -1.75, ez: 0, hy: 0.55 } }
      : { free: { sx: -0.35, sz: 0.42, ex: -2.25, ez: 0, hy: 0 }, hold: { sx: -0.3, sz: -0.22, ex: -0.9, ez: 0, hy: 0 } };
    const WAVE = { sx: -0.15, sz: freeArm === armR ? 2.55 : -2.55, ex: -0.1, ez: 0, hy: freeArm.side * Math.PI / 2 };
    holdArm.setPose(isGirl ? 1.15 : 1.3, 'wrap', 0);

    /* ---- Head ---- */
    const neck = mesh(new THREE.CylinderGeometry(0.11, 0.125, 0.2, 18), skin, torso, 0, 0.98, 0);
    neck.scale.set(1, 1, 0.9);
    const head = group(torso, 0, 1.02, 0);
    const skull = mesh(sphere(0.58, 56, 40), skin, head, 0, 0.58, 0);
    skull.scale.set(1, 0.98, 0.94);
    const jaw = mesh(sphere(0.5, 48, 32), skin, head, 0, 0.42, 0.06);
    jaw.scale.set(0.98, 0.78, 0.9);
    [-1, 1].forEach((s) => {
      const cheek = mesh(sphere(0.16, 24, 16), skin, head, s * 0.26, 0.41, 0.28);
      cheek.scale.set(1, 0.8, 0.7);
      const blush = mesh(sphere(0.085, 20, 12), keep(new THREE.MeshBasicMaterial({ color: color(0xd9604f), transparent: true, opacity: isGirl ? 0.22 : 0.12, depthWrite: false })), head, s * 0.3, 0.43, 0.43);
      blush.scale.set(1.2, 0.7, 0.35);
      const ear = mesh(sphere(0.105, 18, 14), skin, head, s * 0.57, 0.54, -0.02);
      ear.scale.set(0.5, 1, 0.78);
      const inner = mesh(sphere(0.06, 14, 10), skinShade, head, s * 0.6, 0.54, 0.0);
      inner.scale.set(0.35, 1, 0.7);
    });
    const noseG = group(head, 0, 0.47, 0.555);
    mesh(sphere(0.055, 20, 14), skin, noseG).scale.set(1.3, 0.92, 0.9);
    [-1, 1].forEach((s) => mesh(sphere(0.034, 14, 10), skin, noseG, s * 0.05, -0.012, -0.012));
    [-1, 1].forEach((s) => mesh(sphere(0.012, 8, 6), skinShade, noseG, s * 0.03, -0.035, 0.012));
    mesh(tube([[0, 0.6, 0.52], [0, 0.53, 0.56]], 0.022, 8), skin, head);

    // Eyes: eyeball, layered iris and pupil, glossy cornea, sparkles and real eyelids.
    const corneaMat = phys(0xffffff, { roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.12, depthWrite: false });
    const sparkle = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const eyes = [-1, 1].map((s) => {
      const eye = group(head, s * 0.2, 0.62, 0.43);
      eye.rotation.y = s * 0.12;
      eye.scale.set(1, 1.12, 1);
      const gaze = group(eye);
      mesh(sphere(0.13, 32, 24), phys(0xf7f3ee, { roughness: 0.2, clearcoat: 0.6 }), gaze);
      const cap = (r, th, hex, opts) => { const m = mesh(new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, th), std(hex, opts), gaze); m.rotation.x = Math.PI / 2; return m; };
      cap(0.1305, 0.66, 0x1a0d07, { roughness: 0.3 });
      cap(0.131, 0.58, look.iris, { roughness: 0.25, emissive: color(look.iris), emissiveIntensity: 0.25 });
      cap(0.1314, 0.4, 0x7a4a26, { roughness: 0.3, transparent: true, opacity: 0.35 });
      cap(0.1318, 0.27, 0x050505, { roughness: 0.2 });
      mesh(sphere(0.134, 32, 24), corneaMat, gaze);
      mesh(sphere(0.024, 10, 8), sparkle, eye, 0.04, 0.05, 0.118);
      mesh(sphere(0.011, 8, 6), sparkle, eye, -0.03, -0.035, 0.125);
      const lidUp = group(eye);
      mesh(new THREE.SphereGeometry(0.141, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin, lidUp);
      const lash = mesh(new THREE.TorusGeometry(0.141, isGirl ? 0.014 : 0.009, 6, 32, Math.PI), ink, lidUp);
      lash.rotation.x = Math.PI / 2;
      if (isGirl) {
        [0.25, 0.5].forEach((a, i) => {
          const flick = mesh(new THREE.ConeGeometry(0.01, 0.06, 6), ink, lidUp, s * Math.cos(a) * 0.14, 0.012, Math.sin(a) * 0.14);
          flick.rotation.set(0.3, 0, -s * (1.2 + i * 0.25));
        });
      }
      const lidDown = group(eye);
      mesh(new THREE.SphereGeometry(0.139, 32, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin, lidDown);
      lidDown.rotation.x = 0.82;
      const brow = mesh(tube([[-0.1, -0.012, -0.03], [-0.03, 0.022, 0], [0.05, 0.02, -0.005], [0.1, -0.005, -0.04]], isGirl ? 0.017 : 0.024, 16), hair, head, s * 0.2, 0.81, 0.5);
      brow.scale.set(s, 1, 0.6);
      return { eye, gaze, lidUp, brow, side: s };
    });

    // Mouth: a smile line, lips, and an open mouth with teeth and tongue for talking.
    const mouthG = group(head, 0, 0.34, 0.49);
    const lipMat = phys(look.lip, { roughness: isGirl ? 0.3 : 0.5, clearcoat: isGirl ? 0.6 : 0.1 });
    const smile = mesh(tube([[-0.11, 0.04, -0.02], [-0.05, 0.002, 0.012], [0, -0.006, 0.02], [0.05, 0.002, 0.012], [0.11, 0.04, -0.02]], 0.011, 20), std(0x2a0e0a, { roughness: 0.5 }), mouthG);
    const lowerLip = mesh(sphere(0.06, 20, 12), lipMat, mouthG, 0, -0.03, 0.006);
    lowerLip.scale.set(1.05, 0.32, 0.4);
    if (isGirl) { const upperLip = mesh(sphere(0.055, 20, 12), lipMat, mouthG, 0, 0.012, 0.004); upperLip.scale.set(1.15, 0.22, 0.35); }
    const openG = group(mouthG, 0, -0.005, 0.0);
    openG.scale.set(1, 0.001, 1);
    openG.visible = false;
    const cavity = mesh(sphere(0.075, 24, 16), std(0x3a0c0c, { roughness: 0.7 }), openG);
    cavity.scale.set(1.15, 1, 0.45);
    mesh(new THREE.BoxGeometry(0.1, 0.022, 0.02), white, openG, 0, 0.05, 0.022);
    const tongue = mesh(sphere(0.045, 16, 10), std(0xb3474a, { roughness: 0.5 }), openG, 0, -0.04, 0.012);
    tongue.scale.set(1.2, 0.5, 0.6);

    /* ---- Hair ---- */
    const curls = (count, place, r) => {
      const geo = keep(new THREE.IcosahedronGeometry(r, 1));
      const im = new THREE.InstancedMesh(geo, curlMat, count);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
      for (let i = 0; i < count; i++) {
        place(p, i, count);
        e.set(rand() * 6.3, rand() * 6.3, rand() * 6.3);
        q.setFromEuler(e);
        const k = 0.7 + rand() * 0.65;
        sc.set(k, k * 0.8, k);
        m.compose(p, q, sc);
        im.setMatrixAt(i, m);
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      return im;
    };
    const onSphere = (cx, cy, cz, rx, ry, rz, minY) => (p, i, n) => {
      for (;;) {
        const y = 1 - 2 * ((i + rand()) / n), rr = Math.sqrt(Math.max(0, 1 - y * y)), th = i * 2.39996 + rand() * 0.3;
        if (y >= (minY == null ? -2 : minY) || rand() < 0.02) { p.set(cx + Math.cos(th) * rr * rx, cy + y * ry, cz + Math.sin(th) * rr * rz); return; }
        i = Math.floor(rand() * n);
      }
    };
    const cap = mesh(new THREE.SphereGeometry(0.597, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.47), hair, head, 0, 0.58, -0.035);
    cap.rotation.x = -0.46;
    cap.scale.set(1.02, 1, 0.97);
    if (isGirl) {
      [-1, 1].forEach((s) => {
        const c = new THREE.Vector3(s * 0.38, 1.13, -0.1);
        mesh(sphere(0.29, 32, 20), hair, head, c.x, c.y, c.z);
        head.add(curls(380, onSphere(c.x, c.y, c.z, 0.3, 0.3, 0.3), 0.058));
        const tie = mesh(new THREE.TorusGeometry(0.15, 0.045, 12, 28), phys(look.accent, { roughness: 0.6, clearcoat: 0.2 }), head);
        const dir = c.clone().sub(new THREE.Vector3(0, 0.58, 0)).normalize();
        tie.position.copy(new THREE.Vector3(0, 0.58, 0).add(dir.clone().multiplyScalar(0.62)));
        tie.lookAt(tie.position.clone().add(dir));
      });
      mesh(sphere(0.33, 28, 18), hair, head, 0, 0.92, -0.25);
      head.add(curls(260, onSphere(0, 0.92, -0.25, 0.34, 0.33, 0.34, -0.3), 0.055));
      // Sunglasses pushed up on the head.
      const shades = group(head, 0, 1.02, 0.37);
      shades.rotation.x = -0.72;
      const lensMat = phys(0x3a1d5c, { roughness: 0.05, metalness: 0.3, clearcoat: 1, transparent: true, opacity: 0.92 });
      [-1, 1].forEach((s) => {
        const lens = mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.022, 32), lensMat, shades, s * 0.15, 0, 0);
        lens.rotation.x = Math.PI / 2; lens.scale.set(1.18, 1, 0.88);
        const ring = mesh(new THREE.TorusGeometry(0.122, 0.017, 10, 36), phys(0x111111, { roughness: 0.2, clearcoat: 1 }), shades, s * 0.15, 0, 0.004);
        ring.scale.set(1.18, 0.9, 1);
        const arm = mesh(new THREE.BoxGeometry(0.014, 0.018, 0.34), phys(0x111111, { roughness: 0.2, clearcoat: 1 }), shades, s * 0.29, 0.01, -0.17);
        arm.rotation.y = s * 0.12;
      });
      mesh(tube([[-0.05, 0.01, 0.004], [0, 0.03, 0.01], [0.05, 0.01, 0.004]], 0.012, 8), ink, shades);
      [-1, 1].forEach((s) => {
        const hoop = mesh(new THREE.TorusGeometry(0.068, 0.012, 10, 32), gold, head, s * 0.6, 0.39, 0.02);
        hoop.rotation.y = Math.PI / 2;
      });
    } else {
      // Curly high-top over a short fade.
      const block = mesh(lathe([[0.0001, -0.2], [0.52, -0.2], [0.56, -0.05], [0.56, 0.12], [0.5, 0.2], [0.3, 0.24], [0.0001, 0.25]], 40), hair, head, 0, 1.02, -0.04);
      block.scale.set(1, 1, 0.94);
      head.add(curls(820, onSphere(0, 1.03, -0.04, 0.57, 0.25, 0.54, -0.55), 0.05));
    }

    // Shadows: every part of the character casts one.
    char.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = !(o.material && o.material.transparent); } });
    eyes.forEach(({ eye }) => eye.traverse((o) => { o.castShadow = false; o.receiveShadow = false; }));
    mouthG.traverse((o) => { o.castShadow = false; });

    /* ---- Animation ---- */
    let t = 0, waveT = -1, hopT = -1, talkUntil = 0, blinkAt = 2 + rand() * 3, blinkT = -1, doubleBlink = false;
    let lx = 0, ly = 0, waveW = 0, glanceAt = 7 + rand() * 6, glanceT = -1, sacX = 0, sacY = 0, sacAt = 1;
    const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    const lerp = (a, b, k) => a + (b - a) * k;
    const pose = (arm, p, q, w, wiggle) => {
      arm.shoulder.rotation.x = lerp(p.sx, q.sx, w);
      arm.shoulder.rotation.z = lerp(p.sz, q.sz, w);
      arm.elbow.rotation.x = lerp(p.ex, q.ex, w);
      arm.elbow.rotation.z = lerp(p.ez, q.ez, w) + wiggle;
      arm.hand.rotation.y = lerp(p.hy, q.hy, w);
    };
    const gestureSide = isGirl ? 1 : -1; // where the phone / tablet is

    const update = (dt, lookX, lookY) => {
      dt = Math.min(dt, 0.05);
      t += dt;
      lx += ((lookX || 0) - lx) * Math.min(1, dt * 5);
      ly += ((lookY || 0) - ly) * Math.min(1, dt * 5);

      // Breathing, weight shift and sway.
      const breath = Math.sin(t * 2.1);
      torso.scale.set(1 + breath * 0.008, 1 + breath * 0.012, 1 + breath * 0.01);
      hips.position.x = Math.sin(t * 0.7) * 0.015;
      char.rotation.z = Math.sin(t * 0.7) * 0.018;

      // Hop: crouch, jump with a full spin, squash on landing.
      let spin = 0, y = 0, squash = 1;
      if (hopT >= 0) {
        hopT += dt;
        const k = hopT / 1.05;
        if (k >= 1) hopT = -1;
        else if (k < 0.15) squash = 1 - Math.sin(k / 0.15 * Math.PI) * 0.08;
        else if (k < 0.8) { const j = (k - 0.15) / 0.65; y = Math.sin(j * Math.PI) * 0.6; spin = ease(j) * Math.PI * 2; squash = 1 + Math.sin(j * Math.PI) * 0.04; }
        else squash = 1 - Math.sin((k - 0.8) / 0.2 * Math.PI) * 0.07;
      }
      char.position.y = y;
      char.scale.set(1 + (1 - squash) * 0.5, squash, 1 + (1 - squash) * 0.5);
      char.rotation.y = lx * 0.35 + spin;

      // Every so often glance at the phone / tablet.
      let glance = 0;
      if (t > glanceAt && glanceT < 0) glanceT = 0;
      if (glanceT >= 0) {
        glanceT += dt;
        glance = ease(Math.min(glanceT / 0.35, 1)) * ease(Math.min((1.9 - glanceT) / 0.35, 1));
        if (glanceT > 1.9) { glanceT = -1; glanceAt = t + 8 + rand() * 8; }
      }
      const talking = t < talkUntil;
      head.rotation.y = lx * 0.42 + glance * gestureSide * 0.35;
      head.rotation.x = -ly * 0.22 + glance * 0.28 + Math.sin(t * 2.1 + 0.6) * 0.012 + (talking ? Math.sin(t * 7) * 0.02 : 0);
      head.rotation.z = Math.sin(t * 0.9) * 0.035 - lx * 0.06;

      // Eyes follow the pointer with tiny darting movements.
      if (t > sacAt) { sacX = (rand() - 0.5) * 0.08; sacY = (rand() - 0.5) * 0.05; sacAt = t + 0.6 + rand() * 1.6; }
      eyes.forEach(({ gaze }) => {
        gaze.rotation.y = lx * 0.32 + sacX + glance * gestureSide * 0.25;
        gaze.rotation.x = -ly * 0.22 + sacY + glance * 0.3;
      });

      // Blink with real eyelids (sometimes twice).
      if (t > blinkAt && blinkT < 0) blinkT = 0;
      let closed = 0;
      if (blinkT >= 0) {
        blinkT += dt;
        closed = 1 - Math.abs(1 - blinkT / 0.08);
        if (blinkT > 0.16) {
          blinkT = -1; closed = 0;
          if (!doubleBlink && rand() < 0.25) { doubleBlink = true; blinkAt = t + 0.12; }
          else { doubleBlink = false; blinkAt = t + 2.2 + rand() * 3.5; }
        }
      }
      const open = -0.92 + glance * 0.35 - waveW * 0.08;
      eyes.forEach(({ lidUp, brow, side }) => {
        lidUp.rotation.x = lerp(open, 0.86, Math.max(0, closed));
        brow.position.y = 0.81 + waveW * 0.035 + (talking ? Math.max(0, Math.sin(t * 3.1)) * 0.015 : 0);
        brow.rotation.z = -side * (0.06 - waveW * 0.05);
      });

      // Wave with the free hand, palm to the viewer.
      let wiggle = 0;
      if (waveT >= 0) {
        waveT += dt;
        const k = waveT / 2.4;
        waveW = k < 0.2 ? ease(k / 0.2) : k > 0.8 ? ease((1 - k) / 0.2) : 1;
        wiggle = Math.sin(waveT * 10) * 0.42 * waveW * freeArm.side;
        if (k >= 1) { waveT = -1; waveW = 0; }
      }
      pose(freeArm, POSES.free, WAVE, waveW, wiggle);
      pose(holdArm, POSES.hold, POSES.hold, 0, Math.sin(t * 2.1) * 0.015);
      if (isGirl) freeArm.setPose(lerp(1.35, 0.06, waveW), 'relaxed', waveW);
      else freeArm.setPose(lerp(1.5, 0.06, waveW), waveW > 0.4 ? 'relaxed' : 'up', waveW);

      // Talking mouth.
      const target = talking ? 0.35 + 0.65 * Math.abs(Math.sin(t * 13)) * (0.6 + 0.4 * Math.sin(t * 5.3)) : 0;
      const cur = openG.scale.y;
      const next = lerp(cur, Math.max(0.001, target * 0.75), Math.min(1, dt * 18));
      openG.scale.set(1, next, 1);
      openG.visible = next > 0.06;
      smile.visible = next < 0.3;
      lowerLip.position.y = -0.03 - next * 0.06;

      // Sparkles drift around the platform.
      sparks.forEach((p) => {
        const a = p.a + t * p.sp;
        const h = (p.h + t * 0.25) % 2.6;
        p.s.position.set(Math.cos(a) * p.r, 0.1 + h, Math.sin(a) * p.r * 0.8);
        p.s.rotation.y = t * 2;
        p.s.scale.setScalar(Math.sin(h / 2.6 * Math.PI));
      });
      glowRing.material.color.copy(color(look.rim)).multiplyScalar(1 + Math.sin(t * 2) * 0.15);

      renderer.render(scene, camera);
    };

    const resize = (w, h) => {
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Keep the whole figure in view at any aspect.
      const fitH = 3.75, fitW = 2.75;
      camera.fov = 2 * Math.atan(Math.max(fitH, fitW / camera.aspect) / 2 / 10.2) * 180 / Math.PI;
      camera.updateProjectionMatrix();
    };

    return {
      update,
      resize,
      wave() { waveT = 0; },
      hop() { hopT = 0; },
      talk(seconds) { talkUntil = t + Math.max(0.6, Math.min(seconds || 2, 4)); },
      dispose() {
        disposables.forEach((x) => x && x.dispose && x.dispose());
        envRT.dispose();
        renderer.dispose();
      }
    };
  };

  window.TrevBuddy3D = { create };
})();
