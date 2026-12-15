'use client';

import { useState } from 'react';
import { CircleAlert, Plus } from 'lucide-react';
import type { Akun } from '@/lib/akuntansi/akun';
import { minta } from './KeuanganPanel';

/* Satu pilihan "jenis akun" menentukan kelompok, arus kas, dan tanda kas sekaligus, supaya kombinasinya tidak bisa salah. */
const JENIS: [string, Pick<Akun, 'kelompok' | 'arusKas' | 'kasBank'>][] = [
  ['Beban', { kelompok: 'Beban', arusKas: 'Operasi', kasBank: false }],
  ['Pendapatan', { kelompok: 'Pendapatan', arusKas: 'Operasi', kasBank: false }],
  ['Kas atau bank', { kelompok: 'Aset', arusKas: 'Operasi', kasBank: true }],
  ['Aset lancar lain', { kelompok: 'Aset', arusKas: 'Operasi', kasBank: false }],
  ['Aset tetap', { kelompok: 'Aset', arusKas: 'Investasi', kasBank: false }],
  ['Utang jangka pendek', { kelompok: 'Liabilitas', arusKas: 'Operasi', kasBank: false }],
  ['Utang jangka panjang', { kelompok: 'Liabilitas', arusKas: 'Pendanaan', kasBank: false }],
  ['Modal', { kelompok: 'Ekuitas', arusKas: 'Pendanaan', kasBank: false }]
];

export default function AkunPanel({ akun, onBerubah }: { akun: Akun[]; onBerubah: () => unknown }) {
  const [nama, setNama] = useState('');
  const [jenis, setJenis] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');

  async function kirim(method: 'POST' | 'PUT' | 'DELETE', data: object) {
    setSibuk(true); setGalat('');
    try {
      await minta('/api/ops/keuangan/akun', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      await onBerubah();
      return true;
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal menyimpan.');
      return false;
    } finally {
      setSibuk(false);
    }
  }

  async function tambah() {
    const p = JENIS.find(([label]) => label === jenis)?.[1];
    if (p && (await kirim('POST', { nama, ...p }))) { setNama(''); setJenis(''); }
  }

  function gantiNama(a: Akun) {
    const baru = window.prompt('Nama akun', a.nama)?.trim();
    if (baru && baru !== a.nama) void kirim('PUT', { kode: a.kode, nama: baru });
  }

  return (
    <div className="form-col" style={{ gap: 20 }}>
      {galat && <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div>}

      <form className="card form-col" onSubmit={(e) => { e.preventDefault(); void tambah(); }}>
        <div className="field">
          <label htmlFor="akun-nama">Nama akun</label>
          <input id="akun-nama" value={nama} maxLength={100} onChange={(e) => setNama(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="akun-jenis">Jenis akun</label>
          <select id="akun-jenis" value={jenis} onChange={(e) => setJenis(e.target.value)}>
            <option value="">Pilih…</option>
            {JENIS.map(([label]) => <option key={label}>{label}</option>)}
          </select>
        </div>
        <button type="submit" className="btn" disabled={!nama.trim() || !jenis || sibuk} style={{ alignSelf: 'flex-start' }}>
          <Plus size={16} /> Tambah akun
        </button>
      </form>

      <section className="card">
        <div className="table-scroll" role="region" aria-label="Daftar akun" tabIndex={0}>
          <table className="data-table">
            <thead><tr><th>Kode</th><th>Nama</th><th>Kelompok</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {akun.map((a) => (
                <tr key={a.kode}>
                  <td>{a.kode}</td>
                  <td>{a.nama}</td>
                  <td>{a.kelompok}</td>
                  <td>{a.aktif ? (a.sistem ? 'Dipakai sistem' : 'Aktif') : 'Nonaktif'}</td>
                  <td>
                    <div className="btn-row">
                      <button type="button" className="btn tabel secondary" disabled={sibuk} onClick={() => gantiNama(a)}>Ubah nama</button>
                      {!a.sistem && <button type="button" className="btn tabel secondary" disabled={sibuk} onClick={() => void kirim('PUT', { kode: a.kode, aktif: !a.aktif })}>{a.aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>}
                      {!a.sistem && !a.terpakai && <button type="button" className="btn tabel secondary" disabled={sibuk} onClick={() => window.confirm(`Hapus akun "${a.nama}"?`) && void kirim('DELETE', { kode: a.kode })}>Hapus</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
