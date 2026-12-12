import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3 } from 'three';
import { loadLocalModel } from '../src/local-model.js';

function glb(edit = () => {}) {
  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { name: '上层', mesh: 0, translation: [11, 0, 0], children: [1] },
      { name: '下层', mesh: 0, translation: [0, -3, 0] },
    ],
    meshes: [{ name: '三角形', primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ emissiveFactor: [0.01, 0.04, 0.07] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-1, -1, 0], max: [1, 1, 0] },
    ],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36 }],
  };
  let binary = Buffer.from(new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]).buffer);
  const extra = edit(doc, binary);
  if (Buffer.isBuffer(extra)) {
    binary = Buffer.concat([binary, extra, Buffer.alloc((4 - (extra.length % 4)) % 4)]);
    doc.buffers[0].byteLength = binary.length;
  }
  const body = Buffer.from(JSON.stringify(doc));
  const json = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4, 32)]);
  const uint = (v) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v);
    return b;
  };
  const bytes = Buffer.concat([
    Buffer.from('glTF'),
    uint(2),
    uint(28 + json.length + binary.length),
    uint(json.length),
    Buffer.from('JSON'),
    json,
    uint(binary.length),
    Buffer.from('BIN\0'),
    binary,
  ]);
  return new File([bytes], 'demo.glb');
}

test('nested nodes keep their names, independent materials and reversible bounded motion', async () => {
  const model = await loadLocalModel(glb());
  assert.equal(model.canExplode, true);
  assert.equal(model.partCount, 2);
  assert.deepEqual(
    model.parts.map((p) => p.name),
    ['上层', '下层'],
  );
  const [top, bottom] = model.parts;
  const bounds = () => new Box3().setFromObject(model.group, true);
  const radius = () => bounds().getSize(new Vector3()).length() / 2;
  assert.ok(bounds().getCenter(new Vector3()).length() < 1e-6);
  assert.ok(Math.abs(radius() - 2) < 1e-6);
  const original = top.matrixWorld.clone();
  const previous = top.material.emissive.clone();
  model.select(top);
  assert.ok(!top.material.emissive.equals(previous));
  assert.ok(bottom.material.emissive.equals(previous));
  model.wireframe(true);
  model.select(null);
  assert.ok(top.material.emissive.equals(previous));
  assert.equal(top.material.wireframe, true);
  assert.match(model.description(top), /1 个三角面/);
  model.explode(2);
  assert.ok(radius() > 2.1 && radius() <= 3.5);
  model.explode(0);
  assert.deepEqual(top.matrixWorld.elements, original.elements);
  let disposed = 0;
  top.geometry.addEventListener('dispose', () => ++disposed);
  model.dispose();
  model.dispose();
  assert.equal(disposed, 1);
  assert.equal(model.parts.length, 0);
});

test('multiple material primitives within one unnamed rigid node act as a single part', async () => {
  const model = await loadLocalModel(
    glb((doc) => {
      doc.nodes = [{ mesh: 0 }];
      doc.meshes[0].primitives.push({ attributes: { POSITION: 0 }, material: 0 });
    }),
  );
  assert.equal(model.partCount, 1);
  assert.equal(model.parts.length, 2);
  assert.equal(model.canExplode, false);
  assert.equal(model.parts[0].name, '三角形');
  model.select(model.parts[0]);
  for (const p of model.parts) assert.equal(p.material.emissive.getHex(), 0xff730e);
  model.dispose();
});

test('external buffers, remote images, relative paths and untrusted blob references never reach fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected request');
  });
  for (const uri of [
    'https://example.org/texture.png',
    '../file.bin',
    'blob:other',
    '//example.org/img',
  ]) {
    await assert.rejects(
      loadLocalModel(
        glb((doc) => {
          doc.images = [{ uri }];
        }),
      ),
      /自包含/,
    );
    await assert.rejects(
      loadLocalModel(
        glb((doc) => {
          doc.buffers[0].uri = uri;
        }),
      ),
      /自包含/,
    );
  }
  assert.equal(fetch.mock.calls.length, 0);
});

test('corrupt files, oversized meshes, bad indices, cyclic nodes and compressed extensions fail early', async () => {
  await assert.rejects(loadLocalModel(new File(['bad'], 'test.glb')), /有效/);
  await assert.rejects(loadLocalModel({ name: 'huge.glb', size: 65 * 1024 * 1024 }), /64 MiB/);
  await assert.rejects(
    loadLocalModel(
      glb((doc) => {
        doc.accessors[0].count = 1e9;
      }),
    ),
    /精简/,
  );
  await assert.rejects(
    loadLocalModel(
      glb((doc) => {
        doc.nodes[1].children = [0];
      }),
    ),
    /异常/,
  );
  await assert.rejects(
    loadLocalModel(
      glb((doc) => {
        doc.meshes[0].primitives[0].indices = 99;
      }),
    ),
    /异常/,
  );
  await assert.rejects(loadLocalModel(glb((_, bytes) => bytes.writeFloatLE(NaN, 0))), /异常/);
  await assert.rejects(
    loadLocalModel(
      glb((doc) => {
        doc.extensionsUsed = ['KHR_draco_mesh_compression'];
      }),
    ),
    /Draco/,
  );
  await assert.rejects(
    loadLocalModel(
      glb((doc) => {
        doc.extensionsUsed = ['KHR_texture_basisu'];
      }),
    ),
    /KTX2/,
  );
});

test('skinned meshes retain a static bind pose and cannot be displaced independently', async () => {
  const file = glb((doc) => {
    doc.nodes = [
      { name: '骨骼', children: [1, 2] },
      { mesh: 0, skin: 0 },
      { mesh: 0, skin: 0 },
    ];
    doc.skins = [{ joints: [0] }];
    doc.accessors.push(
      { bufferView: 1, componentType: 5121, count: 3, type: 'VEC4' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC4' },
    );
    Object.assign(doc.meshes[0].primitives[0].attributes, { JOINTS_0: 1, WEIGHTS_0: 2 });
    doc.bufferViews.push(
      { buffer: 0, byteOffset: 36, byteLength: 12 },
      { buffer: 0, byteOffset: 48, byteLength: 48 },
    );
    return Buffer.concat([
      Buffer.alloc(12),
      Buffer.from(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]).buffer),
    ]);
  });
  const model = await loadLocalModel(file);
  assert.equal(model.partCount, 2);
  assert.equal(model.canExplode, false);
  const box = () => new Box3().setFromObject(model.group, true);
  const before = box();
  assert.ok(Math.abs(before.getSize(new Vector3()).length() - 4) < 1e-6);
  model.explode(1);
  assert.ok(before.equals(box()));
  model.dispose();
});

test('local texture buffer reaches the decoder and the shared bitmap closes once', async (t) => {
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  );
  let closed = 0;
  const self = globalThis.self,
    decoder = globalThis.createImageBitmap;
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async (blob) => {
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()), image);
    return { width: 1, height: 1, close: () => ++closed };
  };
  t.after(() => {
    if (self === undefined) delete globalThis.self;
    else globalThis.self = self;
    if (decoder === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = decoder;
  });
  const file = glb((doc) => {
    doc.images = [{ mimeType: 'image/png', bufferView: 1 }];
    doc.bufferViews.push({ buffer: 0, byteOffset: 36, byteLength: image.length });
    doc.textures = [{ source: 0 }];
    doc.materials[0].pbrMetallicRoughness = { baseColorTexture: { index: 0 } };
    return image;
  });
  const model = await loadLocalModel(file);
  assert.ok(model.parts[0].material.map);
  model.dispose();
  assert.equal(closed, 1);
});
