import * as THREE from './vendor/three.module.min.js';

function radialTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,.95)');
  gradient.addColorStop(.3, 'rgba(255,255,255,.5)');
  gradient.addColorStop(.7, 'rgba(255,255,255,.1)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

function sheenTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const horizontal = ctx.createLinearGradient(0, 0, 128, 0);
  horizontal.addColorStop(0, 'rgba(255,255,255,0)');
  horizontal.addColorStop(.46, 'rgba(255,255,255,.02)');
  horizontal.addColorStop(.52, 'rgba(255,255,255,.65)');
  horizontal.addColorStop(.58, 'rgba(255,255,255,.03)');
  horizontal.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = horizontal; ctx.fillRect(0, 0, 128, 256);
  ctx.globalCompositeOperation = 'destination-in';
  const vertical = ctx.createLinearGradient(0, 0, 0, 256);
  vertical.addColorStop(0, 'rgba(255,255,255,0)');
  vertical.addColorStop(.2, 'rgba(255,255,255,.8)');
  vertical.addColorStop(.75, 'rgba(255,255,255,.3)');
  vertical.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vertical; ctx.fillRect(0, 0, 128, 256);
  return new THREE.CanvasTexture(canvas);
}

function roundedPanel(width, height, radius) {
  const shape = new THREE.Shape();
  const x = -width / 2, y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return new THREE.ShapeGeometry(shape, 16);
}

function reflectionMaterial(texture) {
  return new THREE.ShaderMaterial({
    uniforms: {map:{value:texture}, strength:{value:.18}},
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'uniform sampler2D map;uniform float strength;varying vec2 vUv;void main(){vec4 tex=texture2D(map,vUv);float fade=pow(1.0-vUv.y,1.7);gl_FragColor=vec4(mix(tex.rgb,vec3(.78),.18),tex.a*fade*strength);}',
    transparent:true, depthWrite:false, side:THREE.DoubleSide
  });
}

function tube(points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 20, radius, 8, false), material);
}

function createEnvironment(renderer) {
  const faces = Array.from({length:6}, (_, face) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 128, 128);
    gradient.addColorStop(0, face % 2 ? '#050505' : '#f5f5f5');
    gradient.addColorStop(.24, '#1b1b1b');
    gradient.addColorStop(.42, '#ffffff');
    gradient.addColorStop(.48, '#363636');
    gradient.addColorStop(.76, '#090909');
    gradient.addColorStop(1, face % 2 ? '#d8d8d8' : '#111111');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 128, 128);
    return canvas;
  });
  const cube = new THREE.CubeTexture(faces);
  cube.colorSpace = THREE.SRGBColorSpace;
  cube.needsUpdate = true;
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromCubemap(cube).texture;
  cube.dispose(); generator.dispose();
  return environment;
}

export async function createRail({host, products, onNavigate, onInspect, onPull, onError}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({antialias:true, alpha:false, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.55));
  renderer.setClearColor(0x080808, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  host.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); onError?.(); });

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x080808, .047);
  scene.environment = createEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(37, 1, .1, 60);
  camera.position.set(0, .22, 8.4);

  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 3.4);
  key.position.set(-3, 5, 5); scene.add(key);
  const edge = new THREE.PointLight(0xffffff, 25, 18, 1.7);
  edge.position.set(2.5, 1.5, 3); scene.add(edge);
  const low = new THREE.PointLight(0xffffff, 10, 12, 2);
  low.position.set(-2, -2, 2); scene.add(low);

  const silver = new THREE.MeshStandardMaterial({color:0xd8d8d8, metalness:1, roughness:.17, envMapIntensity:2.4});
  const darkSilver = new THREE.MeshStandardMaterial({color:0x555555, metalness:1, roughness:.24, envMapIntensity:1.8});
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 28), new THREE.MeshStandardMaterial({color:0x0b0b0b, metalness:.72, roughness:.25, envMapIntensity:1.1}));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -2.25, -4); scene.add(floor);

  const railY = 2.32;
  const railGroup = new THREE.Group();
  for (const offset of [{y:0,z:-.65,r:.047},{y:.19,z:-.92,r:.031}]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(offset.r, offset.r, 16, 20), silver);
    rail.rotation.z = Math.PI / 2; rail.position.set(0, railY + offset.y, offset.z); railGroup.add(rail);
  }
  for (const x of [-2.75, 2.75]) {
    const bracket = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .45, 16), darkSilver);
    bracket.rotation.x = Math.PI / 2; bracket.position.set(x, railY + .08, -.75); railGroup.add(bracket);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(.13, .035, 10, 24), silver);
    collar.position.set(x, railY + .02, -.61); railGroup.add(collar);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(.105, .48, 8), silver);
    spike.position.set(x, railY + .53, -.7); railGroup.add(spike);
    const chainLength = 1.25 + Math.abs(x) * .1;
    for (let index = 0; index < 10; index++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(.065, .016, 8, 16), silver);
      link.scale.y = 1.35;
      link.position.set(x, railY - .18 - index * chainLength / 10, -.62);
      link.rotation.y = index % 2 ? Math.PI / 2 : 0;
      railGroup.add(link);
    }
  }
  scene.add(railGroup);

  const glowMap = radialTexture();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({map:glowMap, transparent:true, opacity:.72, depthWrite:false, fog:false}));
  glow.scale.set(7.5, 7.5, 1); glow.position.set(0, .2, -2.8); scene.add(glow);
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(7, 5), new THREE.MeshBasicMaterial({map:glowMap, transparent:true, opacity:.25, depthWrite:false, blending:THREE.AdditiveBlending}));
  floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.set(0, -2.22, -.25); scene.add(floorGlow);

  const sheenMap = sheenTexture();
  const loader = new THREE.TextureLoader();
  const [emblemTexture, ...textures] = await Promise.all([
    loader.loadAsync('emb_white.svg'),
    ...products.map(item => loader.loadAsync(`alpha/${item.id}.png`))
  ]);
  const emblemRatio = emblemTexture.image.width / emblemTexture.image.height;
  const emblem = new THREE.Sprite(new THREE.SpriteMaterial({map:emblemTexture, transparent:true, opacity:.055, depthWrite:false, fog:false}));
  emblem.scale.set(3.2 * emblemRatio, 3.2, 1); emblem.position.set(0, .15, -3.1); scene.add(emblem);

  const groups = textures.map((texture, index) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const ratio = texture.image.width / texture.image.height;
    const isMitt = products[index].id === 5;
    const maxWidth = isMitt ? 2.05 : 2.9;
    const maxHeight = isMitt ? 2.8 : 3.45;
    const height = Math.min(maxHeight, maxWidth / ratio);
    const width = height * ratio;
    const group = new THREE.Group();
    const itemY = .16;

    const glassMaterial = new THREE.MeshPhysicalMaterial({color:0xffffff, transparent:true, opacity:.075, roughness:.09, metalness:.05, clearcoat:1, clearcoatRoughness:.06, envMapIntensity:1.5, depthWrite:false, side:THREE.DoubleSide});
    const panelGeometry = roundedPanel(Math.max(3.25, width + .42), 4.35, .28);
    const panel = new THREE.Mesh(panelGeometry, glassMaterial);
    panel.position.set(0, .12, -.4); group.add(panel);
    const panelEdges = new THREE.LineSegments(new THREE.EdgesGeometry(panelGeometry), new THREE.LineBasicMaterial({color:0xffffff, transparent:true, opacity:.17, depthWrite:false}));
    panelEdges.position.copy(panel.position); group.add(panelEdges);
    const sheen = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 4.1), new THREE.MeshBasicMaterial({map:sheenMap, transparent:true, opacity:.14, depthWrite:false, blending:THREE.AdditiveBlending}));
    sheen.position.set(-.15, .12, -.36); sheen.rotation.z = -.19; group.add(sheen);

    const geometry = new THREE.PlaneGeometry(width, height);
    const material = new THREE.MeshBasicMaterial({map:texture, transparent:true, alphaTest:.012, side:THREE.DoubleSide, toneMapped:false, depthWrite:false});
    const item = new THREE.Mesh(geometry, material);
    item.position.set(0, itemY, .06); group.add(item);
    const reflection = new THREE.Mesh(geometry, reflectionMaterial(texture));
    reflection.scale.set(1, -.38, 1); reflection.position.set(0, -2.03 - height * .18, -.02); group.add(reflection);

    const itemTop = itemY + height / 2;
    const hangerHalf = Math.min(.62, width * .29);
    const hookY = Math.min(railY - .26, itemTop + .36);
    const hanger = tube([[-hangerHalf,itemTop+.03,.02],[-hangerHalf*.65,itemTop+.13,.02],[0,hookY,.02],[hangerHalf*.65,itemTop+.13,.02],[hangerHalf,itemTop+.03,.02]], .022, silver);
    group.add(hanger);
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, hangerHalf * 2, 10), darkSilver);
    crossbar.rotation.z = Math.PI / 2; crossbar.position.set(0, itemTop + .03, .02); group.add(crossbar);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(.11, .021, 8, 20, Math.PI * 1.55), silver);
    hook.position.set(.09, hookY + .07, .02); hook.rotation.z = -.2; group.add(hook);

    const chainLength = Math.max(.06, railY - hookY - .08);
    const chainCount = Math.max(1, Math.floor(chainLength / .12));
    for (let ring = 0; ring < chainCount; ring++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(.045, .012, 8, 14), silver);
      link.scale.y = 1.25;
      link.position.set(0, hookY + .14 + (ring + 1) * chainLength / (chainCount + 1), .01);
      link.rotation.y = ring % 2 ? Math.PI / 2 : 0;
      group.add(link);
    }
    const wheels = [];
    for (const x of [-.18, .18]) {
      const wheel = new THREE.Group();
      const tyre = new THREE.Mesh(new THREE.TorusGeometry(.092, .025, 10, 24), darkSilver);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(.037, .037, .07, 16), silver);
      hub.rotation.x = Math.PI / 2;
      wheel.add(tyre, hub); wheel.position.set(x, railY + .035, -.48); group.add(wheel); wheels.push(wheel);
    }
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(.53, .08, .15), silver);
    trolley.position.set(0, railY - .09, -.47); group.add(trolley);

    group.userData = {index, material, reflection, glassMaterial, panelEdges, sheen, wheels};
    scene.add(group);
    return group;
  });

  const dustGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array(90 * 3);
  for (let index = 0; index < 90; index++) {
    positions[index * 3] = (Math.random() - .5) * 12;
    positions[index * 3 + 1] = (Math.random() - .5) * 7;
    positions[index * 3 + 2] = -1 - Math.random() * 8;
  }
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({color:0xffffff, size:.016, transparent:true, opacity:.34, depthWrite:false}));
  scene.add(dust);

  let target = 0, position = 0, dirty = true, disposed = false;
  let previousTime = 0, gesture = null, targetPull = 0, pull = 0;
  const spacing = 3.4;

  function resize() {
    const width = host.clientWidth, height = host.clientHeight;
    camera.aspect = width / height;
    camera.position.z = height < 700 ? 8.85 : 8.4;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    dirty = true;
  }
  function goTo(index, instant = false) {
    target = index;
    if (instant || reduced) position = target;
    dirty = true;
  }
  function pointerDown(event) {
    if (event.button !== 0) return;
    gesture = {x:event.clientX, y:event.clientY, lastY:event.clientY};
    host.setPointerCapture?.(event.pointerId);
  }
  function pointerMove(event) {
    if (!gesture) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (dy < 0 && Math.abs(dy) > Math.abs(dx) * .75) {
      targetPull = Math.min(1, -dy / 115);
      onPull?.(targetPull);
      dirty = true;
    } else if (Math.abs(dx) > Math.abs(dy)) {
      targetPull = 0; onPull?.(0);
    }
    gesture.lastY = event.clientY;
  }
  function releaseGesture(event, cancelled = false) {
    if (!gesture) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const shouldInspect = !cancelled && (targetPull > .45 || (dy < -52 && Math.abs(dy) > Math.abs(dx)) || Math.hypot(dx, dy) < 8);
    if (!cancelled && Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.15) onNavigate(dx < 0 ? 1 : -1);
    gesture = null; targetPull = 0; onPull?.(0); dirty = true;
    if (shouldInspect) onInspect?.();
  }
  host.addEventListener('pointerdown', pointerDown);
  host.addEventListener('pointermove', pointerMove);
  host.addEventListener('pointerup', event => releaseGesture(event));
  host.addEventListener('pointercancel', event => releaseGesture(event, true));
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
      position = reduced ? target : position + distance * (1 - Math.exp(-elapsed * .013));
      dirty = true;
    } else if (position !== target) { position = target; dirty = true; }
    const nextPull = reduced ? targetPull : pull + (targetPull - pull) * .18;
    if (Math.abs(nextPull - pull) > .0001) { pull = nextPull; dirty = true; }
    if (reduced && !dirty) return;

    camera.position.y = .22 + pull * .08;
    camera.lookAt(0, .04 + pull * .22, 0);
    groups.forEach((group, index) => {
      const delta = index - position;
      const distance = Math.abs(delta);
      const active = Math.max(0, 1 - distance);
      group.position.set(delta * spacing, -.03 - Math.min(distance, 2) * .06 + pull * .62 * active, -Math.min(distance, 3) * .72);
      group.rotation.y = -delta * .065;
      group.rotation.x = -pull * .055 * active;
      group.rotation.z = reduced ? 0 : Math.sin(time * .0006 + index) * .004 * active;
      group.scale.setScalar((1 - Math.min(distance, 2) * .1) * (1 + pull * .075 * active));
      group.visible = distance < 3.2;
      const data = group.userData;
      data.material.opacity = Math.max(.08, 1 - distance * .55);
      data.reflection.material.uniforms.strength.value = Math.max(.02, .18 - distance * .09 + pull * .08 * active);
      data.glassMaterial.opacity = .025 + active * .065 + pull * .05 * active;
      data.panelEdges.material.opacity = .045 + active * .17;
      data.sheen.material.opacity = .025 + active * .13 + pull * .13 * active;
      data.sheen.position.x = -.4 + ((time * .00008 + index * .3) % 1) * .8;
      data.wheels.forEach(wheel => { wheel.rotation.z = position * Math.PI * 1.9; });
    });
    glow.material.opacity = .65 + pull * .22;
    floorGlow.material.opacity = .2 + pull * .14;
    dust.rotation.y = reduced ? 0 : Math.sin(time * .00005) * .08;
    dust.position.y = reduced ? 0 : Math.sin(time * .00014) * .09;
    renderer.render(scene, camera);
    dirty = false;
  }
  requestAnimationFrame(frame);

  return {
    goTo,
    dispose() {
      disposed = true;
      removeEventListener('resize', resize);
      host.removeEventListener('pointerdown', pointerDown);
      host.removeEventListener('pointermove', pointerMove);
      scene.traverse(object => {
        object.geometry?.dispose();
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(material => { material.map?.dispose(); material.dispose(); });
        }
      });
      scene.environment?.dispose();
      renderer.dispose(); renderer.domElement.remove();
    }
  };
}
