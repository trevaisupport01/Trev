/*
 * TREV AI study buddy in real 3D (three.js r128, loaded by portal-buddy.js).
 * Amara (girl) and Tobi (boy) are built from simple rounded shapes with
 * joints for the head, eyes and arms, so they can turn, look at the mouse,
 * blink, breathe, wave, hop, spin and talk.
 *
 *   const buddy = TrevBuddy3D.create(canvas, 'girl' | 'boy');
 *   buddy.update(seconds, lookX, lookY)  // lookX/lookY from -1 to 1, call every frame
 *   buddy.wave(); buddy.hop(); buddy.talk(seconds); buddy.resize(w, h); buddy.dispose();
 */
(() => {
  'use strict';

  const LOOKS = {
    girl: { skin: 0x6e4129, hoodie: 0x1c1c22, trim: 0xF2B705, legs: 0x26324d, hair: 0x140d0a, platform: 0xF2B705, rim: 0xffd54a, freeArm: -1 },
    boy: { skin: 0x7a4a2e, hoodie: 0xF2B705, trim: 0x1c1c22, legs: 0x3a3f4a, hair: 0x140d0a, platform: 0x8B5CF6, rim: 0xb79cff, freeArm: 1 }
  };

  const create = (canvas, avatar) => {
    const THREE = window.THREE;
    const look = LOOKS[avatar] || LOOKS.girl;
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 0.75, 0.1, 50);
    camera.position.set(0, 1.75, 10.2);
    camera.lookAt(0, 1.45, 0);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7560, 0.95));
    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(2.5, 4, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(look.rim, 0.9);
    rim.position.set(-3, 3, -4);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffffff, 0.3);
    fill.position.set(-4, 1, 3);
    scene.add(fill);

    const disposables = [];
    const keep = (x) => { disposables.push(x); return x; };
    const color = (hex) => new THREE.Color(hex).convertSRGBToLinear();
    const mat = (hex, opts) => keep(new THREE.MeshStandardMaterial(Object.assign({ color: color(hex), roughness: 0.62, metalness: 0 }, opts || {})));
    const mesh = (geo, material, parent, x, y, z) => {
      const m = new THREE.Mesh(keep(geo), material);
      m.position.set(x || 0, y || 0, z || 0);
      if (parent) parent.add(m);
      return m;
    };
    const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; };

    const skin = mat(look.skin, { roughness: 0.55 });
    const skinDark = mat(0x4a2a1a, { roughness: 0.6 });
    const hair = mat(look.hair, { roughness: 0.95 });
    const legs = mat(look.legs, { roughness: 0.8 });
    const white = mat(0xffffff, { roughness: 0.35 });
    const ink = mat(0x111111, { roughness: 0.3 });
    const trim = mat(look.trim, { roughness: 0.6 });

    // Hoodie: Amara's is black with yellow lightning bolts, Tobi's is plain yellow.
    let hoodie;
    if (avatar === 'girl') {
      const tc = document.createElement('canvas');
      tc.width = 512; tc.height = 256;
      const c = tc.getContext('2d');
      c.fillStyle = '#1c1c22'; c.fillRect(0, 0, 512, 256);
      c.fillStyle = '#F2B705';
      const bolt = (x, y, s, r) => {
        c.save(); c.translate(x, y); c.rotate(r); c.scale(s, s);
        c.beginPath(); c.moveTo(4, -22); c.lineTo(-10, 2); c.lineTo(0, 2); c.lineTo(-6, 22); c.lineTo(10, -4); c.lineTo(0, -4); c.closePath(); c.fill();
        c.restore();
      };
      [[30, 60], [110, 150], [190, 70], [260, 190], [330, 90], [410, 170], [470, 60], [70, 210], [230, 130], [380, 30], [150, 30], [490, 220]]
        .forEach(([x, y], i) => bolt(x, y, 1 + (i % 3) * 0.25, (i % 2 ? 0.3 : -0.25)));
      const tex = keep(new THREE.CanvasTexture(tc));
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = THREE.RepeatWrapping;
      hoodie = keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
    } else {
      hoodie = mat(look.hoodie, { roughness: 0.7 });
    }

    /* ---- Platform and contact shadow ---- */
    const world = group(scene);
    const platform = mesh(new THREE.CylinderGeometry(1.05, 1.12, 0.2, 56), mat(look.platform, { roughness: 0.35, emissive: color(look.platform), emissiveIntensity: 0.18 }), world, 0, -0.1, 0);
    mesh(new THREE.TorusGeometry(1.06, 0.035, 10, 64), mat(0xffffff, { roughness: 0.2, emissive: color(look.rim), emissiveIntensity: 0.6 }), world, 0, 0.0, 0).rotation.x = Math.PI / 2;
    platform.scale.set(1, 1, 0.92);
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const sx = sc.getContext('2d');
    const grad = sx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.45)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = grad; sx.fillRect(0, 0, 128, 128);
    const shadowTex = keep(new THREE.CanvasTexture(sc));
    const shadow = mesh(new THREE.PlaneGeometry(1.5, 1.1), keep(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })), world, 0, 0.012, 0.05);
    shadow.rotation.x = -Math.PI / 2;

    /* ---- Body ---- */
    const char = group(world);
    const hips = group(char);
    [-1, 1].forEach((s) => {
      mesh(new THREE.CylinderGeometry(0.135, 0.12, 0.5, 18), legs, hips, s * 0.17, 0.33, 0);
      const shoe = mesh(new THREE.SphereGeometry(0.17, 20, 14), white, hips, s * 0.18, 0.08, 0.06);
      shoe.scale.set(0.95, 0.55, 1.35);
      const sole = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 20), trim, hips, s * 0.18, 0.02, 0.06);
      sole.scale.set(1, 1, 1.4);
    });

    const torso = group(char, 0, 0.55, 0);
    const profile = [[0.0, 0], [0.4, 0], [0.45, 0.06], [0.46, 0.25], [0.44, 0.55], [0.42, 0.75], [0.36, 0.88], [0.18, 0.95], [0.0, 0.96]]
      .map(([r, h]) => new THREE.Vector2(r, h));
    const body = mesh(new THREE.LatheGeometry(profile, 40), hoodie, torso, 0, 0, 0);
    body.scale.set(1, 1, 0.82);
    mesh(new THREE.TorusGeometry(0.43, 0.05, 10, 40), mat(avatar === 'girl' ? 0x1c1c22 : look.hoodie, { roughness: 0.7 }), torso, 0, 0.05, 0).rotation.x = Math.PI / 2;
    const pocket = mesh(new THREE.BoxGeometry(0.5, 0.2, 0.05), mat(avatar === 'girl' ? 0x141418 : 0xd9a300, { roughness: 0.8 }), torso, 0, 0.27, 0.355);
    pocket.rotation.x = -0.08;
    const hood = mesh(new THREE.TorusGeometry(0.27, 0.1, 12, 32), mat(avatar === 'girl' ? 0x24242b : 0xe5aa00, { roughness: 0.75 }), torso, 0, 0.9, -0.03);
    hood.rotation.x = Math.PI / 2 - 0.25;
    hood.scale.set(1.05, 0.95, 1);
    if (avatar === 'boy') mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.08, 20), mat(0x1c1c22), torso, 0, 0.9, 0.08);
    [-1, 1].forEach((s) => {
      const cord = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6), avatar === 'girl' ? trim : ink, torso, s * 0.09, 0.72, 0.33);
      cord.rotation.x = -0.15;
      mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 8), white, torso, s * 0.09, 0.56, 0.355);
    });

    /* ---- Arms (shoulder > elbow > hand) ---- */
    const makeArm = (side) => {
      const shoulder = group(torso, side * 0.4, 0.8, 0);
      mesh(new THREE.SphereGeometry(0.13, 16, 12), hoodie, shoulder);
      const upper = mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.42, 16), hoodie, shoulder, 0, -0.21, 0);
      upper.castShadow = false;
      const elbow = group(shoulder, 0, -0.42, 0);
      mesh(new THREE.SphereGeometry(0.11, 14, 10), hoodie, elbow);
      mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.34, 16), hoodie, elbow, 0, -0.17, 0);
      mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.06, 16), trim, elbow, 0, -0.34, 0);
      const hand = group(elbow, 0, -0.43, 0);
      const palm = mesh(new THREE.SphereGeometry(0.1, 16, 12), skin, hand);
      palm.scale.set(0.95, 1.05, 0.85);
      return { shoulder, elbow, hand };
    };
    const armR = makeArm(1), armL = makeArm(-1);

    // Props and hand poses that match the pictures.
    let freeArm, holdArm;
    if (avatar === 'boy') {
      freeArm = armR; holdArm = armL;
      const thumb = mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.14, 10), skin, armR.hand, 0, -0.1, 0.0);
      mesh(new THREE.SphereGeometry(0.038, 10, 8), skin, thumb, 0, -0.07, 0);
      armR.thumb = thumb;
      // Tablet held upright in front of the waist, screen facing out.
      const tablet = mesh(new THREE.BoxGeometry(0.5, 0.36, 0.035), mat(0x2b2f38, { roughness: 0.3, metalness: 0.4 }), armL.hand, 0.2, 0.02, 0.06);
      tablet.rotation.set(1.2, 0, 0.12);
      mesh(new THREE.PlaneGeometry(0.45, 0.31), mat(0x111111, { roughness: 0.2, emissive: color(0x2a3550), emissiveIntensity: 0.5 }), tablet, 0, 0, 0.019);
    } else {
      freeArm = armL; holdArm = armR;
      const phone = mesh(new THREE.BoxGeometry(0.17, 0.32, 0.03), mat(0x18181c, { roughness: 0.3, metalness: 0.4 }), armR.hand, 0, -0.12, 0.08);
      phone.rotation.set(-0.4, 0, 0);
      mesh(new THREE.PlaneGeometry(0.14, 0.28), mat(0x111111, { roughness: 0.2, emissive: color(0x6d7cff), emissiveIntensity: 0.7 }), phone, 0, 0, -0.017).rotation.y = Math.PI;
      const fist = mesh(new THREE.SphereGeometry(0.105, 14, 10), skin, armL.hand, 0, 0, 0);
      fist.scale.set(1, 1, 0.95);
    }

    // Rest poses (radians): sx/sz = shoulder forward/out, ex/ez = elbow.
    const POSES = avatar === 'boy'
      ? { free: { sx: -0.35, sz: 0.42, ex: -2.25, ez: 0 }, hold: { sx: -0.3, sz: -0.22, ex: -0.9, ez: 0 } }
      : { free: { sx: 0.05, sz: -0.16, ex: -0.15, ez: 0 }, hold: { sx: -0.55, sz: 0.3, ex: -1.75, ez: 0 } };
    const WAVE = { sx: -0.15, sz: freeArm === armR ? 2.55 : -2.55, ex: -0.1, ez: 0 };

    /* ---- Head ---- */
    const neck = mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.16, 14), skin, torso, 0, 0.98, 0);
    neck.scale.set(1, 1, 0.9);
    const head = group(torso, 0, 1.02, 0);
    const skull = mesh(new THREE.SphereGeometry(0.6, 40, 28), skin, head, 0, 0.56, 0);
    skull.scale.set(1, 0.97, 0.93);
    [-1, 1].forEach((s) => {
      const ear = mesh(new THREE.SphereGeometry(0.1, 14, 10), skin, head, s * 0.58, 0.52, -0.02);
      ear.scale.set(0.55, 1, 0.8);
    });
    const nose = mesh(new THREE.SphereGeometry(0.06, 14, 10), skinDark, head, 0, 0.47, 0.57);
    nose.scale.set(1.3, 0.85, 0.7);

    const eyes = [-1, 1].map((s) => {
      const eye = group(head, s * 0.21, 0.6, 0.48);
      const ball = mesh(new THREE.SphereGeometry(0.125, 20, 14), white, eye);
      ball.scale.set(1, 1.12, 0.55);
      const iris = group(eye, 0, 0, 0.05);
      mesh(new THREE.SphereGeometry(0.08, 16, 12), mat(0x3b2112, { roughness: 0.25 }), iris).scale.set(1, 1.1, 0.5);
      mesh(new THREE.SphereGeometry(0.045, 12, 10), ink, iris, 0, 0, 0.03).scale.set(1, 1.1, 0.5);
      mesh(new THREE.SphereGeometry(0.022, 8, 6), white, iris, 0.03, 0.035, 0.05);
      const brow = mesh(new THREE.BoxGeometry(0.17, 0.04, 0.05), hair, head, s * 0.21, 0.8, 0.52);
      brow.rotation.z = -s * 0.12;
      return { eye, iris, brow, side: s };
    });
    if (avatar === 'girl') {
      eyes.forEach(({ eye, side }) => { // lashes
        const lash = mesh(new THREE.BoxGeometry(0.05, 0.015, 0.02), ink, eye, side * 0.12, 0.1, 0.04);
        lash.rotation.z = side * 0.6;
      });
    }

    const smile = mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 24, Math.PI), mat(0x3a1410, { roughness: 0.4 }), head, 0, 0.38, 0.55);
    smile.rotation.z = Math.PI;
    smile.rotation.x = -0.25;
    const mouth = mesh(new THREE.SphereGeometry(0.09, 16, 12), mat(0x3a1010, { roughness: 0.5 }), head, 0, 0.34, 0.53);
    mouth.scale.set(1, 0.01, 0.35);
    const teeth = mesh(new THREE.BoxGeometry(0.11, 0.025, 0.02), white, head, 0, 0.365, 0.575);
    teeth.visible = false;

    // Hair cap, tilted back so the forehead shows.
    const cap = mesh(new THREE.SphereGeometry(0.625, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.42), hair, head, 0, 0.58, -0.03);
    cap.rotation.x = -0.42;
    cap.scale.set(1.02, 1, 0.96);
    const bumpy = (parent, r, count, x, y, z, br) => {
      const g = group(parent, x, y, z);
      mesh(new THREE.SphereGeometry(r, 24, 18), hair, g);
      for (let i = 0; i < count; i++) {
        const u = (i * 0.618034) % 1, v = (i + 0.5) / count;
        const th = 2 * Math.PI * u, ph = Math.acos(1 - 2 * v);
        mesh(new THREE.SphereGeometry(br, 8, 6), hair, g, r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
      }
      return g;
    };
    if (avatar === 'girl') {
      bumpy(head, 0.31, 90, -0.36, 1.12, -0.08, 0.06);
      bumpy(head, 0.31, 90, 0.36, 1.12, -0.08, 0.06);
      bumpy(head, 0.26, 50, 0, 1.06, -0.25, 0.06);
      // Sunglasses pushed up on the head.
      const shades = group(head, 0, 1.03, 0.36);
      shades.rotation.x = -0.75;
      const lens = mat(0x2a1840, { roughness: 0.15, metalness: 0.6 });
      [-1, 1].forEach((s) => {
        const l = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 24), lens, shades, s * 0.15, 0, 0);
        l.rotation.x = Math.PI / 2;
        l.scale.set(1.15, 1, 0.9);
        const ring = mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 28), ink, shades, s * 0.15, 0, 0.005);
        ring.scale.set(1.15, 0.9, 1);
      });
      mesh(new THREE.BoxGeometry(0.08, 0.025, 0.025), ink, shades, 0, 0.03, 0);
      [-1, 1].forEach((s) => { // gold hoop earrings
        const hoop = mesh(new THREE.TorusGeometry(0.07, 0.014, 8, 24), mat(0xe8b923, { roughness: 0.25, metalness: 0.8 }), head, s * 0.6, 0.38, 0.02);
        hoop.rotation.y = Math.PI / 2;
      });
    } else {
      // High-top: a rounded block of hair with a short fade on the sides.
      const top = bumpy(head, 0.47, 110, 0, 1.0, -0.04, 0.06);
      top.scale.set(1.12, 0.62, 1.02);
      const block = mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.3, 36), hair, head, 0, 0.98, -0.03);
      block.scale.set(1, 1, 0.94);
    }

    /* ---- Animation state ---- */
    let t = 0, waveT = -1, hopT = -1, talkUntil = 0, blinkAt = 2 + Math.random() * 3, blinkT = -1;
    let lx = 0, ly = 0, waveW = 0, glanceAt = 8 + Math.random() * 6, glanceT = -1;
    const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    const lerp = (a, b, k) => a + (b - a) * k;
    const pose = (arm, p, q, w, wiggle) => {
      arm.shoulder.rotation.x = lerp(p.sx, q.sx, w);
      arm.shoulder.rotation.z = lerp(p.sz, q.sz, w);
      arm.elbow.rotation.x = lerp(p.ex, q.ex, w);
      arm.elbow.rotation.z = lerp(p.ez, q.ez, w) + wiggle;
    };

    const update = (dt, lookX, lookY) => {
      dt = Math.min(dt, 0.05);
      t += dt;
      lx += ((lookX || 0) - lx) * Math.min(1, dt * 6);
      ly += ((lookY || 0) - ly) * Math.min(1, dt * 6);

      // Breathing and a gentle sway.
      const breath = Math.sin(t * 2.1);
      torso.scale.set(1 + breath * 0.008, 1 + breath * 0.014, 1 + breath * 0.008);
      char.rotation.z = Math.sin(t * 1.1) * 0.025;

      // Turn toward the pointer: body a little, head more, eyes most.
      let spin = 0, y = 0;
      if (hopT >= 0) {
        hopT += dt;
        const k = hopT / 0.95;
        if (k >= 1) hopT = -1;
        else { y = Math.sin(Math.min(k / 0.7, 1) * Math.PI) * 0.55; spin = ease(k / 0.85) * Math.PI * 2; }
      }
      char.position.y = y;
      char.scale.set(1, 1 - (y > 0 ? 0 : 0), 1);
      shadow.scale.setScalar(1 - y * 0.5);
      char.rotation.y = lx * 0.35 + spin;

      let glance = 0;
      if (t > glanceAt && glanceT < 0) { glanceT = 0; }
      if (glanceT >= 0) {
        glanceT += dt;
        glance = Math.sin(Math.min(glanceT / 1.6, 1) * Math.PI);
        if (glanceT > 1.6) { glanceT = -1; glanceAt = t + 9 + Math.random() * 8; }
      }
      head.rotation.y = lx * 0.45 + glance * (freeArm === armR ? -0.25 : 0.25);
      head.rotation.x = -ly * 0.22 + glance * 0.22 + Math.sin(t * 2.1 + 0.6) * 0.015;
      head.rotation.z = Math.sin(t * 0.9) * 0.04 - lx * 0.06;
      eyes.forEach(({ iris }) => { iris.position.x = lx * 0.035; iris.position.y = ly * 0.03 - glance * 0.02; });

      // Blink every few seconds.
      if (t > blinkAt && blinkT < 0) blinkT = 0;
      let lid = 1;
      if (blinkT >= 0) {
        blinkT += dt;
        lid = Math.abs(1 - blinkT / 0.07);
        if (blinkT > 0.14) { blinkT = -1; lid = 1; blinkAt = t + 2.2 + Math.random() * 3.5; }
      }
      eyes.forEach(({ eye }) => { eye.scale.y = Math.max(0.08, lid); });

      // Wave with the free hand.
      let wiggle = 0;
      if (waveT >= 0) {
        waveT += dt;
        const k = waveT / 2.4;
        waveW = k < 0.2 ? ease(k / 0.2) : k > 0.8 ? ease((1 - k) / 0.2) : 1;
        wiggle = Math.sin(waveT * 11) * 0.45 * waveW * (freeArm === armR ? 1 : -1);
        if (k >= 1) { waveT = -1; waveW = 0; }
      }
      pose(freeArm, POSES.free, WAVE, waveW, wiggle);
      pose(holdArm, POSES.hold, POSES.hold, 0, Math.sin(t * 2.1) * 0.02);
      if (armR.thumb) armR.thumb.visible = waveW < 0.3;
      eyes.forEach(({ brow, side }) => { brow.position.y = 0.8 + waveW * 0.03; brow.rotation.z = -side * 0.12; });

      // Talking mouth.
      const talking = t < talkUntil;
      const open = talking ? 0.35 + 0.65 * Math.abs(Math.sin(t * 13)) * (0.6 + 0.4 * Math.sin(t * 5.3)) : 0;
      mouth.scale.y = lerp(mouth.scale.y, Math.max(0.01, open * 0.7), Math.min(1, dt * 20));
      mouth.visible = mouth.scale.y > 0.05;
      teeth.visible = mouth.visible;
      smile.visible = !mouth.visible || mouth.scale.y < 0.25;

      renderer.render(scene, camera);
    };

    const resize = (w, h) => {
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Keep the whole figure (about 3.4 units tall) in view at any aspect.
      const fitH = 3.75, fitW = 2.75;
      const vfov = 2 * Math.atan(Math.max(fitH, fitW / camera.aspect) / 2 / 10.2) * 180 / Math.PI;
      camera.fov = vfov;
      camera.updateProjectionMatrix();
    };

    return {
      update,
      resize,
      wave() { waveT = 0; },
      hop() { hopT = 0; },
      talk(seconds) { talkUntil = t + Math.max(0.6, Math.min(seconds || 2, 4)); },
      dispose() {
        disposables.forEach((x) => x.dispose && x.dispose());
        renderer.dispose();
      }
    };
  };

  window.TrevBuddy3D = { create };
})();
