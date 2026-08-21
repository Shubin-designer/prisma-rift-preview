import {
  AlwaysStencilFunc,
  DoubleSide,
  EqualStencilFunc,
  Group,
  KeepStencilOp,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  PerspectiveCamera,
  PlaneGeometry,
  ReplaceStencilOp,
  Scene,
  ShaderMaterial,
  ShapeGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  WebGLRenderer,
  MathUtils,
} from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import heroDesktopSvg from '../../hero-desktop.svg?raw';
import heroTabletSvg from '../../hero-tablet.svg?raw';
import heroMobileSvg from '../../hero-mobile.svg?raw';
import duelBodyDesktopSvg from '../../shape-card-duel-desktop.svg?raw';
import duelBodyTabletSvg from '../../shape-card-duel-tablet.svg?raw';
import duelBodyMobileSvg from '../../shape-card-duel-mobile.svg?raw';
import gameModesDesktopSvg from '../../game-modes-desktop.svg?raw';
import gameModesTabletSvg from '../../game-modes-tablet.svg?raw';
import gameModesMobileSvg from '../../game-modes-mobile.svg?raw';
import insideRiftDesktopSvg from '../../inside-rift-desktop.svg?raw';
import insideRiftTabletSvg from '../../inside-rift-tablet.svg?raw';
import insideRiftMobileSvg from '../../inside-rift-mobile.svg?raw';

const CONTENT_VERTEX_SHADER = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MASK_VERTEX_SHADER = `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MASK_FRAGMENT_SHADER = `
void main() {
  gl_FragColor = vec4(1.0);
}
`;

const CONTENT_FRAGMENT_SHADER = `
precision highp float;

varying vec2 vUv;
uniform sampler2D uFromTexture;
uniform sampler2D uToTexture;
uniform vec2 uTextureAspects;
uniform float uViewportAspect;
uniform float uProgress;
uniform float uOpacity;
uniform float uGradientOpacity;
uniform float uRotationY;

vec2 coverUv(vec2 uv, float imageAspect, float viewportAspect) {
  vec2 result = uv;
  if (viewportAspect > imageAspect) {
    result.y = (result.y - 0.5) * (imageAspect / viewportAspect) + 0.5;
  } else {
    result.x = (result.x - 0.5) * (viewportAspect / imageAspect) + 0.5;
  }
  return result;
}

float hash(vec2 point) {
  return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
  float eased = uProgress * uProgress * (3.0 - 2.0 * uProgress);
  float strength = sin(eased * 3.14159265);
  float turn = sin(uRotationY);
  float grain = hash(floor(vUv * vec2(180.0, 90.0)));
  float wave = sin((vUv.y * 7.0 - eased * 5.0) * 3.14159265);
  float ripple = sin((vUv.y * 17.0 + eased * 3.0) * 3.14159265);
  float displacement = (
    wave * 0.027
    + ripple * 0.006
    + (grain - 0.5) * 0.008
  ) * strength;
  float waveMix = clamp(eased + wave * 0.085 * strength, 0.0, 1.0);

  // Match the opening hero: the silhouette turns, but the scene inside it
  // keeps its scale. Only a restrained horizontal depth shift remains.
  vec2 depthUv = vUv;
  depthUv.x += turn * 0.026;

  vec2 fromUv = coverUv(depthUv + vec2(displacement, 0.0), uTextureAspects.x, uViewportAspect);
  vec2 toUv = coverUv(depthUv - vec2(displacement, 0.0), uTextureAspects.y, uViewportAspect);
  vec3 color = mix(
    texture2D(uFromTexture, fromUv).rgb,
    texture2D(uToTexture, toUv).rgb,
    waveMix
  );

  float bottomGradient = 1.0 - smoothstep(0.0, 0.48, vUv.y);
  float gradientAlpha = bottomGradient * 0.58 * uGradientOpacity;
  color = mix(color, vec3(0.0), gradientAlpha);

  // Reveal from the actual page colour instead of compositing a partially
  // transparent dark WebGL surface over it. This removes the black silhouette
  // that used to precede the Game Modes artwork in Safari and Chromium.
  vec3 pageColor = vec3(0.9131);
  color = mix(pageColor, color, uOpacity);
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`;

const CHROMA_LAYER_FRAGMENT_SHADER = `
precision highp float;

varying vec2 vUv;
uniform sampler2D uTexture;
uniform float uProgress;
uniform float uOpacity;
uniform float uDirection;
uniform float uRole;
uniform float uIsHero;

void main() {
  float eased = uProgress * uProgress * (3.0 - 2.0 * uProgress);
  float strength = sin(eased * 3.14159265);
  float wave = sin((vUv.y * 7.0 - eased * 5.0) * 3.14159265);
  float ripple = sin((vUv.y * 17.0 + eased * 3.0) * 3.14159265);
  vec2 uv = vUv;
  uv.x += (wave * 0.027 + ripple * 0.006) * strength * uDirection;
  vec4 color = texture2D(uTexture, uv);

  // Backgrounds morph continuously. Champions swap once, at maximum
  // distortion, so there is no curtain, no loading pause and no frame where
  // two full character silhouettes are visible together.
  float transitionOpacity = 1.0;
  if (uRole > 0.5) {
    transitionOpacity = uIsHero > 0.5 ? step(0.5, eased) : eased;
  } else if (uRole < -0.5) {
    transitionOpacity = uIsHero > 0.5 ? 1.0 - step(0.5, eased) : 1.0 - eased;
  }
  gl_FragColor = vec4(color.rgb, color.a * uOpacity * transitionOpacity);
  #include <colorspace_fragment>
}
`;

const CHROMA_SHADE_FRAGMENT_SHADER = `
precision highp float;

varying vec2 vUv;
uniform float uOpacity;

void main() {
  float alpha;
  if (vUv.x < 0.27) {
    alpha = mix(0.92, 0.74, vUv.x / 0.27);
  } else if (vUv.x < 0.43) {
    alpha = mix(0.74, 0.34, (vUv.x - 0.27) / 0.16);
  } else if (vUv.x < 0.62) {
    alpha = mix(0.34, 0.0, (vUv.x - 0.43) / 0.19);
  } else {
    alpha = 0.0;
  }
  gl_FragColor = vec4(0.0, 0.0, 0.0, alpha * uOpacity);
}
`;

type TextureAsset = {
  texture: Texture;
  aspect: number;
};

type IndexEvent = CustomEvent<{ index: number }>;

type ViewportRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type FaceFrame = {
  rect: ViewportRect;
  rotationY: number;
  rotationZ: number;
  opacity: number;
};

type MasteryFrame = {
  front: FaceFrame;
  back: FaceFrame;
  gradientOpacity: number;
  copyOpacity: number;
};

type MasteryFrameEvent = CustomEvent<MasteryFrame>;

type HeroFrame = {
  rect: ViewportRect;
  frontRect?: ViewportRect;
  frontContentRect?: ViewportRect;
  backRect?: ViewportRect;
  chromaRect?: ViewportRect;
  frontRotationY: number;
  backRotationY: number;
  frontOpacity: number;
  backOpacity: number;
  depthProgress: number;
  characterExitProgress: number;
  characterOpacity: number;
  shadowOpacity: number;
  commandBodyOffset?: number;
  chromaRotationY?: number;
  chromaRotationZ?: number;
  chromaOpacity?: number;
  chromaHeroOpacity?: number;
};

type HeroFrameEvent = CustomEvent<HeroFrame>;

class TextureTransition {
  current = 0;
  from = 0;
  target = 0;
  startedAt = 0;
  duration = 680;

  constructor(initialIndex: number, reduceMotion: boolean) {
    this.current = initialIndex;
    this.from = initialIndex;
    this.target = initialIndex;
    this.duration = reduceMotion ? 1 : 680;
  }

  set(index: number) {
    if (index === this.target) return false;
    const now = performance.now();

    // A second tab click can arrive before the previous texture transition
    // has finished. Starting from the old target made a not-yet-visible image
    // become the new source instantly, which looked like a flash or two cards
    // briefly occupying the same state. Continue from whichever side of the
    // current transition is actually dominant on screen.
    if (this.current !== this.target) {
      const progress = Math.min(1, (now - this.startedAt) / this.duration);
      this.current = progress < 0.5 ? this.from : this.target;
    }

    this.from = this.current;
    this.target = index;
    this.startedAt = now;
    return true;
  }

  sample(time: number) {
    if (this.current === this.target) {
      return { from: this.current, to: this.target, progress: 1, active: false };
    }

    const progress = Math.min(1, (time - this.startedAt) / this.duration);
    if (progress >= 1) this.current = this.target;
    return {
      from: this.from,
      to: this.target,
      progress,
      active: progress < 1,
    };
  }
}

const parseNumber = (value: string, fallback = 0) => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const createMaskGeometryFromSvg = (svgMarkup: string, width: number, height: number) => {
  const loader = new SVGLoader();
  const svg = loader.parse(svgMarkup);
  const shapes = svg.paths.flatMap((path) => SVGLoader.createShapes(path));
  if (shapes.length === 0) throw new Error('The supplied Prisma Rift SVG mask has no filled path.');
  const geometry = new ShapeGeometry(shapes, 32);

  geometry.translate(-width / 2, -height / 2, 0);
  geometry.scale(1 / width, -1 / height, 1);
  geometry.computeBoundingBox();
  return geometry;
};

const loadTexture = async (loader: TextureLoader, source: string) => {
  const texture = await loader.loadAsync(source);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  const image = texture.image as { width?: number; height?: number };
  return {
    texture,
    aspect: (image.width ?? 1) / Math.max(1, image.height ?? 1),
  } satisfies TextureAsset;
};

const getImageSources = (selector: string) => (
  [...document.querySelectorAll<HTMLImageElement>(selector)]
    .map((image) => image.currentSrc || image.getAttribute('src') || '')
    .filter(Boolean)
);

const HERO_BACK_MASK_SVG = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">
    <path d="M .012 0 Q 0 0 0 .018 L 0 .982 Q 0 1 .012 1 L .259 1 Q .2712 1 .282 .994 L .338 .963 Q .3481 .957 .36 .957 L .632 .957 Q .6442 .957 .655 .962 L .729 .994 Q .7404 1 .752 1 L .988 1 Q 1 1 1 .982 L 1 .018 Q 1 0 .988 0 Z" />
  </svg>
`;

const CHROMA_MASK_SVG = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1860 1020">
    <path d="M 20 0 H 1840 Q 1860 0 1860 20 V 1000 Q 1860 1020 1840 1020 H 20 Q 0 1020 0 1000 V 20 Q 0 0 20 0 Z" />
  </svg>
`;

const bootHeroRenderer = async () => {
  // Hero mask breakpoints intentionally differ from the general page-layout
  // breakpoints. The supplied compact SVG is authored for the full 320–767
  // range; switching to the 728px tablet geometry at 600px caused the mask
  // and every layer inside it to jump sideways and change scale.
  const mobileHeroLayout = window.matchMedia('(max-width: 767.98px)').matches;
  const tabletHeroLayout = !mobileHeroLayout
    && window.matchMedia('(max-width: 1024px)').matches;
  const compactHeroLayout = mobileHeroLayout || tabletHeroLayout;

  const frontBaseWidth = mobileHeroLayout ? 343 : tabletHeroLayout ? 728 : 1850;
  const frontMaskHeight = mobileHeroLayout ? 772 : tabletHeroLayout ? 970 : 1010;
  const backBaseWidth = mobileHeroLayout ? 343 : tabletHeroLayout ? 728 : 520;
  const backBaseHeight = mobileHeroLayout ? 568 : tabletHeroLayout ? 880 : 697;
  const commandBodyHeight = mobileHeroLayout ? 210 : tabletHeroLayout ? 292 : 292;
  const frontMaskSvg = mobileHeroLayout
    ? heroMobileSvg
    : tabletHeroLayout
      ? heroTabletSvg
      : heroDesktopSvg;
  const commandBodySvg = mobileHeroLayout
    ? duelBodyMobileSvg
    : tabletHeroLayout
      ? duelBodyTabletSvg
      : duelBodyDesktopSvg;

  const heroProxy = document.querySelector<HTMLElement>('[data-hero-shape]');
  const frontScene = heroProxy?.querySelector<HTMLElement>('.hero__scene');
  const backImage = heroProxy?.querySelector<HTMLImageElement>('.hero-back__image-wrap img');
  const chromasSection = document.querySelector<HTMLElement>('.chromas');
  if (!heroProxy || !frontScene || !backImage || !chromasSection) return;

  const layerImages = [
    frontScene.querySelector<HTMLImageElement>('.hero__background'),
    frontScene.querySelector<HTMLImageElement>('.hero__platform'),
    frontScene.querySelector<HTMLImageElement>('.hero__character--one'),
    frontScene.querySelector<HTMLImageElement>('.hero__character--two'),
    frontScene.querySelector<HTMLImageElement>('.hero__shadow'),
    frontScene.querySelector<HTMLImageElement>('.hero__character--three'),
    frontScene.querySelector<HTMLImageElement>('.hero__character--four'),
  ];
  if (layerImages.some((image) => !image)) return;

  const sources = layerImages.map((image) => (
    image?.currentSrc || image?.getAttribute('src') || ''
  ));
  const backSource = backImage.currentSrc || backImage.getAttribute('src') || '';
  const chromaSlides = compactHeroLayout
    ? []
    : [...document.querySelectorAll<HTMLElement>('[data-chroma-slide]')];
  const chromaBackgroundSources = chromaSlides.map((slide) => {
    const image = slide.querySelector<HTMLImageElement>('.chroma-slide__background');
    return image?.currentSrc || image?.getAttribute('src') || '';
  });
  const chromaHeroSources = chromaSlides.map((slide) => {
    const image = slide.querySelector<HTMLImageElement>('.chroma-slide__hero');
    return image?.currentSrc || image?.getAttribute('src') || '';
  });
  if (
    sources.some((source) => !source)
    || !backSource
    || (!compactHeroLayout && chromaSlides.length !== 4)
    || (!compactHeroLayout && chromaBackgroundSources.some((source) => !source))
    || (!compactHeroLayout && chromaHeroSources.some((source) => !source))
  ) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'webgl-hero-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      depth: false,
      stencil: true,
      powerPreference: 'high-performance',
      premultipliedAlpha: true,
    });
  } catch (error) {
    console.warn('Prisma Rift hero renderer is unavailable; using the CSS fallback.', error);
    canvas.remove();
    return;
  }

  renderer.autoClear = false;
  renderer.setClearColor(0xf5f5f5, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = SRGBColorSpace;

  const textureLoader = new TextureLoader();
  let textures: TextureAsset[];
  let backTexture: TextureAsset;
  let chromaBackgroundTextures: TextureAsset[];
  let chromaHeroTextures: TextureAsset[];
  try {
    [textures, backTexture, chromaBackgroundTextures, chromaHeroTextures] = await Promise.all([
      Promise.all(sources.map((source) => loadTexture(textureLoader, source))),
      loadTexture(textureLoader, backSource),
      compactHeroLayout
        ? Promise.resolve([])
        : Promise.all(chromaBackgroundSources.map((source) => loadTexture(textureLoader, source))),
      compactHeroLayout
        ? Promise.resolve([])
        : Promise.all(chromaHeroSources.map((source) => loadTexture(textureLoader, source))),
    ]);
  } catch (error) {
    console.warn('Prisma Rift hero textures could not be prepared; using the CSS fallback.', error);
    renderer.dispose();
    canvas.remove();
    return;
  }

  const frontGeometry = createMaskGeometryFromSvg(
    frontMaskSvg,
    frontBaseWidth,
    frontMaskHeight,
  );
  const backGeometry = createMaskGeometryFromSvg(HERO_BACK_MASK_SVG, 1, 1);
  const commandBodyGeometry = createMaskGeometryFromSvg(
    commandBodySvg,
    backBaseWidth,
    commandBodyHeight,
  );
  const chromaGeometry = createMaskGeometryFromSvg(CHROMA_MASK_SVG, 1860, 1020);

  const createMask = (geometry: ShapeGeometry) => {
    const material = new ShaderMaterial({
      vertexShader: MASK_VERTEX_SHADER,
      fragmentShader: MASK_FRAGMENT_SHADER,
      colorWrite: false,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
      blending: NoBlending,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: AlwaysStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: ReplaceStencilOp,
    });
    return new Mesh(geometry, material);
  };

  const createLayerMaterial = (texture: Texture, transparent = true) => new MeshBasicMaterial({
    map: texture,
    transparent,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: EqualStencilFunc,
    stencilFail: KeepStencilOp,
    stencilZFail: KeepStencilOp,
    stencilZPass: KeepStencilOp,
  });

  const frontMask = createMask(frontGeometry);
  const frontMaskScene = new Scene();
  frontMaskScene.add(frontMask);
  const frontGroup = new Group();
  const frontSceneWebGL = new Scene();
  frontSceneWebGL.add(frontGroup);

  const layerMeshes = textures.map((asset, index) => {
    const mesh = new Mesh(
      new PlaneGeometry(1, 1),
      createLayerMaterial(asset.texture, index !== 0),
    );
    frontGroup.add(mesh);
    return mesh;
  });
  const shade = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      color: 0x000000,
      opacity: 0.2,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: EqualStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: KeepStencilOp,
    }),
  );
  // Match the DOM stack: background, shade, platform, then the Champions.
  layerMeshes[0].renderOrder = 0;
  shade.renderOrder = 1;
  layerMeshes[1].renderOrder = 2;
  layerMeshes.slice(2).forEach((mesh) => {
    mesh.renderOrder = 3;
  });
  frontGroup.add(shade);
  frontGroup.remove(layerMeshes[1]);
  frontGroup.add(layerMeshes[1]);
  layerMeshes.slice(2).forEach((mesh) => {
    frontGroup.remove(mesh);
    frontGroup.add(mesh);
  });

  const backMask = createMask(backGeometry);
  const backMaskScene = new Scene();
  backMaskScene.add(backMask);
  const backPlane = new Mesh(
    new PlaneGeometry(1, 1),
    createLayerMaterial(backTexture.texture, false),
  );
  backPlane.scale.set(backBaseWidth, backBaseHeight, 1);
  backPlane.renderOrder = 0;
  const commandBody = new Mesh(
    commandBodyGeometry,
    new MeshBasicMaterial({
      color: 0xd8dff3,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: EqualStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: KeepStencilOp,
    }),
  );
  commandBody.scale.set(backBaseWidth, commandBodyHeight, 1);
  commandBody.renderOrder = 1;
  const backGroup = new Group();
  backGroup.add(backPlane, commandBody);
  const backSceneWebGL = new Scene();
  backSceneWebGL.add(backGroup);

  const chromaMask = createMask(chromaGeometry);
  const chromaMaskScene = new Scene();
  chromaMaskScene.add(chromaMask);
  const chromaSceneWebGL = new Scene();
  const createChromaMaterial = (texture: Texture) => new ShaderMaterial({
    vertexShader: CONTENT_VERTEX_SHADER,
    fragmentShader: CHROMA_LAYER_FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uTexture: { value: texture },
      uProgress: { value: 1 },
      uOpacity: { value: 0 },
      uDirection: { value: 1 },
      uRole: { value: 0 },
      uIsHero: { value: 0 },
    },
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: EqualStencilFunc,
    stencilFail: KeepStencilOp,
    stencilZFail: KeepStencilOp,
    stencilZPass: KeepStencilOp,
  });
  const chromaGroups = chromaBackgroundTextures.map((background, index) => {
    const group = new Group();
    const backgroundMesh = new Mesh(
      new PlaneGeometry(1, 1),
      createChromaMaterial(background.texture),
    );
    const heroMesh = new Mesh(
      new PlaneGeometry(1, 1),
      createChromaMaterial(chromaHeroTextures[index].texture),
    );
    backgroundMesh.renderOrder = 0;
    heroMesh.renderOrder = 1;
    group.add(backgroundMesh, heroMesh);
    chromaSceneWebGL.add(group);
    return { group, backgroundMesh, heroMesh };
  });
  const chromaShadeMaterial = new ShaderMaterial({
    vertexShader: CONTENT_VERTEX_SHADER,
    fragmentShader: CHROMA_SHADE_FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uOpacity: { value: 0 },
    },
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: EqualStencilFunc,
    stencilFail: KeepStencilOp,
    stencilZFail: KeepStencilOp,
    stencilZPass: KeepStencilOp,
  });
  const chromaShade = new Mesh(new PlaneGeometry(1, 1), chromaShadeMaterial);
  chromaShade.renderOrder = 20;
  chromaSceneWebGL.add(chromaShade);

  const cameraDistance = 8000;
  const camera = new PerspectiveCamera(30, 1, 0.1, cameraDistance * 2);
  camera.position.z = cameraDistance;

  let viewportWidth = 0;
  let viewportHeight = 0;
  let viewportLeft = 0;
  let viewportTop = 0;
  let animationFrame = 0;
  let frame: HeroFrame | null = null;
  const reduceHeroMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const initialChromaIndex = Math.max(
    0,
    chromaSlides.findIndex((slide) => slide.classList.contains('is-active')),
  );
  const chromaTransition = new TextureTransition(initialChromaIndex, reduceHeroMotion);

  const resize = () => {
    // Keep the drawing surface aligned with the visible viewport. Responsive
    // card gutters belong to the WebGL scene rect, not to the canvas itself;
    // applying them here as well would shrink and clip the mask twice.
    const documentWidth = document.documentElement.clientWidth;
    canvas.style.left = '0px';
    canvas.style.right = 'auto';
    canvas.style.width = `${Math.max(1, documentWidth)}px`;
    canvas.style.height = `${window.innerHeight}px`;
    const canvasRect = canvas.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.round(canvasRect.width));
    const nextHeight = Math.max(1, Math.round(canvasRect.height));
    viewportLeft = canvasRect.left;
    viewportTop = canvasRect.top;
    if (viewportWidth === nextWidth && viewportHeight === nextHeight) return;
    viewportWidth = nextWidth;
    viewportHeight = nextHeight;
    renderer.setSize(viewportWidth, viewportHeight, false);
    camera.aspect = viewportWidth / Math.max(1, viewportHeight);
    camera.fov = MathUtils.radToDeg(2 * Math.atan(viewportHeight / (2 * cameraDistance)));
    camera.updateProjectionMatrix();
  };

  const setPlaneRect = (
    mesh: Mesh,
    left: number,
    top: number,
    width: number,
    height: number,
    baseHeight: number,
    baseWidth = 1850,
  ) => {
    mesh.position.set(left + width / 2 - baseWidth / 2, baseHeight / 2 - top - height / 2, 0);
    mesh.scale.set(width, height, 1);
  };

  const setMaterialOpacity = (mesh: Mesh, opacity: number) => {
    const material = mesh.material as MeshBasicMaterial;
    material.opacity = opacity;
    material.visible = opacity > 0.001;
  };

  const setChromaMaterial = (
    mesh: Mesh,
    progress: number,
    opacity: number,
    direction: number,
    role: number,
    isHero: boolean,
  ) => {
    const material = mesh.material as ShaderMaterial;
    material.uniforms.uProgress.value = progress;
    material.uniforms.uOpacity.value = opacity;
    material.uniforms.uDirection.value = direction;
    material.uniforms.uRole.value = role;
    material.uniforms.uIsHero.value = isHero ? 1 : 0;
    material.visible = opacity > 0.001;
  };

  const faceIsVisible = (opacity: number, rotationY: number, rect: ViewportRect) => (
    opacity > 0.001
    && Math.abs(Math.cos(rotationY)) > 0.025
    && rect.width > 2
    && rect.height > 2
    && rect.left + rect.width > 0
    && rect.left < viewportWidth
    && rect.top + rect.height > 0
    && rect.top < viewportHeight
  );

  const render = (time: number) => {
    animationFrame = 0;
    // This canvas owns only the Hero → Command → Chroma sequence. Keep it
    // physically out of the compositor once that sequence has left the
    // viewport, even if Safari replays a stale WebGL frame after a long
    // scroll. The separate persistent renderer continues to own Game Modes.
    if (sequenceEnded || document.documentElement.classList.contains('webgl-hero-sequence-ended')) {
      renderer.clear(true, true, true);
      canvas.style.visibility = 'hidden';
      return;
    }
    canvas.style.visibility = 'visible';
    resize();
    renderer.clear(true, true, true);
    if (!frame) return;

    const frontRect = frame.frontRect ?? frame.rect;
    const frontContentRect = frame.frontContentRect ?? frontRect;
    const backRect = frame.backRect ?? frame.rect;
    const chromaRect = frame.chromaRect ?? frame.rect;
    const getCenter = (rect: ViewportRect) => ({
      x: rect.left - viewportLeft + rect.width / 2 - viewportWidth / 2,
      y: viewportHeight / 2 - (rect.top - viewportTop + rect.height / 2),
    });
    const frontCenter = getCenter(frontRect);
    const backCenter = getCenter(backRect);
    const chromaCenter = getCenter(chromaRect);
    const frontRotation = MathUtils.degToRad(frame.frontRotationY);
    const backRotation = MathUtils.degToRad(frame.backRotationY);
    const chromaRotation = MathUtils.degToRad(frame.chromaRotationY ?? 0);
    const chromaRotationZ = MathUtils.degToRad(frame.chromaRotationZ ?? 0);
    // Pointer interaction is authored by the page because it also controls
    // the DOM fallback. Read the same inline values here so the WebGL face
    // keeps the opening-scene parallax instead of becoming a static bitmap.
    const parallaxX = Number.parseFloat(
      heroProxy.style.getPropertyValue('--hero-parallax-x'),
    ) || 0;
    const parallaxY = Number.parseFloat(
      heroProxy.style.getPropertyValue('--hero-parallax-y'),
    ) || 0;
    const tiltX = MathUtils.degToRad(Number.parseFloat(
      heroProxy.style.getPropertyValue('--hero-tilt-x'),
    ) || 0);
    const tiltY = MathUtils.degToRad(Number.parseFloat(
      heroProxy.style.getPropertyValue('--hero-tilt-y'),
    ) || 0);
    const tiltZ = MathUtils.degToRad(Number.parseFloat(
      heroProxy.style.getPropertyValue('--hero-tilt-z'),
    ) || 0);

    const frontVisible = faceIsVisible(frame.frontOpacity, frontRotation, frontRect);
    if (frontVisible) {
      // The CSS version resizes the mask while its 1850px scene remains at a
      // stable internal scale. Use a separate content rect so the platform,
      // background and Champions do not shrink/stretch with the moving mask.
      const baseHeight = frontContentRect.height
        / Math.max(0.001, frontContentRect.width / frontBaseWidth);
      const scale = frontContentRect.width / frontBaseWidth;
      // Do not inverse-scale the artwork against perspective. The CSS card
      // rotates the mask and its already-positioned scene as one surface;
      // inverse-cosine compensation made the platform visibly stretch inside.
      const facingScale = 1;
      const exit = frame.characterExitProgress;
      const float = Math.sin(time / 670) * 8;

      frontMask.position.set(frontCenter.x, frontCenter.y, 0);
      frontMask.scale.set(frontRect.width, frontRect.height, 1);
      frontMask.rotation.set(tiltX, frontRotation + tiltY, tiltZ);

      frontGroup.position.set(frontCenter.x, frontCenter.y, 0);
      frontGroup.scale.set(scale, scale, 1);
      frontGroup.rotation.set(tiltX, frontRotation + tiltY, tiltZ);

      if (mobileHeroLayout) {
        const platformWidth = frontBaseWidth * 1.77;
        const platformHeight = platformWidth / textures[1].aspect;
        const oneWidth = frontBaseWidth * 0.306;
        const oneHeight = oneWidth / textures[2].aspect;
        const twoWidth = frontBaseWidth * 0.49;
        const twoHeight = twoWidth / textures[3].aspect;
        const shadowWidth = frontBaseWidth * 0.207;
        const shadowHeight = shadowWidth / textures[4].aspect;
        const threeWidth = frontBaseWidth * 0.347;
        const threeHeight = threeWidth / textures[5].aspect;
        const fourWidth = frontBaseWidth * 0.257;
        const fourHeight = fourWidth / textures[6].aspect;
        const backgroundHeight = baseHeight;
        const backgroundWidth = Math.max(
          frontBaseWidth,
          backgroundHeight * textures[0].aspect,
        );

        setPlaneRect(
          layerMeshes[0],
          (frontBaseWidth - backgroundWidth) / 2,
          0,
          backgroundWidth,
          backgroundHeight,
          baseHeight,
          frontBaseWidth,
        );
        setPlaneRect(shade, 0, 0, frontBaseWidth, baseHeight, baseHeight, frontBaseWidth);
        setPlaneRect(
          layerMeshes[1],
          -frontBaseWidth * 0.315 + 5 * frame.depthProgress,
          baseHeight + baseHeight * 0.043 - platformHeight,
          platformWidth,
          platformHeight,
          baseHeight,
          frontBaseWidth,
        );
        setPlaneRect(layerMeshes[2], -frontBaseWidth * 0.07 - frontBaseWidth * 0.4 * exit / facingScale, baseHeight - baseHeight * 0.0025 - oneHeight, oneWidth, oneHeight, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[3], frontBaseWidth * 0.04 - frontBaseWidth * 0.7 * exit / facingScale, baseHeight - twoHeight, twoWidth, twoHeight, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[4], frontBaseWidth * 0.516, baseHeight - baseHeight * 0.058 - shadowHeight, shadowWidth, shadowHeight, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[5], frontBaseWidth * 0.446 + 8 * exit / facingScale, baseHeight - baseHeight * 0.089 - threeHeight - baseHeight * 0.55 * exit - float * 0.5, threeWidth, threeHeight, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[6], frontBaseWidth - fourWidth + 1 + frontBaseWidth * 0.42 * exit / facingScale, baseHeight - baseHeight * 0.0065 - fourHeight, fourWidth, fourHeight, baseHeight, frontBaseWidth);
      } else if (tabletHeroLayout) {
        setPlaneRect(layerMeshes[0], -669, -142, 2048, 1152, baseHeight, frontBaseWidth);
        setPlaneRect(shade, 0, 0, frontBaseWidth, baseHeight, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[1], -219 + 7 * frame.depthProgress, baseHeight - 166, 1128, 206, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[2], -87 - 310 * exit / facingScale, baseHeight - 389, 231, 404, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[3], 13 - 520 * exit / facingScale, baseHeight - 457, 370, 445, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[4], 349, baseHeight - 134, 157, 63, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[5], 295 + 12 * exit / facingScale, baseHeight - 381 - 360 * exit - float * 0.6, 262, 273, baseHeight, frontBaseWidth);
        setPlaneRect(layerMeshes[6], 534 + 300 * exit / facingScale, baseHeight - 395, 195, 402, baseHeight, frontBaseWidth);
      } else {
        setPlaneRect(
          layerMeshes[0],
          -99 + parallaxX,
          -71 + parallaxY,
          2048,
          baseHeight + 142,
          baseHeight,
        );
        layerMeshes[0].scale.multiplyScalar(1.035);
        setPlaneRect(shade, 0, 0, 1850, baseHeight, baseHeight);
        setPlaneRect(layerMeshes[1], -354 - parallaxX * 0.28 + 12 * frame.depthProgress, baseHeight - 236 - parallaxY * 0.18, 2494, 455, baseHeight);
        setPlaneRect(layerMeshes[2], -35 - parallaxX * 0.16 - 560 * exit / facingScale, baseHeight - 758 - parallaxY * 0.1 + 12 * exit, 500 * (1 + 0.18 * exit), 874 * (1 + 0.18 * exit), baseHeight);
        setPlaneRect(layerMeshes[3], 182 - parallaxX * 0.22 - 980 * exit / facingScale, baseHeight - 841 - parallaxY * 0.14 + 24 * exit, 799 * (1 + 0.26 * exit), 961 * (1 + 0.26 * exit), baseHeight);
        setPlaneRect(layerMeshes[4], 907, baseHeight - 208, 340 * (1 - 0.46 * (1 - frame.shadowOpacity)), 136, baseHeight);
        setPlaneRect(layerMeshes[5], 791 - parallaxX * 0.34 + 22 * exit / facingScale, baseHeight - 818 - parallaxY * 0.24 - 520 * exit - float, 567, 590, baseHeight);
        setPlaneRect(layerMeshes[6], 1308 - parallaxX * 0.26 + 560 * exit / facingScale, baseHeight - 773 - parallaxY * 0.16 + 14 * exit, 421 * (1 + 0.2 * exit), 870 * (1 + 0.2 * exit), baseHeight);
      }
      layerMeshes[5].rotation.z = MathUtils.degToRad(4 * exit);
      layerMeshes[6].rotation.z = MathUtils.degToRad(3 * exit);

      setMaterialOpacity(layerMeshes[0], frame.frontOpacity);
      setMaterialOpacity(layerMeshes[1], frame.frontOpacity);
      setMaterialOpacity(layerMeshes[2], frame.frontOpacity * frame.characterOpacity);
      setMaterialOpacity(layerMeshes[3], frame.frontOpacity * frame.characterOpacity);
      setMaterialOpacity(layerMeshes[4], frame.frontOpacity * frame.shadowOpacity * 0.82);
      setMaterialOpacity(layerMeshes[5], frame.frontOpacity * frame.characterOpacity);
      setMaterialOpacity(layerMeshes[6], frame.frontOpacity * frame.characterOpacity);
      (shade.material as MeshBasicMaterial).opacity = 0.2 * frame.frontOpacity;

      renderer.clear(false, false, true);
      renderer.render(frontMaskScene, camera);
      renderer.render(frontSceneWebGL, camera);
    }

    if (faceIsVisible(frame.backOpacity, backRotation, backRect)) {
      backMask.position.set(backCenter.x, backCenter.y, 0);
      backMask.scale.set(backRect.width, backRect.height, 1);
      backMask.rotation.set(0, backRotation, 0);

      // The artwork and its shaped blue body are children of the same group.
      // They therefore keep one perspective, size and scroll position instead
      // of drifting apart during the Command Your Deck turn.
      backGroup.position.set(backCenter.x, backCenter.y, 0);
      backGroup.scale.set(
        backRect.width / backBaseWidth,
        backRect.height / backBaseHeight,
        1,
      );
      backGroup.rotation.set(0, backRotation, 0);
      backPlane.position.set(0, 0, 0);
      // Match CSS object-fit: cover without stretching the 520×635 artwork.
      backPlane.scale.set(backBaseHeight * backTexture.aspect, backBaseHeight, 1);
      commandBody.position.set(
        0,
        -backBaseHeight / 2
          + commandBodyHeight / 2
          - (frame.commandBodyOffset ?? 0) * commandBodyHeight,
        0,
      );
      commandBody.scale.set(backBaseWidth, commandBodyHeight, 1);
      setMaterialOpacity(backPlane, frame.backOpacity);
      setMaterialOpacity(commandBody, frame.backOpacity);

      renderer.clear(false, false, true);
      renderer.render(backMaskScene, camera);
      renderer.render(backSceneWebGL, camera);
    }

    const chromaOpacity = frame.chromaOpacity ?? 0;
    const chromaVisible = faceIsVisible(chromaOpacity, chromaRotation, chromaRect);
    if (chromaVisible) {
      const baseWidth = 1860;
      const baseHeight = chromaRect.height / Math.max(0.001, chromaRect.width / baseWidth);
      const scale = chromaRect.width / baseWidth;

      chromaMask.position.set(chromaCenter.x, chromaCenter.y, 0);
      chromaMask.scale.set(chromaRect.width, chromaRect.height, 1);
      chromaMask.rotation.set(0, chromaRotation, chromaRotationZ);
      chromaShade.position.set(chromaCenter.x, chromaCenter.y, 0);
      chromaShade.scale.set(chromaRect.width, chromaRect.height, 1);
      chromaShade.rotation.set(0, chromaRotation, chromaRotationZ);
      chromaShadeMaterial.uniforms.uOpacity.value = chromaOpacity;

      const layouts = [
        {
          backgroundTop: -444.5,
          backgroundLeft: 0,
          backgroundMinWidth: 2794,
          backgroundMinHeight: 1572.46,
          heroLeft: 1035,
        },
        {
          backgroundTop: -297,
          backgroundLeft: 0,
          backgroundMinWidth: 2642,
          backgroundMinHeight: 1487,
          heroLeft: 865,
        },
        {
          backgroundTop: -605,
          backgroundLeft: -267,
          backgroundMinWidth: 3364,
          backgroundMinHeight: 1893,
          heroLeft: 795,
        },
        {
          backgroundTop: -14,
          backgroundLeft: 0,
          backgroundMinWidth: 1860,
          backgroundMinHeight: 1048,
          heroLeft: 1050,
        },
      ];

      chromaGroups.forEach(({ group, backgroundMesh, heroMesh }, index) => {
        const layout = layouts[index];
        const backgroundAsset = chromaBackgroundTextures[index];
        const heroAsset = chromaHeroTextures[index];
        const backgroundHeight = Math.max(
          layout.backgroundMinHeight,
          baseHeight - layout.backgroundTop,
        );
        const backgroundWidth = Math.max(
          layout.backgroundMinWidth,
          backgroundHeight * backgroundAsset.aspect,
        );
        const heroWidth = 650;
        const heroHeight = heroWidth / Math.max(0.001, heroAsset.aspect);

        group.position.set(chromaCenter.x, chromaCenter.y, 0);
        // Chroma artwork follows the face at its true final scale. Applying
        // inverse-cosine compensation made the Champion oversized near the
        // edge-on phase and therefore appear to shrink as the card settled.
        group.scale.set(scale, scale, 1);
        group.rotation.set(0, chromaRotation, chromaRotationZ);
        setPlaneRect(
          backgroundMesh,
          layout.backgroundLeft,
          layout.backgroundTop,
          backgroundWidth,
          backgroundHeight,
          baseHeight,
          baseWidth,
        );
        setPlaneRect(
          heroMesh,
          layout.heroLeft,
          baseHeight - heroHeight,
          heroWidth,
          heroHeight,
          baseHeight,
          baseWidth,
        );
      });

      const transition = chromaTransition.sample(time);
      const chromaHeroOpacity = frame.chromaHeroOpacity ?? chromaOpacity;
      chromaGroups.forEach(({ backgroundMesh, heroMesh }, index) => {
        let layerOpacity = 0;
        let direction = 1;
        let role = 0;
        if (transition.from === transition.to && index === transition.to) {
          layerOpacity = 1;
        } else if (index === transition.from) {
          layerOpacity = 1;
          direction = 1;
          role = -1;
        } else if (index === transition.to) {
          layerOpacity = 1;
          direction = -0.72;
          role = 1;
        }
        backgroundMesh.renderOrder = role > 0 ? 1 : 0;
        heroMesh.renderOrder = role > 0 ? 11 : 10;
        setChromaMaterial(
          backgroundMesh,
          transition.progress,
          layerOpacity * chromaOpacity,
          direction,
          role,
          false,
        );
        setChromaMaterial(
          heroMesh,
          transition.progress,
          layerOpacity * chromaHeroOpacity,
          direction,
          role,
          true,
        );
      });

      renderer.clear(false, false, true);
      renderer.render(chromaMaskScene, camera);
      renderer.render(chromaSceneWebGL, camera);
      if (transition.active) requestRender();
    }

    // The floating Champion is time-based, not scroll-based. Keep the hero
    // canvas alive only while the opening face is actually visible so the
    // motion stays smooth without rendering the entire page continuously.
    if (frontVisible) requestRender();
  };

  const requestRender = () => {
    if (!animationFrame) animationFrame = window.requestAnimationFrame(render);
  };

  let sequenceEnded = document.documentElement.classList.contains('webgl-hero-sequence-ended');
  const syncSequenceLifecycle = (ended: boolean) => {
    sequenceEnded = ended;
    if (ended) {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
      renderer.clear(true, true, true);
      canvas.style.visibility = 'hidden';
      return;
    }

    canvas.style.visibility = 'visible';
    requestRender();
  };

  window.addEventListener('prisma:webgl-hero-frame', (event) => {
    frame = (event as HeroFrameEvent).detail;
    requestRender();
  });
  window.addEventListener('chroma:change', (event) => {
    const { index } = (event as IndexEvent).detail;
    if (chromaTransition.set(index)) requestRender();
  });
  window.addEventListener('prisma:webgl-hero-sequence-state', (event) => {
    const detail = (event as CustomEvent<{ ended?: boolean }>).detail;
    syncSequenceLifecycle(detail?.ended === true);
  });
  window.addEventListener('resize', requestRender, { passive: true });
  window.addEventListener('scroll', () => {
    if (!sequenceEnded) requestRender();
  }, { passive: true });
  const proxyObserver = new ResizeObserver(requestRender);
  proxyObserver.observe(heroProxy);
  const styleObserver = new MutationObserver(requestRender);
  styleObserver.observe(heroProxy, { attributes: true, attributeFilter: ['style'] });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    window.cancelAnimationFrame(animationFrame);
    proxyObserver.disconnect();
    styleObserver.disconnect();
    canvas.remove();
    document.documentElement.classList.remove('webgl-hero-ready');
    document.documentElement.classList.remove('webgl-hero-foreground');
  });

  // Let the page calculate and submit the first frame while the CSS artwork
  // is still present. The renderer's rAF is queued by that synchronous event;
  // the following rAF hides the fallback only after WebGL has painted.
  window.dispatchEvent(new CustomEvent('prisma:webgl-hero-ready'));
  window.requestAnimationFrame(() => {
    document.documentElement.classList.add('webgl-hero-ready');
  });
};

const bootPersistentRenderer = async () => {
  const shapeProxy = document.querySelector<HTMLElement>('[data-mastery-shape]');
  const galleryProxy = document.querySelector<HTMLElement>('[data-mastery-gallery-face]');
  const masterySection = document.querySelector<HTMLElement>('[data-mastery-tabs]');
  const insideSection = document.querySelector<HTMLElement>('[data-inside-rift-slider]');
  if (!shapeProxy || !galleryProxy || !masterySection || !insideSection) return;

  const frontSources = getImageSources('[data-mastery-panel] .mastery-panel__arena');
  const backSources = getImageSources('[data-inside-rift-slide] img');
  if (frontSources.length === 0 || backSources.length === 0) return;

  const galleryCaptions = [...document.querySelectorAll<HTMLElement>('.inside-rift__caption')]
    .map((caption) => ({
      title: caption.querySelector('h3')?.textContent?.trim() ?? '',
      body: caption.querySelector('p')?.textContent?.trim() ?? '',
    }));
  const galleryCopy = document.createElement('div');
  galleryCopy.className = 'webgl-gallery-copy';
  galleryCopy.setAttribute('aria-hidden', 'true');
  galleryCopy.innerHTML = '<div class="webgl-gallery-copy__inner"><h3></h3><p></p></div>';
  galleryCopy.style.opacity = '0';
  galleryCopy.style.visibility = 'hidden';
  document.body.append(galleryCopy);
  const galleryCopyTitle = galleryCopy.querySelector<HTMLElement>('h3');
  const galleryCopyBody = galleryCopy.querySelector<HTMLElement>('p');
  let galleryCopyIndex = -1;
  const setGalleryCopy = (index: number) => {
    const copy = galleryCaptions[index] ?? galleryCaptions[0];
    if (!copy || index === galleryCopyIndex) return;
    galleryCopyIndex = index;
    if (galleryCopyTitle) galleryCopyTitle.textContent = copy.title;
    if (galleryCopyBody) galleryCopyBody.textContent = copy.body;
  };

  const canvas = document.createElement('canvas');
  canvas.className = 'webgl-persistent-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const compactLayout = window.matchMedia('(max-width: 1024px)').matches;
  const mobileLayout = window.matchMedia('(max-width: 599px)').matches;

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      depth: false,
      stencil: true,
      powerPreference: 'high-performance',
      premultipliedAlpha: true,
    });
  } catch (error) {
    console.warn('Prisma Rift stencil renderer is unavailable; using the CSS fallback.', error);
    canvas.remove();
    galleryCopy.remove();
    document.documentElement.classList.remove('webgl-requested', 'webgl-stencil-ready');
    document.documentElement.dataset.renderer = 'css-fallback';
    return;
  }

  renderer.autoClear = false;
  // Transparent antialiased SVG edges must carry the page RGB, otherwise the
  // browser interpolates them against black and produces a one-pixel contour.
  renderer.setClearColor(0xf5f5f5, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = SRGBColorSpace;

  const textureLoader = new TextureLoader();
  let frontTextures: TextureAsset[];
  let backTextures: TextureAsset[];
  try {
    [frontTextures, backTextures] = await Promise.all([
      Promise.all(frontSources.map((source) => loadTexture(textureLoader, source))),
      Promise.all(backSources.map((source) => loadTexture(textureLoader, source))),
    ]);
  } catch (error) {
    console.warn('Prisma Rift WebGL textures could not be prepared; using the CSS fallback.', error);
    renderer.dispose();
    canvas.remove();
    galleryCopy.remove();
    document.documentElement.classList.remove('webgl-requested', 'webgl-stencil-ready');
    document.documentElement.dataset.renderer = 'css-fallback';
    return;
  }

  const frontGeometry = mobileLayout
    ? createMaskGeometryFromSvg(gameModesMobileSvg, 343, 488)
    : compactLayout
      ? createMaskGeometryFromSvg(gameModesTabletSvg, 728, 703)
      : createMaskGeometryFromSvg(gameModesDesktopSvg, 1300, 704);
  const backGeometry = mobileLayout
    ? createMaskGeometryFromSvg(insideRiftMobileSvg, 343, 507)
    : compactLayout
      ? createMaskGeometryFromSvg(insideRiftTabletSvg, 728, 507)
      : createMaskGeometryFromSvg(insideRiftDesktopSvg, 1850, 924);

  const createFace = (geometry: ShapeGeometry, firstTexture: TextureAsset) => {
    const maskMaterial = new ShaderMaterial({
      vertexShader: MASK_VERTEX_SHADER,
      fragmentShader: MASK_FRAGMENT_SHADER,
      colorWrite: false,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
      blending: NoBlending,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: AlwaysStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: ReplaceStencilOp,
    });
    const maskMesh = new Mesh(geometry, maskMaterial);
    const maskScene = new Scene();
    maskScene.add(maskMesh);

    const contentMaterial = new ShaderMaterial({
      vertexShader: CONTENT_VERTEX_SHADER,
      fragmentShader: CONTENT_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uFromTexture: { value: firstTexture.texture },
        uToTexture: { value: firstTexture.texture },
        uTextureAspects: { value: new Vector2(firstTexture.aspect, firstTexture.aspect) },
        uViewportAspect: { value: 1 },
        uProgress: { value: 1 },
        uOpacity: { value: 1 },
        uGradientOpacity: { value: 0 },
        uRotationY: { value: 0 },
      },
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: EqualStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: KeepStencilOp,
    });
    const contentPlane = new Mesh(new PlaneGeometry(1, 1), contentMaterial);
    const contentScene = new Scene();
    contentScene.add(contentPlane);

    return { maskMesh, maskMaterial, maskScene, contentMaterial, contentPlane, contentScene };
  };

  // KPR-style handoff: both masks always exist. Nothing swaps geometry while
  // the card is moving; the front closes and the back opens from edge-on.
  const frontFace = createFace(frontGeometry, frontTextures[0]);
  const backFace = createFace(backGeometry, backTextures[0]);

  // The card now rotates as actual geometry. A moderately long lens keeps the
  // perspective elegant while still making the near edge visibly advance and
  // the far edge recede — unlike the old scaleX-style shader approximation.
  const cameraDistance = 8000;
  const camera = new PerspectiveCamera(
    30,
    window.innerWidth / window.innerHeight,
    0.1,
    cameraDistance * 2,
  );
  camera.position.z = cameraDistance;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const activeFrontIndex = Math.max(
    0,
    [...document.querySelectorAll('[data-mastery-panel]')]
      .findIndex((panel) => panel.classList.contains('is-active')),
  );
  const activeBackIndex = Math.max(
    0,
    [...document.querySelectorAll('[data-inside-rift-slide]')]
      .findIndex((slide) => slide.classList.contains('is-active')),
  );
  const frontTransition = new TextureTransition(activeFrontIndex, reduceMotion);
  const backTransition = new TextureTransition(activeBackIndex, reduceMotion);
  setGalleryCopy(activeBackIndex);

  let viewportWidth = 0;
  let viewportHeight = 0;
  let animationFrame = 0;
  let externalFrame: MasteryFrame | null = null;

  const resize = () => {
    const nextWidth = window.innerWidth;
    const nextHeight = window.innerHeight;
    if (viewportWidth === nextWidth && viewportHeight === nextHeight) return;
    viewportWidth = nextWidth;
    viewportHeight = nextHeight;
    renderer.setSize(viewportWidth, viewportHeight, false);
    camera.aspect = viewportWidth / Math.max(1, viewportHeight);
    camera.fov = MathUtils.radToDeg(2 * Math.atan(viewportHeight / (2 * cameraDistance)));
    camera.updateProjectionMatrix();
  };

  const requestRender = () => {
    if (!animationFrame) animationFrame = window.requestAnimationFrame(render);
  };

  const readProxyFrame = (): MasteryFrame => {
    const frontRect = shapeProxy.getBoundingClientRect();
    const backRect = galleryProxy.getBoundingClientRect();
    const frontIntersects = frontRect.bottom > 0 && frontRect.top < viewportHeight;
    const backIntersects = backRect.bottom > 0 && backRect.top < viewportHeight;
    const useSeparateBack = compactLayout
      && backIntersects
      && (!frontIntersects
        || Math.abs(backRect.top + backRect.height / 2 - viewportHeight / 2)
          < Math.abs(frontRect.top + frontRect.height / 2 - viewportHeight / 2));
    const style = getComputedStyle(useSeparateBack ? galleryProxy : shapeProxy);
    const rect = useSeparateBack ? backRect : frontRect;
    const shapeOpacity = style.visibility === 'hidden' ? 0 : parseNumber(style.opacity, 1);
    const frontOpacity = useSeparateBack
      ? 0
      : parseNumber(style.getPropertyValue('--mastery-front-opacity'), 1);
    const backOpacity = useSeparateBack
      ? 1
      : parseNumber(style.getPropertyValue('--mastery-back-opacity'), 0);

    return {
      front: {
        rect,
        rotationY: parseNumber(style.getPropertyValue('--mastery-front-mask-rotate'), 0),
        rotationZ: 0,
        opacity: shapeOpacity * frontOpacity,
      },
      back: {
        rect,
        rotationY: useSeparateBack
          ? 0
          : parseNumber(style.getPropertyValue('--mastery-back-mask-rotate'), 90),
        rotationZ: parseNumber(style.getPropertyValue('--inside-exit-mask-rotate-z'), 0),
        opacity: shapeOpacity * backOpacity,
      },
      gradientOpacity: parseNumber(
        style.getPropertyValue('--inside-gallery-copy-opacity'),
        useSeparateBack ? 1 : 0,
      ),
      copyOpacity: parseNumber(
        style.getPropertyValue('--inside-gallery-copy-opacity'),
        useSeparateBack ? 1 : 0,
      ),
    };
  };

  const faceIsVisible = (face: FaceFrame) => (
    face.opacity > 0.001
    && Math.abs(Math.cos(MathUtils.degToRad(face.rotationY))) > 0.028
    && face.rect.width > 2
    && face.rect.height > 2
    && face.rect.left + face.rect.width > 0
    && face.rect.left < viewportWidth
    && face.rect.top + face.rect.height > 0
    && face.rect.top < viewportHeight
  );

  const renderFace = (
    face: FaceFrame,
    webglFace: ReturnType<typeof createFace>,
    textures: TextureAsset[],
    transition: TextureTransition,
    time: number,
    gradientOpacity: number,
  ) => {
    if (!faceIsVisible(face)) return false;

    const sample = transition.sample(time);
    const from = textures[sample.from] ?? textures[0];
    const to = textures[sample.to] ?? from;
    const centerX = face.rect.left + face.rect.width / 2 - viewportWidth / 2;
    const centerY = viewportHeight / 2 - (face.rect.top + face.rect.height / 2);
    // Timeline angles describe the intended clockwise/front-facing motion.
    // Three.js positive Y rotation moves the right edge away from the camera,
    // so invert the sign to make that edge advance instead.
    const rotationY = -MathUtils.degToRad(face.rotationY);
    const rotationZ = MathUtils.degToRad(face.rotationZ);
    const facingScale = Math.min(
      6,
      1 / Math.max(0.167, Math.abs(Math.cos(rotationY))),
    );

    webglFace.maskMesh.position.set(centerX, centerY, 0);
    webglFace.maskMesh.scale.set(face.rect.width, face.rect.height, 1);
    webglFace.maskMesh.rotation.set(0, rotationY, rotationZ);

    // Match the hero transition: the entire image plane turns in 3D with the
    // SVG, while an inverse local X scale compensates for foreshortening. The
    // background therefore gains real near/far perspective without visually
    // collapsing into the rotating mask.
    webglFace.contentPlane.position.set(centerX, centerY, 0);
    webglFace.contentPlane.scale.set(face.rect.width * facingScale, face.rect.height, 1);
    webglFace.contentPlane.rotation.set(0, rotationY, rotationZ);
    webglFace.contentMaterial.uniforms.uFromTexture.value = from.texture;
    webglFace.contentMaterial.uniforms.uToTexture.value = to.texture;
    webglFace.contentMaterial.uniforms.uTextureAspects.value.set(from.aspect, to.aspect);
    webglFace.contentMaterial.uniforms.uViewportAspect.value = face.rect.width
      / Math.max(1, face.rect.height);
    webglFace.contentMaterial.uniforms.uProgress.value = sample.progress;
    webglFace.contentMaterial.uniforms.uOpacity.value = face.opacity;
    webglFace.contentMaterial.uniforms.uGradientOpacity.value = gradientOpacity;
    webglFace.contentMaterial.uniforms.uRotationY.value = rotationY;

    renderer.clear(false, false, true);
    renderer.render(webglFace.maskScene, camera);
    renderer.render(webglFace.contentScene, camera);
    return sample.active;
  };

  const render = (time: number) => {
    animationFrame = 0;
    resize();
    renderer.clear(true, true, true);

    const frame = externalFrame ?? readProxyFrame();
    const frontActive = renderFace(
      frame.front,
      frontFace,
      frontTextures,
      frontTransition,
      time,
      0,
    );
    const backActive = renderFace(
      frame.back,
      backFace,
      backTextures,
      backTransition,
      time,
      frame.gradientOpacity,
    );

    const backIsVisible = faceIsVisible(frame.back);
    const copyRect = frame.back.rect;
    galleryCopy.style.left = `${copyRect.left}px`;
    galleryCopy.style.top = `${copyRect.top}px`;
    galleryCopy.style.width = `${copyRect.width}px`;
    galleryCopy.style.height = `${copyRect.height}px`;
    galleryCopy.style.opacity = String(
      backIsVisible ? frame.copyOpacity * Math.min(1, frame.back.opacity) : 0,
    );
    galleryCopy.style.visibility = backIsVisible && frame.copyOpacity > 0.001
      ? 'visible'
      : 'hidden';

    if (frontActive || backActive) requestRender();
  };

  const renderImmediately = () => {
    if (animationFrame) {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    }
    render(performance.now());
  };

  const mutationObserver = compactLayout
    ? new MutationObserver(() => requestRender())
    : null;
  mutationObserver?.observe(shapeProxy, { attributes: true, attributeFilter: ['style'] });
  mutationObserver?.observe(galleryProxy, { attributes: true, attributeFilter: ['style', 'class'] });
  const resizeObserver = new ResizeObserver(() => requestRender());
  resizeObserver.observe(shapeProxy);
  resizeObserver.observe(galleryProxy);

  if (compactLayout) {
    window.addEventListener('scroll', () => requestRender(), { passive: true });
  }
  window.addEventListener('resize', () => requestRender(), { passive: true });
  window.addEventListener('prisma:webgl-mastery-frame', (event) => {
    externalFrame = (event as MasteryFrameEvent).detail;
    shapeProxy.style.setProperty(
      '--inside-gallery-copy-opacity',
      String(externalFrame.copyOpacity),
    );
    renderImmediately();
  });
  window.addEventListener('mastery:change', (event) => {
    const index = (event as IndexEvent).detail?.index;
    if (Number.isInteger(index) && frontTransition.set(index)) requestRender();
  });
  window.addEventListener('inside-rift:change', (event) => {
    const index = (event as IndexEvent).detail?.index;
    if (Number.isInteger(index)) {
      setGalleryCopy(index);
      if (backTransition.set(index)) requestRender();
    }
  });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    window.cancelAnimationFrame(animationFrame);
    mutationObserver?.disconnect();
    resizeObserver.disconnect();
    galleryCopy.remove();
    document.documentElement.classList.remove('webgl-requested', 'webgl-stencil-ready');
    document.documentElement.dataset.renderer = 'css-fallback';
  });

  // Paint before hiding the CSS fallback. This prevents a blank/dark mask if
  // the user reaches Game Modes while its textures are still being prepared.
  renderImmediately();
  document.documentElement.classList.add('webgl-stencil-ready');
  window.dispatchEvent(new CustomEvent('prisma:webgl-ready'));
};

export const initWebGLExperiment = () => {
  // Tablet and mobile use the deliberately simpler DOM composition. Running
  // the shared desktop WebGL proxy there created two independent owners for
  // the same card and caused Safari jumps, clipping and stale overlays.
  if (window.matchMedia('(max-width: 1024px)').matches) {
    document.documentElement.classList.remove(
      'webgl-requested',
      'webgl-hero-ready',
      'webgl-stencil-ready',
    );
    document.documentElement.dataset.renderer = 'css-fallback';
    return;
  }

  void bootHeroRenderer();

  const masterySection = document.querySelector<HTMLElement>('[data-mastery-tabs]');
  if (!masterySection) return;

  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    void bootPersistentRenderer();
  };

  if (masterySection.getBoundingClientRect().top < window.innerHeight * 2.5) {
    start();
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    start();
  }, { rootMargin: '150% 0px' });
  observer.observe(masterySection);
};
