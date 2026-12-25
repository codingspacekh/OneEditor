// AN7, AN13: layers and the objects in them. Pure functions on the document; every one returns
// a new document (the commands wrap them, so each is one undo step).
import { EditError } from '../model/errors.ts';
import { newId } from '../model/factory.ts';
import { createGroup, createLayer } from './factory.ts';
import { flipObject, moved, pivotInBox, shiftTracks, toStage } from './geometry.ts';
import { splitIntoLetters, type MeasureText } from './letters.ts';
import { MAX_SKEW } from './rules.ts';
import type {
  AnimObject,
  AnimationDoc,
  GroupObject,
  Id,
  Layer,
  LayerFolder,
  Picture,
} from './types.ts';

export interface Found {
  layer: Layer;
  layerId: Id;
  index: number;
  object: AnimObject;
}

export type Reorder = 'forward' | 'back' | 'front' | 'backmost';

const layerOf = (doc: AnimationDoc, id: Id): Layer => {
  const layer = doc.layers.find((l) => l.id === id);
  if (!layer) throw new EditError('That layer no longer exists.');
  return layer;
};

const withLayers = (doc: AnimationDoc, layers: Layer[]): AnimationDoc => ({ ...doc, layers });

const replaceLayer = (doc: AnimationDoc, layer: Layer): AnimationDoc =>
  withLayers(
    doc,
    doc.layers.map((l) => (l.id === layer.id ? layer : l)),
  );

/** Refuses edits on a locked or hidden layer, as the coursebook's padlock. */
function editable(layer: Layer): Layer {
  if (layer.locked) throw new EditError(`${layer.name} is locked. Unlock it to change it.`);
  if (!layer.visible) throw new EditError(`${layer.name} is hidden. Show it to change it.`);
  return layer;
}

/** G2 (M21): shapes, text and pictures go on a vector layer, never into a pixel layer's pixels. */
function vectorLayer(layer: Layer): Layer {
  if (layer.pixels)
    throw new EditError(
      `${layer.name} is a pixel layer: shapes, text and pictures go on a vector layer. Choose one, or add one with + Layer.`,
    );
  return layer;
}

const allNames = (objects: readonly AnimObject[]): string[] =>
  objects.flatMap((o) => [o.name, ...(o.kind === 'group' ? allNames(o.children) : [])]);

/** Every object's name in the document, the parts of groups included. */
const takenNames = (doc: AnimationDoc): Set<string> =>
  new Set(doc.layers.flatMap((l) => allNames(l.objects)));

/**
 * `name` when it is not in `taken`, else the next free number. SG65: a name that already ends in
 * a count (1 to 999: "Dot 20") counts on from it ("Dot 21"), not "Dot 20 2".
 */
export function freeName(taken: ReadonlySet<string>, name: string): string {
  if (!taken.has(name)) return name;
  const counted = /^(.*\S) (\d{1,3})$/.exec(name);
  const base = counted ? counted[1]! : name;
  for (let n = counted ? Number(counted[2]) + 1 : 2; ; n++)
    if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}

/** "Star" when free, else "Star 2", "Star 3"… (SG65: "Dot 20" copied is "Dot 21"). */
export function uniqueName(doc: AnimationDoc, name: string): string {
  return freeName(takenNames(doc), name);
}

// ---- layers ----

export function addLayer(
  doc: AnimationDoc,
  name?: string,
  aboveId?: Id,
): { doc: AnimationDoc; layer: Layer } {
  const layerName = name ?? `Layer ${doc.layers.length + 1}`;
  const above = aboveId ? layerOf(doc, aboveId) : undefined;
  const layer = createLayer(layerName, above?.folderId ? { folderId: above.folderId } : {});
  const at = above ? doc.layers.indexOf(above) + 1 : doc.layers.length;
  return { doc: withLayers(doc, doc.layers.toSpliced(at, 0, layer)), layer };
}

/** A change to one layer's contents (AN14's keyframes), refused on a locked or hidden layer. */
export function changeLayer(
  doc: AnimationDoc,
  id: Id,
  change: (layer: Layer) => Layer,
): AnimationDoc {
  return replaceLayer(doc, change(editable(layerOf(doc, id))));
}

export function renameLayer(doc: AnimationDoc, id: Id, name: string): AnimationDoc {
  const trimmed = name.trim();
  if (trimmed === '') throw new EditError('Give the layer a name.');
  return replaceLayer(doc, { ...layerOf(doc, id), name: trimmed });
}

export function setLayer(
  doc: AnimationDoc,
  id: Id,
  change: Partial<Pick<Layer, 'visible' | 'locked' | 'colour' | 'mask'>>,
): AnimationDoc {
  return replaceLayer(doc, { ...layerOf(doc, id), ...change });
}

export function removeLayer(doc: AnimationDoc, id: Id): AnimationDoc {
  if (doc.layers.length <= 1) throw new EditError('An animation needs at least one layer.');
  layerOf(doc, id);
  return withLayers(
    doc,
    doc.layers.filter((l) => l.id !== id),
  );
}

/** Puts the layer at `index` in the list (0 = bottom). */
export function moveLayer(doc: AnimationDoc, id: Id, index: number): AnimationDoc {
  const layer = layerOf(doc, id);
  const others = doc.layers.filter((l) => l.id !== id);
  const at = Math.max(0, Math.min(others.length, index));
  return withLayers(doc, others.toSpliced(at, 0, layer));
}

// ---- folders ----

/**
 * A new folder, named "Folder" when free, else "Folder 2"… With `layerId`, that layer goes in it
 * (the Layers panel's Folder button groups the selected layer, so the folder is never left empty).
 */
export function addFolder(
  doc: AnimationDoc,
  name = 'Folder',
  layerId?: Id,
): { doc: AnimationDoc; folder: LayerFolder } {
  const wanted = name.trim() || 'Folder';
  const taken = new Set(doc.folders.map((f) => f.name));
  let free = wanted;
  for (let n = 2; taken.has(free); n++) free = `${wanted} ${n}`;
  const folder: LayerFolder = { id: newId(), name: free, open: true };
  const next = { ...doc, folders: [...doc.folders, folder] };
  return { doc: layerId ? moveLayerToFolder(next, layerId, folder.id) : next, folder };
}

export function renameFolder(doc: AnimationDoc, id: Id, name: string): AnimationDoc {
  const trimmed = name.trim();
  if (trimmed === '') throw new EditError('Give the folder a name.');
  return {
    ...doc,
    folders: doc.folders.map((f) => (f.id === id ? { ...f, name: trimmed } : f)),
  };
}

export function setFolderOpen(doc: AnimationDoc, id: Id, open: boolean): AnimationDoc {
  return { ...doc, folders: doc.folders.map((f) => (f.id === id ? { ...f, open } : f)) };
}

export function moveLayerToFolder(
  doc: AnimationDoc,
  layerId: Id,
  folderId: Id | null,
): AnimationDoc {
  const layer = layerOf(doc, layerId);
  if (folderId !== null && !doc.folders.some((f) => f.id === folderId))
    throw new EditError('That folder no longer exists.');
  const rest = { ...layer };
  delete rest.folderId;
  return replaceLayer(doc, folderId === null ? rest : { ...rest, folderId });
}

/** Where a layer dragged in the Layers panel is dropped: a folder, another layer, or empty space. */
export type LayerDrop = { folder: Id } | { layer: Id } | 'out';

/**
 * AN7: a layer dragged in the Layers panel. On a folder it goes in it, just in front of the
 * folder's front layer (an empty folder: it keeps its place); on another layer it goes just in
 * front of it and into that layer's folder, or out of one; on empty space it leaves its folder.
 */
export function dropLayer(doc: AnimationDoc, id: Id, target: LayerDrop): AnimationDoc {
  const layer = layerOf(doc, id);
  if (target === 'out') return moveLayerToFolder(doc, id, null);
  if ('folder' in target) {
    const inFolder = moveLayerToFolder(doc, id, target.folder);
    const others = inFolder.layers.filter((l) => l.id !== id);
    const front = others.findLastIndex((l) => l.folderId === target.folder);
    if (front < 0) return inFolder;
    return withLayers(inFolder, others.toSpliced(front + 1, 0, layerOf(inFolder, id)));
  }
  if (target.layer === id) return doc;
  const onto = layerOf(doc, target.layer);
  const moved = moveLayerToFolder(doc, id, onto.folderId ?? null);
  const others = moved.layers.filter((l) => l.id !== layer.id);
  return withLayers(moved, others.toSpliced(others.indexOf(onto) + 1, 0, layerOf(moved, id)));
}

/** Deletes the folder; its layers stay, out of any folder. */
export function removeFolder(doc: AnimationDoc, id: Id): AnimationDoc {
  return {
    ...doc,
    folders: doc.folders.filter((f) => f.id !== id),
    layers: doc.layers.map((l) => {
      if (l.folderId !== id) return l;
      const rest = { ...l };
      delete rest.folderId;
      return rest;
    }),
  };
}

// ---- objects ----

export function findObject(doc: AnimationDoc, id: Id): Found | null {
  for (const layer of doc.layers) {
    const index = layer.objects.findIndex((o) => o.id === id);
    if (index >= 0) return { layer, layerId: layer.id, index, object: layer.objects[index]! };
  }
  return null;
}

const requireObject = (doc: AnimationDoc, id: Id): Found => {
  const found = findObject(doc, id);
  if (!found) throw new EditError('That object no longer exists.');
  return found;
};

/** Adds to the front of the layer, with a name no other object has. */
export function addObject(doc: AnimationDoc, layerId: Id, object: AnimObject): AnimationDoc {
  const layer = vectorLayer(editable(layerOf(doc, layerId)));
  const named = { ...object, name: uniqueName(doc, object.name) };
  return replaceLayer(doc, { ...layer, objects: [...layer.objects, named] });
}

export function updateObject(
  doc: AnimationDoc,
  id: Id,
  change: (object: AnimObject) => AnimObject,
): AnimationDoc {
  const { layer, index, object } = requireObject(doc, id);
  editable(layer);
  const next = change(object);
  if (next === object) return doc;
  return replaceLayer(doc, { ...layer, objects: layer.objects.toSpliced(index, 1, next) });
}

/** Pilot feedback 2026-11-18 (AN6): an object renamed (from the Layers panel or Properties). */
export function renameObject(doc: AnimationDoc, id: Id, name: string): AnimationDoc {
  const trimmed = name.trim();
  if (trimmed === '') throw new EditError('Give the object a name.');
  return updateObject(doc, id, (o) => (o.name === trimmed ? o : { ...o, name: trimmed }));
}

export function removeObjects(doc: AnimationDoc, ids: readonly Id[]): AnimationDoc {
  const gone = new Set(ids);
  const removed = withLayers(
    doc,
    doc.layers.map((layer) => {
      if (!layer.objects.some((o) => gone.has(o.id))) return layer;
      editable(layer);
      return { ...layer, objects: layer.objects.filter((o) => !gone.has(o.id)) };
    }),
  );
  // 2026-11-18: what moved with a deleted object moves on its own again.
  return {
    ...removed,
    layers: removed.layers.map((layer) =>
      layer.objects.some((o) => o.link !== undefined && gone.has(o.link.to))
        ? {
            ...layer,
            objects: layer.objects.map((o) => {
              if (o.link === undefined || !gone.has(o.link.to)) return o;
              const rest = { ...o };
              delete rest.link;
              return rest;
            }),
          }
        : layer,
    ),
  };
}

export function reorderObject(doc: AnimationDoc, id: Id, how: Reorder): AnimationDoc {
  const { layer, index } = requireObject(doc, id);
  editable(layer);
  const last = layer.objects.length - 1;
  const to = {
    forward: Math.min(last, index + 1),
    back: Math.max(0, index - 1),
    front: last,
    backmost: 0,
  }[how];
  if (to === index) return doc;
  const objects = layer.objects.toSpliced(index, 1);
  return replaceLayer(doc, { ...layer, objects: objects.toSpliced(to, 0, layer.objects[index]!) });
}

/** Moves objects to the front of another layer, in their drawing order. */
export function moveObjectsToLayer(
  doc: AnimationDoc,
  ids: readonly Id[],
  layerId: Id,
): AnimationDoc {
  const target = vectorLayer(editable(layerOf(doc, layerId)));
  const wanted = new Set(ids);
  const moving = doc.layers.flatMap((l) => l.objects.filter((o) => wanted.has(o.id)));
  const removed = removeObjects(doc, ids);
  const targetNow = layerOf(removed, target.id);
  return replaceLayer(removed, { ...targetNow, objects: [...targetNow.objects, ...moving] });
}

/** Bottom first: the order to draw (and the reverse order to pick). Hidden layers are left out. */
export function drawOrder(doc: AnimationDoc): { layer: Layer; object: AnimObject }[] {
  return doc.layers
    .filter((l) => l.visible)
    .flatMap((layer) => layer.objects.map((object) => ({ layer, object })));
}

// ---- groups and copies ----

/** AN13: one object from several in the same layer, placed where the front one was. */
export function groupObjects(
  doc: AnimationDoc,
  ids: readonly Id[],
): { doc: AnimationDoc; group: GroupObject } {
  if (ids.length < 2) throw new EditError('Select two or more objects to group.');
  const found = ids.map((id) => requireObject(doc, id));
  const layer = editable(found[0]!.layer);
  if (found.some((f) => f.layerId !== layer.id))
    throw new EditError('Objects can only be grouped with others in the same layer.');
  const members = found.sort((a, b) => a.index - b.index);
  const drawing = members[0]!.object.drawing;
  const group = {
    ...createGroup(members.map((m) => m.object)),
    name: uniqueName(doc, 'Group'),
    // AN14: on a frame-by-frame layer the group stays in the drawing its parts were in.
    ...(drawing !== undefined ? { drawing } : {}),
  };
  const at = members.at(-1)!.index - (members.length - 1);
  const objects = layer.objects.filter((o) => !ids.includes(o.id)).toSpliced(at, 0, group);
  return { doc: replaceLayer(doc, { ...layer, objects }), group };
}

const tanOf = (deg: number | undefined): number => Math.tan(((deg ?? 0) * Math.PI) / 180);

/**
 * AN25: a part of a skewed group, ungrouped, is skewed as much again: exactly as the group showed
 * it when the part is not turned (a skew one way on a skew the other way can only be near it).
 */
function skewedBy(part: AnimObject, group: AnimObject): AnimObject {
  const add = (own: number | undefined, by: number): number => {
    const deg = (Math.atan(tanOf(own) + tanOf(by)) * 180) / Math.PI;
    return Math.round(Math.max(-MAX_SKEW, Math.min(MAX_SKEW, deg)) * 100) / 100;
  };
  return {
    ...part,
    ...(group.skewX ? { skewX: add(part.skewX, group.skewX) } : {}),
    ...(group.skewY ? { skewY: add(part.skewY, group.skewY) } : {}),
  };
}

/**
 * The children back on the stage, where the group showed them (its move and turn applied). Their
 * own keyframes move with them; the group's own keyframes go with the group.
 */
export function ungroup(doc: AnimationDoc, id: Id): AnimationDoc {
  const { layer, index, object } = requireObject(doc, id);
  editable(layer);
  if (object.kind !== 'group') throw new EditError('That is not a group.');
  const children = object.children.map((child) => {
    // AN27: the point the part turns about goes where the group shows it (its centre unless chosen).
    const pivot = pivotInBox(child);
    const shown = toStage(object, { x: child.x + pivot.x, y: child.y + pivot.y });
    const x = shown.x - pivot.x;
    const y = shown.y - pivot.y;
    // AN23: in a group flipped one way a part is mirrored too (its turn changes sign); flipped
    // both ways the group is only turned half round.
    const flips = (object.flipX ? 1 : 0) + (object.flipY ? 1 : 0);
    let part: AnimObject = child;
    if (flips === 1) part = flipObject(child, object.flipX ? 'horizontal' : 'vertical');
    const turn = object.rotation + (flips === 2 ? 180 : 0);
    part = skewedBy(part, object);
    return {
      ...shiftTracks(part, { x: x - child.x, y: y - child.y, rotation: turn }),
      x,
      y,
      rotation: (((part.rotation + turn) % 360) + 360) % 360,
    };
  });
  // SG61: a part named as an object elsewhere (a pasted copy of a group, ungrouped) is numbered
  // as copies are: "Mark 2" beside the first group's "Mark".
  const without = replaceLayer(doc, { ...layer, objects: layer.objects.toSpliced(index, 1) });
  const taken = takenNames(without);
  const parts = children.map((part) => {
    const name = freeName(taken, part.name);
    taken.add(name);
    return name === part.name ? part : { ...part, name };
  });
  return replaceLayer(doc, { ...layer, objects: layer.objects.toSpliced(index, 1, ...parts) });
}

/** AN4: the text is replaced, in its place, by one text object per letter (see letters.ts). */
export function splitText(
  doc: AnimationDoc,
  id: Id,
  measure?: MeasureText,
): { doc: AnimationDoc; ids: Id[] } {
  const { layer, index, object } = requireObject(doc, id);
  editable(layer);
  if (object.kind !== 'text') throw new EditError('Only text can be split into letters.');
  const letters = splitIntoLetters(object, measure);
  // Names are made unique against the rest of the animation, the letters already placed included.
  let next = replaceLayer(doc, { ...layer, objects: layer.objects.toSpliced(index, 1) });
  const named: AnimObject[] = [];
  for (const letter of letters) {
    const withName = { ...letter, name: uniqueName(next, letter.name) };
    named.push(withName);
    const current = next.layers.find((l) => l.id === layer.id)!;
    next = replaceLayer(next, {
      ...current,
      objects: current.objects.toSpliced(index + named.length - 1, 0, withName),
    });
  }
  return { doc: next, ids: named.map((o) => o.id) };
}

function withNewIds(object: AnimObject): AnimObject {
  const copy = { ...object, id: newId() };
  return copy.kind === 'group' ? { ...copy, children: copy.children.map(withNewIds) } : copy;
}

/**
 * A picture object's pictures: its own and, in a stop motion (AN14), every one it changes to; and
 * G12 (M19) the picture tiled in a pattern fill.
 */
export const pictureIdsOf = (objects: readonly AnimObject[]): Id[] =>
  objects.flatMap((o) => [
    ...(o.fill.kind === 'pattern' && o.fill.pictureId ? [o.fill.pictureId] : []),
    ...(o.kind === 'picture'
      ? [
          o.pictureId,
          ...(o.tracks ?? [])
            .filter((t) => t.property === 'picture')
            .flatMap((t) => t.keyframes.map((k) => String(k.value))),
        ]
      : o.kind === 'group'
        ? pictureIdsOf(o.children)
        : []),
  ]);

/** The object with its pictures (and its stop motion's) changed as `map` says. */
function withPictureIds(given: AnimObject, map: ReadonlyMap<Id, Id>): AnimObject {
  const to = (id: Id) => map.get(id) ?? id;
  // G12 (M19): a picture tiled in a pattern fill.
  const object: AnimObject =
    given.fill.kind === 'pattern' && given.fill.pictureId
      ? { ...given, fill: { ...given.fill, pictureId: to(given.fill.pictureId) } }
      : given;
  if (object.kind === 'group')
    return { ...object, children: object.children.map((c) => withPictureIds(c, map)) };
  if (object.kind !== 'picture') return object;
  return {
    ...object,
    pictureId: to(object.pictureId),
    ...(object.tracks && {
      tracks: object.tracks.map((t) =>
        t.property === 'picture'
          ? { ...t, keyframes: t.keyframes.map((k) => ({ ...k, value: to(String(k.value)) })) }
          : t,
      ),
    }),
  };
}

/**
 * AN6: pastes copies of `objects` (from this animation or another) at the front of the layer,
 * 10 px to the right and down, each named once against this animation ("Star 2" beside "Star").
 * AN5: the pictures they show come with them, from `pictures` (the clipboard's): one this
 * animation already has, by its id or its file, is used again; any other is added.
 */
export function pasteObjects(
  doc: AnimationDoc,
  layerId: Id,
  objects: readonly AnimObject[],
  pictures: readonly Picture[],
  /** How far copies land from where they were (GL3: 0 when a graphic is sent to Animation mode). */
  offset = 10,
): { doc: AnimationDoc; ids: Id[] } {
  let next = doc;
  const map = new Map<Id, Id>();
  for (const id of new Set(pictureIdsOf(objects))) {
    if (next.pictures.some((p) => p.id === id)) continue;
    const picture = pictures.find((p) => p.id === id);
    if (!picture) continue;
    const same = next.pictures.find((p) => p.path === picture.path);
    if (same) map.set(id, same.id);
    else next = { ...next, pictures: [...next.pictures, picture] };
  }
  const ids: Id[] = [];
  for (const object of objects) {
    const copy = withPictureIds(moved(withNewIds(object), offset, offset), map);
    ids.push(copy.id);
    next = addObject(next, layerId, copy);
  }
  return { doc: next, ids };
}

/**
 * Copies 10 px to the right and down, each just above its original. GV2 (M19): or moved by
 * `offset` (Duplicate repeating the last move: "duplicate twice and arrange").
 */
export function duplicateObjects(
  doc: AnimationDoc,
  ids: readonly Id[],
  offset: { dx: number; dy: number } = { dx: 10, dy: 10 },
): { doc: AnimationDoc; ids: Id[] } {
  let next = doc;
  const made: Id[] = [];
  for (const id of ids) {
    const { layer, index, object } = requireObject(next, id);
    editable(layer);
    const copy = {
      ...moved(withNewIds(object), offset.dx, offset.dy),
      name: uniqueName(next, object.name),
    };
    made.push(copy.id);
    next = replaceLayer(next, { ...layer, objects: layer.objects.toSpliced(index + 1, 0, copy) });
  }
  return { doc: next, ids: made };
}

/**
 * GV2 (M19): `count` copies of an object (new ids, each named once: "Spoke 2", "Spoke 3"…), just
 * above it on its layer, the last in front; `place` moves or turns the n-th copy (1, 2, …).
 */
export function copiesAbove(
  doc: AnimationDoc,
  id: Id,
  count: number,
  place: (copy: AnimObject, n: number) => AnimObject,
): { doc: AnimationDoc; ids: Id[] } {
  let next = doc;
  const made: Id[] = [];
  for (let n = 1; n <= count; n++) {
    const { layer, index, object } = requireObject(next, id);
    editable(layer);
    const copy = { ...place(withNewIds(object), n), name: uniqueName(next, object.name) };
    made.push(copy.id);
    next = replaceLayer(next, {
      ...layer,
      objects: layer.objects.toSpliced(index + n, 0, copy),
    });
  }
  return { doc: next, ids: made };
}

/**
 * AN24: the objects (on one layer) replaced by what `make` builds from them, given back to front;
 * the new objects go where the backmost one was.
 */
export function replaceObjects(
  doc: AnimationDoc,
  ids: readonly Id[],
  make: (objects: AnimObject[]) => AnimObject[],
): { doc: AnimationDoc; ids: Id[] } {
  const found = ids.map((id) => requireObject(doc, id));
  const layer = editable(found[0]!.layer);
  if (found.some((f) => f.layerId !== layer.id))
    throw new EditError('Choose objects on the same layer.');
  const ordered = found.sort((a, b) => a.index - b.index);
  const drawing = ordered[0]!.object.drawing;
  // SG61: each new object after the first numbered on from the names taken so far (three pieces
  // of a cut-out are not all "Sun bottom 2").
  const taken = takenNames(doc);
  const made = make(ordered.map((f) => f.object)).map((o, i) => {
    const name = i === 0 ? o.name : freeName(taken, o.name);
    taken.add(name);
    return { ...o, name, ...(drawing !== undefined ? { drawing } : {}) };
  });
  const kept = layer.objects.filter((o) => !ids.includes(o.id));
  const at = ordered[0]!.index;
  return {
    doc: replaceLayer(doc, { ...layer, objects: kept.toSpliced(at, 0, ...made) }),
    ids: made.map((o) => o.id),
  };
}
