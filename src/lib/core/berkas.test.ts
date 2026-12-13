import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ambilBerkas, berkasAktif, simpanBerkas } from './berkas';
import { jenisDariId, tautanR2, urlBuka } from '../url-berkas';
import { bolehBukaJenis, bolehUpload } from './akses-berkas';

test('simpan dan ambil lewat S3 API: kunci <jenis>/<ID>, tipe berkas ikut', async () => {
  const gudang = new Map<string, { isi: Buffer; mime: string }>();
  const server = http.createServer((req, res) => {
    const kunci = req.url!.split('?')[0];
    const bagian: Buffer[] = [];
    req.on('data', (c) => bagian.push(c));
    req.on('end', () => {
      if (req.method === 'PUT') {
        gudang.set(kunci, { isi: Buffer.concat(bagian), mime: String(req.headers['content-type']) });
        return void res.end();
      }
      const obj = gudang.get(kunci);
      if (!obj) return void res.writeHead(404, { 'content-type': 'application/xml' }).end('<Error><Code>NoSuchKey</Code></Error>');
      res.writeHead(200, { 'content-type': obj.mime }).end(obj.isi);
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  Object.assign(process.env, {
    BERKAS_DIR: '', R2_ACCOUNT_ID: 'akun', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET: 'bkt',
    R2_ENDPOINT: `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  });
  try {
    assert.equal(berkasAktif(), true);
    const id = await simpanBerkas('kondisi-kamar', Buffer.from('foto'), 'image/jpeg');
    assert.equal(jenisDariId(id), 'kondisi-kamar');
    assert.ok([...gudang.keys()].includes(`/bkt/kondisi-kamar/${id}`));
    assert.deepEqual(await ambilBerkas(id), { isi: Buffer.from('foto'), mime: 'image/jpeg' });
    assert.equal(await ambilBerkas(`r2_nota_${'0'.repeat(32)}`), null);
  } finally {
    server.close();
    for (const k of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_ENDPOINT']) delete process.env[k];
  }
  assert.equal(berkasAktif(), false);
});

test('bentuk tautan: R2 dipakai apa adanya, Drive dialihkan, selain itu ditolak', () => {
  const r2 = `/api/ops/berkas/r2_nota_${'a'.repeat(32)}`;
  assert.equal(tautanR2(r2), true);
  assert.equal(urlBuka(r2), r2);
  assert.equal(urlBuka('https://drive.google.com/file/d/abcdefghij123/view'), '/api/ops/berkas/abcdefghij123');
  assert.equal(tautanR2('/api/ops/berkas/../../x'), false);
  assert.equal(urlBuka('javascript:alert(1)'), null);
});

test('hak buka per jenis: identitas tertutup untuk Operasional, jenis tak dikenal hanya Owner', () => {
  assert.equal(bolehBukaJenis('operasional', 'penghuni'), false);
  // Form Checkout (admin & finance) mengunggah foto kamar, terpisah dari dokumen penghuni.
  assert.equal(bolehUpload('finance', 'kondisi-kamar'), true);
  assert.equal(bolehBukaJenis('finance', 'kondisi-kamar'), true);
  assert.equal(bolehBukaJenis('operasional', 'pengaduan'), true);
  assert.equal(bolehBukaJenis('operasional', 'kondisi-kamar'), true);
  assert.equal(bolehBukaJenis('finance', 'kontrak'), true);
  assert.equal(bolehBukaJenis('sales', 'work-order'), false);
  assert.equal(bolehBukaJenis('admin', 'dokumen-internal'), false);
  assert.equal(bolehBukaJenis('owner', 'dokumen-internal'), true);
});
