/** Isi disalin dari dokumen perjanjian milik pemilik; ubah hanya bila perjanjiannya berubah. */
export type DataPerjanjian = {
  nomor: string;
  tanggal: string; // YYYY-MM-DD, tanggal tanda tangan
  nama: string; nik: string; tempatLahir: string; tanggalLahir: string; alamat: string; telp: string;
  pekerjaan: string; instansi: string;
  kamar: string; lantai: string; tipe: string;
  mulai: string; durasi: number; harga: number; dp: number;
  listrikDitanggung: boolean;
  nikPengelola: string;
  wali?: { nama: string; nik: string; alamat: string; telp: string };
};

export function umur(lahir: string, pada: string): number {
  const [ly, lm, ld] = lahir.split('-').map(Number);
  const [py, pm, pd] = pada.split('-').map(Number);
  return py - ly - (pm < lm || (pm === lm && pd < ld) ? 1 : 0);
}

/** Listrik termasuk sewa hanya pada tipe Eco (Non AC). */
export const listrikTermasukSewa = (tipe: string) => tipe.trim().toLowerCase() === 'eco (non ac)';

export const perluWali = (lahir: string, mulai: string) => umur(lahir, mulai) < 18;

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function bagian(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, d, bulan: BULAN[m - 1], hari: HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
}

const panjang = (iso: string) => { const t = bagian(iso); return `${t.d} ${t.bulan} ${t.y}`; };

const esc = (v: unknown) =>
  String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;
const p = (...isi: string[]) => isi.map((t) => `<p>${t}</p>`).join('');
const pasal = (no: number, judul: string, ...isi: string[]) => `<h2>PASAL ${no}<br>${judul}</h2>${p(...isi)}`;
const identitas = (baris: [string, string][]) =>
  `<table class="id">${baris.map(([k, v]) => `<tr><td>${k}</td><td>:</td><td>${v ? esc(v) : '______________________________'}</td></tr>`).join('')}</table>`;

export function htmlPerjanjian(d: DataPerjanjian, cssTambahan = ''): string {
  const w = d.wali;
  const t = bagian(d.tanggal);
  const tanggalMulai = panjang(d.mulai);
  const lahir = `${d.tempatLahir ? `${d.tempatLahir}, ` : ''}${panjang(d.tanggalLahir)}`;

  const isi = [
    `<h1>PERJANJIAN SEWA KAMAR KOST TIGA DARA</h1><p class="nomor">Nomor: ${esc(d.nomor)}</p>`,
    p(`Pada hari ini ${t.hari}, tanggal ${t.d} ${t.bulan} ${t.y}, yang bertanda tangan di bawah ini:`),
    identitas([['Nama', 'DWI ANTARI K A ROEM'], ['NIK', d.nikPengelola], ['Jabatan/kedudukan', 'Pengelola'], ['Alamat', 'Jl. Pandega Karya No. 22, Caturtunggal, Sleman']]),
    p('Selanjutnya disebut PENGELOLA/YANG MENYEWAKAN.'),
    identitas([['Nama', d.nama], ['NIK', d.nik], ['Tempat/tanggal lahir', lahir], ['Alamat sesuai KTP', d.alamat], ['No. telepon', d.telp], ['Pekerjaan', d.pekerjaan], ['Instansi/Kampus', d.instansi]]),
    p('Selanjutnya disebut PENGHUNI/PENYEWA.'),
    w
      ? identitas([['Nama', w.nama], ['NIK', w.nik], ['Hubungan dengan Penghuni', ''], ['Alamat', w.alamat], ['No. telepon', w.telp]]) +
        p('Selanjutnya disebut WALI dari penghuni/penyewa.', 'Wali bertindak untuk memberi persetujuan kepada Penghuni serta sebagai penanggung atas kewajiban Penghuni.')
      : '',
    p('Para pihak sepakat mengikatkan diri dengan ketentuan sebagai berikut:'),
    pasal(1, 'OBJEK DAN JANGKA WAKTU',
      `Pengelola menyewakan kepada Penghuni kamar nomor ${esc(d.kamar)}, lantai ${esc(d.lantai || '______')}, tipe ${esc(d.tipe || '______')}, untuk dihuni oleh Penghuni sendiri.`,
      `Masa sewa dimulai pada tanggal ${tanggalMulai}, untuk periode ${d.durasi} bulan.`,
      'Masa sewa diperpanjang otomatis apabila pembayaran periode berikutnya diterima penuh paling lambat pada akhir masa tenggang.'),
    pasal(2, 'HARGA DAN PEMBAYARAN',
      `Harga sewa sebesar ${rp(d.harga)} per bulan. Biaya listrik ${d.listrikDitanggung ? 'ditanggung Penghuni' : 'termasuk sewa'}.`,
      `Uang muka (DP) sebesar ${rp(d.dp)} diperhitungkan sebagai bagian dari uang sewa. Pelunasan dilakukan sebelum kunci diserahkan.`,
      'Tanggal jatuh tempo mengikuti tanggal mulai sewa dengan masa tenggang 3 (tiga) hari.',
      'Pembayaran hanya dilakukan melalui transfer ke rekening sebagaimana tercantum dalam Pasal 8 ayat (1) Peraturan Kost. Pengelola wajib memberikan tanda bukti penerimaan.',
      'Perubahan harga sewa diberitahukan secara tertulis paling lambat 30 (tiga puluh) hari sebelum berlaku pada periode berikutnya.'),
    pasal(3, 'PERATURAN KOST DAN SISTEM POIN',
      'Peraturan Kost Tiga Dara Nomor ADM/PRT/VI/2026/009 dan Sistem Sanksi Pelanggaran berdasarkan Poin merupakan dasar peraturan pada lingkungan kost.',
      'Penghuni menyatakan telah menerima membaca dan memahami kedua lampiran tersebut.',
      'Perubahan peraturan diberitahukan secara tertulis paling lambat 30 (tiga puluh) hari sebelum berlaku.',
      'Penghuni yang tidak menyetujui perubahan berhak mengakhiri Perjanjian sebelum perubahan berlaku, dan uang sewa yang belum dinikmati dikembalikan secara proporsional.',
      'Dalam hal terdapat pertentangan atau ketidaksesuaian ketentuan antara dokumen yang mengatur hubungan sewa-menyewa, maka urutan prioritas keberlakuannya adalah sebagai berikut:<br>a. Perjanjian Sewa-Menyewa;<br>b. Peraturan Kost; dan<br>c. Sistem Poin.',
      'Ketentuan dalam dokumen yang memiliki urutan prioritas lebih tinggi mengesampingkan ketentuan dalam dokumen yang memiliki urutan prioritas lebih rendah.'),
    pasal(4, 'HAK DAN KEWAJIBAN',
      'Penghuni berhak menghuni kamar dengan aman dan tenang, menggunakan fasilitas sesuai Peraturan, dihormati privasinya, serta mengajukan aduan dan banding.',
      'Penghuni wajib membayar sewa tepat waktu, menjaga kamar dan fasilitas, mematuhi peraturan, serta mengganti kerusakan atau kehilangan yang terjadi karena kesalahannya sesuai nilai.',
      'Penghuni dilarang menyewakan atau mengalihkan kamar kepada pihak lain.',
      'Pengelola wajib menyerahkan kamar dan fasilitas dalam keadaan layak, memperbaiki kerusakan yang bukan akibat kesalahan Penghuni dan menjaga keamanan sesuai Peraturan.',
      'Pengelola hanya berhak membuka kamar Penghuni sesuai Pasal 22 ayat (2) Peraturan Kost.',
      'Kondisi kamar dan fasilitas saat check-in dan check-out didokumentasikan bersama dalam berita acara.'),
    pasal(5, 'PENGAKHIRAN SEWA',
      'Penghuni yang akan mengakhiri sewa memberitahukan Pengelola paling lambat 14 (empat belas) hari sebelum tanggal check-out.',
      'Apabila Penghuni mengakhiri sewa atas kehendak sendiri dan kamar tetap dapat disediakan, DP dan/atau uang sewa yang telah dibayarkan tidak dikembalikan.',
      'Pengelola dapat tidak memperpanjang sewa dengan pemberitahuan paling lambat 30 (tiga puluh) hari sebelum masa sewa berakhir.',
      'Keterlambatan pembayaran ditindak bertahap sesuai Pasal 8 Peraturan Kost: Surat Peringatan I (H+4), Surat Peringatan II (H+7), dan pemberitahuan pengakhiran sewa (H+14).',
      'Dalam hal sewa diakhiri karena pelanggaran, Penghuni mengosongkan kamar paling lambat 7 (tujuh) hari sejak pemberitahuan setelah proses banding selesai. Uang sewa yang belum dinikmati tidak dikembalikan.',
      'Apabila Pengelola tidak dapat menyediakan kamar, DP dan/atau sisa uang sewa yang belum dinikmati dikembalikan paling lambat 7 (tujuh) hari sejak pemberitahuan.',
      'Pengakhiran sewa tidak menghapus kewajiban pihak yang masih terutang.'),
    pasal(6, 'PENGOSONGAN KAMAR DAN BARANG PENGHUNI',
      'Apabila kamar tidak dikosongkan dalam 7 (tujuh) hari sejak pemberitahuan pengakhiran sewa dan Penghuni tidak dapat dihubungi, Penghuni memberikan persetujuan kepada Pengelola untuk membuka kamar dan memindahkan barang Penghuni.',
      'Pemindahan disaksikan paling sedikit 2 (dua) orang saksi, termasuk Ketua RT, disertai berita acara dan daftar barang berfoto.',
      'Barang disimpan selama 30 (tiga puluh) hari. Setelah jangka waktu tersebut, Pengelola menyampaikan peringatan tertulis terakhir kepada Penghuni dan mengizinkan Pengelola untuk mengeluarkan barang dari lingkungan kost.'),
    pasal(7, 'DATA PRIBADI DAN CCTV',
      'Penghuni menyetujui Pengelola mengumpulkan dan menyimpan data identitas, kontak, bukti pembayaran, serta catatan pelanggaran untuk pengelolaan sewa dan pelaporan kepada pihak berwenang.',
      'Penghuni mengetahui bahwa CCTV merekam area bersama. CCTV tidak dipasang di kamar tidur dan kamar mandi.',
      'Data dan rekaman tidak diberikan kepada pihak lain kecuali atas persetujuan, permintaan aparat yang berwenang, atau ketentuan peraturan perundang-undangan.',
      'Penghuni berhak mengakses dan meminta perbaikan data pribadinya sesuai UU Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi.',
      ...(w ? ['Pihak Ketiga sebagai orang tua/wali turut memberikan persetujuan atas pemrosesan data pribadi Penghuni.'] : [])),
    w
      ? pasal(8, 'PERSETUJUAN DAN TANGGUNG JAWAB ORANG TUA/WALI',
          'Wali menyetujui Penghuni menyewa dan tinggal di Kost Tiga Dara serta menyatakan telah membaca Perjanjian dan lampirannya.',
          'Wali bertindak sebagai penanggung atas uang sewa dan ganti rugi yang tidak dipenuhi Penghuni, sebatas yang timbul dari Perjanjian ini.',
          'Pengelola memberitahu Wali dan/atau Penghuni mengenai tunggakan, Surat Peringatan, pengakhiran sewa, dan keadaan darurat.',
          'Wali membantu penyelesaian masalah dan pengosongan kamar apabila diperlukan.')
      : '',
    pasal(w ? 9 : 8, 'KEADAAN MEMAKSA',
      'Para pihak tidak bertanggung jawab atas kerugian akibat keadaan memaksa yang terjadi di luar kesalahannya, termasuk bencana alam, kebakaran, atau kebijakan pemerintah.',
      'Pengelola mengupayakan solusi bagi Penghuni. Apabila kamar tidak dapat dihuni, uang sewa yang belum dinikmati dikembalikan secara proporsional.'),
    pasal(w ? 10 : 9, 'PENYELESAIAN PERSELISIHAN DAN PENUTUP',
      'Perselisihan diselesaikan secara musyawarah, dan bila perlu dimediasi oleh Ketua RT setempat.',
      'Apabila musyawarah tidak tercapai, para pihak memilih domisili hukum di Pengadilan Negeri Sleman.',
      'Hal yang belum diatur ditetapkan bersama secara tertulis.',
      'Perjanjian dibuat dalam rangkap 2 (dua) dan masing-masing mempunyai kekuatan hukum yang sama.'),
  ].join('');

  const ttd = [['Pihak Pertama', 'Pengelola', 'DWI ANTARI'], ['Pihak Kedua', 'Penghuni', d.nama], ...(w ? [['Pihak Ketiga', 'Orang Tua/Wali', w.nama]] : [])];

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>${cssTambahan}
    body { font-family: 'Times New Roman', 'Lora', serif; font-size: 11pt; line-height: 1.45; margin: 0; color: #000; }
    h1, h2, .nomor { text-align: center; font-size: 11pt; margin: 0; }
    h2 { margin: 12pt 0 4pt; break-after: avoid; }
    p { margin: 0 0 5pt; text-align: justify; }
    .nomor { margin-bottom: 12pt; }
    table.id { border-collapse: collapse; margin: 0 0 6pt; }
    .id td { vertical-align: top; padding: 0 6pt 1pt 0; }
    .id td:first-child { width: 150pt; }
    .ttd { display: flex; justify-content: space-between; text-align: center; margin-top: 24pt; break-inside: avoid; }
    .ttd div { flex: 1; }
    .ttd .garis { margin-top: 64pt; }
  </style></head><body>${isi}<div class="ttd">${ttd
    .map(([a, b, c]) => `<div>${a}<br>${b}<div class="garis">(${esc(c)})</div></div>`)
    .join('')}</div></body></html>`;
}
