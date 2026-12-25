import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import './ColonyTerrain.css';
import {
  heightAt,
  HEIGHT_POINTS,
  MAP_METRES,
  onMap,
  onPicture,
  SHOWN_METRES,
  type LoadedTemplate,
  type Position,
} from '../../data/mapTemplates';
import { Glide, seconds } from '../../helper/glide';
import { LEVEL_COLORS, levelPixels } from '../../helper/levelColors';
import {
  columnName,
  SECTOR_METRES,
  sectorName,
  SECTORS,
  SECTORS_START,
  type Sector,
} from '../../helper/sectors';
import { LAYERS, type Layer } from './finds';

/** A sign on the map */
export interface Pin extends Position {
  key: string;
  layer: Layer;
  label: string;
  /** Where to scan for it */
  sector?: Sector;
  deep: boolean;
  /** Smaller signs, for what is common, stay behind the others */
  scale?: number;
}

interface Circle extends Position {
  /** In metres */
  radius: number;
}

export type TerrainView = '2d' | '3d';

interface ColonyTerrainProps {
  /** With the finished landscape as soon as it is there */
  template: LoadedTemplate;
  pins: readonly Pin[];
  coldAreas: readonly Circle[];
  /** Everything else steps back */
  pointed: Layer | null;
  /** A plain map, or a landscape with mountains from the side */
  view: TerrainView;
  /** On the way from or to the planet */
  isMoving: boolean;
  /** On the way back: the landscape becomes flat again, and the signs disappear */
  isLeaving: boolean;
}

/* ------------------------------------------------------------------ */
/*  Scene: the map lies around 0,0,0 and is SIDE wide                 */
/* ------------------------------------------------------------------ */

const SIDE = 10;
/** Real heights would hardly be visible from this far above */
const EXAGGERATE = 1.6;
const HEIGHT_SCALE = (SIDE / SHOWN_METRES) * EXAGGERATE;
const BASE = 0.45; // Thickness of the block below the lowest point
const FOV = 30;
const MAX_COLD_AREAS = 2;

/** In seconds: from the plain map to the landscape, when it appears… */
const RISE = 1.4;
/** …when the view changes… */
const TILT = 0.9;
/** …and on the way back to the planet */
const SINK = 0.6;
/** One landscape turns into another */
const GROWTH = 0.9;

/** On the picture: from its edges to the sectors, and the side of one of them */
const SECTORS_EDGE = onPicture({ x: SECTORS_START + SECTORS * SECTOR_METRES, y: 0 }).x;
const SECTOR_SIDE = SECTOR_METRES / SHOWN_METRES;

interface SectorLabel extends Partial<Sector> {
  name: string;
  /** On the picture */
  place: Position;
}

/** Like on a chessboard: the columns are named below the sectors, the rows to the left of them */
const SECTOR_LABELS: readonly SectorLabel[] = Array.from({ length: SECTORS }, (_, i) => {
  const along = SECTORS_EDGE + (i + 0.5) * SECTOR_SIDE;
  // Far enough for the signs at the edge
  const beside = SECTORS_EDGE - 0.042;
  return [
    { name: columnName(i), column: i, place: { x: along, y: 1 - beside } },
    { name: String(i), row: i, place: { x: beside, y: 1 - along } },
  ];
}).flat();

interface CameraView {
  /** Angle from straight above */
  polar: number;
  /** What has to fit on the screen */
  width: number;
  height: number;
  /** Middle of the screen */
  target: number;
}

const FROM_ABOVE: CameraView = { polar: 0.0001, width: 10.5, height: 10.5, target: 0 };
const FROM_THE_SIDE: CameraView = { polar: 0.7, width: 11.6, height: 9.6, target: 0.3 };

/* Every point also knows its height in the landscape before, to grow from there to here */

const vertexShader = /* glsl */ `
attribute float before;
uniform float growth;
uniform float relief; // 0: a plain map, 1: the landscape
varying vec2 vUv;
varying float vHeight;
void main() {
  vUv = uv;
  vHeight = mix(before, position.y, growth) * relief;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, vHeight, position.z, 1.0);
}
`;

const toGlsl = (color: readonly number[]) =>
  `vec3(${color.map((part) => (part / 255).toFixed(4)).join(', ')})`;

const fragmentShader = /* glsl */ `
uniform sampler2D map; // With light and shadow
uniform sampler2D mapBefore;
uniform float growth;
uniform float relief;
uniform sampler2D levels; // See levelPixels
uniform float cell; // Size of its texels
uniform vec3 coldAreas[${MAX_COLD_AREAS}]; // x, y, radius
uniform float coldStrength;
uniform vec2 sector; // Column and row of the one that is pointed out, or below zero
varying vec2 vUv;

// One colour for each level and one for the mountains, with smooth edges
vec3 plainColor() {
  // The levels include the outer part of the map, and begin at the other corner
  vec2 at = ${(onMap({ x: 0, y: 0 }).x / MAP_METRES).toFixed(5)} - vUv * ${(SHOWN_METRES / MAP_METRES).toFixed(5)};
  vec2 reach = max(fwidth(at), vec2(cell));
  vec4 share = vec4(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 to = vec2(x, y);
      share += texture2D(levels, at + to * reach) * (2.0 - abs(to.x)) * (2.0 - abs(to.y)) / 16.0;
    }
  }
  share = clamp((share - 0.5) / max(fwidth(share), 0.001) + 0.5, 0.0, 1.0);
  return max(0.0, 1.0 - dot(share, vec4(1.0))) * ${toGlsl(LEVEL_COLORS[0])}
    ${LEVEL_COLORS.slice(1)
      .map((color, i) => `+ share[${i}] * ${toGlsl(color)}`)
      .join('\n    ')};
}

void main() {
  vec3 color = mix(texture2D(mapBefore, vUv).rgb, texture2D(map, vUv).rgb, growth);
  color = mix(plainColor(), color, relief);
  for (int i = 0; i < ${MAX_COLD_AREAS}; i++) {
    vec3 area = coldAreas[i];
    float edge = distance(vUv, area.xy) - area.z;
    float pixel = fwidth(edge);
    float inside = 1.0 - smoothstep(-pixel, pixel, edge);
    float line = 1.0 - smoothstep(pixel, 2.0 * pixel, abs(edge));
    float strength = max(0.4 * inside, 0.95 * line) * coldStrength * step(0.001, area.z);
    color = mix(color, vec3(0.72, 0.92, 1.0), strength);
  }

  // In sectors, from the bottom left
  vec2 at = vec2(vUv.x - ${SECTORS_EDGE.toFixed(4)}, ${(1 - SECTORS_EDGE).toFixed(4)} - vUv.y) / ${SECTOR_SIDE.toFixed(4)};
  vec2 pixel = fwidth(at);
  vec2 lines = 1.0 - smoothstep(0.4 * pixel, 1.2 * pixel, abs(fract(at - 0.5) - 0.5));
  vec2 beyond = abs(at - ${(SECTORS / 2).toFixed(1)}) - ${(SECTORS / 2).toFixed(1)} - pixel;
  float isDivided = step(max(beyond.x, beyond.y), 0.0);
  color = mix(color, vec3(0.13, 0.09, 0.25), 0.34 * max(lines.x, lines.y) * isDivided);
  vec2 away = (abs(at - sector - 0.5) - 0.5) / pixel;
  float edge = max(away.x, away.y); // In pixels, below zero inside
  float frame = 1.0 - smoothstep(1.0, 2.0, abs(edge));
  color = mix(color, vec3(1.0), max(frame, 0.28 * step(edge, 0.0)));

  gl_FragColor = vec4(color, 1.0);
}
`;

const wallFragmentShader = /* glsl */ `
varying float vHeight;
void main() {
  float up = clamp((vHeight + ${BASE.toFixed(2)}) / 1.6, 0.0, 1.0);
  gl_FragColor = vec4(mix(vec3(0.20, 0.17, 0.33), vec3(0.42, 0.38, 0.58), up), 1.0);
}
`;

/** A landscape: heights in the units of the scene, from its lowest point on, and how it looks */
interface Surface {
  heights: Float32Array;
  texture: THREE.Texture;
}

function toSurface({ heights, picture }: LoadedTemplate): Surface {
  const lowest = heights.reduce((a, b) => Math.min(a, b), Infinity);
  // Shown as it is: no colour conversion here or in the shader
  const texture = new THREE.Texture(picture);
  texture.flipY = false;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return { heights: heights.map((height) => (height - lowest) * HEIGHT_SCALE), texture };
}

function createLevels({ grids }: LoadedTemplate): THREE.DataTexture {
  const side = Math.sqrt(grids.levels.length);
  const texture = new THREE.DataTexture(levelPixels(grids.levels), side, side);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const LAST = HEIGHT_POINTS - 1;

function createGround({ heights }: Surface, before: Surface): THREE.BufferGeometry {
  const position = new Float32Array(heights.length * 3);
  const uv = new Float32Array(heights.length * 2);
  heights.forEach((height, i) => {
    const x = (i % HEIGHT_POINTS) / LAST;
    const y = Math.floor(i / HEIGHT_POINTS) / LAST;
    position.set([(x - 0.5) * SIDE, height, (y - 0.5) * SIDE], i * 3);
    uv.set([x, y], i * 2);
  });
  const index = new Uint32Array(LAST * LAST * 6);
  let n = 0;
  for (let row = 0; row < LAST; row++) {
    for (let column = 0; column < LAST; column++) {
      const a = row * HEIGHT_POINTS + column;
      const c = a + HEIGHT_POINTS;
      index.set([a, c, a + 1, a + 1, c, c + 1], n);
      n += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('before', new THREE.BufferAttribute(before.heights, 1));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/** The four cut sides of the block */
function createWalls({ heights }: Surface, before: Surface): THREE.BufferGeometry {
  const position: number[] = [];
  const old: number[] = [];
  const index: number[] = [];
  const sides: ((i: number) => [column: number, row: number])[] = [
    (i) => [i, LAST],
    (i) => [LAST, LAST - i],
    (i) => [LAST - i, 0],
    (i) => [0, i],
  ];
  for (const side of sides) {
    for (let i = 0; i <= LAST; i++) {
      const [column, row] = side(i);
      const x = (column / LAST - 0.5) * SIDE;
      const z = (row / LAST - 0.5) * SIDE;
      const at = row * HEIGHT_POINTS + column;
      const a = position.length / 3;
      position.push(x, heights[at], z, x, -BASE, z);
      old.push(before.heights[at], -BASE);
      if (i < LAST) index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('before', new THREE.Float32BufferAttribute(old, 1));
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array(old.length * 2), 2),
  );
  geometry.setIndex(index);
  return geometry;
}

/** Always a new vector: later values are copied into the first one */
function toUniform(circle: Circle | undefined): THREE.Vector3 {
  if (!circle) return new THREE.Vector3();
  const { x, y } = onPicture(circle);
  return new THREE.Vector3(x, y, circle.radius / SHOWN_METRES);
}

interface SceneProps extends Omit<ColonyTerrainProps, 'pointed'> {
  coldStrength: number;
  /** The one to point out */
  sector: Sector | undefined;
  /** Contains the names of the sectors and the pins, each in the same order as here */
  layer: RefObject<HTMLDivElement | null>;
}

/** Of something above the canvas: where it stands, and how high the ground is there */
interface Place {
  x: number;
  z: number;
  height: number;
  before: number;
}

/** The block of land, the camera, and the places of the pins above the canvas */
function Scene({ template, pins, coldAreas, coldStrength, sector, layer, ...way }: SceneProps) {
  const { view, isMoving, isLeaving } = way;
  const invalidate = useThree((state) => state.invalidate);

  const [land, setLand] = useState(() => {
    const surface = toSurface(template);
    return { template, before: surface, now: surface };
  });
  if (land.template !== template) setLand({ template, before: land.now, now: toSurface(template) });
  const { before, now } = land;
  const ground = useMemo(() => createGround(now, before), [now, before]);
  const walls = useMemo(() => createWalls(now, before), [now, before]);
  useEffect(
    () => () => {
      ground.dispose();
      walls.dispose();
    },
    [ground, walls],
  );
  useEffect(() => () => before.texture.dispose(), [before]);
  useEffect(() => () => now.texture.dispose(), [now]);
  // The same for all landscapes of a template
  const [levels] = useState(() => createLevels(template));
  useEffect(() => () => levels.dispose(), [levels]);

  const goal = view === '3d' && !isLeaving ? 1 : 0;
  const [motion] = useState(() => ({ relief: new Glide(0), growth: new Glide(1) }));
  const hasAppeared = useRef(false);
  const groundMaterial = useRef<THREE.ShaderMaterial>(null);
  const wallMaterial = useRef<THREE.ShaderMaterial>(null);
  // Copied when a material is made; later changes go to the material
  const [uniforms] = useState(() => ({
    map: { value: now.texture },
    mapBefore: { value: before.texture },
    growth: { value: 1 },
    relief: { value: 0 },
    levels: { value: levels },
    cell: { value: 1 / levels.image.width },
    coldAreas: { value: Array.from({ length: MAX_COLD_AREAS }, () => new THREE.Vector3()) },
    coldStrength: { value: 1 },
    sector: { value: new THREE.Vector2(-1, -1) },
  }));

  useEffect(() => {
    motion.relief.go(goal, seconds(isLeaving ? SINK : hasAppeared.current ? TILT : RISE));
    hasAppeared.current = true;
    invalidate();
  }, [motion, goal, isLeaving, invalidate]);
  useEffect(() => {
    if (before === now) return;
    motion.growth.go(0);
    motion.growth.go(1, seconds(GROWTH));
    invalidate();
  }, [motion, before, now, invalidate]);

  const pinPlaces = useMemo(
    () =>
      pins.map((pin): Place => {
        const place = onPicture(pin);
        return {
          x: (place.x - 0.5) * SIDE,
          z: (place.y - 0.5) * SIDE,
          height: heightAt(now.heights, place),
          before: heightAt(before.heights, place),
        };
      }),
    [pins, now, before],
  );
  const labelPlaces = useMemo(() => {
    // All at the same height, so they stay in a straight line
    const usual = ({ heights }: Surface) =>
      SECTOR_LABELS.map(({ place }) => heightAt(heights, place)).toSorted((a, b) => a - b)[SECTORS];
    const height = usual(now);
    return SECTOR_LABELS.map(({ place }): Place => ({
      x: (place.x - 0.5) * SIDE,
      z: (place.y - 0.5) * SIDE,
      height,
      before: usual(before),
    }));
  }, [now, before]);
  useEffect(() => invalidate(), [invalidate, pinPlaces, coldAreas, coldStrength, sector, isMoving]);

  useFrame(({ camera, size }, delta) => {
    const { relief, growth } = motion;
    const isChanging = [relief, growth].map((glide) => glide.step(delta)).some(Boolean);
    for (const { current } of [groundMaterial, wallMaterial]) {
      if (!current) continue;
      current.uniforms.growth.value = growth.value;
      current.uniforms.relief.value = relief.value;
    }

    const { lerp } = THREE.MathUtils;
    const [polar, width, height, target] = (['polar', 'width', 'height', 'target'] as const).map(
      (key) => lerp(FROM_ABOVE[key], FROM_THE_SIDE[key], relief.value),
    );
    const aspect = size.width / size.height;
    const distance = Math.max(width / aspect, height) / 2 / Math.tan((FOV * Math.PI) / 360);
    camera.position.setFromSphericalCoords(distance, polar, 0);
    camera.position.z += target;
    camera.lookAt(0, 0, target);
    camera.updateMatrixWorld();

    if (isChanging) invalidate();

    if (!layer.current) return;
    // The signs appear when the ground no longer moves, and then stay on it when the view changes
    if (isLeaving) layer.current.removeAttribute('data-landed');
    else if (!isMoving && Math.abs(goal - relief.value) < 0.05)
      layer.current.setAttribute('data-landed', '');
    const point = new THREE.Vector3();
    [labelPlaces, pinPlaces].forEach((places, group) => {
      const signs = layer.current!.children[group].children as HTMLCollectionOf<HTMLElement>;
      places.forEach((place, i) => {
        if (!signs[i]) return;
        const height = lerp(place.before, place.height, growth.value) * relief.value;
        point.set(place.x, height, place.z).project(camera);
        const x = ((point.x + 1) / 2) * size.width;
        const y = ((1 - point.y) / 2) * size.height;
        signs[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        // Nearer ones in front
        signs[i].style.zIndex = String(Math.round((1 - point.z) * 1e5));
      });
    });
  });

  return (
    <>
      <mesh geometry={ground} frustumCulled={false}>
        <shaderMaterial
          ref={groundMaterial}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={uniforms}
          uniforms-map-value={now.texture}
          uniforms-mapBefore-value={before.texture}
          uniforms-coldAreas-value={Array.from({ length: MAX_COLD_AREAS }, (_, i) =>
            toUniform(coldAreas[i]),
          )}
          uniforms-coldStrength-value={coldStrength}
          uniforms-sector-value={new THREE.Vector2(sector?.column ?? -9, sector?.row ?? -9)}
        />
      </mesh>
      <mesh geometry={walls} frustumCulled={false}>
        <shaderMaterial
          ref={wallMaterial}
          vertexShader={vertexShader}
          fragmentShader={wallFragmentShader}
          uniforms={uniforms}
        />
      </mesh>
    </>
  );
}

/** Up to this many signs can be larger */
const FEW = 60;

export default function ColonyTerrain({ pins, pointed, ...scene }: ColonyTerrainProps) {
  const frame = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  /** The one with its name on it */
  const [named, setNamed] = useState<string | null>(null);
  const sector = pins.find(({ key }) => key === named)?.sector;

  const showName = (key: string, sign: HTMLElement) => {
    const { left, width } = frame.current!.getBoundingClientRect();
    const box = sign.getBoundingClientRect();
    sign.style.setProperty('--across', `${(box.left + box.width / 2 - left) / width}`);
    setNamed(key);
  };

  return (
    <div
      ref={frame}
      className="colony-terrain"
      onPointerDown={(e) => {
        if (!(e.target as Element).closest('.pin')) setNamed(null);
      }}
    >
      <Canvas
        flat
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, near: 0.5, far: 120 }}
        // The size without the zoom that the map appears with
        resize={{ offsetSize: true }}
      >
        <Scene
          {...scene}
          pins={pins}
          coldStrength={pointed && pointed !== 'ColdArea' ? 0.3 : 1}
          sector={sector}
          layer={layer}
        />
      </Canvas>
      <div ref={layer} className="map-signs">
        <div className="sector-labels" aria-hidden="true">
          {SECTOR_LABELS.map(({ name, column, row }) => {
            const isNamed = sector && (column === sector.column || row === sector.row);
            return (
              <span key={name} data-named={isNamed || undefined}>
                {name}
              </span>
            );
          })}
        </div>
        <div className="pins" data-few={pins.length <= FEW || undefined}>
          {pins.map((pin) => (
            <button
              key={pin.key}
              type="button"
              className="pin"
              data-named={pin.key === named || undefined}
              data-faded={(pointed && pointed !== pin.layer) || undefined}
              data-small={!!pin.scale || undefined}
              aria-label={(pin.sector ? `${sectorName(pin.sector)}: ` : '') + pin.label}
              style={{ '--scale': pin.scale } as CSSProperties}
              onPointerEnter={(e) => showName(pin.key, e.currentTarget)}
              onPointerLeave={(e) => {
                // A finger always leaves when it is lifted
                if (e.pointerType !== 'touch') setNamed(null);
              }}
              onFocus={(e) => showName(pin.key, e.currentTarget)}
              onBlur={() => setNamed(null)}
            >
              <img src={LAYERS[pin.layer].sign} alt="" draggable={false} />
              {pin.deep && <span className="deep-sign" aria-hidden="true" />}
              <span className="pin-label" aria-hidden="true">
                {pin.sector && <strong>{sectorName(pin.sector)}</strong>}
                {pin.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
