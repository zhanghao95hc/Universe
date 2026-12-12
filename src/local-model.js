import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MB = 1024 * 1024;
const maxBytes = 64 * MB;
const meshBudget = '模型过于复杂，请精简至 2000 个网格图元、200 万三角面以内。';
const malformed = 'GLB 结构或网格数据异常，请重新导出 GLB 2.0 文件。';
const outside = '请使用自包含 GLB，把所有几何数据和贴图嵌入文件。';
const textureError = '内嵌贴图无法读取，请使用 PNG、JPEG 或 WebP。';
class ModelError extends Error {}
function check(valid, message = malformed) {
  if (!valid) throw new ModelError(message);
}
const natural = (n) => Number.isSafeInteger(n) && n >= 0;

function inspectImage(bytes, type) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (type === 'image/png' && view.getUint32(0) === 0x89504e47) {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (type === 'image/jpeg' && view.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 9 <= bytes.length && bytes[offset] === 255) {
      if (bytes[offset + 1] === 255) {
        ++offset;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return [view.getUint16(offset + 7), view.getUint16(offset + 5)];
      }
      offset += 2 + view.getUint16(offset + 2);
    }
  }
  if (type === 'image/webp' && view.getUint32(8) === 0x57454250) {
    switch (view.getUint32(12)) {
      case 0x56503820:
        return [view.getUint16(26, true) & 16383, view.getUint16(28, true) & 16383];
      case 0x5650384c: {
        const dims = view.getUint32(21, true);
        return [(dims & 16383) + 1, ((dims >>> 14) & 16383) + 1];
      }
      case 0x56503858:
        return [(view.getUint32(24, true) & 0xffffff) + 1, (view.getUint32(26, true) >>> 8) + 1];
    }
  }
  throw new ModelError(textureError);
}

function checkImages(json, binary) {
  let pixels = 0;
  const images = json.images || [];
  check(images.length <= 64, '内嵌贴图过多，请精简至 64 张以内。');
  for (const image of images) {
    let bytes,
      type = image.mimeType;
    if (image.uri !== undefined) {
      const prefix = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(image.uri);
      check(prefix && image.bufferView === undefined, outside);
      type = prefix[1].toLowerCase();
      bytes = Uint8Array.from(atob(image.uri.slice(prefix[0].length)), (c) => c.charCodeAt(0));
    } else {
      const view = json.bufferViews[image.bufferView];
      const offset = view.byteOffset ?? 0;
      bytes = binary.subarray(offset, offset + view.byteLength);
    }
    check(type !== 'image/ktx2', '请将 KTX2 贴图转换为 PNG 或 JPEG 后导出。');
    const [width, height] = inspectImage(bytes, type);
    pixels += width * height;
    check(
      width && height && width <= 4096 && height <= 4096 && pixels <= 48_000_000,
      '贴图分辨率过高，请将单边限制在 4096 像素以内，总像素不超过 4800 万。',
    );
  }
}

// Validate sizes before the loader allocates any accessors, sparse arrays,
// decompressed textures or node instances. Only the GLB binary chunk is read.
function inspect(buffer) {
  const view = new DataView(buffer);
  const u32 = (offset) => view.getUint32(offset, true);
  check(
    view.byteLength >= 20 && u32(0) === 0x46546c67 && u32(4) === 2,
    '请选择有效的 .glb 二进制模型，版本为 glTF 2.0。',
  );
  const jsonSize = u32(12);
  check(u32(8) === view.byteLength && u32(16) === 0x4e4f534a && jsonSize % 4 === 0);
  check(jsonSize <= 16 * MB, '模型描述过大，请简化节点或将贴图嵌入二进制区。');
  const json = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, 20, jsonSize)),
  );
  check(json.asset?.version === '2.0');
  const extensions = [...(json.extensionsUsed || []), ...(json.extensionsRequired || [])];
  for (const key of extensions) {
    check(!/draco/i.test(key), '暂不支持 Draco 压缩，请导出未压缩的 GLB。');
    check(!/meshopt/i.test(key), '暂不支持 Meshopt 压缩，请导出未压缩的 GLB。');
    check(!/basisu|ktx/i.test(key), '暂不支持 KTX2 压缩贴图，请改用 PNG 或 JPEG。');
    check(!/gpu_instancing/i.test(key), '暂不支持 GPU 实例扩展，请将实例转为独立网格。');
  }
  check(
    !json.buffers?.some((b) => b.uri !== undefined) &&
      !json.images?.some(
        (i) => i.uri !== undefined && !/^data:image\/(png|jpeg|webp);base64,/i.test(i.uri),
      ),
    outside,
  );
  const start = 20 + jsonSize;
  check(start + 8 <= buffer.byteLength && u32(start + 4) === 0x004e4942);
  const length = u32(start);
  check(start + 8 + length === buffer.byteLength && length % 4 === 0);
  check(
    json.buffers?.length === 1 &&
      natural(json.buffers[0].byteLength) &&
      json.buffers[0].byteLength <= length &&
      length - json.buffers[0].byteLength < 4,
  );
  let viewBytes = 0;
  for (const range of json.bufferViews) {
    const offset = range.byteOffset ?? 0;
    check(
      range.buffer === 0 &&
        natural(offset) &&
        natural(range.byteLength) &&
        offset + range.byteLength <= json.buffers[0].byteLength,
    );
    check(
      !(range.extensions?.EXT_meshopt_compression || range.extensions?.KHR_meshopt_compression),
      '请先解压 Meshopt 网格。',
    );
    viewBytes += range.byteLength;
    check(viewBytes <= 128 * MB, meshBudget);
  }
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  let dataBytes = 0;
  for (const a of json.accessors) {
    check(
      natural(a.count) && a.count > 0 && a.count <= 6000000 && Object.hasOwn(width, a.type),
      meshBudget,
    );
    dataBytes += a.count * width[a.type] * 4;
    check(dataBytes <= 192 * MB, meshBudget);
    if (a.sparse) check(natural(a.sparse.count) && a.sparse.count <= a.count);
    if (a.bufferView != null) {
      const stride = json.bufferViews[a.bufferView].byteStride;
      if (stride != null) check(natural(stride) && stride >= 4 && stride <= 252 && stride % 4 === 0);
    }
  }
  const nodes = json.nodes;
  const roots = json.scenes?.[json.scene ?? 0]?.nodes;
  check(nodes?.length > 0 && nodes.length <= 10000 && Array.isArray(roots));
  let triangles = 0,
    parts = 0,
    vertices = 0;
  const visited = new Set();
  function visit(id, depth) {
    check(natural(id) && nodes[id] && depth < 128 && !visited.has(id));
    visited.add(id);
    const node = nodes[id];
    check(!node.extensions?.EXT_mesh_gpu_instancing, '请先将实例转为独立网格。');
    if (node.mesh !== undefined) {
      for (const primitive of json.meshes[node.mesh].primitives) {
        check(!primitive.extensions?.KHR_draco_mesh_compression, '请先解压 Draco 网格。');
        const mode = primitive.mode ?? 4;
        check([4, 5, 6].includes(mode), '仅支持三角面模型，请先将点、线转换为网格。');
        const attr = json.accessors[primitive.attributes.POSITION];
        check(attr.type === 'VEC3');
        const size =
          primitive.indices === undefined ? attr.count : json.accessors[primitive.indices].count;
        check(size >= 3 && (mode !== 4 || size % 3 === 0));
        vertices += attr.count;
        triangles += mode === 4 ? size / 3 : size - 2;
        check(++parts <= 2000 && triangles <= 2000000 && vertices <= 6000000, meshBudget);
      }
    }
    for (const child of node.children ?? []) visit(child, depth + 1);
  }
  for (const id of roots) visit(id, 0);
  check(parts > 0, '模型默认场景中没有可显示的三角面。');
  checkImages(json, new Uint8Array(buffer, start + 8, length));
}

function assemble(gltf, release) {
  const group = new T.Group();
  const base = new T.Group();
  const scene = gltf.scene;
  const parts = [],
    assemblies = new Map(),
    lookup = new Map();
  const bounds = new T.Box3(),
    pos = new T.Vector3();
  const usedNames = new Set();
  const source = gltf.parser.json;
  let skinned = false;
  scene.updateMatrixWorld(true);
  scene.traverse((mesh) => {
    if (mesh.isLight) mesh.visible = false;
    if (!mesh.isMesh) return;
    if (mesh.isSkinnedMesh) skinned = true;
    const { geometry } = mesh;
    const xyz = geometry.attributes.position;
    const index = geometry.index;
    if (index) {
      check(index.itemSize === 1);
      for (let i = 0; i < index.count; ++i) {
        const id = index.getX(i);
        check(natural(id) && id < xyz.count);
      }
    }
    const own = new T.Box3();
    for (let i = 0; i < xyz.count; ++i) {
      mesh.getVertexPosition(i, pos).applyMatrix4(mesh.matrixWorld);
      check(Number.isFinite(pos.x + pos.y + pos.z));
      own.expandByPoint(pos);
    }
    bounds.union(own);
    // All material primitives of one glTF node move and highlight together.
    let owner = mesh;
    while (owner.parent && gltf.parser.associations.get(owner)?.nodes == null) owner = owner.parent;
    if (!assemblies.has(owner)) {
      const node = source.nodes[gltf.parser.associations.get(owner)?.nodes];
      const rawName = node?.name || source.meshes[node?.mesh]?.name || '';
      const label = rawName.trim().slice(0, 100) || '部件 ' + (assemblies.size + 1);
      let name = label,
        suffix = 1;
      while (usedNames.has(name)) name = label + ' · ' + ++suffix;
      usedNames.add(name);
      assemblies.set(owner, { name, box: new T.Box3(), meshes: [], faces: 0, frame: new T.Group() });
    }
    const part = assemblies.get(owner);
    part.box.union(own);
    part.faces += (index || xyz).count / 3;
    mesh.name = part.name;
    const original = mesh.material;
    mesh.material = original.clone();
    release.materials.add(mesh.material);
    part.meshes.push({ mesh, original });
    lookup.set(mesh, part);
    parts.push(mesh);
  });
  const radius = bounds.getSize(new T.Vector3()).length() / 2;
  check(parts.length && Number.isFinite(radius) && radius > 0, '模型为空或没有有效尺寸。');
  const center = bounds.getCenter(new T.Vector3());
  const scale = 2 / radius;
  base.scale.setScalar(scale);
  base.position.copy(center).multiplyScalar(-scale);
  const canExplode = assemblies.size > 1 && !skinned;
  if (!canExplode) base.add(scene);
  else {
    let i = 0;
    for (const part of assemblies.values()) {
      const dir = part.box.getCenter(new T.Vector3()).sub(center);
      if (dir.lengthSq() < radius * radius * 0.0001) {
        const phase = i * 2.39996323;
        dir.set(Math.cos(phase), i % 2 ? -0.48 : 0.48, Math.sin(phase));
      }
      part.delta = dir.normalize().multiplyScalar(0.83 / scale);
      for (const { mesh } of part.meshes) {
        // Preserve the exact world matrix of nested nodes, including shear.
        mesh.matrix.copy(mesh.matrixWorld);
        mesh.matrixAutoUpdate = false;
        part.frame.add(mesh);
      }
      base.add(part.frame);
      ++i;
    }
  }
  const key = new T.DirectionalLight(0xfff3e4, 2.4);
  const edge = new T.DirectionalLight(0x99dfff, 1.8);
  key.position.set(5, 7, 4);
  edge.position.set(-5, 3, -4);
  group.add(base, key, edge, new T.HemisphereLight(0xf6fbff, 0xa3b5ce, 1.6));
  group.updateMatrixWorld(true);
  let active;
  function highlight(part, enabled) {
    for (const { mesh, original } of part?.meshes ?? []) {
      const material = mesh.material;
      if (material.emissive) {
        if (enabled) material.emissive.setHex(0xff730e);
        else material.emissive.copy(original.emissive);
        material.emissiveIntensity = enabled ? 1 : original.emissiveIntensity;
      } else if (material.color) {
        if (enabled) material.color.setHex(0xff9a47);
        else material.color.copy(original.color);
      }
    }
  }
  return {
    group,
    parts,
    canExplode,
    partCount: assemblies.size,
    select(mesh) {
      const next = lookup.get(mesh);
      if (next === active) return;
      highlight(active, false);
      active = next;
      highlight(active, true);
    },
    wireframe(enabled) {
      for (const mesh of parts) mesh.material.wireframe = Boolean(enabled);
    },
    explode(fraction) {
      if (!canExplode) return;
      const amount = Number.isFinite(fraction) ? T.MathUtils.clamp(fraction, 0, 1) : 0;
      for (const part of assemblies.values())
        part.frame.position.copy(part.delta).multiplyScalar(amount);
      group.updateMatrixWorld(true);
    },
    description(mesh) {
      const entry = lookup.get(mesh);
      if (!entry) return '';
      return (
        entry.faces.toLocaleString('zh-CN') +
        ' 个三角面 · ' +
        entry.meshes.length +
        ' 个网格图元' +
        (skinned ? ' · 蒙皮静态姿态' : '')
      );
    },
    dispose() {
      group.removeFromParent();
      group.clear();
      base.clear();
      active = null;
      assemblies.clear();
      lookup.clear();
      parts.length = 0;
      release.dispose();
    },
  };
}

function resources() {
  const materials = new Set(),
    textures = new Set(),
    geometry = new Set(),
    skeletons = new Set();
  const images = new Set();
  let disposed = false;
  return {
    materials,
    textures,
    trackImage(image) {
      if (disposed) image?.close?.();
      else images.add(image);
    },
    collect(scene) {
      scene.traverse((node) => {
        if (node.geometry) geometry.add(node.geometry);
        if (node.material) materials.add(node.material);
        if (node.skeleton) skeletons.add(node.skeleton);
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const material of materials) {
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
      for (const tex of textures) images.add(tex.image);
      for (const image of images) image?.close?.();
      images.clear();
      for (const set of [materials, textures, geometry, skeletons]) {
        for (const resource of set) resource.dispose();
        set.clear();
      }
    },
  };
}

export async function loadLocalModel(file) {
  check(file && /\.glb$/i.test(file.name || ''), '请选择 .glb 文件。');
  check(file.size > 0 && file.size <= maxBytes, '请选择非空且不超过 64 MiB 的 GLB 文件。');
  const release = resources();
  const objectUrls = new Set();
  const manager = new T.LoadingManager();
  let textureFailed = false;
  manager.onError = () => {
    textureFailed = true;
  };
  manager.setURLModifier((url) => {
    if (url.startsWith('blob:')) objectUrls.add(url);
    else check(/^data:image\/(png|jpeg|webp);base64,/i.test(url), outside);
    return url;
  });
  try {
    const bytes = await file.arrayBuffer();
    check(bytes.byteLength === file.size);
    inspect(bytes);
    const loader = new GLTFLoader(manager);
    loader.register((parser) => ({
      name: 'LOCAL_STATIC_GLTF',
      beforeRoot() {
        const doc = parser.json;
        doc.animations = [];
        doc.scenes = [doc.scenes[doc.scene ?? 0]];
        doc.scene = 0;
        // A malformed mesh can reject parsing after other dependencies have
        // already decoded. Capture those bitmaps even without a final scene.
        const images = parser.textureLoader;
        if (images.isImageBitmapLoader) {
          const load = images.load.bind(images);
          images.load = (url, done, progress, fail) =>
            load(
              url,
              (bitmap) => {
                release.trackImage(bitmap);
                done(bitmap);
              },
              progress,
              fail,
            );
        }
      },
    }));
    const gltf = await loader.parseAsync(bytes, '');
    release.collect(gltf.scene);
    for (const resource of gltf.parser.associations.keys()) {
      if (resource.isTexture) release.textures.add(resource);
      if (resource.isMaterial) release.materials.add(resource);
    }
    check(!textureFailed, textureError);
    return assemble(gltf, release);
  } catch (error) {
    manager.abort();
    release.dispose();
    if (error instanceof ModelError) throw error;
    throw new ModelError(malformed, { cause: error });
  } finally {
    for (const url of objectUrls) URL.revokeObjectURL(url);
  }
}
