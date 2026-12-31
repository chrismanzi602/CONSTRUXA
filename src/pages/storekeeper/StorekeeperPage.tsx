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
import {
  AlertTriangle,
  PackageCheck,
  PackageMinus,
  Plus,
  Repeat,
  Warehouse,
} from 'lucide-react';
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

const VALID_TABS = new Set(['inventory', 'receipts', 'issues', 'transfers', 'requests', 'monitoring', 'reports']);

export const StorekeeperPage: React.FC = () => {
  const {
    materials,
    stockMovements,
    warehouses,
    damagedMaterials,
    materialRequests,
    projects,
    company,
    currentUser,
    hasPermission,
    pushToast,
    recordStockMovement,
    addDamagedMaterial,
    addMaterialRequest,
  } = useApp();

  const canManageStock = hasPermission('warehouse.manage') || hasPermission('materials.manage_stock');
  const canRequestMaterial = hasPermission('procurement.request_material') || hasPermission('warehouse.manage') || hasPermission('materials.manage_stock');

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<string>(initialTab && VALID_TABS.has(initialTab) ? initialTab : 'inventory');

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q && VALID_TABS.has(q) && q !== tab) setTab(q);
  }, [searchParams, tab]);

  const changeTab = (next: string) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const [movOpen, setMovOpen] = useState(false);
  const [movType, setMovType] = useState<'receipt' | 'issuance' | 'transfer'>('receipt');
  const [dmgOpen, setDmgOpen] = useState(false);
  const [reqOpen, setReqOpen] = useState(false);

  const [movForm, setMovForm] = useState({
    materialId: materials[0]?.id || '',
    quantity: '10',
    projectName: projects[0]?.name || 'Central Store',
    fromLocation: 'Main Yard',
    toLocation: 'Site Store B',
    reference: '',
  });

  const [dmgForm, setDmgForm] = useState({
    materialName: materials[0]?.name || '',
    sku: materials[0]?.sku || '',
    quantity: '',
    unit: materials[0]?.unit || 'units',
    warehouseName: warehouses[0]?.name || 'Main Depot',
    cause: '',
  });

  const [reqForm, setReqForm] = useState({
    projectId: projects[0]?.id || '',
    materialName: '',
    specification: '',
    quantity: '',
    unit: 'bags',
    neededBy: '',
    estimatedTotal: '',
    notes: '',
  });

  const lowStock = useMemo(
    () => materials.filter((m) => m.availableQty <= m.reorderLevel),
    [materials]
  );

  const totalInventoryValue = useMemo(
    () => materials.reduce((sum, m) => sum + m.availableQty * m.unitEstimate, 0),
    [materials]
  );

  const openMovModal = (type: 'receipt' | 'issuance' | 'transfer') => {
    setMovType(type);
    setMovOpen(true);
  };

  const effectiveMaterialId = materials.some((m) => m.id === movForm.materialId) ? movForm.materialId : materials[0]?.id || '';
  const effectiveReqProjectId = projects.some((p) => p.id === reqForm.projectId) ? reqForm.projectId : projects[0]?.id || '';
  const effectiveWarehouseName = warehouses.some((w) => w.name === dmgForm.warehouseName) ? dmgForm.warehouseName : warehouses[0]?.name || 'Main Depot';

  const submitMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const mat = materials.find((m) => m.id === effectiveMaterialId);
    if (!mat) {
      pushToast('Material required', 'Add material SKUs to inventory before recording a movement.', 'warning');
      return;
    }
    recordStockMovement({
      materialId: mat.id,
      materialName: mat.name,
      type: movType,
      quantity: Number(movForm.quantity) || 0,
      unit: mat.unit,
      projectName: movForm.projectName,
      fromLocation: movType === 'transfer' ? movForm.fromLocation : undefined,
      toLocation: movType === 'transfer' ? movForm.toLocation : undefined,
      recordedBy: currentUser?.name || 'Storekeeper',
      reference: movForm.reference || `${movType.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
    });
    setMovOpen(false);
    setMovForm({ ...movForm, reference: '' });
  };

  const submitDamage = (e: React.FormEvent) => {
    e.preventDefault();
    addDamagedMaterial({
      materialName: dmgForm.materialName,
      sku: dmgForm.sku,
      quantity: Number(dmgForm.quantity) || 1,
      unit: dmgForm.unit,
      warehouseName: effectiveWarehouseName,
      cause: dmgForm.cause,
      reportedBy: currentUser?.name || 'Storekeeper',
      status: 'quarantined',
    });
    setDmgOpen(false);
    setDmgForm({ ...dmgForm, cause: '' });
  };

  const submitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === effectiveReqProjectId);
    if (!proj) {
      pushToast('Project required', 'Create or assign a project before submitting a stock request.', 'warning');
      return;
    }
    addMaterialRequest({
      projectId: proj.id,
      projectName: proj.name,
      requestedBy: currentUser?.name || 'Storekeeper',
      materialName: reqForm.materialName,
      specification: reqForm.specification,
      quantity: Number(reqForm.quantity) || 1,
      unit: reqForm.unit,
      neededBy: reqForm.neededBy,
      estimatedTotal: Number(reqForm.estimatedTotal) || 0,
      notes: reqForm.notes,
    });
    setReqOpen(false);
    setReqForm({ ...reqForm, materialName: '', specification: '', notes: '' });
  };

  const stockChart = useMemo(
    () =>
      materials.slice(0, 8).map((m) => ({
        name: m.sku,
        Available: m.availableQty,
        Reorder: m.reorderLevel,
      })),
    [materials]
  );

  const receipts = stockMovements.filter((s) => s.type === 'receipt');
  const issues = stockMovements.filter((s) => s.type === 'issuance' || s.type === 'consumption');
  const transfers = stockMovements.filter((s) => s.type === 'transfer');

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Warehouse & Inventory Control"
        subtitle="Track multi-site stock levels, goods receipts, material issues, transfers, stock requests, and damaged stock quarantine."
        action={
          <>
            {canManageStock && (
              <>
                <Button variant="outline" size="sm" onClick={() => openMovModal('receipt')}>
                  <PackageCheck className="w-3.5 h-3.5" /> Record Receipt
                </Button>
                <Button variant="outline" size="sm" onClick={() => openMovModal('issuance')}>
                  <PackageMinus className="w-3.5 h-3.5" /> Issue Material
                </Button>
                <Button variant="outline" size="sm" onClick={() => openMovModal('transfer')}>
                  <Repeat className="w-3.5 h-3.5" /> Transfer Stock
                </Button>
              </>
            )}
            {canRequestMaterial && (
              <Button size="sm" onClick={() => setReqOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Stock Request
              </Button>
            )}
          </>
        }
      />

      <IntegrationNoticeBanner message="Authoritative stock balances, barcode scanning, and multi-depot reconciliation connect via /api/inventory/* endpoints." />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Estimated Stock Value" value={formatCurrency(totalInventoryValue, company.currency)} note={`${materials.length} active SKUs`} />
        <MetricTile label="Active Warehouses" value={String(warehouses.length)} note="Central & site depots" />
        <MetricTile
          label="Low-Stock Alerts"
          value={String(lowStock.length)}
          note={lowStock.length > 0 ? 'At or below reorder level' : 'All healthy'}
          tone={lowStock.length > 0 ? 'critical' : 'positive'}
        />
        <MetricTile
          label="Damaged / Quarantined"
          value={String(damagedMaterials.length)}
          note="Pending claim or write-off"
          tone={damagedMaterials.length > 0 ? 'warning' : 'default'}
        />
      </div>

      <FilterTabs
        active={tab}
        onChange={changeTab}
        tabs={[
          { id: 'inventory', label: 'Inventory', count: materials.length },
          { id: 'receipts', label: 'Material Receipts', count: receipts.length },
          { id: 'issues', label: 'Material Issues', count: issues.length },
          { id: 'transfers', label: 'Stock Transfers', count: transfers.length },
          { id: 'requests', label: 'Stock Requests', count: materialRequests.length },
          { id: 'monitoring', label: 'Stock Monitoring', count: lowStock.length + damagedMaterials.length },
          { id: 'reports', label: 'Stock Reports' },
        ]}
      />

      {tab === 'inventory' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {warehouses.map((w) => (
              <Panel key={w.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-medium text-sm text-slate-900">{w.name}</div>
                    <div className="text-xs text-slate-500">{w.location} · {w.managerName}</div>
                  </div>
                  <Warehouse className="w-4 h-4 text-slate-400" />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">{w.skuCount} SKUs stored</span>
                  <span className="font-mono tabular-nums font-medium text-slate-800">{w.capacityPercent}% full</span>
                </div>
                <ProgressBar value={w.capacityPercent} tone={w.capacityPercent > 85 ? 'warning' : 'brand'} />
              </Panel>
            ))}
          </div>

          {materials.length === 0 ? (
            <EmptyState
              icon={<Warehouse className="w-5 h-5" />}
              title="Your material inventory is currently empty."
              description="Record goods receipts or connect warehouse inventory endpoints to track SKU quantities and reorder thresholds."
              action={
                canManageStock ? (
                  <Button variant="outline" onClick={() => openMovModal('receipt')}>
                    <PackageCheck className="w-4 h-4" /> Record Receipt
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Panel className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                    <tr>
                      <th className="text-left px-5 py-3 font-medium">SKU</th>
                      <th className="text-left px-5 py-3 font-medium">Material & Spec</th>
                      <th className="text-left px-5 py-3 font-medium">Location</th>
                      <th className="text-right px-5 py-3 font-medium">Available</th>
                      <th className="text-right px-5 py-3 font-medium">Reorder Level</th>
                      <th className="text-right px-5 py-3 font-medium">Unit Value</th>
                      <th className="text-left px-5 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {materials.map((m) => {
                      const isLow = m.availableQty <= m.reorderLevel;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-mono text-xs text-slate-700">{m.sku}</td>
                          <td className="px-5 py-3">
                            <div className="font-medium text-slate-900">{m.name}</div>
                            <div className="text-xs text-slate-500">{m.category} · {m.specification}</div>
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-600">{m.location}</td>
                          <td className="px-5 py-3 text-right font-mono tabular-nums text-xs font-medium text-slate-900 whitespace-nowrap">
                            {m.availableQty} {m.unit}
                          </td>
                          <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                            {m.reorderLevel} {m.unit}
                          </td>
                          <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                            {formatCurrency(m.unitEstimate, company.currency)}
                          </td>
                          <td className="px-5 py-3">
                            <StatusText status={isLow ? 'critical' : 'in_stock'} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      )}

      {(tab === 'receipts' || tab === 'issues' || tab === 'transfers') && (
        (tab === 'receipts' ? receipts : tab === 'issues' ? issues : transfers).length === 0 ? (
          <EmptyState
            icon={<Warehouse className="w-5 h-5" />}
            title={`No ${tab === 'receipts' ? 'material receipts' : tab === 'issues' ? 'material issues' : 'stock transfers'} recorded.`}
            description="Warehouse ledger entries appear here once logged and confirmed by the backend."
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                {tab === 'receipts' ? 'Goods Received Ledger' : tab === 'issues' ? 'Material Issues & Consumption' : 'Inter-Warehouse Stock Transfers'}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Reference</th>
                    <th className="text-left px-5 py-3 font-medium">Material</th>
                    <th className="text-right px-5 py-3 font-medium">Quantity</th>
                    <th className="text-left px-5 py-3 font-medium">{tab === 'transfers' ? 'Route' : 'Project / Site'}</th>
                    <th className="text-left px-5 py-3 font-medium">Recorded By</th>
                    <th className="text-left px-5 py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(tab === 'receipts' ? receipts : tab === 'issues' ? issues : transfers).map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700">{s.reference}</td>
                      <td className="px-5 py-3 font-medium text-slate-900">{s.materialName}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-slate-900 whitespace-nowrap">
                        {s.quantity} {s.unit}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {tab === 'transfers' ? `${s.fromLocation || 'Depot'} → ${s.toLocation || s.projectName}` : s.projectName}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{s.recordedBy}</td>
                      <td className="px-5 py-3 text-xs font-mono text-slate-500">{s.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'requests' && (
        materialRequests.length === 0 ? (
          <EmptyState
            icon={<Warehouse className="w-5 h-5" />}
            title="No procurement requests yet."
            description="Requests submitted here route directly to Project Manager and Procurement approvals."
            action={
              canRequestMaterial ? (
                <Button size="sm" onClick={() => setReqOpen(true)}>
                  <Plus className="w-3.5 h-3.5" /> Stock Request
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">Material & Replenishment Requests</h2>
              <p className="text-xs text-slate-500">Requests submitted here route directly to Project Manager / Procurement approvals.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Code</th>
                    <th className="text-left px-5 py-3 font-medium">Material</th>
                    <th className="text-left px-5 py-3 font-medium">Project</th>
                    <th className="text-right px-5 py-3 font-medium">Qty</th>
                    <th className="text-left px-5 py-3 font-medium">Needed By</th>
                    <th className="text-left px-5 py-3 font-medium">Stage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {materialRequests.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700">{r.code}</td>
                      <td className="px-5 py-3 font-medium text-slate-900">{r.materialName}</td>
                      <td className="px-5 py-3 text-xs text-slate-600">{r.projectName}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{r.quantity} {r.unit}</td>
                      <td className="px-5 py-3 text-xs font-mono text-slate-500">{r.neededBy}</td>
                      <td className="px-5 py-3"><StatusText status={r.stage} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'monitoring' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-700" />
                <h2 className="font-display text-base font-semibold text-slate-900">Reorder Threshold Alerts</h2>
              </div>
            </div>
            <div className="divide-y divide-slate-200">
              {lowStock.length === 0 ? (
                <div className="p-6 text-sm text-slate-500">All SKUs are above reorder thresholds.</div>
              ) : (
                lowStock.map((m) => (
                  <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-slate-900">{m.name}</div>
                      <div className="text-xs text-slate-500">{m.location} · SKU {m.sku}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-mono tabular-nums font-semibold text-red-700">{m.availableQty} {m.unit}</div>
                      <div className="text-xs text-slate-500">Min: {m.reorderLevel}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">Damaged / Quarantined Stock</h2>
              {canManageStock && (
                <Button variant="outline" size="sm" onClick={() => setDmgOpen(true)}>
                  <Plus className="w-3.5 h-3.5" /> Log Damage
                </Button>
              )}
            </div>
            <div className="divide-y divide-slate-200">
              {damagedMaterials.length === 0 ? (
                <div className="p-6 text-sm text-slate-500">No damaged or quarantined stock items recorded.</div>
              ) : (
                damagedMaterials.map((d) => (
                  <div key={d.id} className="px-5 py-3 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-slate-900">{d.materialName} ({d.quantity} {d.unit})</div>
                      <div className="text-xs text-slate-500">{d.warehouseName} · {d.cause}</div>
                    </div>
                    <StatusText status={d.status === 'quarantined' ? 'pending' : d.status === 'claim_pending' ? 'at_risk' : 'delayed'} />
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'reports' && (
        stockChart.length === 0 ? (
          <EmptyState
            icon={<Warehouse className="w-5 h-5" />}
            title="Your material inventory is currently empty."
            description="Stock reconciliation charts populate once material SKUs are registered in your depots."
          />
        ) : (
          <Panel className="p-5">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-1">Stock Available vs. Reorder Level</h2>
            <p className="text-xs text-slate-500 mb-4">Reconciliation snapshot across top tracked SKUs.</p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stockChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(v) => Number(v ?? 0).toLocaleString()} />
                  <Bar dataKey="Available" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Reorder" fill="#D97706" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        )
      )}

      {/* Modals */}
      <Modal
        open={movOpen}
        onClose={() => setMovOpen(false)}
        title={movType === 'receipt' ? 'Record Material Receipt' : movType === 'issuance' ? 'Issue Material to Site' : 'Transfer Stock'}
      >
        <form onSubmit={submitMovement} className="space-y-4">
          {materials.length === 0 && (
            <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
              No material SKUs are registered yet. Add inventory SKUs via the backend before recording movements.
            </div>
          )}
          <FormField label="Material" required>
            <select value={effectiveMaterialId} disabled={materials.length === 0} onChange={(e) => setMovForm({ ...movForm, materialId: e.target.value })} className={inputClass}>
              {materials.length === 0 && <option value="">No materials available</option>}
              {materials.map((m) => (
                <option key={m.id} value={m.id}>{m.sku} — {m.name} ({m.availableQty} {m.unit})</option>
              ))}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Quantity" required>
              <input required type="number" min="1" value={movForm.quantity} onChange={(e) => setMovForm({ ...movForm, quantity: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Reference / GRN">
              <input value={movForm.reference} onChange={(e) => setMovForm({ ...movForm, reference: e.target.value })} placeholder="GRN-..." className={inputClass} />
            </FormField>
          </div>
          {movType === 'transfer' ? (
            <div className="grid grid-cols-2 gap-4">
              <FormField label="From Location">
                <input value={movForm.fromLocation} onChange={(e) => setMovForm({ ...movForm, fromLocation: e.target.value })} className={inputClass} />
              </FormField>
              <FormField label="To Location">
                <input value={movForm.toLocation} onChange={(e) => setMovForm({ ...movForm, toLocation: e.target.value })} className={inputClass} />
              </FormField>
            </div>
          ) : (
            <FormField label="Project / Site">
              <select value={movForm.projectName} onChange={(e) => setMovForm({ ...movForm, projectName: e.target.value })} className={inputClass}>
                {projects.map((p) => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
                <option value="Central Store">Central Store</option>
              </select>
            </FormField>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setMovOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={materials.length === 0}>Confirm Movement</Button>
          </div>
        </form>
      </Modal>

      <Modal open={dmgOpen} onClose={() => setDmgOpen(false)} title="Log Damaged or Defective Stock">
        <form onSubmit={submitDamage} className="space-y-4">
          <FormField label="Material Name" required>
            <input required value={dmgForm.materialName} onChange={(e) => setDmgForm({ ...dmgForm, materialName: e.target.value })} className={inputClass} />
          </FormField>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="SKU">
              <input value={dmgForm.sku} onChange={(e) => setDmgForm({ ...dmgForm, sku: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Quantity">
              <input type="number" min="1" value={dmgForm.quantity} onChange={(e) => setDmgForm({ ...dmgForm, quantity: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Unit">
              <input value={dmgForm.unit} onChange={(e) => setDmgForm({ ...dmgForm, unit: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <FormField label="Warehouse">
            <select value={dmgForm.warehouseName} onChange={(e) => setDmgForm({ ...dmgForm, warehouseName: e.target.value })} className={inputClass}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.name}>{w.name}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Cause / Inspection Note" required>
            <textarea required rows={2} value={dmgForm.cause} onChange={(e) => setDmgForm({ ...dmgForm, cause: e.target.value })} className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDmgOpen(false)}>Cancel</Button>
            <Button type="submit">Quarantine Item</Button>
          </div>
        </form>
      </Modal>

      <Modal open={reqOpen} onClose={() => setReqOpen(false)} title="Create Stock Replenishment Request">
        <form onSubmit={submitRequest} className="space-y-4">
          {projects.length === 0 && (
            <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
              No projects are available yet. Create or assign a project before submitting a stock request.
            </div>
          )}
          <FormField label="Project" required>
            <select value={effectiveReqProjectId} disabled={projects.length === 0} onChange={(e) => setReqForm({ ...reqForm, projectId: e.target.value })} className={inputClass}>
              {projects.length === 0 && <option value="">No projects available</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Material Name" required>
            <input required value={reqForm.materialName} onChange={(e) => setReqForm({ ...reqForm, materialName: e.target.value })} className={inputClass} />
          </FormField>
          <FormField label="Specification">
            <input value={reqForm.specification} onChange={(e) => setReqForm({ ...reqForm, specification: e.target.value })} className={inputClass} />
          </FormField>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Quantity">
              <input type="number" min="1" value={reqForm.quantity} onChange={(e) => setReqForm({ ...reqForm, quantity: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Unit">
              <input value={reqForm.unit} onChange={(e) => setReqForm({ ...reqForm, unit: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Est. Total">
              <input type="number" min="0" value={reqForm.estimatedTotal} onChange={(e) => setReqForm({ ...reqForm, estimatedTotal: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setReqOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={projects.length === 0}>Submit Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
