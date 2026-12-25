'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  CircleAlert,
  House,
  LoaderCircle,
  ReceiptText,
  TriangleAlert,
  WandSparkles
} from 'lucide-react';
import FileUploadCard from '@/components/ui/FileUploadCard';
import FotoKegiatanField from '@/components/FotoKegiatanField';
import FlowButton from '@/components/ui/FlowButton';
import OriginSelect from '@/components/ui/OriginSelect';
import { GlassDateField } from '@/components/ui/GlassCalendar';
import type { FieldDef, FieldOption, PreviewResult } from '@/lib/modules/types';
import { resetTersembunyi, terlihat as isVisible } from '@/lib/modules/show-if';

interface Props {
  moduleId: string;
  fields: FieldDef[];
  hasPreview?: boolean;
  autoFillTrigger?: string[];
  /** Mode edit (fitur Edit Data): form terisi nilai entri lama, submit menimpa entri via /api/edit. */
  editRef?: string;
  initialValues?: Record<string, string>;
  onEditDone?: () => void;
}

type ChangeEl = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

const EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

export default function DynamicForm({ moduleId, fields, hasPreview, autoFillTrigger, editRef, initialValues, onEditDone }: Props) {
  const isEdit = !!editRef;
  const [values, setValues] = useState<Record<string, string>>({});
  const [options, setOptions] = useState<Record<string, FieldOption[]>>({});
  const [masterRaw, setMasterRaw] = useState<Record<string, Record<string, unknown>[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [warning, setWarning] = useState('');
  const [previewData, setPreviewData] = useState<PreviewResult | null>(null);
  const [autoFillNote, setAutoFillNote] = useState('');
  const draftKey = `draft:${moduleId}`;

  function visibleValuesNow(): Record<string, string> {
    const visibleFields = fields.filter((f) => isVisible(f, values));
    const out: Record<string, string> = {};
    // Passthrough: key prefill URL yang bukan field form (mis. woId dari link joblist Admin)
    // tetap ikut terkirim supaya handler bisa memakainya.
    for (const k of Object.keys(initialValues ?? {})) {
      if (!fields.some((f) => f.name === k) && values[k]) out[k] = values[k];
    }
    for (const f of visibleFields) out[f.name] = values[f.name] ?? '';
    return out;
  }

  // Muat draft tersimpan (koneksi lapangan buruk → data tidak hilang, PRD §10) + default tanggal hari ini.
  // Mode edit: nilai awal dari entri yang dipilih — TANPA draft localStorage (jangan menimpa draft form input).
  useEffect(() => {
    if (isEdit) {
      setValues({ ...(initialValues ?? {}) });
      return;
    }
    const draft = localStorage.getItem(draftKey);
    const initial: Record<string, string> = draft ? JSON.parse(draft) : {};
    // Prefill dari URL (mis. link "Catat Pengeluaran" joblist Admin) menimpa draft.
    Object.assign(initial, initialValues ?? {});
    for (const f of fields) {
      if (f.type === 'date' && f.defaultToday && !initial[f.name]) {
        initial[f.name] = new Date().toISOString().slice(0, 10);
      }
      if (f.type === 'month' && f.defaultToday && !initial[f.name]) {
        initial[f.name] = new Date().toISOString().slice(0, 7);
      }
      if (f.type === 'datetime' && f.defaultNow && !initial[f.name]) {
        const n = new Date();
        initial[f.name] = new Date(n.getTime() - n.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      }
    }
    setValues(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleId, editRef]);

  // Ambil opsi dropdown dari master data untuk field select-async.
  useEffect(() => {
    fields
      .filter((f): f is FieldDef & { master: string } => f.type === 'select-async' && !!f.master)
      .forEach((f) => {
        fetch(`/api/ops/master/${encodeURIComponent(f.master)}`)
          .then((r) => r.json())
          .then((res) => {
            if (!res.ok) return;
            const raw = res.data as Record<string, unknown>[];
            setMasterRaw((prev) => ({ ...prev, [f.master]: raw }));
            if (!f.dependsOn) {
              const vKey = f.masterValue || 'id';
              const lKey = f.masterLabel || vKey;
              const opts: FieldOption[] = raw.map((item) => ({ value: String(item[vKey]), label: String(item[lKey]) }));
              setOptions((prev) => ({ ...prev, [f.name]: opts }));
            }
          })
          .catch(() => {});
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleId]);

  // Auto-fill: kalau modul ini punya autoFillTrigger dan semua field pemicu sudah terisi, hitung
  // field lain otomatis (mis. Tgl Masuk/Tunggakan di Checkout begitu Penghuni & Tanggal dipilih).
  const autoFillKey = (autoFillTrigger || []).map((name) => values[name] ?? '').join('');
  useEffect(() => {
    if (!autoFillTrigger || autoFillTrigger.length === 0) return;
    if (autoFillTrigger.some((name) => !String(values[name] ?? '').trim())) {
      setAutoFillNote('');
      return;
    }
    let cancelled = false;
    fetch(`/api/ops/autofill/${moduleId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: visibleValuesNow() })
    })
      .then((r) => r.json())
      .then((res) => {
        if (cancelled || !res.ok) return;
        setValues((prev) => {
          const next = { ...prev, ...res.fields };
          if (!isEdit) localStorage.setItem(draftKey, JSON.stringify(next));
          return next;
        });
        setAutoFillNote(res.note || '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFillKey]);

  function update(name: string, val: string) {
    let next = { ...values, [name]: val };
    // Reset field yang bergantung ke field ini, biar tidak menyisakan pilihan yg jadi tidak valid.
    for (const f of fields) {
      if (f.dependsOn === name) next[f.name] = '';
    }
    // Reset field yang showIf-nya bergantung ke field ini dan jadi tidak terlihat lagi, biar tidak
    // menyisakan nilai lama dari field yang sudah disembunyikan (mis. ganti Jenis Pembayaran Sewa→DP).
    next = resetTersembunyi(fields, next, name);
    setValues(next);
    if (!isEdit) localStorage.setItem(draftKey, JSON.stringify(next));
  }

  // Hitung opsi field select-async yang bergantung pada field lain (mis. Nama Akun bergantung Tipe Akun).
  function optionsFor(f: FieldDef): FieldOption[] | undefined {
    if (f.type !== 'select-async') return undefined;
    if (!f.dependsOn) return options[f.name];
    const depVal = values[f.dependsOn];
    if (!depVal || !f.master) return [];
    const raw = masterRaw[f.master] || [];
    const filtered = f.filterBy ? raw.filter((item) => String(item[f.filterBy!]) === depVal) : raw;
    const vKey = f.masterValue || 'id';
    const lKey = f.masterLabel || vKey;
    return filtered.map((item) => ({ value: String(item[vKey]), label: String(item[lKey]) }));
  }

  async function doSubmit() {
    const requestId =
      typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    // Mode edit: timpa entri lama via /api/edit (bukan tambah baris baru via /api/submit).
    const url = isEdit ? `/api/ops/edit/${moduleId}` : `/api/ops/submit/${moduleId}`;
    const body = isEdit
      ? { requestId, ref: editRef, values: visibleValuesNow() }
      : { requestId, values: visibleValuesNow() };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Gagal menyimpan data.');
    if (!isEdit) {
      localStorage.removeItem(draftKey);
      setValues({});
    }
    setPreviewData(null);
    setWarning(json.warning || '');
    setSuccess(true);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const visibleFields = fields.filter((f) => isVisible(f, values));
    for (const f of visibleFields) {
      // Edit Data: berkas lama tidak dimuat ulang ke form, jadi tidak dipaksa unggah lagi.
      if (f.required && !(isEdit && f.type === 'file') && !String(values[f.name] ?? '').trim()) {
        setError(`${f.label} wajib diisi.`);
        return;
      }
    }
    setLoading(true);
    try {
      if (hasPreview) {
        // Modul ini minta konfirmasi dulu — hitung preview (tanpa efek samping), submit sungguhan
        // baru terjadi setelah user klik "Konfirmasi & Kirim" di layar preview.
        const res = await fetch(`/api/ops/preview/${moduleId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ values: visibleValuesNow() })
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal menghitung preview.');
        setPreviewData({ fields: json.fields, raw: json.raw });
      } else {
        await doSubmit();
      }
    } catch (err: any) {
      setError(err.message || 'Gagal memproses.');
    } finally {
      setLoading(false);
    }
  }

  async function onConfirmSend() {
    setError('');
    setLoading(true);
    try {
      await doSubmit();
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan data.');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <motion.div
        className="card success-card"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, ease: EASE }}
      >
        <SuccessCheck />
        <h2>{isEdit ? 'Perubahan tersimpan' : 'Data berhasil disimpan'}</h2>
        {warning ? (
          <div className="banner warn">
            <TriangleAlert size={16} />
            <span>{warning}</span>
          </div>
        ) : (
          <p className="muted">{isEdit ? 'Entri lama sudah ditimpa dengan nilai baru.' : 'Sudah masuk ke spreadsheet — silakan lanjut input berikutnya.'}</p>
        )}
        {isEdit ? (
          <button type="button" className="btn" onClick={() => onEditDone?.()}>
            Selesai
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={() => setSuccess(false)}>
              Input Lagi
            </button>
            <Link className="btn-plain" href="/ops">
              <House size={16} />
              Kembali ke Beranda
            </Link>
          </>
        )}
      </motion.div>
    );
  }

  if (previewData) {
    return (
      <motion.div
        className="card"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE }}
      >
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ReceiptText size={18} />
          Preview Invoice
        </h2>
        <p className="muted" style={{ marginTop: 4 }}>
          Cek dulu — data dikirim setelah kamu konfirmasi.
        </p>
        <dl className="receipt">
          {previewData.fields.map((f) => (
            <div className="receipt-row" key={f.label}>
              <dt className="receipt-label">{f.label}</dt>
              <dd className="receipt-value">{f.value}</dd>
            </div>
          ))}
        </dl>
        {error && (
          <div className="banner error" role="alert">
            <CircleAlert size={16} />
            <span>{error}</span>
          </div>
        )}
        <div className="btn-row">
          <button type="button" className="btn secondary" onClick={() => setPreviewData(null)} disabled={loading}>
            <ChevronLeft size={18} />
            Kembali
          </button>
          <button type="button" className="btn" onClick={onConfirmSend} disabled={loading}>
            {loading && <LoaderCircle size={18} className="spin" />}
            {loading ? 'Mengirim...' : 'Konfirmasi & Kirim'}
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <form className="card" onSubmit={onSubmit} noValidate>
      {fields.map((f) => {
        const visible = isVisible(f, values);
        const body = (
          <>
            <label htmlFor={f.name}>
              {f.label}
              {f.required && (
                <span className="req" aria-hidden>
                  {' '}
                  *
                </span>
              )}
            </label>
            {renderField(f, values[f.name] ?? '', (v) => update(f.name, v), optionsFor(f), f.uploadKindFrom ? String(values[f.uploadKindFrom] ?? '') : undefined)}
            {f.helpText && <p className="help">{f.helpText}</p>}
          </>
        );

        // Field kondisional (showIf) masuk/keluar dengan animasi tinggi + fade.
        if (f.showIf) {
          return (
            <AnimatePresence key={f.name} initial={false}>
              {visible && (
                <motion.div
                  className="field"
                  style={{ overflow: 'hidden' }}
                  initial={{ height: 0, opacity: 0, marginBottom: 0 }}
                  animate={{ height: 'auto', opacity: 1, marginBottom: 16 }}
                  exit={{ height: 0, opacity: 0, marginBottom: 0 }}
                  transition={{ duration: 0.22, ease: EASE }}
                >
                  {body}
                </motion.div>
              )}
            </AnimatePresence>
          );
        }

        return visible ? (
          <div className="field" key={f.name}>
            {body}
          </div>
        ) : null;
      })}

      {autoFillNote && (
        <div className="banner info">
          <WandSparkles size={16} />
          <span>{autoFillNote}</span>
        </div>
      )}
      {error && (
        <div className="banner error" role="alert">
          <CircleAlert size={16} />
          <span>{error}</span>
        </div>
      )}

      <FlowButton type="submit" className="btn" disabled={loading} style={{ marginTop: 20 }}>
        {loading && <LoaderCircle size={18} className="spin" />}
        {loading ? (hasPreview ? 'Menghitung...' : 'Menyimpan...') : hasPreview ? 'Lihat Preview' : isEdit ? 'Simpan Perubahan' : 'Simpan'}
      </FlowButton>
    </form>
  );
}

/** Lingkaran + centang yang digambar (stroke draw) saat data tersimpan. */
function SuccessCheck() {
  return (
    <svg width="76" height="76" viewBox="0 0 76 76" fill="none" aria-hidden>
      <circle cx="38" cy="38" r="34" fill="var(--brand-tint)" />
      <motion.circle
        cx="38"
        cy="38"
        r="34"
        stroke="var(--brand)"
        strokeWidth="3"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.45, ease: EASE }}
      />
      <motion.path
        d="M24 39.5 L34 49 L52 28"
        stroke="var(--brand)"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.35, delay: 0.2, ease: EASE }}
      />
    </svg>
  );
}

/**
 * Field upload: file dipilih → langsung diunggah ke /api/upload (Drive via
 * service account) → value field = URL Drive (disimpan ke database saat submit).
 */
function FileField({
  f,
  value,
  onChange,
  kindExtra
}: {
  f: FieldDef;
  value: string;
  onChange: (v: string) => void;
  kindExtra?: string;
}) {
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState<number | undefined>(undefined);
  const [uploadError, setUploadError] = useState('');
  const maxMb = f.maxSizeMb ?? 2;

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setUploadError('');
    setFileName(file.name);
    setFileSize(file.size);
    if (file.size > maxMb * 1024 * 1024) {
      setUploadError(`Ukuran file melebihi ${maxMb} MB.`);
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      // uploadKindFrom: folder tujuan mengikuti nilai field lain (mis. DP vs Sewa).
      const kind = kindExtra ? `${f.uploadKind || ''}-${kindExtra.toLowerCase()}` : f.uploadKind || '';
      fd.append('kind', kind);
      const res = await fetch('/api/ops/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload gagal.');
      onChange(json.url || '');
    } catch (e: any) {
      setUploadError(e.message || 'Upload gagal.');
      onChange('');
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <FileUploadCard
        id={f.name}
        accept={f.accept}
        disabled={uploading}
        judul={f.label || 'Unggah berkas'}
        deskripsi={f.placeholder || 'Pilih dan unggah berkas yang diminta'}
        petunjuk={f.kamera ? 'Hanya dari kamera langsung. Foto diberi stempel tanggal, jam WIB, dan nama kamu.' : `Maksimal ${maxMb} MB.`}
        kamera={f.kamera}
        berkas={fileName ? { nama: fileName, ukuran: fileSize } : null}
        uploading={uploading}
        done={!!value}
        onPick={(file) => handleFile(file)}
        onRemove={() => {
          setFileName('');
          setFileSize(undefined);
          setUploadError('');
          onChange('');
        }}
      />
      {uploadError && <p className="error" style={{ marginTop: 6 }}>{uploadError}</p>}
    </>
  );
}

function renderField(f: FieldDef, value: string, onChange: (v: string) => void, asyncOptions?: FieldOption[], kindExtra?: string) {
  const onInputChange = (e: ChangeEl) => onChange(e.target.value);

  switch (f.type) {
    case 'textarea':
      return <textarea id={f.name} name={f.name} value={value} onChange={onInputChange} placeholder={f.placeholder} />;
    case 'number':
      return (
        <input
          id={f.name}
          name={f.name}
          type="number"
          inputMode="decimal"
          value={value}
          onChange={onInputChange}
          placeholder={f.placeholder}
        />
      );
    case 'date':
      // Kalender kustom hanya bisa digeser per bulan.
      if (f.native) {
        return <input type="date" id={f.name} name={f.name} className="ou-datefield" min="1900-01-01" value={value} onChange={(e) => onChange(e.target.value)} />;
      }
      return (
        <GlassDateField
          id={f.name}
          name={f.name}
          value={value}
          onChange={onChange}
          buttonClassName="ou-datefield"
        />
      );
    case 'checkbox':
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            id={f.name}
            name={f.name}
            type="checkbox"
            checked={value === 'ya'}
            onChange={(e) => onChange(e.target.checked ? 'ya' : '')}
            style={{ width: 18, height: 18 }}
          />
          <span>{f.placeholder ?? 'Ya'}</span>
        </div>
      );
    case 'time':
      return <input id={f.name} name={f.name} type="time" value={value} onChange={onInputChange} />;
    case 'datetime':
      return <input id={f.name} name={f.name} type="datetime-local" value={value.replace(' ', 'T')} onChange={onInputChange} />;
    case 'month':
      return <input id={f.name} name={f.name} type="month" value={value} onChange={onInputChange} />;
    case 'file':
      return <FileField f={f} value={value} onChange={onChange} kindExtra={kindExtra} />;
    case 'foto-kegiatan':
      return <FotoKegiatanField f={f} value={value} onChange={onChange} />;
    case 'select':
    case 'select-async': {
      const isAsync = f.type === 'select-async';
      const opts = isAsync ? asyncOptions || [] : f.options || [];
      const waitingOnDependency = isAsync && !!f.dependsOn && (asyncOptions || []).length === 0;
      const stillLoading = isAsync && !f.dependsOn && asyncOptions === undefined;
      const noDataAvailable = isAsync && !f.dependsOn && Array.isArray(asyncOptions) && asyncOptions.length === 0;
      const placeholder = stillLoading
        ? 'Memuat...'
        : waitingOnDependency
          ? 'Pilih di atas dulu...'
          : noDataAvailable
            ? 'Tidak ada pilihan tersedia'
            : 'Pilih...';
      return (
        <OriginSelect
          id={f.name}
          name={f.name}
          ariaLabel={f.label}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={waitingOnDependency || stillLoading || noDataAvailable}
          options={opts.map((o) => ({ value: String(o.value), label: o.label }))}
        />
      );
    }
    default:
      return (
        <input id={f.name} name={f.name} type="text" value={value} onChange={onInputChange} placeholder={f.placeholder} />
      );
  }
}
