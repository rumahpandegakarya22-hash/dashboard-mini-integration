import { getSessionUser } from '@/lib/core/auth';
import { canAccess, isAdmin, isFinance, canUsePreForm, ROLE_LABEL, ASAL_PENGAJUAN } from '@/lib/core/roles';
import { bukuBaru } from '@/lib/laporan/sumber';
import { MODULES } from '@/lib/modules/registry';
import { modulLama } from '@/lib/modules/modul-lama';
import { getJoblist, getPengajuan, joblistDivisi } from '@/lib/joblist';
import PengajuanSaya from '@/components/PengajuanSaya';
import HomeGreeting from '@/components/HomeGreeting';
import HomeMenu from '@/components/HomeMenu';
import Joblist from '@/components/Joblist';
import PendingAnnouncement from '@/components/PendingAnnouncement';
import { bolehBukaLandingAdmin } from '@/lib/landing-admin';
import { ringkasTagihan } from '@/lib/pengingat/ringkas';
import { bolehLihatPengingat } from '@/lib/pengingat/tagihan';
import { muatKartuTagihan } from '@/lib/pengingat/beranda';
import KartuRingkas from '@/components/KartuRingkas';
import { bolehLihatKri } from '@/lib/kri/akses';
import { muatKri } from '@/lib/kri/muat';
import { ringkasKri } from '@/lib/kri/hitung';
import { bolehBukaStatusKamar } from '@/lib/pengingat/tagihan';

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) return null; // (app)/layout sudah redirect

  const visible = MODULES.filter((m) => canAccess(user.role, m.id) && !modulLama(m.id)).map((m) => ({ id: m.id, title: m.title }));

  // Joblist WO divisi user (owner: tugasnya sendiri + pantauan prioritas tinggi). Gagal baca DB tidak
  // boleh merobohkan home — form input tetap harus bisa dipakai di lapangan.
  // Sales dan Marketing tidak memakai work order.
  const punyaWo = ['owner', 'admin', 'finance', 'operasional'].includes(user.role);
  const divisi = joblistDivisi(user.role);
  let joblistRows: Awaited<ReturnType<typeof getJoblist>> = [];
  try {
    if (punyaWo) joblistRows = await getJoblist(divisi, user.role === 'owner');
  } catch (e) {
    console.error('[joblist] gagal membaca work_orders:', e);
  }

  let pengajuan: typeof joblistRows = [];
  const asal = ASAL_PENGAJUAN[user.role];
  try {
    if (asal) pengajuan = await getPengajuan([asal]);
  } catch (e) {
    console.error('[joblist] gagal membaca pengajuan:', e);
  }

  // Data tagihan (termasuk nomor HP) hanya dibaca untuk role yang berhak.
  const bolehTagihan = bolehLihatPengingat(user.role);
  const tagihan = bolehTagihan ? await muatKartuTagihan() : null;

  const bolehKri = bolehLihatKri(user.role);
  const kri = bolehKri ? await muatKri() : null;
  const ringkasan = kri ? ringkasKri(kri) : null;

  // Improvement v1.1 §3: tabel joblist di atas grid menu modul; pengingat tagihan di atas keduanya.
  return (
    <>
      <HomeGreeting userName={user.name} roleLabel={ROLE_LABEL[user.role]} />
      <PendingAnnouncement role={user.role} />
      {bolehTagihan && (
        <KartuRingkas
          judul="Tagihan"
          href="/ops/admin/tagihan"
          gagal={!tagihan}
          butir={tagihan ? ringkasTagihan(tagihan) : []}
        />
      )}
      {bolehKri && (
        <KartuRingkas
          judul="Risiko Perawatan"
          href="/ops/admin/risiko-perawatan"
          gagal={!ringkasan}
          butir={[
            { label: 'lewat', jumlah: ringkasan?.lewat ?? 0, nada: 'merah' },
            { label: 'akan datang', jumlah: ringkasan?.akan_datang ?? 0, nada: 'kuning' }
          ]}
        />
      )}
      <PengajuanSaya rows={pengajuan} />
      {punyaWo && (
        <Joblist
          rows={joblistRows}
          divisi={divisi}
          pantau={user.role === 'owner'}
          logbook={user.role === 'owner' || user.role === 'operasional'}
          bisaCatatBiaya={user.role === 'finance'}
        />
      )}
      <HomeMenu
        isOwner={user.role === 'owner'}
        canKelola={isAdmin(user.role)}
        canFinance={isFinance(user.role)}
        canPenerimaan={bukuBaru() && isAdmin(user.role)}
        canLandingPage={bolehBukaLandingAdmin({ ops: user.role })}
        canRiwayatBayar={user.role === 'owner' || user.role === 'admin' || user.role === 'finance' || user.role === 'sales'}
        tanpaRiwayat={bukuBaru()}
        canInspeksi={user.role === 'owner' || user.role === 'admin' || user.role === 'operasional'}
        canKamar={bolehBukaStatusKamar(user.role)}
        canTagihan={bolehLihatPengingat(user.role)}
        canRisiko={bolehKri}
        canPreForm={canUsePreForm(user.role)}
        modules={visible}
      />
    </>
  );
}
