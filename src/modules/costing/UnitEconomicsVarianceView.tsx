import { useEffect, useMemo, useState } from 'react';
import { SurfacePanel } from '../../components/ui/Card.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { DataTable, type DataColumn } from '../../components/ui/DataTable.tsx';
import { SelectInput, TextInput } from '../../components/ui/Input.tsx';
import { Alert } from '../../components/ui/Feedback.tsx';
import {
  calcBreakEvenAnalysis,
  calcCostPerUnit,
  calcFixedOverheadVolumeVariance,
  calcFlexibleBudgetAnalysis,
  calcLaborEfficiencyVariance,
  calcLaborRateVariance,
  calcMaterialPriceVariance,
  calcMaterialUsageVariance,
  calcOperatingLeverage,
  calcPriceVariance,
  calcRiskPriorityScore,
  calcVariableOverheadSpendingVariance,
  calcVarianceWithPolarity,
  calcVolumeVariance,
} from '../../core/calculation/formulas/financialFormulas.ts';
import { formatTabularNumber } from '../../lib/decimal.ts';

interface VarianceRow {
  id: string;
  varianceName: string;
  formulaNote: string;
  amount: string;
  pctDisplay: string;
  polarity: 'FAVORABLE' | 'UNFAVORABLE' | 'NEUTRAL';
}

export function UnitEconomicsVarianceView({
  initialTab = 'unit-economics',
}: {
  initialTab?: 'unit-economics' | 'variance';
}) {
  const [activeTab, setActiveTab] = useState<'unit-economics' | 'variance'>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [currency] = useState<'IDR' | 'USD'>('IDR');
  const scale = currency === 'IDR' ? 0 : 2;

  // Unit Economics & BEP Inputs
  const [fixedCost, setFixedCost] = useState('120000000');
  const [sellingPrice, setSellingPrice] = useState('300000');
  const [variableCostUnit, setVariableCostUnit] = useState('180000');
  const [actualUnits, setActualUnits] = useState('1500');
  const [targetProfit, setTargetProfit] = useState('90000000');

  // Standard Costing & Flexible Budget Inputs
  const [budgetUnits, setBudgetUnits] = useState('1400');
  const [actualCostTotal, setActualCostTotal] = useState('386000000');
  const [actualMatQty, setActualMatQty] = useState('5000');
  const [stdMatQty, setStdMatQty] = useState('4800');
  const [actualMatPrice, setActualMatPrice] = useState('40125');
  const [stdMatPrice, setStdMatPrice] = useState('42000');
  const [actualHours, setActualHours] = useState('1180');
  const [stdHours, setStdHours] = useState('1250');
  const [actualRate, setActualRate] = useState('55000');
  const [stdRate, setStdRate] = useState('52000');
  const [actualVoh, setActualVoh] = useState('34200000');
  const [stdVohRate, setStdVohRate] = useState('28000');
  const [actualFoh, setActualFoh] = useState('30000000');
  const [budgetFoh, setBudgetFoh] = useState('32000000');
  const [stdFohRate, setStdFohRate] = useState('24000');
  const [zeroBudgetProbeActual, setZeroBudgetProbeActual] = useState('4500000');
  const [zeroBudgetNature, setZeroBudgetNature] = useState<'COST' | 'REVENUE'>('COST');

  const bep = useMemo(() => {
    try {
      return calcBreakEvenAnalysis({
        fixedCost: fixedCost || '0',
        sellingPricePerUnit: sellingPrice || '0',
        variableCostPerUnit: variableCostUnit || '0',
        actualUnits: actualUnits || '0',
        targetProfit: targetProfit || '0',
      });
    } catch {
      return null;
    }
  }, [fixedCost, sellingPrice, variableCostUnit, actualUnits, targetProfit]);

  const unitEconomicsMetrics = useMemo(() => {
    try {
      const units = Number(actualUnits || '0');
      const totalCost =
        Number(fixedCost || '0') + Number(variableCostUnit || '0') * units;
      const totalRev = Number(sellingPrice || '0') * units;
      const cm = totalRev - Number(variableCostUnit || '0') * units;
      const ebit = cm - Number(fixedCost || '0');
      const unitCost = units > 0 ? calcCostPerUnit(String(totalCost), actualUnits) : null;
      const dol = calcOperatingLeverage({
        contributionMargin: String(cm),
        operatingProfitEbit: String(ebit),
      });
      return { totalCost: String(totalCost), ebit: String(ebit), unitCost, dol };
    } catch {
      return null;
    }
  }, [fixedCost, sellingPrice, variableCostUnit, actualUnits]);

  const varianceSummary = useMemo(() => {
    try {
      const flex = calcFlexibleBudgetAnalysis({
        budgetedFixedCost: fixedCost || '0',
        standardVariableCostPerUnit: variableCostUnit || '0',
        budgetUnits: budgetUnits || '0',
        actualUnits: actualUnits || '0',
        actualTotalCost: actualCostTotal || '0',
        currency,
      });

      const mpv = calcMaterialPriceVariance({
        actualQuantity: actualMatQty || '0',
        actualPrice: actualMatPrice || '0',
        standardPrice: stdMatPrice || '0',
        currency,
      });
      const muv = calcMaterialUsageVariance({
        standardPrice: stdMatPrice || '0',
        actualQuantity: actualMatQty || '0',
        standardQuantity: stdMatQty || '0',
        currency,
      });
      const lrv = calcLaborRateVariance({
        actualHours: actualHours || '0',
        actualRate: actualRate || '0',
        standardRate: stdRate || '0',
        currency,
      });
      const lev = calcLaborEfficiencyVariance({
        standardRate: stdRate || '0',
        actualHours: actualHours || '0',
        standardHours: stdHours || '0',
        currency,
      });
      const voh = calcVariableOverheadSpendingVariance({
        actualVariableOverhead: actualVoh || '0',
        actualHours: actualHours || '0',
        standardVariableOverheadRate: stdVohRate || '0',
        currency,
      });
      const revPriceVar = calcPriceVariance({
        actualUnits: actualUnits || '0',
        actualPrice: sellingPrice || '0',
        standardOrBudgetPrice: sellingPrice || '0',
        currency,
      });
      const revVolVar = calcVolumeVariance({
        actualUnits: actualUnits || '0',
        budgetUnits: budgetUnits || '0',
        standardUnitPriceOrMargin: sellingPrice || '0',
        currency,
      });
      const fohVol = calcFixedOverheadVolumeVariance({
        budgetedFixedOverhead: budgetFoh || '0',
        standardHoursAllowed: stdHours || '0',
        standardFixedOverheadRate: stdFohRate || '0',
        currency,
      });
      const fohSpend = calcVarianceWithPolarity({
        actual: actualFoh || '0',
        budget: budgetFoh || '0',
        accountNature: 'COST',
        currency,
      });
      const zeroBudgetCheck = calcVarianceWithPolarity({
        actual: zeroBudgetProbeActual || '0',
        budget: '0',
        accountNature: zeroBudgetNature,
        currency,
      });
      const rps = calcRiskPriorityScore({
        varianceMagnitudeScore: flex.flexibleBudgetVariance.polarity === 'UNFAVORABLE' ? '68' : '22',
        trendAccelerationScore: '40',
        costPoolImpactScore: '55',
        marginImpactScore: '45',
        anomalyFrequencyScore: '20',
        confidenceScore: '85',
      });

      const rows: VarianceRow[] = [
        {
          id: 'flex',
          varianceName: 'Varians Biaya Anggaran Fleksibel (Flexible Budget)',
          formulaNote: 'Biaya Aktual - (Fixed + Std VCu × Unit Aktual)',
          amount: flex.flexibleBudgetVariance.amount,
          pctDisplay: calcVarianceWithPolarity({
            actual: actualCostTotal || '0',
            budget: flex.flexibleBudgetCost,
            accountNature: 'COST',
            currency,
          }).pctDisplay,
          polarity: flex.flexibleBudgetVariance.polarity,
        },
        {
          id: 'rev-price',
          varianceName: 'Varians Harga Jual (Selling Price Variance)',
          formulaNote: 'Unit Aktual × (Harga Aktual - Harga Standar)',
          amount: revPriceVar.amount,
          pctDisplay: '0.0000%',
          polarity: revPriceVar.polarity,
        },
        {
          id: 'rev-vol',
          varianceName: 'Varians Volume Penjualan (Sales Volume Variance)',
          formulaNote: '(Unit Aktual - Unit Anggaran) × Harga Jual Standar',
          amount: revVolVar.amount,
          pctDisplay: calcVarianceWithPolarity({
            actual: actualUnits || '0',
            budget: budgetUnits || '0',
            accountNature: 'REVENUE',
            currency,
          }).pctDisplay,
          polarity: revVolVar.polarity,
        },
        {
          id: 'mpv',
          varianceName: 'Varians Harga Bahan Baku (Material Price · MPV)',
          formulaNote: 'AQ × (Harga Aktual - Harga Standar)',
          amount: mpv.amount,
          pctDisplay: calcVarianceWithPolarity({
            actual: actualMatPrice || '0',
            budget: stdMatPrice || '0',
            accountNature: 'COST',
            currency,
          }).pctDisplay,
          polarity: mpv.polarity,
        },
        {
          id: 'muv',
          varianceName: 'Varians Pemakaian Bahan Baku (Material Usage · MUV)',
          formulaNote: 'Harga Standar × (AQ - SQ)',
          amount: muv.amount,
          pctDisplay: calcVarianceWithPolarity({
            actual: actualMatQty || '0',
            budget: stdMatQty || '0',
            accountNature: 'COST',
            currency,
          }).pctDisplay,
          polarity: muv.polarity,
        },
        {
          id: 'lrv',
          varianceName: 'Varians Tarif Tenaga Kerja (Labor Rate · LRV)',
          formulaNote: 'Jam Aktual × (Tarif Aktual - Tarif Standar)',
          amount: lrv.amount,
          pctDisplay: calcVarianceWithPolarity({
            actual: actualRate || '0',
            budget: stdRate || '0',
            accountNature: 'COST',
            currency,
          }).pctDisplay,
          polarity: lrv.polarity,
        },
        {
          id: 'lev',
          varianceName: 'Varians Efisiensi Tenaga Kerja (Labor Efficiency · LEV)',
          formulaNote: 'Tarif Standar × (AH - SH)',
          amount: lev.amount,
          pctDisplay: calcVarianceWithPolarity({
            actual: actualHours || '0',
            budget: stdHours || '0',
            accountNature: 'COST',
            currency,
          }).pctDisplay,
          polarity: lev.polarity,
        },
        {
          id: 'voh',
          varianceName: 'Varians Belanja Variable Overhead (VOH Spending)',
          formulaNote: 'VOH Aktual - (AH × Tarif VOH Standar)',
          amount: voh.amount,
          pctDisplay: '—',
          polarity: voh.polarity,
        },
        {
          id: 'foh-spend',
          varianceName: 'Varians Belanja Fixed Overhead (FOH Spending)',
          formulaNote: 'FOH Aktual - FOH Anggaran',
          amount: fohSpend.varianceAmount,
          pctDisplay: fohSpend.pctDisplay,
          polarity: fohSpend.polarity,
        },
        {
          id: 'foh-vol',
          varianceName: 'Varians Volume Fixed Overhead (FOH Volume)',
          formulaNote: 'FOH Anggaran - (SH Diizinkan × Tarif FOH Standar)',
          amount: fohVol.amount,
          pctDisplay: '—',
          polarity: fohVol.polarity,
        },
        {
          id: 'zero-budget',
          varianceName: 'Uji Proteksi Baris Tanpa Anggaran (Budget = 0)',
          formulaNote: 'Varians % = N/A saat Budget = 0 (mencegah pembagian nol)',
          amount: zeroBudgetCheck.varianceAmount,
          pctDisplay: zeroBudgetCheck.pctDisplay,
          polarity: zeroBudgetCheck.polarity,
        },
      ];

      return { flex, rows, rps };
    } catch {
      return null;
    }
  }, [
    fixedCost,
    variableCostUnit,
    budgetUnits,
    actualUnits,
    actualCostTotal,
    currency,
    actualMatQty,
    stdMatQty,
    actualMatPrice,
    stdMatPrice,
    actualHours,
    stdHours,
    actualRate,
    stdRate,
    actualVoh,
    stdVohRate,
    actualFoh,
    budgetFoh,
    stdFohRate,
    sellingPrice,
    zeroBudgetProbeActual,
    zeroBudgetNature,
  ]);

  const varianceColumns: DataColumn<VarianceRow>[] = [
    { key: 'name', header: 'Komponen Varians', render: (r) => r.varianceName },
    { key: 'formula', header: 'Aturan Formula', render: (r) => <span className="font-mono text-xs text-ink-muted">{r.formulaNote}</span> },
    {
      key: 'amount',
      header: `Nominal (${currency})`,
      align: 'right',
      render: (r) => formatTabularNumber(r.amount, scale),
    },
    { key: 'pct', header: 'Varians %', align: 'right', render: (r) => r.pctDisplay },
    {
      key: 'polarity',
      header: 'Polaritas',
      align: 'right',
      render: (r) => (
        <span
          className={
            r.polarity === 'FAVORABLE'
              ? 'text-positive font-semibold'
              : r.polarity === 'UNFAVORABLE'
                ? 'text-negative font-semibold'
                : 'text-ink-muted'
          }
        >
          {r.polarity}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
            Unit Economics, Break-Even &amp; Analisis Varians
          </h1>
          <p className="text-sm text-ink-secondary mt-1 max-w-3xl">
            Evaluasi kelayakan Break-Even Point (CVP), Margin of Safety, Operating Leverage, Flexible Budget bridge, serta dekomposisi 6-varians standard costing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={activeTab === 'unit-economics' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('unit-economics')}
          >
            Unit Economics &amp; BEP
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'variance' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('variance')}
          >
            Flexible Budget &amp; Varians
          </Button>
        </div>
      </div>

      {activeTab === 'unit-economics' && (
        <div className="space-y-6">
          <SurfacePanel
            title="Parameter Model Cost-Volume-Profit (CVP)"
            subtitle="Uji strategi harga jual per unit, kapasitas penyerapan fixed cost, dan target profit dengan presisi desimal."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <TextInput
                label={`Fixed Cost (${currency})`}
                value={fixedCost}
                onChange={(e) => setFixedCost(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Harga Jual / Unit (${currency})`}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Variable Cost / Unit (${currency})`}
                value={variableCostUnit}
                onChange={(e) => setVariableCostUnit(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label="Volume Aktual / Rencana (Unit)"
                value={actualUnits}
                onChange={(e) => setActualUnits(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Target Profit (${currency})`}
                value={targetProfit}
                onChange={(e) => setTargetProfit(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
            </div>
          </SurfacePanel>

          {bep && !bep.feasible && (
            <Alert tone="negative" title="Volume Break-Even Tidak Layak (Infeasible)">
              {bep.reason} Unit Contribution Margin saat ini bernilai{' '}
              <span className="font-mono font-semibold">
                {formatTabularNumber(bep.unitContributionMargin, scale)} {currency}
              </span>
              .
            </Alert>
          )}

          {bep && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <SurfacePanel>
                <p className="text-xs text-ink-secondary">Margin Kontribusi / Unit</p>
                <p
                  className={`text-lg font-semibold font-mono tabular-nums mt-1 ${
                    bep.feasible ? 'text-positive' : 'text-negative'
                  }`}
                >
                  {formatTabularNumber(bep.unitContributionMargin, scale)} {currency}
                </p>
                <p className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
                  Rasio CM: {bep.contributionMarginRatioPct ?? 'N/A'}%
                </p>
              </SurfacePanel>

              <SurfacePanel>
                <p className="text-xs text-ink-secondary">Volume Impas / Break-Even (BEP)</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-ink-primary mt-1">
                  {bep.breakEvenUnits ? `${formatTabularNumber(bep.breakEvenUnits, 2)} unit` : 'Tidak Layak'}
                </p>
                <p className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
                  Omzet BEP: {bep.breakEvenRevenue ? `${formatTabularNumber(bep.breakEvenRevenue, scale)} ${currency}` : 'N/A'}
                </p>
              </SurfacePanel>

              <SurfacePanel>
                <p className="text-xs text-ink-secondary">Margin of Safety &amp; Target</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-accent mt-1">
                  {bep.marginOfSafetyRatioPct ? `${bep.marginOfSafetyRatioPct}%` : 'N/A'}
                </p>
                <p className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
                  Target Volume: {bep.targetProfitUnits ? `${formatTabularNumber(bep.targetProfitUnits, 2)} unit` : 'N/A'}
                </p>
              </SurfacePanel>

              <SurfacePanel>
                <p className="text-xs text-ink-secondary">Biaya Penuh (Full Cost) / Unit &amp; DOL</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-ink-primary mt-1">
                  {unitEconomicsMetrics?.unitCost
                    ? `${formatTabularNumber(unitEconomicsMetrics.unitCost, scale)} ${currency}`
                    : 'N/A'}
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  {unitEconomicsMetrics?.dol.feasible
                    ? `DOL: ${unitEconomicsMetrics.dol.degreeOfOperatingLeverage}x`
                    : unitEconomicsMetrics?.dol.warning ?? 'N/A'}
                </p>
              </SurfacePanel>
            </div>
          )}
        </div>
      )}

      {activeTab === 'variance' && (
        <div className="space-y-6">
          <SurfacePanel
            title="Parameter Flexible Budget & Standard Costing"
            subtitle="Bandingkan driver anggaran vs aktual untuk Material, Tenaga Kerja, Variable OH, Fixed OH, hingga pos tanpa anggaran."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <TextInput
                label="Volume Anggaran (Unit)"
                value={budgetUnits}
                onChange={(e) => setBudgetUnits(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label="Volume Aktual (Unit)"
                value={actualUnits}
                onChange={(e) => setActualUnits(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Total Biaya Aktual (${currency})`}
                value={actualCostTotal}
                onChange={(e) => setActualCostTotal(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label="Kuantitas Material Aktual (AQ)"
                value={actualMatQty}
                onChange={(e) => setActualMatQty(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Harga Material Aktual (${currency})`}
                value={actualMatPrice}
                onChange={(e) => setActualMatPrice(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label="Kuantitas Material Standar (SQ)"
                value={stdMatQty}
                onChange={(e) => setStdMatQty(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Harga Material Standar (${currency})`}
                value={stdMatPrice}
                onChange={(e) => setStdMatPrice(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label="Jam Kerja Aktual (AH)"
                value={actualHours}
                onChange={(e) => setActualHours(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label="Jam Kerja Standar (SH)"
                value={stdHours}
                onChange={(e) => setStdHours(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Tarif Upah Aktual (${currency})`}
                value={actualRate}
                onChange={(e) => setActualRate(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Tarif Upah Standar (${currency})`}
                value={stdRate}
                onChange={(e) => setStdRate(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Variable OH Aktual (${currency})`}
                value={actualVoh}
                onChange={(e) => setActualVoh(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Tarif VOH Standar / Jam (${currency})`}
                value={stdVohRate}
                onChange={(e) => setStdVohRate(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Fixed OH Aktual (${currency})`}
                value={actualFoh}
                onChange={(e) => setActualFoh(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Anggaran Fixed OH (${currency})`}
                value={budgetFoh}
                onChange={(e) => setBudgetFoh(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label={`Tarif FOH Standar / Jam (${currency})`}
                value={stdFohRate}
                onChange={(e) => setStdFohRate(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <TextInput
                label="Aktual Tanpa Anggaran (Budget=0)"
                value={zeroBudgetProbeActual}
                onChange={(e) => setZeroBudgetProbeActual(e.target.value)}
                className="text-right font-mono tabular-nums"
              />
              <SelectInput
                label="Sifat Akun Unbudgeted"
                value={zeroBudgetNature}
                onChange={(e) => setZeroBudgetNature(e.target.value as 'COST' | 'REVENUE')}
                options={[
                  { value: 'COST', label: 'COST (Lebih Tinggi = Unfavorable)' },
                  { value: 'REVENUE', label: 'REVENUE (Lebih Tinggi = Favorable)' },
                ]}
              />
            </div>
          </SurfacePanel>

          {varianceSummary && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <SurfacePanel>
                  <p className="text-xs text-ink-secondary">Anggaran Statis (Static Budget Cost)</p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-ink-primary mt-1">
                    {formatTabularNumber(varianceSummary.flex.staticBudgetCost, scale)} {currency}
                  </p>
                </SurfacePanel>
                <SurfacePanel>
                  <p className="text-xs text-ink-secondary">Batas Anggaran Fleksibel (Flexible Budget)</p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-accent mt-1">
                    {formatTabularNumber(varianceSummary.flex.flexibleBudgetCost, scale)} {currency}
                  </p>
                </SurfacePanel>
                <SurfacePanel>
                  <p className="text-xs text-ink-secondary">Risk Priority Score (6-Faktor)</p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-warning mt-1">
                    {varianceSummary.rps.riskPriorityScore} · {varianceSummary.rps.severity}
                  </p>
                </SurfacePanel>
              </div>

              <SurfacePanel
                title="Tabel Varians Standard Cost & Flexible Budget"
                subtitle="Keterbukaan polaritas konsisten (FAVORABLE / UNFAVORABLE / NEUTRAL) serta indikator N/A saat anggaran bernilai nol."
              >
                <DataTable
                  columns={varianceColumns}
                  rows={varianceSummary.rows}
                  getRowKey={(r) => r.id}
                />
              </SurfacePanel>
            </>
          )}
        </div>
      )}
    </div>
  );
}
