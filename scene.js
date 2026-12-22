import * as THREE from './vendor/three.module.min.js';

function radialTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,.48)');
  gradient.addColorStop(.38, 'rgba(255,255,255,.18)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function reflectionMaterial(texture) {
  return new THREE.ShaderMaterial({
    uniforms: {map:{value:texture}, strength:{value:.1}},
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'uniform sampler2D map;uniform float strength;varying vec2 vUv;void main(){vec4 tex=texture2D(map,vUv);float fade=pow(1.0-vUv.y,2.0);gl_FragColor=vec4(tex.rgb,tex.a*fade*strength);}',
    transparent:true, depthWrite:false, side:THREE.DoubleSide
  });
}

export async function createRail({host, products, onNavigate, onInspect, onPull, onProgress, onError}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({antialias:true, alpha:true, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); onError?.(); });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, .1, 30);
  camera.position.set(0, .18, 8.35);
  camera.lookAt(0, .02, 0);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({map:radialTexture(), transparent:true, opacity:.58, depthWrite:false}));
  glow.scale.set(6.6, 6.6, 1);
  glow.position.set(0, .05, -1.8);
  scene.add(glow);

  const loader = new THREE.TextureLoader();
  const [chainTexture, ...textures] = await Promise.all([
    loader.loadAsync('assets/silver-chain.webp'),
    ...products.map(item => loader.loadAsync(`alpha/${item.id}.webp`))
  ]);
  chainTexture.colorSpace = THREE.SRGBColorSpace;
  chainTexture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  const chainRatio = chainTexture.image.width / chainTexture.image.height;
  const chainSettings = {
    1:{x:.67,bottom:.98}, 2:{x:.67,bottom:.98}, 3:{x:.62,bottom:.95},
    4:{x:.48,bottom:1.12}, 5:{x:.46,bottom:.78}, 6:{x:.52,bottom:1.35}, 7:{x:.63,bottom:.88}
  };
  const groups = textures.map((texture, index) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const ratio = texture.image.width / texture.image.height;
    const isMitt = products[index].id === 5;
    const maxWidth = isMitt ? 2.0 : 3.08;
    const maxHeight = isMitt ? 2.65 : 3.55;
    const height = Math.min(maxHeight, maxWidth / ratio);
    const width = height * ratio;
    const geometry = new THREE.PlaneGeometry(width, height);
    const material = new THREE.MeshBasicMaterial({map:texture, transparent:true, alphaTest:.008, side:THREE.DoubleSide, toneMapped:false, depthWrite:false});
    const group = new THREE.Group();
    const item = new THREE.Mesh(geometry, material);
    item.position.set(0, .15, 0);
    item.renderOrder = 2;
    group.add(item);
    const reflection = new THREE.Mesh(geometry, reflectionMaterial(texture));
    reflection.scale.set(1, -.3, 1);
    reflection.position.set(0, -1.96 - height * .15, -.04);
    reflection.renderOrder = 1;
    group.add(reflection);
    const baseScale = products[index].id === 6 ? 1.9 : products[index].id === 5 ? 1.05 : 1.16;
    const setting = chainSettings[products[index].id] || {x:.6,bottom:.95};
    const chainMaterial = new THREE.MeshBasicMaterial({map:chainTexture, transparent:true, alphaTest:.01, side:THREE.DoubleSide, toneMapped:false, depthWrite:false});
    [-1, 1].forEach(sign => {
      const topY = 1.9, bottomY = setting.bottom;
      const bottomX = sign * setting.x, topX = bottomX * .62;
      const chainHeight = (topY - bottomY) / baseScale;
      const chain = new THREE.Mesh(new THREE.PlaneGeometry(chainHeight * chainRatio, chainHeight), chainMaterial);
      chain.position.set((bottomX + topX) / (2 * baseScale), (topY + bottomY) / (2 * baseScale), .14);
      chain.rotation.z = Math.atan2(bottomX - topX, topY - bottomY);
      chain.renderOrder = 4;
      group.add(chain);
    });
    group.userData = {index, material, reflection, chainMaterial, baseScale};
    scene.add(group);
    return group;
  });

  let target = 0, position = 0, dirty = true, disposed = false;
  let previousTime = 0, gesture = null, targetPull = 0, pull = 0, lastProgress = -1, hintTimer;
  const spacing = 3.4;

  function resize() {
    const width = host.clientWidth, height = host.clientHeight;
    camera.aspect = width / height;
    camera.position.z = height < 720 ? 8.75 : 8.35;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    dirty = true;
  }
  function goTo(index, instant = false) {
    target = index;
    if (instant || reduced) position = target;
    dirty = true;
  }
  function hint() {
    if (reduced || gesture) return;
    clearTimeout(hintTimer);
    targetPull = .18;
    onPull?.(targetPull);
    dirty = true;
    hintTimer = setTimeout(() => { targetPull = 0; onPull?.(0); dirty = true; }, 650);
  }
  function pointerDown(event) {
    if (event.button !== 0) return;
    clearTimeout(hintTimer);
    targetPull = 0;
    onPull?.(0);
    gesture = {x:event.clientX, y:event.clientY};
    host.setPointerCapture?.(event.pointerId);
  }
  function pointerMove(event) {
    if (!gesture) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (dy > 0 && Math.abs(dy) > Math.abs(dx) * .8) {
      targetPull = Math.min(1, dy / 108);
      onPull?.(targetPull);
      dirty = true;
    } else if (Math.abs(dx) > Math.abs(dy)) {
      targetPull = 0;
      onPull?.(0);
      dirty = true;
    }
  }
  function releaseGesture(event, cancelled = false) {
    if (!gesture) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const shouldInspect = !cancelled && (targetPull > .45 || (dy > 52 && Math.abs(dy) > Math.abs(dx)) || Math.hypot(dx, dy) < 8);
    if (!cancelled && Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.15) onNavigate(dx < 0 ? 1 : -1);
    gesture = null;
    targetPull = 0;
    onPull?.(0);
    dirty = true;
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
    if (document.hidden) return;
    const elapsed = Math.min(50, time - previousTime || 16);
    previousTime = time;
    const distance = target - position;
    if (Math.abs(distance) > .0001) {
      position = reduced ? target : position + distance * (1 - Math.exp(-elapsed * .02));
      dirty = true;
    } else if (position !== target) {
      position = target;
      dirty = true;
    }
    const nextPull = reduced ? targetPull : pull + (targetPull - pull) * .25;
    if (Math.abs(nextPull - pull) > .0001) {
      pull = nextPull;
      dirty = true;
    }
    if (!dirty) return;
    if (Math.abs(position - lastProgress) > .0001) {
      lastProgress = position;
      onProgress?.(position);
    }
    groups.forEach((group, index) => {
      const delta = index - position;
      const distance = Math.abs(delta);
      const active = Math.max(0, 1 - distance);
      group.position.set(delta * spacing, pull * .44 * active, -Math.min(distance, 2) * .28);
      const data = group.userData;
      group.scale.setScalar(data.baseScale * (1 - Math.min(distance, 1.5) * .065 + pull * .025 * active));
      group.visible = distance < 1.75;
      data.material.opacity = Math.max(0, 1 - distance * .72);
      data.chainMaterial.opacity = data.material.opacity;
      data.reflection.material.uniforms.strength.value = Math.max(0, .1 - distance * .065 + pull * .025 * active);
    });
    glow.material.opacity = 1;
    renderer.render(scene, camera);
    dirty = false;
  }
  requestAnimationFrame(frame);

  return {
    goTo,
    hint,
    dispose() {
      disposed = true;
      clearTimeout(hintTimer);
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
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
