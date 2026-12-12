'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useDragControls, type PanInfo } from 'framer-motion';
import { BellRing, CircleAlert, ClipboardList, Eye, GripVertical } from 'lucide-react';
import type { WorkOrderRow } from '@/lib/joblist';
import Modal from '@/components/Modal';
import OriginSelect from '@/components/ui/OriginSelect';
import { fmtTanggal } from '@/lib/format-tanggal';

const KOLOM = [
  { status: 'Pending', judul: 'Masuk' },
  { status: 'In Progress', judul: 'Dikerjakan' },
  { status: 'Complete', judul: 'Selesai' }
];
const BATAS_SELESAI = 10;
const labelStatus = (s: string) => KOLOM.find((k) => k.status === s)?.judul ?? s;

function Prioritas({ nilai }: { nilai: string }) {
  return <span className={`prio-badge ${nilai === 'Darurat' || nilai === 'Tinggi' ? 'hot' : ''}`}>{nilai}</span>;
}

/** Gambar tampil langsung lewat penyaji berkas (seperti preview bukti transfer); PDF cukup tautan. */
function Lampiran({ url, id }: { url: string; id: number }) {
  const [gagal, setGagal] = useState(false);
  const drive = url.match(/\/d\/([A-Za-z0-9_-]{10,120})/)?.[1];
  const src = drive ? `/api/ops/berkas/${drive}` : url;
  return (
    <a href={src} target="_blank" rel="noopener noreferrer" className="wo-lampiran">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!gagal ? <img src={src} alt={`Lampiran WO-${id}`} className="wo-foto" onError={() => setGagal(true)} /> : 'Buka lampiran'}
    </a>
  );
}

/** Kartu papan. Mouse bisa menarik seluruh kartu; di layar sentuh lewat pegangan agar halaman tetap bisa digulir. */
function Kartu({ r, bisaGeser, onLepas, onDetail }: {
  r: WorkOrderRow;
  bisaGeser: boolean;
  onLepas: (info: PanInfo) => void;
  onDetail: () => void;
}) {
  const kontrol = useDragControls();
  return (
    <motion.article
      layout
      layoutId={`wo-${r.id}`}
      className={`wo-kartu ${bisaGeser ? 'geser' : ''}`}
      drag={bisaGeser}
      dragControls={kontrol}
      dragListener={false}
      dragSnapToOrigin
      dragMomentum={false}
      whileHover={{ y: -2 }}
      whileDrag={{ scale: 1.04, zIndex: 50, boxShadow: '0 12px 28px rgba(0,0,0,0.18)' }}
      onPointerDown={(e) => {
        if (bisaGeser && e.pointerType === 'mouse' && !(e.target as HTMLElement).closest('button')) {
          e.preventDefault();
          kontrol.start(e);
        }
      }}
      onDragEnd={(_, info) => onLepas(info)}
    >
      <div className="wo-kartu-baris">
        <strong>{r.lokasiItem}</strong>
        <Prioritas nilai={r.prioritas} />
      </div>
      <div className="wo-kartu-baris muted">
        <span>{r.petugas} · {r.divisiAsal}</span>
        <span className="wo-kartu-aksi">
          <button type="button" onClick={onDetail} aria-label={`Detail WO-${r.id}`} title="Lihat detail">
            <Eye size={16} />
          </button>
          {bisaGeser && (
            <span className="wo-pegangan" onPointerDown={(e) => e.pointerType !== 'mouse' && kontrol.start(e)} aria-hidden>
              <GripVertical size={16} />
            </span>
          )}
        </span>
      </div>
    </motion.article>
  );
}

/**
 * Work order di beranda: logbook (kiri) dan papan kartu Masuk/Dikerjakan/Selesai (kanan).
 * Admin dan Finance hanya papan. Owner (divisi null) melihat semua divisi tanpa mengubah status.
 */
export default function Joblist({ rows, divisi, logbook, bisaCatatBiaya }: {
  rows: WorkOrderRow[];
  divisi: string[] | null;
  logbook: boolean;
  bisaCatatBiaya: boolean;
}) {
  const router = useRouter();
  const kolomRef = useRef<Record<string, HTMLDivElement | null>>({});
  const [pindah, setPindah] = useState<Record<number, string>>({});
  const [saring, setSaring] = useState('');
  const [detailId, setDetailId] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => setPindah({}), [rows]);

  const bisaUbah = !!divisi;
  const semua = rows.map((r) => (pindah[r.id] ? { ...r, status: pindah[r.id] } : r));
  const daftarDivisi = [...new Set(semua.map((r) => r.tujuanDivisi))].sort();
  const tampil = saring ? semua.filter((r) => r.tujuanDivisi === saring) : semua;
  const masuk = tampil.filter((r) => r.status === 'Pending').length;
  const detail = semua.find((r) => r.id === detailId) ?? null;

  async function ubahStatus(id: number, status: string) {
    if (semua.find((r) => r.id === id)?.status === status) return;
    if (status === 'Complete' && !window.confirm('Tandai pekerjaan ini selesai?')) return;
    setError('');
    setPindah((p) => ({ ...p, [id]: status }));
    try {
      const res = await fetch('/api/ops/joblist/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengubah status.');
      router.refresh();
    } catch (e: unknown) {
      setPindah({});
      setError(e instanceof Error ? e.message : 'Gagal mengubah status.');
    }
  }

  function lepas(id: number, { point }: PanInfo) {
    const x = point.x - window.scrollX;
    const y = point.y - window.scrollY;
    const tujuan = KOLOM.find(({ status }) => {
      const k = kolomRef.current[status]?.getBoundingClientRect();
      return k && x >= k.left && x <= k.right && y >= k.top && y <= k.bottom;
    });
    if (tujuan) ubahStatus(id, tujuan.status);
  }

  return (
    <>
      {masuk > 0 && (
        <div className="banner warn" role="status" style={{ marginBottom: 12 }}>
          <BellRing size={16} />
          <span><strong>{masuk}</strong> work order menunggu {divisi ? 'dikerjakan' : 'ditindak'}.</span>
        </div>
      )}
      {error && (
        <div className="banner error" role="alert" style={{ marginBottom: 12 }}>
          <CircleAlert size={16} />
          <span>{error}</span>
        </div>
      )}
      {logbook && daftarDivisi.length > 1 && (
        <div className="wo-saring" role="group" aria-label="Saring divisi">
          {['', ...daftarDivisi].map((d) => (
            <button key={d} type="button" className={`btn tabel ${saring === d ? '' : 'secondary'}`} aria-pressed={saring === d} onClick={() => setSaring(d)}>
              {d || 'Semua divisi'}
            </button>
          ))}
        </div>
      )}

      <div className={`wo-beranda ${logbook ? 'dua' : ''}`}>
        {logbook && (
          <section aria-label="Logbook Work Order">
            <h2 className="section-title">Logbook Work Order</h2>
            <div className="card wo-logbook">
              {tampil.length === 0 ? (
                <p className="muted wo-kosong"><ClipboardList size={16} /> Belum ada work order.</p>
              ) : (
                <table className="joblist-table">
                  <thead>
                    <tr><th>Nama Task</th><th>Asal</th><th>Prioritas</th><th>Deadline</th><th><span className="sr-only">Detail</span></th></tr>
                  </thead>
                  <tbody>
                    {tampil.map((r) => (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: 'normal', minWidth: 130 }}>
                          {r.lokasiItem}
                          <div className="muted" style={{ fontSize: '0.75rem' }}>{labelStatus(r.status)}{divisi ? '' : ` · ${r.tujuanDivisi}`}</div>
                        </td>
                        <td>{r.divisiAsal}</td>
                        <td><Prioritas nilai={r.prioritas} /></td>
                        <td>{fmtTanggal(r.targetDeadline)}</td>
                        <td>
                          <button type="button" className="btn secondary tabel" onClick={() => setDetailId(r.id)}>Detail</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        <section aria-label="Job List">
          <h2 className="section-title">Job List</h2>
          <div className="wo-papan">
            {KOLOM.map(({ status, judul }) => {
              let isi = tampil.filter((r) => r.status === status);
              const jumlah = isi.length;
              if (status === 'Complete') isi = [...isi].sort((a, b) => b.diubah.localeCompare(a.diubah)).slice(0, BATAS_SELESAI);
              return (
                <div key={status} ref={(el) => { kolomRef.current[status] = el; }} className="wo-kolom">
                  <h3>{judul} <span className="muted">{jumlah}</span></h3>
                  {isi.map((r) => (
                    <Kartu key={r.id} r={r} bisaGeser={bisaUbah} onLepas={(info) => lepas(r.id, info)} onDetail={() => setDetailId(r.id)} />
                  ))}
                  {isi.length === 0 && <p className="muted wo-kosong">Kosong</p>}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {detail && (
        <Modal open title={`WO-${detail.id} · ${detail.lokasiItem}`} onClose={() => setDetailId(null)}>
          <dl className="wo-rinci">
            {[
              ['Deskripsi', detail.deskripsi],
              ['Kategori', detail.kategori],
              ['Prioritas', detail.prioritas],
              ['Dari', `${detail.petugas} (${detail.divisiAsal})`],
              ['Untuk', detail.tujuanDivisi],
              ['Tanggal input', fmtTanggal(detail.tanggalInput)],
              ['Deadline', fmtTanggal(detail.targetDeadline)],
              ['PIC', detail.pic],
              ['Diselesaikan oleh', detail.completedBy],
              ['Biaya', detail.nominal ? `Rp${detail.nominal.toLocaleString('id-ID')}${detail.refTiket ? ` (${detail.refTiket})` : ''}` : ''],
              ['Catatan', detail.catatan]
            ].filter(([, v]) => v).map(([k, v]) => (
              <div key={k as string}>
                <dt className="muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {detail.buktiFotoUrl && <Lampiran key={detail.id} url={detail.buktiFotoUrl} id={detail.id} />}
          {bisaUbah ? (
            <div className="field">
              <span>Status</span>
              <OriginSelect
                ariaLabel={`Status WO-${detail.id}`}
                value={detail.status}
                onChange={(v) => ubahStatus(detail.id, v)}
                options={KOLOM.map((k) => ({ value: k.status, label: k.judul }))}
              />
            </div>
          ) : (
            <p><strong>Status:</strong> {labelStatus(detail.status)}</p>
          )}
          {/* Biaya maintenance: Finance mencatat pengeluarannya; WO otomatis selesai setelah form disimpan. */}
          {bisaCatatBiaya && !!detail.nominal && detail.status !== 'Complete' && (
            <a
              className="btn"
              href={`/ops/m/aktivitas-finansial?woId=${detail.id}&jenisAktivitas=Pengeluaran&tanggal=${encodeURIComponent(detail.tanggalInput)}&tipeAkun=Beban&nominal=${detail.nominal}&kategori=Operasional&divisi=Maintenance&keterangan=${encodeURIComponent(`${detail.deskripsi} — ${detail.lokasiItem}${detail.refTiket ? ` (${detail.refTiket})` : ''}`)}`}
            >
              Catat Pengeluaran
            </a>
          )}
        </Modal>
      )}
    </>
  );
}
