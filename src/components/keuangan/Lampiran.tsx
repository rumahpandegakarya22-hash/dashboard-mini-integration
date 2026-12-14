'use client';

import { useEffect, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import FileUploadCard from '@/components/ui/FileUploadCard';
import { minta } from './KeuanganPanel';

/** Unggah bukti; `value` = fileId yang tersimpan, '' = belum ada. */
export default function Lampiran({ id, value, onChange, disabled, jenis = 'nota' }: {
  id: string; value: string; onChange: (fileId: string) => void; disabled?: boolean; jenis?: string;
}) {
  const [berkas, setBerkas] = useState<{ nama: string; ukuran?: number } | null>(value ? { nama: 'Lampiran sebelumnya' } : null);
  const [pratinjau, setPratinjau] = useState('');
  const [unggah, setUnggah] = useState(false);
  const [galat, setGalat] = useState('');

  useEffect(() => () => { if (pratinjau) URL.revokeObjectURL(pratinjau); }, [pratinjau]);

  function hapus() {
    onChange(''); setBerkas(null); setPratinjau('');
  }

  async function pilih(file: File) {
    setGalat(''); hapus();
    if (file.size > 2 * 1024 * 1024) return setGalat('Ukuran file melebihi 2 MB.');
    setBerkas({ nama: file.name, ukuran: file.size });
    setUnggah(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', jenis);
      const r = await minta<{ fileId: string }>('/api/ops/upload', { method: 'POST', body: fd });
      onChange(r.fileId);
      setPratinjau(URL.createObjectURL(file));
    } catch (e) {
      setBerkas(null);
      setGalat(e instanceof Error ? e.message : 'Unggah gagal.');
    } finally {
      setUnggah(false);
    }
  }

  return (
    <>
      {galat && <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div>}
      <FileUploadCard
        id={id}
        accept="image/png,image/jpeg"
        judul="Lampiran bukti (wajib)"
        deskripsi="Foto nota, kuitansi, atau bukti transfer"
        petunjuk="JPG atau PNG, maksimal 2 MB."
        berkas={unggah || value ? berkas : null}
        uploading={unggah}
        done={!!value}
        disabled={unggah || disabled}
        onPick={(file) => void pilih(file)}
        onRemove={hapus}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {value && pratinjau && <img src={pratinjau} alt="Pratinjau lampiran" style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain', alignSelf: 'flex-start' }} />}
    </>
  );
}
