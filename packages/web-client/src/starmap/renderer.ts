import { Application, Container, Graphics, ImageSource, Matrix, MeshPlane, Sprite, Spritesheet, Texture } from 'pixi.js';
import atlasData from '../assets/starmap/starmap-atlas.json';
import atlasUrl from '../assets/starmap/starmap-atlas.webp';
import nebulaUrl from '../assets/starmap/starmap-nebula.webp';
import { additionalPlanetAssets, pieceFrame, planetFrame } from './art';
import type { MapArtPiece, MapArtScene, MapPoint, Presence } from './scene';
import { PLANET_BODY_SIZE, SHIP_BODY_SIZE, wormholePoint } from './layout';

const GOLD = 0xffdf99;
const OWN = 0xa5e4da;
const ENEMY = 0xff9887;
const NEUTRAL = 0x66bfff;
const CHART_FADE = 250;
const MOVE_TIME = 380;
const LOCK_TIME = 950;
const PLANET_SIZE = PLANET_BODY_SIZE;
const SHIP_SIZE = SHIP_BODY_SIZE;
const ANGLE = Math.PI * 2;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const progress = (now: number, start: number, duration: number) => Math.max(0, Math.min(1, (now - start) / duration));
const randomStar = (index: number) => {
  let value = Math.imul(index + 1, 0x45d9f3b);
  value ^= value >>> 16;
  value = Math.imul(value, 0x45d9f3b);
  return (value ^ (value >>> 16)) >>> 0;
};

// Ripple distances are in nebula texture pixels (1536 x 1024).
const NEBULA_MOTION = {
  parallax: .05,
  overscan: 1.14,
  amplitude: 24,
  wavelength: 520,
  periodMs: 12000,
  verticesX: 25,
  verticesY: 17,
} as const;

async function loadImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function rasterize(image: HTMLImageElement, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.getContext('2d')!.drawImage(image, 0, 0, size, size);
  return canvas;
}

// Erode the baked-in pinprick stars so only the static starfield layer carries stars.
function removeStars(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = 'darken';
  for (const [x, y] of [[5, 0], [-5, 0], [0, 5], [0, -5]] as const) context.drawImage(image, x, y);
  return canvas;
}

function stroke(g: Graphics, x: number, y: number, u: number, v: number, color: number, width: number, alpha = 1) {
  g.moveTo(x, y).lineTo(u, v).stroke({ color, width, alpha, cap: 'round' });
}

function drawPaths(g: Graphics, paths: MapArtScene['routes'], color: number, dash: number, gap: number, width: number) {
  g.clear();
  for (const { points } of paths) {
    let phase = 0;
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1]!, [u, v] = points[i]!;
      const length = Math.hypot(u - x, v - y);
      if (!length) continue;
      for (let step = -phase; step < length; step += dash + gap) {
        const from = Math.max(0, step) / length, to = Math.min(length, step + dash) / length;
        if (to > from) stroke(g, x + (u - x) * from, y + (v - y) * from, x + (u - x) * to, y + (v - y) * to, color, width);
      }
      phase = (phase + length) % (dash + gap);
    }
  }
}

type LanePath = MapArtScene['lanes'][number]['path'];

function drawLane(g: Graphics, path: LanePath) {
  g.clear();
  const trace = (width: number, alpha: number, color: number) => {
    g.moveTo(...path.start);
    if (path.control) g.quadraticCurveTo(path.control[0], path.control[1], path.end[0], path.end[1]);
    else g.lineTo(...path.end);
    g.stroke({ color, width, alpha, cap: 'round' });
  };
  for (const [width, alpha] of [[16, .04], [13, .06], [10, .09], [7, .14], [5, .25], [3.4, .58]] as const) {
    trace(width, alpha, NEUTRAL);
  }
  trace(1.15, 1, 0xbbebff);
  for (const [px, py] of [path.start, path.end]) {
    g.circle(px, py, 7).fill({ color: NEUTRAL, alpha: .2 });
    g.circle(px, py, 4.5).fill({ color: NEUTRAL, alpha: .55 });
    g.circle(px, py, 2.45).fill(0xe4f8ff);
  }
}

function drawCrescent(g: Graphics, presence: Presence) {
  g.clear();
  const colors = presence === 'contested' ? [OWN, ENEMY] : [presence === 'own' ? OWN : presence === 'enemy' ? ENEMY : NEUTRAL];
  colors.forEach((color, i) => {
    const from = i * Math.PI / colors.length;
    const to = (i + 1) * Math.PI / colors.length;
    const angles = Array.from({ length: 41 }, (_, index) => from + (to - from) * index / 40);
    for (const [width, alpha] of [[11, .07], [8, .11], [5.5, .23], [3, .81]] as const) {
      const arc = (at: readonly number[], side: number) => at.flatMap((angle) => {
        const radius = 21 + Math.sin(angle) * (2 + side * width / 2);
        return [Math.cos(angle) * radius, Math.sin(angle) * radius];
      });
      g.poly([...arc(angles, 1), ...arc([...angles].reverse(), -1)]).fill({ color, alpha });
    }
  });
}

type ChartEntry<T extends Container> = { node: T; entered: number; exited: number | null };
function reconcile<T extends Container, D extends { id: string }>(
  entries: Map<string, ChartEntry<T>>, data: readonly D[], now: number,
  create: (item: D) => T, update: (node: T, item: D) => void,
) {
  const ids = new Set(data.map(({ id }) => id));
  for (const [id, entry] of entries) if (!ids.has(id)) entry.exited ??= now;
  for (const item of data) {
    let entry = entries.get(item.id);
    if (!entry) {
      entry = { node: create(item), entered: now, exited: null };
      entries.set(item.id, entry);
    } else if (entry.exited !== null) {
      entry.entered = now;
      entry.exited = null;
    }
    update(entry.node, item);
  }
}

function fadeEntries<T extends Container>(entries: Map<string, ChartEntry<T>>, now: number, still: boolean) {
  let busy = false;
  for (const [id, entry] of entries) {
    const t = still ? 1 : progress(now, entry.exited ?? entry.entered, CHART_FADE);
    if (entry.exited !== null && t === 1) {
      entry.node.destroy({ children: true });
      entries.delete(id);
    } else {
      entry.node.alpha = entry.exited === null ? easeOut(t) : (1 - t) ** 2;
      busy ||= t < 1;
    }
  }
  return busy;
}

function sprite(texture: Texture, size: number) {
  const node = new Sprite(texture);
  node.anchor.set(.5);
  node.setSize(size);
  return node;
}

function drawStars(g: Graphics, width: number, height: number) {
  g.clear();
  for (let index = 0; index < 92; index++) {
    const x = (randomStar(index * 3) % 10000) / 10000 * width;
    const y = (randomStar(index * 3 + 1) % 10000) / 10000 * height;
    const radius = .35 + (randomStar(index * 3 + 2) % 1000) / 1000 * .8;
    g.circle(x, y, radius).fill({ color: 0xdcefff, alpha: .3 + radius * .45 });
  }
}

interface PieceNode {
  data: MapArtPiece;
  root: Container;
  body: Container;
  icon: Sprite;
  ghosts: readonly Sprite[];
  organic: Graphics;
  organicGhosts: readonly Graphics[];
  border: Graphics;
  from: MapPoint;
  moved: number;
  lockIn: number;
}

function makePiece(data: MapArtPiece, texture: Texture): PieceNode {
  const root = new Container(), body = root.addChild(new Container());
  const border = body.addChild(new Graphics());
  const size = pieceFrame(data.assetClass).startsWith('hull/') ? SHIP_SIZE : 32;
  const ghosts = [body.addChild(sprite(texture, size)), body.addChild(sprite(texture, size))];
  const icon = body.addChild(sprite(texture, size));
  const organicGhosts = [body.addChild(new Graphics()), body.addChild(new Graphics())];
  const organic = body.addChild(new Graphics());
  root.position.set(data.x, data.y);
  return { data, root, body, icon, ghosts, organic, organicGhosts, border, from: [data.x, data.y], moved: -Infinity, lockIn: -Infinity };
}

function drawOrganic(g: Graphics, color: number, alpha: number) {
  g.clear();
  g.poly([0, -13, 9, -8, 12, 0, 9, 9, 0, 14, -9, 9, -12, 0, -9, -8]).fill({ color, alpha });
  g.moveTo(-6, -5).quadraticCurveTo(0, 2, 6, -5).moveTo(-6, 6).quadraticCurveTo(0, -1, 6, 6)
    .stroke({ color, width: 1.4, alpha: Math.min(1, alpha + .2) });
  g.circle(0, 0, 2.5).fill({ color: 0x321a36, alpha });
}

function updatePiece(piece: PieceNode, data: MapArtPiece, texture: Texture) {
  const { root, icon, ghosts, organic, organicGhosts, border } = piece;
  const tint = data.enemy || data.locked ? ENEMY : data.selected || data.highlight ? GOLD : OWN;
  icon.visible = !data.monster;
  organic.visible = !!data.monster;
  drawOrganic(organic, tint, 1);
  for (const ghost of organicGhosts) {
    ghost.visible = !!data.monster && !data.locked;
    drawOrganic(ghost, tint, .33);
  }
  icon.texture = texture;
  icon.tint = tint;
  for (const ghost of ghosts) {
    ghost.texture = texture;
    ghost.tint = tint;
    ghost.alpha = .33;
    ghost.visible = !data.monster && !data.locked;
  }
  root.alpha = data.lastKnown ? .45 : 1;
  root.visible = !data.hidden;
  border.clear();
  if (data.locked || data.selected || data.highlight) {
    if (pieceFrame(data.assetClass).startsWith('hull/')) border.circle(0, 0, 16);
    else border.roundRect(-14, -14, 28, 28, 2);
    if (data.locked) border.fill({ color: 0x62353c, alpha: .52 });
    border.stroke({ color: data.selected || data.highlight ? GOLD : tint, width: data.selected || data.highlight ? 1.8 : 1 });
  }
  piece.data = data;
}

function animatePiece(piece: PieceNode, now: number, still: boolean) {
  const { data, root, body, icon, ghosts, organic, organicGhosts, from } = piece;
  const move = still ? 1 : progress(now, piece.moved, MOVE_TIME);
  const lock = still ? 1 : easeOut(progress(now, piece.lockIn, LOCK_TIME));
  const t = easeOut(move);
  root.position.set(from[0] + (data.x - from[0]) * t, from[1] + (data.y - from[1]) * t);
  body.scale.set((data.drag ? 1.3 : 1) * (!still && data.highlight ? 1 + .14 * (1 - Math.cos(now * ANGLE / 850)) : 1));
  icon.alpha = lock;
  icon.setSize((pieceFrame(data.assetClass).startsWith('hull/') ? SHIP_SIZE : 32) * (1 + 4 * (1 - lock)));
  organic.alpha = lock;
  organic.scale.set((SHIP_SIZE / 32) * (1 + 4 * (1 - lock)));
  if (!data.locked) ghosts.forEach((ghost, i) => {
    const angle = (still ? 0 : now * ANGLE / 2400) + i * Math.PI;
    ghost.position.set(Math.cos(angle) * 4, Math.sin(angle) * 4);
  });
  if (!data.locked) organicGhosts.forEach((ghost, i) => {
    const angle = (still ? 0 : now * ANGLE / 2400) + i * Math.PI;
    ghost.position.set(Math.cos(angle) * 4, Math.sin(angle) * 4);
  });
  return move < 1 || lock < 1 || !data.locked || !!data.highlight;
}

export async function createMapRenderer(canvas: HTMLCanvasElement, isCancelled: () => boolean) {
  const app = new Application();
  let sheet: Spritesheet | undefined;
  let nebula: Texture | undefined;
  const planetTextures = new Map<string, Texture>();
  const destroy = () => {
    if (app.renderer) app.destroy(false, { children: true });
    else app.stage.destroy({ children: true });
    sheet?.destroy(true);
    nebula?.destroy(true);
    for (const texture of planetTextures.values()) texture.destroy(true);
  };
  try {
    await app.init({ canvas, preference: ['webgl'], autoStart: false, antialias: true, background: 0x080e21 });
    if (isCancelled()) { destroy(); return null; }
    // Load the bundled URLs directly, without a fetch or worker that would fail on file://.
    const [atlasImage, nebulaImage, additionalPlanets] = await Promise.all([
      loadImage(atlasUrl), loadImage(nebulaUrl),
      Promise.all(Object.entries(additionalPlanetAssets).map(async ([id, url]) => [id, await loadImage(url)] as const)),
    ]);
    if (isCancelled()) { destroy(); return null; }
    sheet = new Spritesheet(new Texture({ source: new ImageSource({ resource: atlasImage, autoGenerateMipmaps: true }) }), atlasData);
    sheet.parseSync();
    nebula = new Texture({ source: new ImageSource({ resource: removeStars(nebulaImage) }) });
    for (const [id, image] of additionalPlanets) {
      planetTextures.set(id, Texture.from(rasterize(image)));
    }
  } catch (error) {
    destroy();
    throw error;
  }
  const textures = sheet.textures;
  const background = app.stage.addChild(new MeshPlane({ texture: nebula, verticesX: NEBULA_MOTION.verticesX, verticesY: NEBULA_MOTION.verticesY }));
  const starfield = app.stage.addChild(new Graphics());
  const positionBuffer = background.geometry.getAttribute('aPosition').buffer;
  const restingVertices = new Float32Array(positionBuffer.data);
  let backgroundOrigin: MapPoint = [0, 0];
  let backgroundOffset: MapPoint = [0, 0];
  let rolling = false;
  const placeBackground = () => {
    // Clamp parallax so neither it nor the ripple can pull an edge into view.
    const ripple = NEBULA_MOTION.amplitude * background.scale.x;
    const shift = (axis: 0 | 1) => {
      const limit = Math.max(0, -backgroundOrigin[axis] - ripple);
      return Math.max(-limit, Math.min(limit, backgroundOffset[axis] * NEBULA_MOTION.parallax));
    };
    background.position.set(backgroundOrigin[0] - shift(0), backgroundOrigin[1] - shift(1));
  };
  const viewport = app.stage.addChild(new Container());
  const mask = app.stage.addChild(new Graphics());
  viewport.mask = mask;
  const world = viewport.addChild(new Container());
  const laneLayer = world.addChild(new Container());
  const traffic = world.addChild(new Graphics());
  const paths = world.addChild(new Graphics());
  const wakes = world.addChild(new Graphics());
  const planets = world.addChild(new Container());
  const pieces = world.addChild(new Container());
  const lanes = new Map<string, ChartEntry<Graphics>>();
  const lanePaths = new Map<string, LanePath>();
  type PlanetNode = Container<Graphics | Sprite>;
  const sites = new Map<string, ChartEntry<PlanetNode>>();
  const siteData = new Map<string, MapArtScene['sites'][number]>();
  const units = new Map<string, PieceNode>();
  const seenLocks = new Set<string>();

  return {
    update(scene: MapArtScene) {
      const now = performance.now();
      backgroundOffset = scene.backgroundOffset;
      placeBackground();
      reconcile(lanes, scene.lanes, now, () => laneLayer.addChild(new Graphics()), (node, { id, path }) => {
        lanePaths.set(id, path);
        drawLane(node, path);
      });
      reconcile(sites, scene.sites, now, ({ id }) => {
        const node = planets.addChild(new Container<Graphics | Sprite>());
        node.addChild(new Graphics(), sprite(planetTextures.get(id) ?? textures[planetFrame(id)]!, PLANET_SIZE), new Graphics());
        return node;
      }, (node, data) => {
        siteData.set(data.id, data);
        node.position.set(...data.point);
        const [crescent, planet, ring] = node.children as [Graphics, Sprite, Graphics];
        drawCrescent(crescent, data.presence);
        planet.tint = data.explored ? 0xffffff : 0x70849c;
        ring.clear();
        if (data.selected || data.target || data.highlight) {
          if (data.selected && !data.target && !data.highlight) {
            for (let i = 0; i < 32; i++) {
              const start = i * ANGLE / 32;
              ring.moveTo(34 * Math.cos(start), 34 * Math.sin(start)).arc(0, 0, 34, start, start + .095).stroke({ color: GOLD, width: 1.8 });
            }
          } else ring.circle(0, 0, 34).stroke({ color: GOLD, width: 2.5 });
        }
      });
      drawPaths(paths, scene.routes, 0x8cdec1, 9, 6, 3);
      drawPaths(wakes, scene.wakes, 0xffdc95, 1, 7, 3);
      const ids = new Set(scene.pieces.map(({ id }) => id));
      for (const [id, piece] of units) if (!ids.has(id)) {
        piece.root.destroy({ children: true });
        units.delete(id);
      }
      scene.pieces.forEach((data, index) => {
        const texture = textures[pieceFrame(data.assetClass)];
        if (!texture) throw new Error(`Missing starmap frame for ${data.assetClass}`);
        let piece = units.get(data.id);
        if (!piece) {
          piece = makePiece(data, texture);
          units.set(data.id, piece);
          pieces.addChild(piece.root);
        } else if (data.x !== piece.data.x || data.y !== piece.data.y) {
          piece.from = [piece.root.x, piece.root.y];
          piece.moved = data.enemy || data.drag ? -Infinity : now;
        }
        if (data.enemy && data.locked && pieceFrame(data.assetClass).startsWith('hull/') && !seenLocks.has(data.id)) {
          piece.lockIn = now;
          seenLocks.add(data.id);
        }
        updatePiece(piece, data, texture);
        pieces.setChildIndex(piece.root, index);
      });
    },
    layout(width: number, height: number, resolution: number, matrix: DOMMatrix, x: number, y: number, w: number, h: number) {
      if (app.screen.width !== width || app.screen.height !== height || app.renderer.resolution !== resolution) {
        app.renderer.resize(width, height, resolution);
      }
      const scale = Math.max(width / background.texture.width, height / background.texture.height) * NEBULA_MOTION.overscan;
      background.scale.set(scale);
      backgroundOrigin = [(width - background.texture.width * scale) / 2, (height - background.texture.height * scale) / 2];
      placeBackground();
      drawStars(starfield, width, height);
      mask.clear().rect(x, y, w, h).fill(0xffffff);
      world.setFromMatrix(new Matrix(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f));
    },
    draw(now: number, still: boolean) {
      const vertices = positionBuffer.data;
      if (still) {
        if (rolling) {
          vertices.set(restingVertices);
          positionBuffer.update();
          rolling = false;
        }
      } else {
        const time = now * ANGLE / NEBULA_MOTION.periodMs;
        const wave = ANGLE / NEBULA_MOTION.wavelength;
        for (let index = 0; index < vertices.length; index += 2) {
          const x = restingVertices[index]!, y = restingVertices[index + 1]!;
          const primary = (x * .5 + y * .87) * wave - time;
          const secondary = (x * .8 - y * .6) * wave * 1.3 + time * .7;
          vertices[index] = x + (Math.sin(primary) * .6 + Math.sin(secondary) * .4) * NEBULA_MOTION.amplitude;
          vertices[index + 1] = y + (Math.cos(primary) * .6 + Math.cos(secondary) * .4) * NEBULA_MOTION.amplitude;
        }
        positionBuffer.update();
        rolling = true;
      }
      let busy = fadeEntries(lanes, now, still);
      busy = fadeEntries(sites, now, still) || busy;
      traffic.clear();
      for (const [id, path] of lanePaths) {
        const lane = lanes.get(id);
        if (!lane) { lanePaths.delete(id); continue; }
        if (still || !path || lane.exited !== null) continue;
        const t = (now % 4200) / 4200;
        const alpha = .6 * Math.sin(t * Math.PI);
        traffic.circle(...wormholePoint(path, t), 3).fill({ color: 0xccf5ff, alpha });
        busy = true;
      }
      for (const [id, data] of siteData) {
        const site = sites.get(id);
        if (!site) { siteData.delete(id); continue; }
        site.node.scale.set(data.scale * (data.target ? 1.16 : 1) * (!still && data.highlight ? 1 + .07 * (1 - Math.cos(now * ANGLE / 850)) : 1));
        site.node.alpha *= (data.dimmed ? .52 : 1) * (data.explored ? 1 : .65);
        busy ||= data.highlight;
      }
      for (const piece of units.values()) busy = animatePiece(piece, now, still) || busy;
      app.render();
      return !still;
    },
    destroy,
  };
}

export type MapRenderer = NonNullable<Awaited<ReturnType<typeof createMapRenderer>>>;
