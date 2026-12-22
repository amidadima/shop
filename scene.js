import * as THREE from './vendor/three.module.min.js';

function line(points, opacity = .3) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(...point)));
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({color:0xffffff, transparent:true, opacity, depthWrite:false}));
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,.98)');
  gradient.addColorStop(.32, 'rgba(255,255,255,.66)');
  gradient.addColorStop(.68, 'rgba(255,255,255,.15)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

function beamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 256;
  const context = canvas.getContext('2d');
  const vertical = context.createLinearGradient(0, 0, 0, 256);
  vertical.addColorStop(0, 'rgba(255,255,255,.55)');
  vertical.addColorStop(.65, 'rgba(255,255,255,.12)');
  vertical.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = vertical; context.fillRect(0, 0, 128, 256);
  context.globalCompositeOperation = 'destination-in';
  const horizontal = context.createLinearGradient(0, 0, 128, 0);
  horizontal.addColorStop(0, 'rgba(255,255,255,0)');
  horizontal.addColorStop(.5, 'rgba(255,255,255,1)');
  horizontal.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = horizontal; context.fillRect(0, 0, 128, 256);
  return new THREE.CanvasTexture(canvas);
}

function reflectionMaterial(texture) {
  return new THREE.ShaderMaterial({
    uniforms: {map:{value:texture}, strength:{value:.19}},
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float strength; varying vec2 vUv; void main(){ vec4 tex=texture2D(map,vUv); float fade=pow(1.0-vUv.y,1.65); gl_FragColor=vec4(mix(tex.rgb,vec3(.72),.12),tex.a*fade*strength); }',
    transparent:true, depthWrite:false, side:THREE.DoubleSide
  });
}

function reliquary(width, height) {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -height / 2);
  shape.lineTo(-width / 2, height * .16);
  shape.quadraticCurveTo(-width * .46, height * .34, 0, height / 2);
  shape.quadraticCurveTo(width * .46, height * .34, width / 2, height * .16);
  shape.lineTo(width / 2, -height / 2);
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape, 20);
  const glass = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.028, side:THREE.DoubleSide, depthWrite:false}));
  group.add(glass);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({color:0xffffff, transparent:true, opacity:.12, depthWrite:false}));
  group.add(edges);
  const inner = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({color:0xffffff, transparent:true, opacity:.045, depthWrite:false}));
  inner.scale.set(.94, .94, 1); inner.position.z = -.02; group.add(inner);
  const finial = new THREE.Mesh(new THREE.OctahedronGeometry(.075, 0), new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.24, depthWrite:false}));
  finial.position.set(0, height / 2 + .13, 0); group.add(finial);
  group.userData = {glass, edges, inner, finial};
  return group;
}

export async function createRail({host, products, onNavigate, onImmersive, onError}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({antialias:true, alpha:false, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setClearColor(0x070707, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  host.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); onError?.(); });

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x070707, .052);
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 70);
  camera.position.set(0, .28, 8.1);

  scene.add(new THREE.AmbientLight(0xffffff, .7));
  const overhead = new THREE.DirectionalLight(0xffffff, 2.1);
  overhead.position.set(-3, 7, 5); scene.add(overhead);
  const rim = new THREE.PointLight(0xffffff, 22, 22, 1.8);
  rim.position.set(2.8, 2.5, 3); scene.add(rim);
  const spot = new THREE.SpotLight(0xffffff, 38, 24, .46, .86, 1.4);
  spot.position.set(-1.5, 7, 3.5); spot.target.position.set(0, -.5, 0);
  scene.add(spot, spot.target);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 34), new THREE.MeshStandardMaterial({color:0x090909, roughness:.3, metalness:.58}));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -2.34, -5); scene.add(floor);
  const floorLines = new THREE.Group();
  for (let index = -6; index <= 6; index++) {
    floorLines.add(line([[index * 2.4, -2.325, 4], [index * 2.4, -2.325, -18]], .026));
  }
  for (let index = 0; index < 9; index++) {
    const z = 3 - index * 2.5;
    floorLines.add(line([[-18, -2.325, z], [18, -2.325, z]], .025));
  }
  scene.add(floorLines);

  const railY = 2.38;
  const railGroup = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({color:0x8d8d8d, roughness:.24, metalness:.92});
  for (const offset of [{y:0,z:0,r:.026},{y:.2,z:-.46,r:.018}]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(offset.r, offset.r, 42, 12), metal);
    rail.rotation.z = Math.PI / 2; rail.position.set(0, railY + offset.y, offset.z); railGroup.add(rail);
  }
  for (let index = -7; index <= 7; index++) {
    const sleeper = new THREE.Mesh(new THREE.BoxGeometry(.07, .34, .68), metal);
    sleeper.position.set(index * 2.8, railY + .1, -.22); railGroup.add(sleeper);
  }
  for (const x of [-12, 12]) {
    const support = new THREE.Mesh(new THREE.CylinderGeometry(.022, .035, 7.2, 10), metal);
    support.position.set(x, .8, -1.4); railGroup.add(support);
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(.13, 0), metal);
    crown.position.set(x, railY + .48, -1.4); railGroup.add(crown);
  }
  scene.add(railGroup);

  const glowMap = glowTexture();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({map:glowMap, transparent:true, opacity:.82, depthWrite:false, fog:false}));
  glow.scale.set(9, 9, 1); glow.position.set(0, .15, -2.6); scene.add(glow);
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), new THREE.MeshBasicMaterial({map:glowMap, transparent:true, opacity:.24, depthWrite:false, blending:THREE.AdditiveBlending}));
  floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.set(0, -2.31, -.4); scene.add(floorGlow);

  const beamMap = beamTexture();
  const beams = [-1, 1].map(direction => {
    const material = new THREE.MeshBasicMaterial({map:beamMap, transparent:true, opacity:.13, depthWrite:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide});
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 7.4), material);
    beam.position.set(direction * 1.5, 1, -2.1); beam.rotation.z = direction * -.16;
    scene.add(beam); return beam;
  });

  const loader = new THREE.TextureLoader();
  const [emblemTexture, ...textures] = await Promise.all([
    loader.loadAsync('emb_white.svg'),
    ...products.map(item => loader.loadAsync(`alpha/${item.id}.png`))
  ]);
  const emblemRatio = emblemTexture.image.width / emblemTexture.image.height;
  const emblem = new THREE.Sprite(new THREE.SpriteMaterial({map:emblemTexture, transparent:true, opacity:.045, depthWrite:false, fog:false}));
  emblem.scale.set(3.5 * emblemRatio, 3.5, 1); emblem.position.set(0, .15, -3.3); scene.add(emblem);

  const mobile = () => host.clientWidth < 700;
  const groups = textures.map((texture, index) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const ratio = texture.image.width / texture.image.height;
    const enlargement = products[index].id === 5 ? 1 : 1.25;
    const maxWidth = (mobile() ? 2.75 : 3.55) * enlargement;
    const maxHeight = (mobile() ? 3.45 : 4.05) * enlargement;
    const height = Math.min(maxHeight, maxWidth / ratio);
    const width = height * ratio;
    const group = new THREE.Group();

    const panel = reliquary(Math.max(3.75, width + .65), 5.75);
    panel.position.set(0, .05, -.42); group.add(panel);

    const material = new THREE.MeshBasicMaterial({map:texture, transparent:true, alphaTest:.015, side:THREE.DoubleSide, toneMapped:false, depthWrite:false});
    const geometry = new THREE.PlaneGeometry(width, height);
    const item = new THREE.Mesh(geometry, material);
    const itemOffsetY = mobile() ? .48 : .02;
    item.position.set(0, itemOffsetY, .05); item.userData.product = products[index]; group.add(item);

    const reflection = new THREE.Mesh(geometry, reflectionMaterial(texture));
    reflection.scale.set(1, -.42, 1); reflection.position.set(0, -2.05 - height * .21, -.02); group.add(reflection);

    const itemTop = itemOffsetY + height / 2;
    const hookY = itemTop + .3;
    const hangerHalf = Math.min(.58, width * .28);
    const hanger = line([[-hangerHalf,itemTop + .03,.01],[0,hookY,.01],[hangerHalf,itemTop + .03,.01]], .5);
    const crossbar = line([[-hangerHalf,itemTop + .03,.01],[hangerHalf,itemTop + .03,.01]], .42);
    group.add(hanger, crossbar);

    const chainMaterial = new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.38, depthWrite:false});
    const chainLength = Math.max(.1, railY - hookY);
    const chainCount = Math.min(14, Math.max(3, Math.floor(chainLength / .14)));
    const chainGeometry = new THREE.TorusGeometry(.038, .008, 6, 12);
    const chains = [];
    for (let ring = 0; ring < chainCount; ring++) {
      const link = new THREE.Mesh(chainGeometry, chainMaterial);
      link.position.set(0, hookY + (ring + 1) * chainLength / (chainCount + 1), .01);
      link.rotation.y = ring % 2 ? Math.PI / 2 : 0;
      group.add(link); chains.push(link);
    }

    const wheels = [];
    const wheelMaterial = new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.8, depthWrite:false});
    for (const x of [-.17, .17]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(.078, .014, 8, 24), wheelMaterial);
      wheel.position.set(x, railY + .025, .04); group.add(wheel); wheels.push(wheel);
    }
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(.48, .055, .12), wheelMaterial);
    trolley.position.set(0, railY - .075, .02); group.add(trolley);

    group.userData = {material, reflection, panel, hanger, crossbar, chainMaterial, wheelMaterial, wheels, trolley, index};
    scene.add(group);
    return group;
  });

  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(120 * 3);
  for (let index = 0; index < 120; index++) {
    dustPositions[index * 3] = (Math.random() - .5) * 18;
    dustPositions[index * 3 + 1] = (Math.random() - .5) * 8;
    dustPositions[index * 3 + 2] = -1 - Math.random() * 10;
  }
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({color:0xffffff, size:.014, transparent:true, opacity:.3, depthWrite:false}));
  scene.add(dust);

  let target = 0, position = 0, dirty = true, disposed = false;
  let previousTime = 0, swipeStart = null, wheelLocked = false;
  let holdTimer = null, holding = false, immersive = false, immersiveAmount = 0;
  const parallax = {x:0, y:0, targetX:0, targetY:0};
  const spacing = () => mobile() ? 3.45 : 4.7;

  function resize() {
    const width = host.clientWidth, height = host.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    dirty = true;
  }
  function goTo(index, instant = false) {
    target = index;
    if (instant || reduced) position = target;
    dirty = true;
  }
  function setImmersive(enabled) { immersive = enabled; dirty = true; }
  function clearHold() { clearTimeout(holdTimer); holdTimer = null; }
  function pointerDown(event) {
    if (event.button !== 0) return;
    swipeStart = {x:event.clientX, y:event.clientY};
    clearHold();
    if (!reduced) holdTimer = setTimeout(() => {
      if (!swipeStart) return;
      holding = true; onImmersive?.(true); dirty = true;
    }, 520);
  }
  function pointerMove(event) {
    const rect = host.getBoundingClientRect();
    parallax.targetX = ((event.clientX - rect.left) / rect.width - .5) * .32;
    parallax.targetY = -((event.clientY - rect.top) / rect.height - .5) * .14;
    if (swipeStart && Math.hypot(event.clientX - swipeStart.x, event.clientY - swipeStart.y) > 12) clearHold();
  }
  function pointerUp(event) {
    clearHold();
    if (holding) { holding = false; swipeStart = null; onImmersive?.(false); return; }
    if (!swipeStart) return;
    const dx = event.clientX - swipeStart.x, dy = event.clientY - swipeStart.y;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.2) onNavigate(dx < 0 ? 1 : -1);
    swipeStart = null;
  }
  function pointerCancel() { clearHold(); swipeStart = null; if (holding) { holding = false; onImmersive?.(false); } }
  function wheel(event) {
    if (wheelLocked || Math.abs(event.deltaY) < 14 || holding) return;
    wheelLocked = true; onNavigate(event.deltaY > 0 ? 1 : -1);
    setTimeout(() => { wheelLocked = false; }, 520);
  }
  host.addEventListener('pointerdown', pointerDown);
  host.addEventListener('pointermove', pointerMove);
  host.addEventListener('pointerup', pointerUp);
  host.addEventListener('pointercancel', pointerCancel);
  host.addEventListener('pointerleave', () => { parallax.targetX = 0; parallax.targetY = 0; });
  host.addEventListener('wheel', wheel, {passive:true});
  addEventListener('resize', resize);
  resize();

  function frame(time) {
    if (disposed) return;
    requestAnimationFrame(frame);
    if (document.hidden || time - previousTime < 30) return;
    const elapsed = Math.min(64, time - previousTime || 16);
    previousTime = time;
    const distance = target - position;
    if (Math.abs(distance) > .0001) {
      const easing = 1 - Math.exp(-elapsed * .012);
      position = reduced ? target : position + distance * easing;
      dirty = true;
    } else if (position !== target) { position = target; dirty = true; }
    if (reduced && !dirty) return;

    parallax.x += (parallax.targetX - parallax.x) * .055;
    parallax.y += (parallax.targetY - parallax.y) * .055;
    immersiveAmount += ((immersive ? 1 : 0) - immersiveAmount) * (reduced ? 1 : .075);
    const baseZ = mobile() ? 8.1 : 7.6;
    camera.position.set(parallax.x, .28 + parallax.y, baseZ - immersiveAmount * (mobile() ? .32 : .62));
    camera.lookAt(parallax.x * .18, .05 + parallax.y * .12, 0);

    groups.forEach((group, index) => {
      const delta = index - position;
      const distance = Math.abs(delta);
      const active = Math.max(0, 1 - distance);
      group.position.set(delta * spacing(), -.02 - Math.min(distance, 2) * .05, -Math.min(distance, 3) * .66);
      group.rotation.y = -delta * .055 + parallax.x * .04 * active;
      group.rotation.z = reduced ? 0 : Math.sin(time * .00055 + index) * .004 * active;
      const scale = (1 - Math.min(distance, 2) * .09) * (1 + immersiveAmount * .09 * active);
      group.scale.setScalar(scale);
      group.visible = distance < 3.6;
      const data = group.userData;
      data.material.opacity = Math.max(.09, 1 - distance * .52);
      data.reflection.material.uniforms.strength.value = Math.max(.025, .19 - distance * .09);
      data.panel.userData.glass.material.opacity = .014 + active * (.025 + immersiveAmount * .025);
      data.panel.userData.edges.material.opacity = .035 + active * .13;
      data.panel.userData.inner.material.opacity = .018 + active * .045;
      data.panel.userData.finial.material.opacity = .08 + active * .22;
      data.hanger.material.opacity = Math.max(.06, .5 - distance * .2);
      data.crossbar.material.opacity = Math.max(.05, .42 - distance * .18);
      data.chainMaterial.opacity = Math.max(.05, .38 - distance * .15);
      data.wheelMaterial.opacity = Math.max(.1, .8 - distance * .28);
      data.wheels.forEach(wheelPart => { wheelPart.rotation.z = position * Math.PI * 1.8; });
    });
    glow.material.opacity = .72 + immersiveAmount * .2;
    floorGlow.material.opacity = .2 + immersiveAmount * .12;
    beams.forEach((beam, index) => { beam.material.opacity = .085 + immersiveAmount * .08 + Math.sin(time * .00035 + index) * .012; });
    dust.rotation.y = reduced ? 0 : Math.sin(time * .000045) * .08;
    dust.position.y = reduced ? 0 : Math.sin(time * .00012) * .08;
    renderer.render(scene, camera);
    dirty = false;
  }
  requestAnimationFrame(frame);

  return {
    goTo,
    setImmersive,
    dispose() {
      disposed = true; clearHold();
      removeEventListener('resize', resize);
      host.removeEventListener('pointerdown', pointerDown);
      host.removeEventListener('pointermove', pointerMove);
      host.removeEventListener('pointerup', pointerUp);
      host.removeEventListener('pointercancel', pointerCancel);
      host.removeEventListener('wheel', wheel);
      scene.traverse(object => {
        object.geometry?.dispose();
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(material => { material.map?.dispose(); material.dispose(); });
        }
      });
      renderer.dispose(); renderer.domElement.remove();
    }
  };
}
