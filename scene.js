import * as THREE from './vendor/three.module.min.js';

function line(points, opacity = .3) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(...point)));
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({color:0xffffff, transparent:true, opacity}));
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,.96)');
  gradient.addColorStop(.38, 'rgba(255,255,255,.62)');
  gradient.addColorStop(.72, 'rgba(255,255,255,.16)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

export async function createRail({host, products, onNavigate, onError}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({antialias:true, alpha:false, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setClearColor(0x080808, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); onError?.(); });

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x080808, 9, 25);
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 60);
  camera.position.set(0, .25, 7.6);
  camera.lookAt(0, .1, 0);

  scene.add(new THREE.AmbientLight(0xffffff, .65));
  const overhead = new THREE.DirectionalLight(0xffffff, 1.5);
  overhead.position.set(-2, 5, 4);
  scene.add(overhead);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 24),
    new THREE.MeshStandardMaterial({color:0x0b0b0b, roughness:.72, metalness:.18})
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -2.35, -3);
  scene.add(floor);

  const railY = 2.28;
  const rail = new THREE.Mesh(
    new THREE.CylinderGeometry(.018, .018, 38, 10),
    new THREE.MeshBasicMaterial({color:0x8b8b8b})
  );
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, railY, -.25);
  scene.add(rail);
  scene.add(line([[-19, railY - .1, -.3], [19, railY - .1, -.3]], .07));

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(), transparent:true, opacity:.85, depthWrite:false, fog:false}));
  glow.scale.set(8.5, 8.5, 1);
  glow.position.set(0, .1, -2.2);
  scene.add(glow);

  const loader = new THREE.TextureLoader();
  const textures = await Promise.all(products.map(item => loader.loadAsync(`alpha/${item.id}.png`)));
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
    const material = new THREE.MeshBasicMaterial({map:texture, transparent:true, alphaTest:.015, side:THREE.DoubleSide, toneMapped:false, depthWrite:false});
    const item = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    const itemOffsetY = mobile() ? .42 : -.05;
    item.position.set(0, itemOffsetY, .05);
    item.userData.product = products[index];
    group.add(item);

    const itemTop = itemOffsetY + height / 2 - .02;
    const suspension = line([[0, itemTop, 0], [0, railY, 0]], .38);
    group.add(suspension);
    const crossbar = line([[-.22, railY - .02, 0], [.22, railY - .02, 0]], .75);
    group.add(crossbar);
    const wheels = [];
    for (const x of [-.17, .17]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(.075, .012, 8, 20), new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.75}));
      wheel.position.set(x, railY + .015, .02);
      group.add(wheel); wheels.push(wheel);
    }
    group.userData = {material, suspension, crossbar, wheels, index};
    scene.add(group);
    return group;
  });

  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(90 * 3);
  for (let index = 0; index < 90; index++) {
    dustPositions[index * 3] = (Math.random() - .5) * 16;
    dustPositions[index * 3 + 1] = (Math.random() - .5) * 7;
    dustPositions[index * 3 + 2] = -1 - Math.random() * 8;
  }
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({color:0xffffff, size:.012, transparent:true, opacity:.22, depthWrite:false}));
  scene.add(dust);

  let target = 0, position = 0, dirty = true, disposed = false;
  let previousTime = 0, swipeStart = null, wheelLocked = false;
  const spacing = () => mobile() ? 3.45 : 4.7;

  function resize() {
    const width = host.clientWidth, height = host.clientHeight;
    camera.aspect = width / height;
    camera.position.z = mobile() ? 8.1 : 7.6;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    dirty = true;
  }
  function goTo(index, instant = false) {
    target = index;
    if (instant || reduced) position = target;
    dirty = true;
  }
  function pointerDown(event) { swipeStart = {x:event.clientX, y:event.clientY}; }
  function pointerUp(event) {
    if (!swipeStart) return;
    const dx = event.clientX - swipeStart.x, dy = event.clientY - swipeStart.y;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.2) onNavigate(dx < 0 ? 1 : -1);
    swipeStart = null;
  }
  function wheel(event) {
    if (wheelLocked || Math.abs(event.deltaY) < 14) return;
    wheelLocked = true;
    onNavigate(event.deltaY > 0 ? 1 : -1);
    setTimeout(() => { wheelLocked = false; }, 520);
  }
  host.addEventListener('pointerdown', pointerDown);
  host.addEventListener('pointerup', pointerUp);
  host.addEventListener('pointercancel', () => { swipeStart = null; });
  host.addEventListener('wheel', wheel, {passive:true});
  addEventListener('resize', resize);
  resize();

  function frame(time) {
    if (disposed) return;
    requestAnimationFrame(frame);
    if (document.hidden || time - previousTime < 15) return;
    const elapsed = Math.min(64, time - previousTime || 16);
    previousTime = time;
    const distance = target - position;
    if (Math.abs(distance) > .0001) {
      const easing = 1 - Math.exp(-elapsed * .012);
      position = reduced ? target : position + distance * easing;
      dirty = true;
    } else if (position !== target) { position = target; dirty = true; }
    if (!dirty) return;
    groups.forEach((group, index) => {
      const delta = index - position;
      const distance = Math.abs(delta);
      group.position.set(delta * spacing(), -.02 - Math.min(distance, 2) * .05, -Math.min(distance, 3) * .62);
      group.rotation.y = -delta * .055;
      const scale = 1 - Math.min(distance, 2) * .08;
      group.scale.setScalar(scale);
      group.visible = distance < 3.6;
      group.userData.material.opacity = Math.max(.12, 1 - distance * .48);
      group.userData.suspension.material.opacity = Math.max(.06, .38 - distance * .12);
      group.userData.crossbar.material.opacity = Math.max(.12, .75 - distance * .25);
      group.userData.wheels.forEach(wheelPart => {
        wheelPart.material.opacity = Math.max(.12, .75 - distance * .25);
        wheelPart.rotation.z = position * Math.PI * 1.8;
      });
    });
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
      host.removeEventListener('pointerup', pointerUp);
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
