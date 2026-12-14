// Makes the 3D models smaller WITHOUT changing a single pixel or vertex.
//   models-src/*.glb  (the originals from Sketchfab)  →  src/assets/models/*.glb  (what the site loads)
//
//   1. Removes the two screen images the site never shows (we draw our own MacBook/iPhone screens).
//   2. Re-encodes every PNG texture as lossless WebP. Each one is decoded again and compared
//      pixel-for-pixel with the original; any that differ stay PNG.
//   3. Compresses geometry with meshopt's lossless codec (no quantization). Every triangle of every
//      mesh is compared with the original afterwards.
// If any check fails, nothing is written.
//
// Run with: npm run models
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const MODELS = [
  // [source, output, materials whose screen image we replace at runtime]
  ['models-src/macbook.glb', 'src/assets/models/macbook.glb', ['OLED']],
  ['models-src/iphone.glb', 'src/assets/models/iphone.glb', ['COLOUR_Blue_Screen']],
];

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;

/** Every primitive's triangles as sorted full-vertex records (order-independent, winding kept). */
function triangles(doc) {
  const out = new Map();
  for (const mesh of doc.getRoot().listMeshes()) {
    mesh.listPrimitives().forEach((prim, pi) => {
      const sems = prim.listSemantics().sort();
      const attrs = sems.map((s) => prim.getAttribute(s));
      const idx = prim.getIndices();
      const n = idx ? idx.getCount() : attrs[0].getCount();
      const vert = (i) => attrs.map((a) => Array.from(a.getElement(i, [])).join(',')).join('|');
      const tris = [];
      for (let t = 0; t < n; t += 3) {
        const vs = [0, 1, 2].map((k) => vert(idx ? idx.getScalar(t + k) : t + k));
        let m = 0;
        for (let k = 1; k < 3; k++) if (vs[k] < vs[m]) m = k;
        tris.push(`${vs[m]}#${vs[(m + 1) % 3]}#${vs[(m + 2) % 3]}`);
      }
      out.set(`${mesh.getName()}/${pi}`, tris.sort().join('\n'));
    });
  }
  return out;
}

/** Node names + transforms (the lid's hinge pivot must not move). */
const nodes = (doc) =>
  doc
    .getRoot()
    .listNodes()
    .map((n) => `${n.getName()}:${n.getTranslation()}:${n.getRotation()}:${n.getScale()}`)
    .join('\n');

for (const [src, dst, screenMaterials] of MODELS) {
  const before = fs.statSync(src).size;
  const original = await io.read(src);
  const doc = await io.read(src);

  // 1 ── unused screen images
  // (done by hand: @gltf-transform/functions loads a second copy of the image library, which breaks sharp)
  for (const mat of doc.getRoot().listMaterials()) {
    if (!screenMaterials.includes(mat.getName())) continue;
    const tex = mat.getEmissiveTexture();
    mat.setEmissiveTexture(null);
    // drop the image if nothing else uses it (its only remaining parent is the document root)
    if (tex && tex.listParents().every((p) => p.propertyType === 'Root')) tex.dispose();
  }

  // 2 ── lossless WebP, verified pixel-for-pixel
  let webpCount = 0;
  for (const tex of doc.getRoot().listTextures()) {
    if (tex.getMimeType() !== 'image/png') continue;
    const png = tex.getImage();
    let webp, a, b;
    try {
      webp = await sharp(png).webp({ lossless: true, effort: 6 }).toBuffer();
      a = await sharp(png).ensureAlpha().raw().toBuffer();
      b = await sharp(webp).ensureAlpha().raw().toBuffer();
    } catch (err) {
      console.log(`  kept PNG: ${tex.getName()} (${err.message})`);
      continue;
    }
    if (!a.equals(b) || webp.length >= png.length) {
      console.log(`  kept PNG: ${tex.getName()} (WebP would not be identical or smaller)`);
      continue;
    }
    tex.setImage(webp).setMimeType('image/webp');
    if (tex.getURI()) tex.setURI(tex.getURI().replace(/\.png$/i, '.webp'));
    webpCount++;
  }
  if (webpCount) doc.createExtension(EXTTextureWebP).setRequired(true);

  // 3 ── lossless geometry codec
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const bytes = await io.writeBinary(doc);

  // ── verify: geometry and node transforms identical to the original
  const check = await io.readBinary(bytes);
  const A = triangles(original);
  const B = triangles(check);
  const changed = [...A.keys()].filter((k) => A.get(k) !== B.get(k));
  if (changed.length || A.size !== B.size) throw new Error(`${src}: geometry changed in ${changed.length || 'some'} parts; nothing written`);
  if (nodes(original) !== nodes(check)) throw new Error(`${src}: a node transform changed; nothing written`);

  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, bytes);
  console.log(`${src} ${mb(before)} → ${dst} ${mb(bytes.length)}  (${webpCount} textures as lossless WebP, geometry + transforms verified identical)`);
}
