'use client';

import { useEffect, useRef, useState, type PointerEvent as PointerReact } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useDragControls, type PanInfo } from 'framer-motion';
import { BellRing, CircleAlert, ClipboardList, Eye } from 'lucide-react';
import type { WorkOrderRow } from '@/lib/joblist';
import Modal from '@/components/Modal';
import { urlBuka } from '@/lib/url-berkas';
import OriginSelect from '@/components/ui/OriginSelect';
import { fmtTanggal } from '@/lib/format-tanggal';

const KOLOM = [
  { status: 'Pending', judul: 'Masuk' },
  { status: 'In Progress', judul: 'Dikerjakan' },
  { status: 'Complete', judul: 'Selesai' }
];
const TAHAN_MS = 300;
const GESER_BATAL_PX = 8;
const labelStatus = (s: string) => KOLOM.find((k) => k.status === s)?.judul ?? s;

function Prioritas({ nilai }: { nilai: string }) {
  return <span className={`prio-badge ${nilai === 'Darurat' || nilai === 'Tinggi' ? 'hot' : ''}`}>{nilai}</span>;
}

/** Gambar tampil langsung lewat penyaji berkas (seperti preview bukti transfer); PDF cukup tautan. */
function Lampiran({ url, id }: { url: string; id: number }) {
  const [gagal, setGagal] = useState(false);
  const src = urlBuka(url) ?? url;
  return (
    <a href={src} target="_blank" rel="noopener noreferrer" className="wo-lampiran">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!gagal ? <img src={src} alt={`Lampiran WO-${id}`} className="wo-foto" onError={() => setGagal(true)} /> : 'Buka lampiran'}
    </a>
  );
}

/** Kartu papan. Mouse langsung menarik; sentuhan harus tahan sebentar dulu, supaya usapan biasa tetap menggulir. */
function Kartu({ r, bisaGeser, onLepas, onDetail }: {
  r: WorkOrderRow;
  bisaGeser: boolean;
  onLepas: (info: PanInfo) => void;
  onDetail: () => void;
}) {
  const kontrol = useDragControls();
  const ref = useRef<HTMLElement>(null);
  const tahan = useRef<{ timer: number; x: number; y: number } | null>(null);
  const terangkat = useRef(false);
  const [angkat, setAngkat] = useState(false);

  function lepasTahan() {
    if (tahan.current) window.clearTimeout(tahan.current.timer);
    tahan.current = null;
    terangkat.current = false;
    setAngkat(false);
  }

  useEffect(() => {
    // Harus listener asli non-pasif: listener React tidak bisa mencegah halaman ikut tergulir.
    const el = ref.current;
    const cegahGulir = (e: TouchEvent) => terangkat.current && e.preventDefault();
    el?.addEventListener('touchmove', cegahGulir, { passive: false });
    return () => {
      el?.removeEventListener('touchmove', cegahGulir);
      if (tahan.current) window.clearTimeout(tahan.current.timer);
    };
  }, []);

  function tekan(e: PointerReact) {
    if (!bisaGeser || (e.target as HTMLElement).closest('button')) return;
    if (e.pointerType === 'mouse') {
      e.preventDefault();
      kontrol.start(e);
      return;
    }
    const asli = e.nativeEvent;
    tahan.current = {
      x: e.clientX,
      y: e.clientY,
      timer: window.setTimeout(() => {
        terangkat.current = true;
        setAngkat(true);
        navigator.vibrate?.(20);
        kontrol.start(asli);
      }, TAHAN_MS)
    };
  }

  return (
    <motion.article
      ref={ref}
      layout
      layoutId={`wo-${r.id}`}
      className={`wo-kartu ${bisaGeser ? 'geser' : ''} ${angkat ? 'angkat' : ''}`}
      drag={bisaGeser}
      dragControls={kontrol}
      dragListener={false}
      dragSnapToOrigin
      dragMomentum={false}
      whileHover={{ y: -2 }}
      whileDrag={{ scale: 1.04, zIndex: 50, boxShadow: '0 12px 28px rgba(0,0,0,0.18)' }}
      onPointerDown={tekan}
      onPointerMove={(e) => {
        const t = tahan.current;
        if (t && !terangkat.current && Math.hypot(e.clientX - t.x, e.clientY - t.y) > GESER_BATAL_PX) lepasTahan();
      }}
      onPointerUp={lepasTahan}
      onPointerCancel={lepasTahan}
      onContextMenu={(e) => tahan.current && e.preventDefault()}
      onDragEnd={(_, info) => {
        lepasTahan();
        onLepas(info);
      }}
    >
      <div className="wo-kartu-baris">
        <strong>{r.lokasiItem}</strong>
        <Prioritas nilai={r.prioritas} />
        {r.keputusan && <span className={`prio-badge ${r.keputusan === 'Ditolak' ? 'hot' : ''}`}>{r.keputusan}</span>}
      </div>
      <div className="wo-kartu-baris muted">
        <span>{r.petugas} · {r.divisiAsal}</span>
        <span className="wo-kartu-aksi">
          <button type="button" onClick={onDetail} aria-label={`Detail WO-${r.id}`} title="Lihat detail">
            <Eye size={16} />
          </button>
        </span>
      </div>
    </motion.article>
  );
}

/**
 * Work order di beranda: logbook (kiri) dan papan kartu Masuk/Dikerjakan/Selesai (kanan).
 * Papan hanya berisi tugas divisi sendiri. Logbook untuk Operasional (divisinya) dan Owner
 * (pantau: pekerjaan divisi lain yang belum selesai dan prioritas tinggi, H-2, atau lewat deadline).
 */
export default function Joblist({ rows, divisi, pantau, logbook, bisaCatatBiaya }: {
  rows: WorkOrderRow[];
  divisi: string[];
  pantau: boolean;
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

  const semua = rows.map((r) => (pindah[r.id] ? { ...r, status: pindah[r.id] } : r));
  const milik = (r: WorkOrderRow) => divisi.includes(r.tujuanDivisi);
  const dipantau = pantau ? semua.filter((r) => !milik(r) && r.status !== 'Complete') : semua;
  const daftarDivisi = [...new Set(dipantau.map((r) => r.tujuanDivisi))].sort();
  const buku = saring ? dipantau.filter((r) => r.tujuanDivisi === saring) : dipantau;
  const papan = semua.filter((r) => milik(r) && (pantau || !saring || r.tujuanDivisi === saring));
  const masuk = papan.filter((r) => r.status === 'Pending').length;
  const detail = semua.find((r) => r.id === detailId) ?? null;
  const [alasan, setAlasan] = useState('');
  useEffect(() => setAlasan(''), [detailId]);

  async function putuskan(id: number, keputusan: 'Disetujui' | 'Ditolak') {
    if (keputusan === 'Ditolak' && !alasan.trim()) return setError('Isi alasan penolakan.');
    if (!window.confirm(keputusan === 'Ditolak' ? 'Tolak pengajuan ini?' : 'Setujui pengajuan ini?')) return;
    setError('');
    try {
      const res = await fetch('/api/ops/joblist/keputusan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, keputusan, alasan })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan keputusan.');
      setDetailId(null);
      router.refresh();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan keputusan.');
    }
  }

  async function ubahStatus(id: number, status: string) {
    const r = semua.find((x) => x.id === id);
    if (r?.status === status) return;
    // Pengajuan ke Owner selesai lewat Setujui/Tolak, bukan digeser.
    if (status === 'Complete' && r?.tujuanDivisi === 'Owner') return setDetailId(id);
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
          <span><strong>{masuk}</strong> work order menunggu {pantau ? 'tindakan Anda' : 'dikerjakan'}.</span>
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
            <h2 className="section-title">Logbook Work Order{pantau && <span className="muted wo-catatan"> · prioritas tinggi & deadline dekat</span>}</h2>
            <div className="card wo-logbook">
              {buku.length === 0 ? (
                <p className="muted wo-kosong"><ClipboardList size={16} /> Belum ada work order.</p>
              ) : (
                <table className="joblist-table">
                  <thead>
                    <tr><th>Nama Task</th><th>Asal</th><th>Prioritas</th><th>Deadline</th><th><span className="sr-only">Detail</span></th></tr>
                  </thead>
                  <tbody>
                    {buku.map((r) => (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: 'normal', minWidth: 130 }}>
                          {r.lokasiItem}
                          <div className="muted" style={{ fontSize: '0.75rem' }}>{labelStatus(r.status)}{pantau ? ` · ${r.tujuanDivisi}` : ''}</div>
                        </td>
                        <td>{r.divisiAsal}</td>
                        <td><Prioritas nilai={r.prioritas} /></td>
                        <td>
                          {fmtTanggal(r.targetDeadline)}
                          {pantau && r.sisaHari != null && r.sisaHari <= 2 && (
                            <div><span className="prio-badge hot">{r.sisaHari < 0 ? `Lewat ${-r.sisaHari} hari` : r.sisaHari === 0 ? 'Hari ini' : `H-${r.sisaHari}`}</span></div>
                          )}
                        </td>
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
          <motion.div className="wo-papan" layoutScroll>
            {KOLOM.map(({ status, judul }) => {
              const isi = papan.filter((r) => r.status === status);
              if (status === 'Complete') isi.sort((a, b) => b.diubah.localeCompare(a.diubah));
              return (
                <div key={status} ref={(el) => { kolomRef.current[status] = el; }} className="wo-kolom">
                  <h3>{judul} <span className="muted">{isi.length}</span></h3>
                  {isi.map((r) => (
                    <Kartu key={r.id} r={r} bisaGeser={!r.keputusan} onLepas={(info) => lepas(r.id, info)} onDetail={() => setDetailId(r.id)} />
                  ))}
                  {isi.length === 0 && <p className="muted wo-kosong">Kosong</p>}
                </div>
              );
            })}
          </motion.div>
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
              ['Keputusan', detail.keputusan],
              ['Alasan', detail.alasan],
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
          {error && <div className="banner error" role="alert"><CircleAlert size={16} /><span>{error}</span></div>}
          {milik(detail) && detail.tujuanDivisi === 'Owner' ? (
            detail.status !== 'Complete' && (
              <div className="wo-keputusan">
                <label className="field">
                  <span>Alasan (wajib bila ditolak)</span>
                  <textarea value={alasan} maxLength={500} rows={3} onChange={(e) => setAlasan(e.target.value)} />
                </label>
                <div className="wo-putusan">
                  <button type="button" className="btn" onClick={() => putuskan(detail.id, 'Disetujui')}>Setujui</button>
                  <button type="button" className="btn secondary" onClick={() => putuskan(detail.id, 'Ditolak')}>Tolak</button>
                </div>
              </div>
            )
          ) : milik(detail) ? (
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
