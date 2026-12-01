import { d, roundAmount, sumDecimals } from '../calculation/precision.ts';
import type { DashboardExpenseAnalytics } from './dashboardExpenses.ts';

export interface DashboardExpenseNarrativeStage {
  key: 'descriptive' | 'diagnostic' | 'predictive' | 'prescriptive';
  title: string;
  summary: string;
  detail: string;
  actions?: string[];
}

export function buildDashboardExpenseNarrative(params: {
  analytics: DashboardExpenseAnalytics;
  currency: string;
  formatAmount: (amount: string) => string;
}): DashboardExpenseNarrativeStage[] {
  const { analytics, currency, formatAmount } = params;
  const total = d(analytics.totalPostedOutflow);
  const hasPostedOutflows = analytics.transactions.length > 0 && total.gt(0);
  const topCategory = analytics.categorySpend[0];
  const topDepartment = analytics.departmentSpend[0];
  const categoryShare = hasPostedOutflows && topCategory
    ? percentOf(topCategory.amount, total)
    : null;
  const departmentShare = hasPostedOutflows && topDepartment
    ? percentOf(topDepartment.amount, total)
    : null;
  const lastThreeMonths = analytics.monthlySpend.slice(-3);
  const hasThreeObservedMonths = lastThreeMonths.length === 3
    && lastThreeMonths.every((month) => month.transactionCount > 0);
  const monthlyBaseline = hasThreeObservedMonths
    ? roundAmount(
        sumDecimals(lastThreeMonths.map((month) => month.amount)).dividedBy(3)
      )
    : null;

  const descriptive = analytics.transactions.length > 0
    ? `Dalam cakupan ini, ledger mencatat ${formatAmount(analytics.totalPostedOutflow)} ${currency} dari ${analytics.transactions.length} transaksi pengeluaran berstatus POSTED.`
    : 'Belum ada transaksi pengeluaran POSTED dalam cakupan; tidak ada angka simulasi yang ditampilkan.';
  const descriptiveDetail = hasPostedOutflows && topCategory
    ? `Kategori terbesar adalah ${topCategory.label} sebesar ${formatAmount(topCategory.amount)} ${currency}. Filter periode dan departemen tetap berlaku; transaksi belum diposting tidak masuk analisis ini.`
    : 'Analisis memakai transaksi POSTED saja dan mengikuti filter dashboard. Catat serta posting transaksi untuk membangun baseline.';

  const diagnostic = hasPostedOutflows && topCategory && categoryShare !== null
    ? `Porsi terbesar terkonsentrasi pada ${topCategory.label} (${categoryShare}% dari outflow).${topDepartment && departmentShare !== null ? ` Departemen ${topDepartment.label} menyumbang ${departmentShare}%.` : ''}`
    : 'Belum cukup data POSTED untuk membandingkan konsentrasi biaya antar kategori atau unit.';
  const diagnosticDetail = hasPostedOutflows
    ? 'Konsentrasi adalah sinyal prioritas pemeriksaan, bukan bukti pemborosan atau penyebab kenaikan.'
    : 'Setelah transaksi tersedia, bandingkan porsi kategori dan departemen untuk menentukan area pemeriksaan.';

  const predictive = monthlyBaseline !== null && hasPostedOutflows
    ? `Baseline run-rate sederhana untuk bulan berikutnya: ${formatAmount(monthlyBaseline)} ${currency}, dihitung dari rata-rata tiga bulan kalender terakhir dalam cakupan.`
    : 'Belum ada tiga bulan kalender berurutan dengan data cakupan yang cukup untuk membentuk baseline run-rate.';
  const predictiveDetail = monthlyBaseline !== null && hasPostedOutflows
    ? 'Ini skenario rata-rata historis, bukan ramalan statistik; tidak memperhitungkan musim, komitmen pembelian, perubahan volume, atau bulan berjalan yang mungkin belum lengkap.'
    : 'Jangan menetapkan target dari proyeksi yang belum didukung riwayat; kumpulkan data bulanan yang sebanding terlebih dahulu.';

  const actions = hasPostedOutflows && topCategory
    ? [
        `Prioritaskan review ${topCategory.label}; cocokkan nilai, kuantitas, dan harga pada invoice dengan PO atau kontrak.`,
        'Bandingkan harga satuan serta pemakaian terhadap periode sebelumnya dan vendor terkait sebelum mengubah anggaran.',
        'Tetapkan cost owner dan ambang eskalasi varians; ukur hasil setelah posting periode berikutnya.',
      ]
    : [
        'Mulai dari pencatatan konsisten: tanggal, klasifikasi biaya, departemen, vendor, nilai fungsional, dan status posting.',
        'Setelah data terposting tersedia, validasi kelengkapan ledger sebelum menetapkan target atau tindakan penghematan.',
      ];

  return [
    {
      key: 'descriptive',
      title: 'Deskriptif · Apa yang terjadi?',
      summary: descriptive,
      detail: descriptiveDetail,
    },
    {
      key: 'diagnostic',
      title: 'Diagnostik · Di mana fokusnya?',
      summary: diagnostic,
      detail: diagnosticDetail,
    },
    {
      key: 'predictive',
      title: 'Prediktif · Apa baseline berikutnya?',
      summary: predictive,
      detail: predictiveDetail,
    },
    {
      key: 'prescriptive',
      title: 'Preskriptif · Apa tindakan terbaik?',
      summary: hasPostedOutflows
        ? 'Strategi: kendalikan driver biaya terbesar secara terarah, bukan pemotongan merata.'
        : 'Strategi: perbaiki kualitas dan kelengkapan data sebelum mengambil keputusan biaya.',
      detail: hasPostedOutflows
        ? 'Potensi penghematan belum dikuantifikasi; verifikasi harga dan volume terlebih dahulu.'
        : 'Rekomendasi finansial baru layak setelah ledger tervalidasi.',
      actions,
    },
  ];
}

function percentOf(amount: string, total: ReturnType<typeof d>): string {
  return d(amount).dividedBy(total).times(100).toDecimalPlaces(1).toFixed(1);
}
