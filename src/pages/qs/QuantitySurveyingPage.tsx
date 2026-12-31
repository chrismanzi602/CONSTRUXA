import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calculator, FileSpreadsheet, Plus, Ruler, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatCurrency } from '../../services/apiAdapter';
import {
  Button,
  EmptyState,
  IntegrationNoticeBanner,
  FilterTabs,
  FormField,
  MetricTile,
  Modal,
  Panel,
  ProgressBar,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Primitives';

const VALID_TABS = new Set([
  'boq',
  'measurements',
  'estimation',
  'rates',
  'cost-control',
  'valuations',
  'variations',
]);

export const QuantitySurveyingPage: React.FC = () => {
  const {
    boqItems,
    measurements,
    rateAnalysis,
    valuations,
    variations,
    projects,
    company,
    currentUser,
    hasPermission,
    pushToast,
    addBoqItem,
    addMeasurement,
    addValuation,
    addVariationOrder,
    setAiDrawerOpen,
  } = useApp();

  const canManageBoq = hasPermission('qs.manage_boq');
  const canManageValuations = hasPermission('qs.valuations');
  const canManageVariations = hasPermission('qs.variations');

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<string>(initialTab && VALID_TABS.has(initialTab) ? initialTab : 'boq');
  const [projectFilter, setProjectFilter] = useState<string>('all');

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q && VALID_TABS.has(q) && q !== tab) {
      setTab(q);
    }
  }, [searchParams, tab]);

  const handleTabChange = (next: string) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  // Modals
  const [boqOpen, setBoqOpen] = useState(false);
  const [measOpen, setMeasOpen] = useState(false);
  const [valOpen, setValOpen] = useState(false);
  const [voOpen, setVoOpen] = useState(false);

  // Forms
  const defaultProject = projects[0];
  const [boqForm, setBoqForm] = useState({
    itemCode: '',
    projectId: defaultProject?.id || '',
    section: 'Substructure',
    description: '',
    unit: 'm3',
    plannedQty: '',
    measuredQty: '',
    unitRate: '',
    actualCost: '',
  });

  const [measForm, setMeasForm] = useState({
    projectId: defaultProject?.id || '',
    boqCode: boqItems[0]?.itemCode || '',
    description: '',
    dimensionSpec: '',
    quantity: '',
    unit: 'm3',
  });

  const [valForm, setValForm] = useState({
    projectId: defaultProject?.id || '',
    period: '',
    grossWorkDone: '',
    retentionAmount: '',
    previousCertified: '',
  });

  const [voForm, setVoForm] = useState({
    projectId: defaultProject?.id || '',
    title: '',
    reason: '',
    costImpact: '',
    scheduleImpactDays: '',
  });

  // Estimation quick calculator state
  const [estTrade, setEstTrade] = useState<string>(rateAnalysis[0]?.id || '');
  const [estQty, setEstQty] = useState<string>('');
  const [estContingency, setEstContingency] = useState<string>('');

  const filteredBoq = useMemo(
    () => (projectFilter === 'all' ? boqItems : boqItems.filter((b) => b.projectId === projectFilter)),
    [boqItems, projectFilter]
  );
  const filteredMeasurements = useMemo(
    () => (projectFilter === 'all' ? measurements : measurements.filter((m) => m.projectId === projectFilter)),
    [measurements, projectFilter]
  );
  const filteredValuations = useMemo(
    () => (projectFilter === 'all' ? valuations : valuations.filter((v) => v.projectId === projectFilter)),
    [valuations, projectFilter]
  );
  const filteredVariations = useMemo(
    () => (projectFilter === 'all' ? variations : variations.filter((v) => v.projectId === projectFilter)),
    [variations, projectFilter]
  );

  const totalBoqValue = filteredBoq.reduce((sum, b) => sum + b.plannedTotal, 0);
  const totalBoqActual = filteredBoq.reduce((sum, b) => sum + b.actualCost, 0);
  const overrunCount = filteredBoq.filter((b) => b.status === 'overrun').length;
  const totalCertified = filteredValuations.reduce((sum, v) => sum + v.netCertified, 0);
  const pendingVoValue = filteredVariations
    .filter((v) => v.status === 'pending_review')
    .reduce((sum, v) => sum + v.costImpact, 0);

  const costControlChart = useMemo(
    () =>
      filteredBoq.slice(0, 8).map((item) => ({
        name: item.itemCode,
        Planned: item.plannedTotal,
        Actual: item.actualCost,
      })),
    [filteredBoq]
  );

  const selectedRate = rateAnalysis.find((r) => r.id === estTrade) || rateAnalysis[0];
  const calcBase = selectedRate ? selectedRate.totalRate * (Number(estQty) || 0) : 0;
  const calcTotal = calcBase * (1 + (Number(estContingency) || 0) / 100);

  const effectiveBoqProjectId = projects.some((p) => p.id === boqForm.projectId) ? boqForm.projectId : projects[0]?.id || '';
  const effectiveMeasProjectId = projects.some((p) => p.id === measForm.projectId) ? measForm.projectId : projects[0]?.id || '';
  const effectiveValProjectId = projects.some((p) => p.id === valForm.projectId) ? valForm.projectId : projects[0]?.id || '';
  const effectiveVoProjectId = projects.some((p) => p.id === voForm.projectId) ? voForm.projectId : projects[0]?.id || '';

  const submitBoq = (e: React.FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === effectiveBoqProjectId);
    if (!proj) {
      pushToast('Project required', 'Create a project before adding BOQ items.', 'warning');
      return;
    }
    const plannedQty = Number(boqForm.plannedQty) || 0;
    const measuredQty = Number(boqForm.measuredQty) || 0;
    const unitRate = Number(boqForm.unitRate) || 0;
    const actualCost = Number(boqForm.actualCost) || 0;
    addBoqItem({
      itemCode: boqForm.itemCode || `BOQ-${boqItems.length + 1}.1`,
      projectId: proj.id,
      projectName: proj.name,
      section: boqForm.section,
      description: boqForm.description,
      unit: boqForm.unit,
      plannedQty,
      measuredQty,
      unitRate,
      actualCost,
      status: actualCost > plannedQty * unitRate ? 'overrun' : measuredQty === 0 ? 'pending_measurement' : 'on_track',
    });
    setBoqOpen(false);
    setBoqForm({ ...boqForm, itemCode: '', description: '' });
  };

  const submitMeasurement = (e: React.FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === effectiveMeasProjectId);
    if (!proj) {
      pushToast('Project required', 'Create a project before recording site measurements.', 'warning');
      return;
    }
    addMeasurement({
      projectId: proj.id,
      projectName: proj.name,
      boqCode: measForm.boqCode,
      description: measForm.description,
      dimensionSpec: measForm.dimensionSpec,
      quantity: Number(measForm.quantity) || 0,
      unit: measForm.unit,
      measuredBy: currentUser?.name || 'Quantity Surveyor',
      status: 'submitted',
    });
    setMeasOpen(false);
    setMeasForm({ ...measForm, description: '', dimensionSpec: '', quantity: '' });
  };

  const submitValuation = (e: React.FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === effectiveValProjectId);
    if (!proj) {
      pushToast('Project required', 'Create a project before drafting an interim valuation.', 'warning');
      return;
    }
    addValuation({
      projectId: proj.id,
      projectName: proj.name,
      period: valForm.period,
      grossWorkDone: Number(valForm.grossWorkDone) || 0,
      retentionAmount: Number(valForm.retentionAmount) || 0,
      previousCertified: Number(valForm.previousCertified) || 0,
      status: 'draft',
    });
    setValOpen(false);
  };

  const submitVo = (e: React.FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === effectiveVoProjectId);
    if (!proj) {
      pushToast('Project required', 'Create a project before submitting a variation order.', 'warning');
      return;
    }
    addVariationOrder({
      projectId: proj.id,
      projectName: proj.name,
      title: voForm.title,
      reason: voForm.reason,
      costImpact: Number(voForm.costImpact) || 0,
      scheduleImpactDays: Number(voForm.scheduleImpactDays) || 0,
      submittedBy: currentUser?.name || 'Quantity Surveyor',
    });
    setVoOpen(false);
    setVoForm({ ...voForm, title: '', reason: '', costImpact: '', scheduleImpactDays: '' });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Quantity Surveying & Cost Control"
        subtitle="Manage Bills of Quantities, site measurements, rate build-ups, interim valuations, and variation orders with approval routing."
        action={
          <>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
              aria-label="Filter by project"
            >
              <option value="all">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Button variant="outline" size="sm" onClick={() => setAiDrawerOpen(true)}>
              <Sparkles className="w-3.5 h-3.5" /> Ask QS Assistant
            </Button>
            {tab === 'boq' && canManageBoq && (
              <Button size="sm" onClick={() => setBoqOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Add BOQ Item
              </Button>
            )}
            {tab === 'measurements' && canManageBoq && (
              <Button size="sm" onClick={() => setMeasOpen(true)}>
                <Ruler className="w-3.5 h-3.5" /> Log Measurement
              </Button>
            )}
            {tab === 'valuations' && canManageValuations && (
              <Button size="sm" onClick={() => setValOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Draft Valuation
              </Button>
            )}
            {tab === 'variations' && canManageVariations && (
              <Button size="sm" onClick={() => setVoOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Submit Variation
              </Button>
            )}
          </>
        }
      />

      <IntegrationNoticeBanner message="Certified valuations, BOQ rates, and variation approvals require authoritative backend verification (GET/POST /api/qs/*) before client billing." />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile
          label="Planned BOQ Value"
          value={formatCurrency(totalBoqValue, company.currency)}
          note={`${filteredBoq.length} tracked line items`}
        />
        <MetricTile
          label="Actual Cost to Date"
          value={formatCurrency(totalBoqActual, company.currency)}
          note={overrunCount > 0 ? `${overrunCount} items over baseline` : 'Within baseline'}
          tone={overrunCount > 0 ? 'warning' : 'positive'}
        />
        <MetricTile
          label="Net Certified Valuations"
          value={formatCurrency(totalCertified, company.currency)}
          note={`${filteredValuations.length} IPC records`}
        />
        <MetricTile
          label="Pending Variations"
          value={formatCurrency(pendingVoValue, company.currency)}
          note={`${filteredVariations.filter((v) => v.status === 'pending_review').length} awaiting approval`}
          tone={pendingVoValue > 0 ? 'warning' : 'default'}
        />
      </div>

      <FilterTabs
        active={tab}
        onChange={handleTabChange}
        tabs={[
          { id: 'boq', label: 'BOQ Management', count: filteredBoq.length },
          { id: 'measurements', label: 'Measurements', count: filteredMeasurements.length },
          { id: 'estimation', label: 'Estimation' },
          { id: 'rates', label: 'Rate Analysis', count: rateAnalysis.length },
          { id: 'cost-control', label: 'Cost Control' },
          { id: 'valuations', label: 'Valuations', count: filteredValuations.length },
          { id: 'variations', label: 'Variations', count: filteredVariations.length },
        ]}
      />

      {tab === 'boq' && (
        filteredBoq.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="w-5 h-5" />}
            title="No BOQ line items recorded."
            description="Add Bill of Quantities items to compare planned quantities, site measurements, and actual costs."
            action={canManageBoq ? <Button size="sm" onClick={() => setBoqOpen(true)}><Plus className="w-3.5 h-3.5" /> Add BOQ Item</Button> : undefined}
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">Bill of Quantities</h2>
                <p className="text-xs text-slate-500">Baseline quantities versus site-measured progress and actual cost.</p>
              </div>
              <FileSpreadsheet className="w-4 h-4 text-slate-400" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Code</th>
                    <th className="text-left px-5 py-3 font-medium">Section & Description</th>
                    <th className="text-left px-5 py-3 font-medium">Project</th>
                    <th className="text-right px-5 py-3 font-medium">Planned</th>
                    <th className="text-right px-5 py-3 font-medium">Measured</th>
                    <th className="text-right px-5 py-3 font-medium">Unit Rate</th>
                    <th className="text-right px-5 py-3 font-medium">Planned Total</th>
                    <th className="text-right px-5 py-3 font-medium">Actual Cost</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredBoq.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">{item.itemCode}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{item.description}</div>
                        <div className="text-xs text-slate-500">{item.section}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">{item.projectName}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {item.plannedQty} {item.unit}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {item.measuredQty} {item.unit}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatCurrency(item.unitRate, company.currency)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs font-medium text-slate-900 whitespace-nowrap">
                        {formatCurrency(item.plannedTotal, company.currency)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatCurrency(item.actualCost, company.currency)}
                      </td>
                      <td className="px-5 py-3">
                        <StatusText status={item.status === 'overrun' ? 'at_risk' : item.status === 'on_track' ? 'active' : 'pending'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'measurements' && (
        filteredMeasurements.length === 0 ? (
          <EmptyState
            icon={<Ruler className="w-5 h-5" />}
            title="No site measurements logged."
            description="Record dimensioned site take-offs linked to BOQ items."
            action={canManageBoq ? <Button size="sm" onClick={() => setMeasOpen(true)}><Ruler className="w-3.5 h-3.5" /> Log Measurement</Button> : undefined}
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">Site Measurement Sheets (Take-off)</h2>
              <p className="text-xs text-slate-500">Dimensioned quantities linked to BOQ items awaiting verification or certification.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Reference</th>
                    <th className="text-left px-5 py-3 font-medium">BOQ Code</th>
                    <th className="text-left px-5 py-3 font-medium">Description & Dimensions</th>
                    <th className="text-right px-5 py-3 font-medium">Quantity</th>
                    <th className="text-left px-5 py-3 font-medium">Measured By</th>
                    <th className="text-left px-5 py-3 font-medium">Date</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredMeasurements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700">{m.reference}</td>
                      <td className="px-5 py-3 font-mono text-xs text-blue-700">{m.boqCode}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{m.description}</div>
                        <div className="text-xs text-slate-500 font-mono">{m.dimensionSpec}</div>
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-900 whitespace-nowrap">
                        {m.quantity} {m.unit}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{m.measuredBy}</td>
                      <td className="px-5 py-3 text-xs font-mono text-slate-500">{m.date}</td>
                      <td className="px-5 py-3">
                        <StatusText status={m.status === 'verified' ? 'approved' : m.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'estimation' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <Panel className="p-5 lg:col-span-3 space-y-4">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-blue-700" />
              <h2 className="font-display text-base font-semibold text-slate-900">Quick Cost Estimation Calculator</h2>
            </div>
            <p className="text-xs text-slate-600">
              Select a verified unit rate build-up from the company rate library and adjust quantity and contingency percentage.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <FormField label="Work Item / Rate Code">
                <select value={estTrade} onChange={(e) => setEstTrade(e.target.value)} className={inputClass}>
                  {rateAnalysis.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} — {r.trade}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label={`Quantity (${selectedRate?.unit || 'unit'})`}>
                <input type="number" min="0" value={estQty} onChange={(e) => setEstQty(e.target.value)} className={inputClass} />
              </FormField>
              <FormField label="Contingency (%)">
                <input type="number" min="0" max="50" value={estContingency} onChange={(e) => setEstContingency(e.target.value)} className={inputClass} />
              </FormField>
            </div>
            {selectedRate && (
              <div className="border-t border-slate-200 pt-4 text-sm space-y-2">
                <div className="font-medium text-slate-900">{selectedRate.description}</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500">Material / {selectedRate.unit}</div>
                    <div className="font-mono tabular-nums font-medium text-slate-900">{formatCurrency(selectedRate.materialCost, company.currency)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Labor / {selectedRate.unit}</div>
                    <div className="font-mono tabular-nums font-medium text-slate-900">{formatCurrency(selectedRate.laborCost, company.currency)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Equipment / {selectedRate.unit}</div>
                    <div className="font-mono tabular-nums font-medium text-slate-900">{formatCurrency(selectedRate.equipmentCost, company.currency)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Overhead & Margin</div>
                    <div className="font-mono tabular-nums font-medium text-slate-900">{selectedRate.overheadPct}%</div>
                  </div>
                </div>
              </div>
            )}
          </Panel>
          <Panel className="p-5 lg:col-span-2 flex flex-col justify-between bg-slate-50/70">
            <div>
              <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">Preliminary Estimate</div>
              <div className="font-display text-3xl font-semibold tabular-nums text-slate-900 mt-2">
                {formatCurrency(calcTotal, company.currency)}
              </div>
              <div className="mt-4 space-y-2 text-xs text-slate-600 border-t border-slate-200 pt-3">
                <div className="flex justify-between">
                  <span>Base Cost</span>
                  <span className="font-mono tabular-nums">{formatCurrency(calcBase, company.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Contingency ({estContingency || 0}%)</span>
                  <span className="font-mono tabular-nums">{formatCurrency(calcTotal - calcBase, company.currency)}</span>
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-500 mt-5">
              Indicative frontend calculation. Engineer sign-off and live supplier quotations are required before tender submission.
            </p>
          </Panel>
        </div>
      )}

      {tab === 'rates' && (
        rateAnalysis.length === 0 ? (
          <EmptyState
            icon={<Calculator className="w-5 h-5" />}
            title="No unit rate build-ups loaded."
            description="Composite trade rates for materials, labor, equipment, and overhead load from GET /api/qs/rate-analysis."
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">Unit Rate Analysis Library</h2>
              <p className="text-xs text-slate-500">Composite trade build-ups combining materials, labor, plant, and overheads.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Code</th>
                    <th className="text-left px-5 py-3 font-medium">Trade & Description</th>
                    <th className="text-left px-5 py-3 font-medium">Unit</th>
                    <th className="text-right px-5 py-3 font-medium">Material</th>
                    <th className="text-right px-5 py-3 font-medium">Labor</th>
                    <th className="text-right px-5 py-3 font-medium">Equipment</th>
                    <th className="text-right px-5 py-3 font-medium">OH%</th>
                    <th className="text-right px-5 py-3 font-medium">All-In Rate</th>
                    <th className="text-left px-5 py-3 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rateAnalysis.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700">{r.code}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{r.description}</div>
                        <div className="text-xs text-slate-500">{r.trade}</div>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600">{r.unit}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{formatCurrency(r.materialCost, company.currency)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{formatCurrency(r.laborCost, company.currency)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{formatCurrency(r.equipmentCost, company.currency)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{r.overheadPct}%</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-900">
                        {formatCurrency(r.totalRate, company.currency)}
                      </td>
                      <td className="px-5 py-3 text-xs font-mono text-slate-500">{r.lastUpdated}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'cost-control' && (
        filteredBoq.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="w-5 h-5" />}
            title="No cost variance data yet."
            description="Planned vs actual cost charts populate once BOQ items are recorded."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Panel className="p-5 lg:col-span-2">
              <h2 className="font-display text-base font-semibold text-slate-900 mb-1">Planned vs. Actual by BOQ Item</h2>
              <p className="text-xs text-slate-500 mb-4">Tracks commercial variance across key packages.</p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={costControlChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip formatter={(v) => formatCurrency(Number(v ?? 0), company.currency)} />
                    <Bar dataKey="Planned" fill="#94A3B8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Actual" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel className="p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">Variance Watchlist</h2>
              {filteredBoq.map((b) => {
                const pct = b.plannedTotal > 0 ? Math.round((b.actualCost / b.plannedTotal) * 100) : 0;
                return (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 truncate pr-2">{b.itemCode} · {b.section}</span>
                      <span className="font-mono tabular-nums text-slate-600">{pct}%</span>
                    </div>
                    <ProgressBar value={pct} tone={pct > 100 ? 'critical' : pct > 85 ? 'warning' : 'brand'} />
                  </div>
                );
              })}
            </Panel>
          </div>
        )
      )}

      {tab === 'valuations' && (
        filteredValuations.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="w-5 h-5" />}
            title="No interim valuations created."
            description="Draft interim payment certificates (IPCs) to track gross work, retention, and net certified amounts."
            action={canManageValuations ? <Button size="sm" onClick={() => setValOpen(true)}><Plus className="w-3.5 h-3.5" /> Draft Valuation</Button> : undefined}
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">Interim Payment Valuations (IPCs)</h2>
              <p className="text-xs text-slate-500">Gross work done less retention and previous certificates equals net certified value.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Certificate</th>
                    <th className="text-left px-5 py-3 font-medium">Project & Period</th>
                    <th className="text-right px-5 py-3 font-medium">Gross Work</th>
                    <th className="text-right px-5 py-3 font-medium">Retention</th>
                    <th className="text-right px-5 py-3 font-medium">Prev. Certified</th>
                    <th className="text-right px-5 py-3 font-medium">Net Certified</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredValuations.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700">{v.certificateNo}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{v.projectName}</div>
                        <div className="text-xs text-slate-500">{v.period}</div>
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{formatCurrency(v.grossWorkDone, company.currency)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-amber-700">-{formatCurrency(v.retentionAmount, company.currency)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{formatCurrency(v.previousCertified, company.currency)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-900">
                        {formatCurrency(v.netCertified, company.currency)}
                      </td>
                      <td className="px-5 py-3">
                        <StatusText status={v.status === 'certified' ? 'approved' : v.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'variations' && (
        filteredVariations.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="w-5 h-5" />}
            title="No variation orders submitted."
            description="Scope changes and cost/schedule variations will appear here for approval tracking."
            action={canManageVariations ? <Button size="sm" onClick={() => setVoOpen(true)}><Plus className="w-3.5 h-3.5" /> Submit Variation</Button> : undefined}
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">Variation Orders & Scope Changes</h2>
              <p className="text-xs text-slate-500">All newly submitted variations automatically route to the Approvals center.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">VO No.</th>
                    <th className="text-left px-5 py-3 font-medium">Title & Reason</th>
                    <th className="text-left px-5 py-3 font-medium">Project</th>
                    <th className="text-right px-5 py-3 font-medium">Cost Impact</th>
                    <th className="text-right px-5 py-3 font-medium">Schedule</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredVariations.map((vo) => (
                    <tr key={vo.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">{vo.voNumber}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{vo.title}</div>
                        <div className="text-xs text-slate-500">{vo.reason}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">{vo.projectName}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs font-medium text-slate-900 whitespace-nowrap">
                        {formatCurrency(vo.costImpact, company.currency)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        +{vo.scheduleImpactDays} days
                      </td>
                      <td className="px-5 py-3">
                        <StatusText status={vo.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {/* Modals */}
      <Modal open={boqOpen} onClose={() => setBoqOpen(false)} title="Add BOQ Line Item" subtitle="Add a billable quantity item to the commercial baseline.">
        <form onSubmit={submitBoq} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Item Code" required>
              <input required value={boqForm.itemCode} onChange={(e) => setBoqForm({ ...boqForm, itemCode: e.target.value })} placeholder="BOQ-3.4" className={inputClass} />
            </FormField>
            <FormField label="Project" required>
              <select value={boqForm.projectId} onChange={(e) => setBoqForm({ ...boqForm, projectId: e.target.value })} className={inputClass}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Section" required>
              <input required value={boqForm.section} onChange={(e) => setBoqForm({ ...boqForm, section: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Unit" required>
              <input required value={boqForm.unit} onChange={(e) => setBoqForm({ ...boqForm, unit: e.target.value })} placeholder="m3, ton, m2" className={inputClass} />
            </FormField>
          </div>
          <FormField label="Description" required>
            <input required value={boqForm.description} onChange={(e) => setBoqForm({ ...boqForm, description: e.target.value })} className={inputClass} />
          </FormField>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <FormField label="Planned Qty">
              <input type="number" min="0" value={boqForm.plannedQty} onChange={(e) => setBoqForm({ ...boqForm, plannedQty: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Measured Qty">
              <input type="number" min="0" value={boqForm.measuredQty} onChange={(e) => setBoqForm({ ...boqForm, measuredQty: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Unit Rate">
              <input type="number" min="0" value={boqForm.unitRate} onChange={(e) => setBoqForm({ ...boqForm, unitRate: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Actual Cost">
              <input type="number" min="0" value={boqForm.actualCost} onChange={(e) => setBoqForm({ ...boqForm, actualCost: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setBoqOpen(false)}>Cancel</Button>
            <Button type="submit">Save BOQ Item</Button>
          </div>
        </form>
      </Modal>

      <Modal open={measOpen} onClose={() => setMeasOpen(false)} title="Log Site Measurement" subtitle="Record field take-off linked to a BOQ item.">
        <form onSubmit={submitMeasurement} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Project">
              <select value={measForm.projectId} onChange={(e) => setMeasForm({ ...measForm, projectId: e.target.value })} className={inputClass}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="BOQ Code" required>
              <input required value={measForm.boqCode} onChange={(e) => setMeasForm({ ...measForm, boqCode: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <FormField label="Description" required>
            <input required value={measForm.description} onChange={(e) => setMeasForm({ ...measForm, description: e.target.value })} className={inputClass} />
          </FormField>
          <FormField label="Dimension Spec" required>
            <input required value={measForm.dimensionSpec} onChange={(e) => setMeasForm({ ...measForm, dimensionSpec: e.target.value })} placeholder="e.g. 24m x 12m x 0.3m" className={inputClass} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Quantity" required>
              <input required type="number" min="0" value={measForm.quantity} onChange={(e) => setMeasForm({ ...measForm, quantity: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Unit" required>
              <input required value={measForm.unit} onChange={(e) => setMeasForm({ ...measForm, unit: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setMeasOpen(false)}>Cancel</Button>
            <Button type="submit">Record Measurement</Button>
          </div>
        </form>
      </Modal>

      <Modal open={valOpen} onClose={() => setValOpen(false)} title="Draft Interim Valuation" subtitle="Calculate net certified value after retention and prior IPCs.">
        <form onSubmit={submitValuation} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Project">
              <select value={valForm.projectId} onChange={(e) => setValForm({ ...valForm, projectId: e.target.value })} className={inputClass}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Valuation Period" required>
              <input required value={valForm.period} onChange={(e) => setValForm({ ...valForm, period: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Gross Work Done">
              <input type="number" min="0" value={valForm.grossWorkDone} onChange={(e) => setValForm({ ...valForm, grossWorkDone: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Retention">
              <input type="number" min="0" value={valForm.retentionAmount} onChange={(e) => setValForm({ ...valForm, retentionAmount: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Previous Certified">
              <input type="number" min="0" value={valForm.previousCertified} onChange={(e) => setValForm({ ...valForm, previousCertified: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setValOpen(false)}>Cancel</Button>
            <Button type="submit">Create Draft IPC</Button>
          </div>
        </form>
      </Modal>

      <Modal open={voOpen} onClose={() => setVoOpen(false)} title="Submit Variation Order" subtitle="Routes automatically to CEO / Project Manager approvals.">
        <form onSubmit={submitVo} className="space-y-4">
          <FormField label="Project">
            <select value={voForm.projectId} onChange={(e) => setVoForm({ ...voForm, projectId: e.target.value })} className={inputClass}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Variation Title" required>
            <input required value={voForm.title} onChange={(e) => setVoForm({ ...voForm, title: e.target.value })} className={inputClass} />
          </FormField>
          <FormField label="Reason / Justification" required>
            <textarea required rows={3} value={voForm.reason} onChange={(e) => setVoForm({ ...voForm, reason: e.target.value })} className={inputClass} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Cost Impact" required>
              <input required type="number" value={voForm.costImpact} onChange={(e) => setVoForm({ ...voForm, costImpact: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Schedule Impact (Days)">
              <input type="number" value={voForm.scheduleImpactDays} onChange={(e) => setVoForm({ ...voForm, scheduleImpactDays: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setVoOpen(false)}>Cancel</Button>
            <Button type="submit">Submit for Approval</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
