import { biDb } from '../src/lib/bi/db';
import { cekKecukupanData } from '../src/lib/bi/evaluasi/kecukupan';

const r = await cekKecukupanData(biDb(), 1);
console.log(`Bulan agregat: ${r.bulanAgregat} (mulai ${r.bulanPertama ?? '-'}); YoY butuh 13`);
console.table(r.perubahanHargaPerTipe);
console.log(`Prospek dengan budget ${r.prospekDenganBudget}, tanpa budget ${r.prospekTanpaBudget}`);
console.table(r.prospekPerTipe);
console.log(`Segmen terisi ${r.segmenTerisi}, kosong ${r.segmenKosong}`);
