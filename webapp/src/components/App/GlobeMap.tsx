import {
  Suspense,
  useRef,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  type ComponentRef,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { OrbitControls, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import imageMars from '../../assets/mars.webp';
import type { coordinate, coordinateString } from '../../types';
import { coordinateTocoordinateString, coordinateStringTocoordinate } from '../../helper';
import {
  coordinateToUv,
  GRID_HEIGHT,
  GRID_WIDTH,
  OVERLAY_V_MAX,
  OVERLAY_V_MIN,
  uvToCoordinate,
} from '../../data/heatmap';
import { Glide, seconds } from '../../helper/glide';
import './GlobeMap.css';

/* ------------------------------------------------------------------ */
/*  Constants                                                         */
/* ------------------------------------------------------------------ */

const SPHERE_RADIUS = 0.8;
// Just enough to stay above the mesh: its flat facets sit at most ~0.00024 below the true
// sphere, and polygonOffset handles depth. Any higher and the marker drifts off its cell
// by parallax when seen at an angle (a cell is only ~0.012 wide).
const MARKER_SURFACE_OFFSET = 0.0003;
const GRID_SEGMENTS_X = 128;
const GRID_SEGMENTS_Y = 64;
const CAMERA_FOV = 45;
const CAMERA_Z = 2.45;
const ASPECT = 2; // The flat map fills the frame
const TRANSITION_DURATION = 1.15; // Slightly longer to let the staged wave breathe
const FLY_TO_DURATION = 0.9; // Camera turn towards a coordinate picked outside the globe
const MIN_POLAR_ANGLE = 0.35; // Keep fly-to targets away from the poles
// The flat map fills the view at z = 0
const PLANE_HEIGHT = 2 * CAMERA_Z * Math.tan((CAMERA_FOV * Math.PI) / 360);
const PLANE_WIDTH = PLANE_HEIGHT * ASPECT;
const MARKER_RADIUS = 0.06;
const MARKER_TURN = Math.PI / 6; // Its hexagons stand on a corner
const DIVE_DURATION = 1.3; // Down to the colony map…
const ASCENT_DURATION = 1.1; // …and back

/* ------------------------------------------------------------------ */
/*  GLSL Shaders                                                      */
/* ------------------------------------------------------------------ */

const vertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPosition;

void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D baseMap;
uniform sampler2D overlayMap;
uniform float overlayOpacity;
uniform bool hasOverlay;
uniform float uMorph;           // 0.0 = 2D flat, 1.0 = 3D globe
uniform float uTransitionPulse; // sin(progress * PI): 0 at rest, 1 at mid-transition
uniform float uScanlinePos;     // 0.0 -> 1.0 sweep progress

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPosition;

void main() {
    vec4 baseColor = texture2D(baseMap, vUv);

    if (hasOverlay) {
        // Heatmap covers the ±70° latitude band (OVERLAY_V_MIN…OVERLAY_V_MAX in heatmap.ts)
        float vMin = ${OVERLAY_V_MIN.toFixed(4)};
        float vMax = ${OVERLAY_V_MAX.toFixed(4)};

        if (vUv.y >= vMin && vUv.y <= vMax) {
            float remappedV = (vUv.y - vMin) / (vMax - vMin);
            vec2 overlayUv = vec2(vUv.x, remappedV);
            vec4 overlayColor = texture2D(overlayMap, overlayUv);
            float alpha = overlayColor.a * overlayOpacity;
            baseColor.rgb = mix(baseColor.rgb, overlayColor.rgb, alpha);
        }
    }

    // 1. Sci-Fi Holographic Grid & Scanline Wave during 2D <-> 3D transition
    if (uTransitionPulse > 0.001) {
        // 18 longitude x 9 latitude sectors (20-degree intervals)
        vec2 gridUv = fract(vUv * vec2(18.0, 9.0));
        vec2 gridDist = min(gridUv, 1.0 - gridUv);
        float gridLine = smoothstep(0.035, 0.008, min(gridDist.x, gridDist.y));

        // Sweeping radial wave from center UV (0.5, 0.5)
        float distFromCenter = length((vUv - 0.5) * vec2(2.0, 1.0));
        float scanWave = exp(-pow((distFromCenter - uScanlinePos * 1.4) * 7.0, 2.0));

        vec3 holoColor = vec3(1.0, 0.48, 0.2); // Martian telemetry amber
        float holoStrength = (gridLine * 0.35 + scanWave * 0.55) * uTransitionPulse;
        baseColor.rgb += holoColor * holoStrength;
    }

    // 2. 3D Martian Fresnel Atmosphere Rim Glow (fades in smoothly in 3D mode)
    if (uMorph > 0.01) {
        vec3 normal = normalize(vNormal);
        vec3 viewDir = normalize(vViewPosition);
        float fresnel = pow(1.0 - abs(dot(normal, viewDir)), 3.2);
        vec3 atmosphereColor = vec3(0.95, 0.38, 0.15);
        baseColor.rgb += atmosphereColor * fresnel * 0.42 * uMorph;
    }

    gl_FragColor = baseColor;
    #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------ */
/*  UV <-> Coordinate & Staged Parametric Unfold Math                 */
/* ------------------------------------------------------------------ */

function sinc(x: number): number {
  return Math.abs(x) < 1e-5 ? 1.0 : Math.sin(x) / x;
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Camera orientation (polar angle phi, azimuth theta) that looks straight at a coordinate. */
function sphericalFacing(coord: coordinate, radius: number): THREE.Spherical {
  const { u, v } = coordinateToUv(coord);
  return new THREE.Spherical(
    radius,
    THREE.MathUtils.clamp((1 - v) * Math.PI, MIN_POLAR_ANGLE, Math.PI - MIN_POLAR_ANGLE),
    (u - 0.5) * Math.PI * 2,
  );
}

/** Fold factors of one point, reused to avoid allocating per vertex and frame */
const fold = { tx: 0, ty: 0 };

/**
 * Compute staged horizontal (tx) and vertical (ty) fold factors for a given UV into `fold`.
 * Creates an origami-like wave where longitude wraps slightly ahead of latitude
 * and ripples outward from the center of the map.
 */
function stagedMorphFactors(u: number, v: number, t: number): void {
  if (t <= 0 || t >= 1) {
    fold.tx = fold.ty = t <= 0 ? 0 : 1;
    return;
  }
  // Distance from center [0, ~0.7] creates a spatial ripple across the mesh
  const distX = Math.abs(u - 0.5);
  const distY = Math.abs(v - 0.5);
  // Longitude curls first, starting from the outer edges inward
  fold.tx = smoothstep(0.0, 0.82, t + (0.5 - distX) * 0.12 * Math.sin(t * Math.PI));
  // Latitude cinches the poles second, creating a cylinder -> sphere progression
  fold.ty = smoothstep(0.18, 1.0, t - distY * 0.1 * Math.sin(t * Math.PI));
}

/**
 * Evaluate the 3D position and outward unit normal for any UV (u, v)
 * at morph factor t in [0, 1] (0 = flat 2D plane, 1 = 3D sphere).
 */
function evaluateSurface(
  u: number,
  v: number,
  t: number,
  outPos: THREE.Vector3,
  outNormal: THREE.Vector3,
): void {
  const lambda = (u - 0.5) * Math.PI * 2; // [-pi, pi]
  const psi = (v - 0.5) * Math.PI; // [-pi/2, pi/2]

  stagedMorphFactors(u, v, t);
  const { tx, ty } = fold;

  const lt = lambda * tx;
  const pt = psi * ty;
  const cosPt = Math.cos(pt);

  const scaleX = THREE.MathUtils.lerp(PLANE_WIDTH / (Math.PI * 2), SPHERE_RADIUS, tx);
  const scaleY = THREE.MathUtils.lerp(PLANE_HEIGHT / Math.PI, SPHERE_RADIUS, ty);

  // Subtle organic wave ripple perpendicular to the surface mid-transition
  const ripple = Math.sin(lambda * 2.0 + t * Math.PI * 2.0) * 0.035 * Math.sin(t * Math.PI);

  outPos.set(
    cosPt * lambda * sinc(lt) * scaleX,
    psi * sinc(pt) * scaleY,
    SPHERE_RADIUS * (cosPt * Math.cos(lt) - 1.0 + tx) + ripple,
  );
  // Analytical outward normal (already unit length) for smooth Fresnel lighting
  outNormal.set(cosPt * Math.sin(lt), Math.sin(pt), cosPt * Math.cos(lt));
}

// Scratch vectors, so the per-frame updates allocate nothing
const vertexPos = new THREE.Vector3();
const vertexNormal = new THREE.Vector3();
const markerPos = new THREE.Vector3();
const markerNormal = new THREE.Vector3();
const markerEast = new THREE.Vector3();
const markerNorth = new THREE.Vector3();
const markerBasis = new THREE.Matrix4();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Update all vertices and normals of the grid geometry for a given morph factor t in [0, 1].
 * Bounds (for picking) are only recomputed at rest; nothing can be picked mid-transition.
 */
function updateMorphedGeometry(geometry: THREE.BufferGeometry, t: number): void {
  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const normAttr = geometry.attributes.normal as THREE.BufferAttribute;
  const uvAttr = geometry.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < posAttr.count; i++) {
    evaluateSurface(uvAttr.getX(i), uvAttr.getY(i), t, vertexPos, vertexNormal);
    posAttr.setXYZ(i, vertexPos.x, vertexPos.y, vertexPos.z);
    normAttr.setXYZ(i, vertexNormal.x, vertexNormal.y, vertexNormal.z);
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  if (t <= 0 || t >= 1) {
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  }
}

/* ------------------------------------------------------------------ */
/*  Mars Scene (Morphing Mesh + Marker + Camera Controller)           */
/* ------------------------------------------------------------------ */

/** On the way to the colony map, the marker opens like a window. In pixels of the picture. */
export interface SiteWindow {
  corners: { x: number; y: number }[];
  /** Its middle, and from there to a corner */
  x: number;
  y: number;
  radius: number;
  /** 0 on the far side of the globe and at the beginning of the dive */
  opacity: number;
}

interface MarsSceneProps {
  viewMode: '2d' | '3d';
  coordString: coordinateString | null;
  setCoordString: (coordStr: coordinateString | null) => void;
  /** Heatmap colours, one RGBA texel per site (GRID_WIDTH × GRID_HEIGHT), or null */
  overlayPixels: Uint8Array | null;
  overlayOpacity: number;
  autoRotate: boolean;
  /** The colony map covers the planet, or will in a moment */
  inColony: boolean;
  /** On the way there or back */
  isMoving: boolean;
  /** The planet has been loaded */
  onReady: () => void;
  /** The frame grows on the way to the colony map: its height now, in pixels */
  frameHeight: () => number;
  /** With every picture on the way; null at the end of it */
  onDive: (site: SiteWindow | null) => void;
  onInteract: () => void;
  onHoverCoordinate?: (coordStr: coordinateString | null) => void;
}

function MarsScene({
  viewMode,
  coordString,
  setCoordString,
  overlayPixels,
  overlayOpacity,
  autoRotate,
  inColony,
  isMoving,
  onReady,
  frameHeight,
  onDive,
  onInteract,
  onHoverCoordinate,
}: MarsSceneProps) {
  const { size } = useThree();
  const camera = useThree((state) => state.camera as THREE.PerspectiveCamera);
  /** The planet cannot be used, and hardly be seen */
  const isAway = inColony || isMoving;
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const markerGroupRef = useRef<THREE.Group>(null);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);

  const coordinate = useMemo<coordinate | null>(
    () => (coordString ? coordinateStringTocoordinate(coordString) : null),
    [coordString],
  );
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [lastMode, setLastMode] = useState(viewMode);
  if (lastMode !== viewMode) {
    setLastMode(viewMode);
    setIsTransitioning(!isAway);
  }

  // Base grid geometry (128x64 subdivisions)
  const geometry = useMemo(
    () => new THREE.PlaneGeometry(1, 1, GRID_SEGMENTS_X, GRID_SEGMENTS_Y),
    [],
  );

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  // The picture is higher than the frame: what is below only shows on the way to the colony map
  const marsHeight = size.width / ASPECT;
  const aim = useCallback(
    (frame: number) => {
      const below = (frame - marsHeight) / 2;
      camera.setViewOffset(size.width, marsHeight, 0, -below, size.width, size.height);
    },
    [camera, marsHeight, size.width, size.height],
  );
  useLayoutEffect(() => aim(marsHeight), [aim, marsHeight]);

  // Morph & camera transition state refs
  const morphRef = useRef<number>(viewMode === '3d' ? 1 : 0);
  const animStartMorphRef = useRef<number>(viewMode === '3d' ? 1 : 0);
  const targetMorphRef = useRef<number>(viewMode === '3d' ? 1 : 0);
  const animProgressRef = useRef<number>(1);

  const startSphericalRef = useRef(new THREE.Spherical(CAMERA_Z, Math.acos(0.2 / CAMERA_Z), 0));
  const endSphericalRef = useRef(new THREE.Spherical(CAMERA_Z, Math.acos(0.2 / CAMERA_Z), 0));
  const saved3DSphericalRef = useRef(new THREE.Spherical(CAMERA_Z, Math.acos(0.2 / CAMERA_Z), 0));

  // Pointer tracking for 2D drag & 3D click-vs-orbit detection
  const isDragging2DRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const hoverCoordRef = useRef<coordinateString | null>(null);

  // Camera fly-to when the coordinate is changed from outside the globe
  // (typed in, arrow keys, shared link, Finder). Selections made by clicking
  // the globe itself are remembered so they do not trigger a fly-to.
  const flyRef = useRef<{ from: THREE.Spherical; to: THREE.Spherical; t: number } | null>(null);
  const lastPickedRef = useRef<coordinateString | null>(null);

  /* ---------- Helper to place HexMarker on surface ---------- */

  const syncMarkerTransform = useCallback((coord: coordinate | null, t: number) => {
    const group = markerGroupRef.current;
    if (!group || !coord) return;

    const { u, v } = coordinateToUv(coord);
    evaluateSurface(u, v, t, markerPos, markerNormal);

    // Hover the reticle slightly above the surface mid-transition ("orbital lock-on")
    const transitionLift = Math.sin(t * Math.PI) * 0.08;
    markerPos.addScaledVector(markerNormal, MARKER_SURFACE_OFFSET + transitionLift);
    group.position.copy(markerPos);
    // Flat on the ground, with its upper corner to the north
    markerEast.crossVectors(Y_AXIS, markerNormal).normalize();
    markerNorth.crossVectors(markerNormal, markerEast);
    group.quaternion.setFromRotationMatrix(
      markerBasis.makeBasis(markerEast, markerNorth, markerNormal),
    );

    // Slightly larger reticle on flat 2D map + subtle scale pop mid-flight
    const baseScale = THREE.MathUtils.lerp(1.45, 1.0, t);
    const popScale = 1.0 + Math.sin(t * Math.PI) * 0.35;
    group.scale.setScalar(baseScale * popScale);
  }, []);

  /* ---------- Textures ---------- */

  const marsTexture = useTexture(imageMars, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
  });

  const blankTexture = useMemo(() => {
    const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
    t.needsUpdate = true;
    return t;
  }, []);

  const overlayTexture = useMemo(() => {
    if (!overlayPixels) return null;
    const texture = new THREE.DataTexture(overlayPixels, GRID_WIDTH, GRID_HEIGHT, THREE.RGBAFormat);
    texture.colorSpace = THREE.SRGBColorSpace;
    // One texel per site: keep the cells sharp, like the game's own overlay
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }, [overlayPixels]);

  useEffect(() => () => overlayTexture?.dispose(), [overlayTexture]);

  /* ---------- Shader Uniforms ---------- */

  // Created once; the effect below and useFrame update the values in place.
  const [uniforms] = useState(() => ({
    baseMap: { value: marsTexture },
    overlayMap: { value: blankTexture },
    overlayOpacity: { value: overlayOpacity },
    hasOverlay: { value: false },
    uMorph: { value: viewMode === '3d' ? 1.0 : 0.0 },
    uTransitionPulse: { value: 0.0 },
    uScanlinePos: { value: 0.0 },
  }));

  useEffect(() => {
    const m = materialRef.current;
    if (!m) return;
    const has = overlayTexture !== null;
    m.uniforms.hasOverlay.value = has;
    m.uniforms.overlayMap.value = has ? overlayTexture : blankTexture;
    m.uniforms.overlayOpacity.value = overlayOpacity;
  }, [overlayTexture, overlayOpacity, blankTexture]);

  /* ---------- Coordinate Sync ---------- */

  useEffect(() => {
    syncMarkerTransform(coordinate, morphRef.current);
  }, [coordinate, syncMarkerTransform]);

  // Reads the current view without re-running when only the view changes:
  // switching views has its own camera animation.
  const flyTo = useEffectEvent((coord: coordinateString) => {
    // The way back from the colony map leads to the site anyway
    if (viewMode !== '3d' || isAway) return;
    const target = coordinateStringTocoordinate(coord);
    if (!target) return;

    const from = new THREE.Spherical().setFromVector3(camera.position);
    const to = sphericalFacing(target, from.radius);
    // Take the shortest way round the planet.
    const dTheta = to.theta - from.theta;
    to.theta = from.theta + Math.atan2(Math.sin(dTheta), Math.cos(dTheta));

    flyRef.current = { from, to, t: 0 };
    onInteract();
  });

  useEffect(() => {
    if (!coordString || coordString === lastPickedRef.current) return;
    lastPickedRef.current = coordString;
    flyTo(coordString);
  }, [coordString]);

  /* ---------- Trigger 2D <-> 3D Transition ---------- */

  const prevViewModeRef = useRef<'2d' | '3d'>(viewMode);

  /** Without the animation: folded or flat at once */
  const jumpToView = useEffectEvent(() => {
    const morph = viewMode === '3d' ? 1 : 0;
    morphRef.current = animStartMorphRef.current = targetMorphRef.current = morph;
    animProgressRef.current = 1;
    flyRef.current = null;
    if (materialRef.current) {
      materialRef.current.uniforms.uMorph.value = morph;
      materialRef.current.uniforms.uTransitionPulse.value = 0;
    }
    updateMorphedGeometry(geometry, morph);
    syncMarkerTransform(coordinate, morph);
    camera.up.set(0, 1, 0);
  });

  useEffect(() => {
    if (prevViewModeRef.current === viewMode) return;
    prevViewModeRef.current = viewMode;
    // Nobody sees it below the colony map, and on the way back it would come too late
    if (isAway) {
      jumpToView();
      return;
    }

    const nextTarget = viewMode === '3d' ? 1 : 0;
    animStartMorphRef.current = morphRef.current;
    targetMorphRef.current = nextTarget;
    animProgressRef.current = 0;
    flyRef.current = null;

    // Capture current camera spherical position
    const currentSpherical = new THREE.Spherical().setFromVector3(camera.position);
    // Normalize theta into [-pi, pi] for shortest-arc interpolation
    currentSpherical.theta = Math.atan2(
      Math.sin(currentSpherical.theta),
      Math.cos(currentSpherical.theta),
    );
    startSphericalRef.current.copy(currentSpherical);

    if (viewMode === '2d') {
      // Save current 3D view and animate camera to front-center for 2D plane
      saved3DSphericalRef.current.copy(currentSpherical);
      endSphericalRef.current.set(CAMERA_Z, Math.PI / 2, 0);
    } else {
      // Folding 2D -> 3D: if a coordinate is selected, orbit camera to face it
      if (coordinate) {
        endSphericalRef.current.copy(sphericalFacing(coordinate, CAMERA_Z));
      } else {
        // Add a gentle minimum spin if starting from 0 so the fold feels dynamic
        const saved = saved3DSphericalRef.current;
        if (Math.abs(saved.theta) < 0.05) {
          saved.theta = 0.45;
        }
        endSphericalRef.current.copy(saved);
      }
    }
  }, [viewMode, camera, coordinate, isAway]);

  useEffect(() => onReady(), [onReady]);

  /* ---------- Down to the Colony Map and Back ---------- */

  /** 0 in orbit, 1 so close that the marker is larger than the picture */
  const [dive] = useState(() => new Glide(inColony ? 1 : 0));
  /** Where the camera comes from, and goes back to */
  const orbitRef = useRef(new THREE.Spherical(CAMERA_Z, Math.PI / 2, 0));

  const placeDivingCamera = (coord: coordinate, group: THREE.Group) => {
    const { lerp, clamp } = THREE.MathUtils;
    const frame = frameHeight();
    aim(frame);
    const isFlat = viewMode === '2d';
    const orbit = orbitRef.current;
    // At the end, the marker is larger than the picture: its sides are beyond the corners
    const largest = Math.hypot(size.width, size.height) / 2 / Math.cos(Math.PI / 6);
    const perPixel = PLANE_HEIGHT / CAMERA_Z / marsHeight;
    const lowest = (MARKER_RADIUS * group.scale.x) / perPixel / largest;
    // Steady for the eye: every moment brings it closer by the same factor
    const start = isFlat ? CAMERA_Z : orbit.radius - SPHERE_RADIUS;
    const height = start * (lowest / start) ** dive.value;
    if (isFlat) {
      // The site moves to the middle, as far as nothing next to the map comes into view
      const share = smoothstep(0, 0.7, dive.value);
      const above = (site: number, side: number, visible: number) => {
        const rest = Math.max(0, 1 - visible);
        const most = (side / 2) * rest;
        return lerp(site * rest, clamp(site, -most, most), share);
      };
      const visible = height / start;
      const x = above(group.position.x, PLANE_WIDTH, visible);
      const y = above(group.position.y, PLANE_HEIGHT, (visible * frame) / marsHeight);
      camera.position.set(x, y, height);
      camera.lookAt(x, y, 0);
      return;
    }
    const site = sphericalFacing(coord, 1);
    // The shortest way round the planet, before it gets close
    const turn = site.theta - orbit.theta;
    const share = smoothstep(0, 0.6, dive.value);
    camera.position.setFromSphericalCoords(
      SPHERE_RADIUS + height,
      lerp(orbit.phi, site.phi, share),
      orbit.theta + Math.atan2(Math.sin(turn), Math.cos(turn)) * share,
    );
    camera.lookAt(0, 0, 0);
  };

  const startDive = useEffectEvent(() => {
    const goal = inColony ? 1 : 0;
    if (!isMoving) {
      // It was cut off, because no pictures were drawn: in a hidden tab, for example
      if (dive.value === goal) return;
      dive.go(goal);
      if (coordinate && markerGroupRef.current) {
        placeDivingCamera(coordinate, markerGroupRef.current);
      }
      aim(marsHeight);
      return;
    }
    if (!coordinate) return;
    onInteract();
    if (inColony) {
      jumpToView();
      orbitRef.current.setFromVector3(camera.position);
    } else {
      // Back up in a straight line, so the site stays in the middle
      const { radius } = orbitRef.current;
      orbitRef.current.copy(sphericalFacing(coordinate, radius));
    }
    dive.go(goal, seconds(inColony ? DIVE_DURATION : ASCENT_DURATION));
  });
  // Before the next picture
  useLayoutEffect(() => startDive(), [inColony, isMoving]);

  /** Where the marker is in the picture, and how much of the colony map shows up in it */
  const windowOf = (group: THREE.Group): SiteWindow => {
    camera.updateMatrixWorld();
    group.updateMatrixWorld();
    const onScreen = (point: THREE.Vector3) => {
      point.project(camera);
      return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height };
    };
    const corners = Array.from({ length: 6 }, (_, i) => {
      const angle = MARKER_TURN + (i * Math.PI) / 3;
      const corner = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
      return onScreen(group.localToWorld(corner.multiplyScalar(MARKER_RADIUS)));
    });
    const { x, y } = onScreen(group.getWorldPosition(new THREE.Vector3()));
    const towards = camera.position.clone().sub(group.position).normalize();
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(group.quaternion).dot(towards);
    return {
      corners,
      x,
      y,
      radius: Math.hypot(corners[0].x - x, corners[0].y - y),
      opacity: smoothstep(0.04, 0.3, dive.value) * smoothstep(0.1, 0.5, facing),
    };
  };

  /* ---------- The First Shape ---------- */

  useEffect(() => updateMorphedGeometry(geometry, morphRef.current), [geometry]);

  /* ---------- Per-Frame Unfold & Shader ---------- */

  useFrame((_, delta) => {
    if (isMoving) {
      const group = markerGroupRef.current;
      dive.step(delta);
      if (group && coordinate) {
        placeDivingCamera(coordinate, group);
        onDive(windowOf(group));
      }
      if (dive.value === (inColony ? 1 : 0)) {
        aim(marsHeight);
        setIsTransitioning(false);
        onDive(null);
      }
      return;
    }

    if (animProgressRef.current >= 1) {
      const fly = flyRef.current;
      if (fly) {
        fly.t = Math.min(1, fly.t + delta / FLY_TO_DURATION);
        const e = easeInOutCubic(fly.t);
        camera.position.setFromSphericalCoords(
          THREE.MathUtils.lerp(fly.from.radius, fly.to.radius, e),
          THREE.MathUtils.lerp(fly.from.phi, fly.to.phi, e),
          THREE.MathUtils.lerp(fly.from.theta, fly.to.theta, e),
        );
        camera.lookAt(0, 0, 0);
        controlsRef.current?.update();
        if (fly.t >= 1) flyRef.current = null;
      }
      return;
    }

    const nextProgress = Math.min(1, animProgressRef.current + delta / TRANSITION_DURATION);
    animProgressRef.current = nextProgress;

    const ease = easeInOutCubic(nextProgress);
    const currentMorph = THREE.MathUtils.lerp(
      animStartMorphRef.current,
      targetMorphRef.current,
      ease,
    );
    morphRef.current = currentMorph;

    // Bell-curve pulse (0 -> 1 -> 0) peaking halfway through the transition
    const transitionPulse = Math.sin(nextProgress * Math.PI);

    // Update shader uniforms for hologram grid, scanline, and 3D Fresnel glow
    if (materialRef.current) {
      materialRef.current.uniforms.uMorph.value = currentMorph;
      materialRef.current.uniforms.uTransitionPulse.value = transitionPulse;
      materialRef.current.uniforms.uScanlinePos.value = ease;
    }

    // 1. Deform mesh with staged cylinder-to-sphere wave
    updateMorphedGeometry(geometry, currentMorph);

    // 2. Keep marker glued to its texel during the fold/unfold
    syncMarkerTransform(coordinate, currentMorph);

    // 3. Interpolate camera along a spherical arc with a cinematic pullback dolly
    const baseRadius = THREE.MathUtils.lerp(
      startSphericalRef.current.radius,
      endSphericalRef.current.radius,
      ease,
    );
    // Pull camera back slightly mid-transition so the curling edges have room
    const dollyPullback = transitionPulse * 0.38;
    const r = baseRadius + dollyPullback;

    const phi = THREE.MathUtils.lerp(
      startSphericalRef.current.phi,
      endSphericalRef.current.phi,
      ease,
    );
    const theta = THREE.MathUtils.lerp(
      startSphericalRef.current.theta,
      endSphericalRef.current.theta,
      ease,
    );

    camera.position.setFromSphericalCoords(r, phi, theta);

    // Subtle banking roll ("Dutch angle") during transition, settling to (0, 1, 0)
    const bankDirection = targetMorphRef.current > animStartMorphRef.current ? 1 : -1;
    const bankAngle = transitionPulse * 0.075 * bankDirection;
    camera.up.set(Math.sin(bankAngle), Math.cos(bankAngle), 0).normalize();

    camera.lookAt(0, 0, 0);

    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }

    if (nextProgress >= 1) {
      camera.up.set(0, 1, 0);
      if (materialRef.current) {
        materialRef.current.uniforms.uTransitionPulse.value = 0.0;
      }
      setIsTransitioning(false);
    }
  });

  /* ---------- Pointer Handlers (2D Drag & 3D Click) ---------- */

  const applyUvSelection = useCallback(
    (u: number, v: number) => {
      const c = uvToCoordinate(u, v);
      const picked = coordinateTocoordinateString(c);
      lastPickedRef.current = picked;
      setCoordString(picked);
      syncMarkerTransform(c, morphRef.current);
    },
    [setCoordString, syncMarkerTransform],
  );

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      onInteract();
      flyRef.current = null;
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };

      if (viewMode === '2d' && !isTransitioning) {
        e.stopPropagation();
        isDragging2DRef.current = true;
        if (e.uv) {
          applyUvSelection(e.uv.x, e.uv.y);
        }
      }
    },
    [viewMode, isTransitioning, onInteract, applyUvSelection],
  );

  const handlePointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (e.uv && !isTransitioning) {
        const hovered = coordinateTocoordinateString(uvToCoordinate(e.uv.x, e.uv.y));
        if (hovered !== hoverCoordRef.current) {
          hoverCoordRef.current = hovered;
          onHoverCoordinate?.(hovered);
        }
      }
      if (viewMode === '2d' && isDragging2DRef.current && !isTransitioning && e.uv) {
        e.stopPropagation();
        applyUvSelection(e.uv.x, e.uv.y);
      }
    },
    [viewMode, isTransitioning, applyUvSelection, onHoverCoordinate],
  );

  const handlePointerLeave = useCallback(() => {
    hoverCoordRef.current = null;
    onHoverCoordinate?.(null);
  }, [onHoverCoordinate]);

  const handleClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (viewMode !== '3d' || isTransitioning || !e.uv) return;

      // Ignore clicks that were actually 3D camera orbit drags
      if (pointerDownPosRef.current) {
        const dx = e.clientX - pointerDownPosRef.current.x;
        const dy = e.clientY - pointerDownPosRef.current.y;
        if (Math.hypot(dx, dy) > 6) return;
      }

      applyUvSelection(e.uv.x, e.uv.y);
    },
    [viewMode, isTransitioning, applyUvSelection],
  );

  // Ends a 2D drag wherever the pointer is released
  useEffect(() => {
    const stopDrag = () => {
      isDragging2DRef.current = false;
    };
    window.addEventListener('pointerup', stopDrag);
    return () => window.removeEventListener('pointerup', stopDrag);
  }, []);

  return (
    <>
      <mesh
        geometry={geometry}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <shaderMaterial
          ref={materialRef}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={uniforms}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Hexagonal Targeting Reticle (shared across 2D & 3D) */}
      <group ref={markerGroupRef} visible={coordinate !== null}>
        {/* Inner hexagonal ring (thick) */}
        <mesh rotation={[0, 0, MARKER_TURN]}>
          <ringGeometry args={[0.028, 0.044, 6]} />
          <meshBasicMaterial
            color="#ffffff"
            side={THREE.DoubleSide}
            transparent
            opacity={0.9}
            polygonOffset
            polygonOffsetFactor={-2}
          />
        </mesh>

        {/* Outer hexagonal ring (thin) */}
        <mesh rotation={[0, 0, MARKER_TURN]}>
          <ringGeometry args={[MARKER_RADIUS * 0.9, MARKER_RADIUS, 6]} />
          <meshBasicMaterial
            color="#ffffff"
            side={THREE.DoubleSide}
            transparent
            opacity={0.55}
            polygonOffset
            polygonOffsetFactor={-2}
          />
        </mesh>

        {/* Centre dot */}
        <mesh>
          <circleGeometry args={[0.005, 12]} />
          <meshBasicMaterial
            color="#ffffff"
            side={THREE.DoubleSide}
            polygonOffset
            polygonOffsetFactor={-2}
          />
        </mesh>
      </group>

      <OrbitControls
        ref={controlsRef}
        enabled={viewMode === '3d' && !isTransitioning && !isAway}
        enablePan={false}
        minDistance={1.2}
        maxDistance={4}
        autoRotate={viewMode === '3d' && !isTransitioning && autoRotate}
        autoRotateSpeed={0.3}
        enableDamping
        dampingFactor={0.05}
        onStart={onInteract}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  GlobeMap (Public Wrapper)                                         */
/* ------------------------------------------------------------------ */

type GlobeMapProps = Omit<MarsSceneProps, 'autoRotate' | 'onInteract'>;

export default function GlobeMap(scene: GlobeMapProps) {
  const { viewMode, inColony, isMoving } = scene;
  const [autoRotate, setAutoRotate] = useState(true);

  const handleInteract = useCallback(() => {
    setAutoRotate(false);
  }, []);

  return (
    <div className={`GlobeMap mode-${viewMode}`} onPointerDown={handleInteract}>
      <Canvas
        className="globe-canvas"
        // Nothing to draw below the colony map
        frameloop={inColony && !isMoving ? 'never' : 'always'}
        camera={{
          position: [0, viewMode === '3d' ? 0.2 : 0, CAMERA_Z],
          fov: CAMERA_FOV,
          near: 0.005,
          far: 10,
          // See `aim`
          manual: true,
        }}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ gl, scene }) => {
          scene.background = null;
          gl.setClearColor(0x000000, 0);
        }}
      >
        <Suspense fallback={null}>
          <MarsScene {...scene} autoRotate={autoRotate} onInteract={handleInteract} />
        </Suspense>
      </Canvas>
    </div>
  );
}
