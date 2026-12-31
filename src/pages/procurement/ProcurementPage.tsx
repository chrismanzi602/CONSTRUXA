import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Package, Plus, Search, Truck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatCurrency } from '../../services/apiAdapter';
import { ProcurementStage } from '../../types/construxa';
import {
  Button,
  EmptyState,
  FilterTabs,
  FormField,
  inputClass,
  Modal,
  Panel,
  ProgressBar,
  SectionHeader,
  StatusText,
  WorkflowStepper,
} from '../../components/ui/Primitives';

const STAGES: { id: ProcurementStage; label: string }[] = [
  { id: 'requested', label: 'Requested' },
  { id: 'manager_approved', label: 'PM Approved' },
  { id: 'rfq_sent', label: 'RFQ Sent' },
  { id: 'quotes_received', label: 'Quotes' },
  { id: 'po_pending_approval', label: 'PO Approval' },
  { id: 'ordered', label: 'Ordered' },
  { id: 'in_transit', label: 'In Transit' },
  { id: 'received', label: 'Received' },
];

const VALID_TABS = new Set(['requests', 'quotes', 'pos', 'materials', 'deliveries', 'suppliers']);

export const ProcurementPage: React.FC<{ defaultTab?: string }> = ({ defaultTab = 'requests' }) => {
  const {
    projects,
    materials,
    stockMovements,
    materialRequests,
    quotations,
    purchaseOrders,
    suppliers,
    currentUser,
    hasPermission,
    pushToast,
    addMaterialRequest,
    createPurchaseOrder,
    updatePoDeliveryStatus,
    recordStockMovement,
  } = useApp();

  const canRequestMaterial = hasPermission('procurement.request_material');
  const canCreatePo = hasPermission('procurement.create_po');
  const canManageStock = hasPermission('materials.manage_stock') || hasPermission('warehouse.manage');

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState(initialTab && VALID_TABS.has(initialTab) ? initialTab : defaultTab);

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q && VALID_TABS.has(q) && q !== tab) setTab(q);
  }, [searchParams, tab]);

  const changeTab = (next: string) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const [reqModal, setReqModal] = useState(false);
  const [movModal, setMovModal] = useState(false);
  const [supQuery, setSupQuery] = useState('');

  const [reqForm, setReqForm] = useState({
    projectId: projects[0]?.id || '',
    materialName: '',
    specification: '',
    quantity: '',
    unit: 'Unit',
    neededBy: '',
    estimatedTotal: '',
    notes: '',
  });

  const [movForm, setMovForm] = useState({
    materialId: materials[0]?.id || '',
    type: 'consumption' as 'receipt' | 'issuance' | 'transfer' | 'consumption',
    quantity: '',
    projectName: projects[0]?.name || '',
    reference: '',
  });

  const effectiveProjectId = projects.some((x) => x.id === reqForm.projectId) ? reqForm.projectId : projects[0]?.id || '';
  const effectiveMaterialId = materials.some((m) => m.id === movForm.materialId) ? movForm.materialId : materials[0]?.id || '';

  const handleNewRequest = (e: React.FormEvent) => {
    e.preventDefault();
    const p = projects.find((x) => x.id === effectiveProjectId);
    if (!p) {
      pushToast('Project required', 'Create a project before submitting a material request.', 'warning');
      return;
    }
    addMaterialRequest({
      projectId: p.id,
      projectName: p.name,
      requestedBy: currentUser?.name || 'User',
      materialName: reqForm.materialName,
      specification: reqForm.specification,
      quantity: Number(reqForm.quantity) || 1,
      unit: reqForm.unit,
      neededBy: reqForm.neededBy,
      estimatedTotal: Number(reqForm.estimatedTotal) || 0,
      notes: reqForm.notes,
    });
    setReqModal(false);
  };

  const handleCreatePoFromQuote = (quoteId: string) => {
    const q = quotations.find((x) => x.id === quoteId);
    const req = materialRequests.find((r) => r.id === q?.requestId);
    const proj = projects.find((p) => p.id === req?.projectId);
    if (!q || !req || !proj) {
      pushToast('Cannot create PO', 'The linked quotation, requisition, or project could not be found.', 'warning');
      return;
    }
    createPurchaseOrder({
      requestId: req.id,
      projectId: proj.id,
      projectName: proj.name,
      supplierId: q.supplierId,
      supplierName: q.supplierName,
      materialSummary: `${q.materialName} (${q.specNotes.slice(0, 48)})`,
      quantity: q.quantity,
      unit: q.unit,
      unitPrice: q.unitPrice,
      deliveryCost: q.deliveryCost,
      totalAmount: q.totalPrice,
      deliveryLocation: proj.location,
      expectedDelivery: req.neededBy,
      createdBy: currentUser?.name || 'Procurement Officer',
    });
    changeTab('pos');
  };

  const activeSuppliers = suppliers.filter(
    (s) =>
      s.businessName.toLowerCase().includes(supQuery.toLowerCase()) ||
      s.categories.some((c) => c.toLowerCase().includes(supQuery.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Procurement, Materials & Suppliers"
        subtitle="Visual lifecycle tracker from material request through specification-aware quotation comparison, purchase orders, deliveries, and supplier directory."
        action={
          <>
            {canManageStock && (
              <Button variant="outline" onClick={() => setMovModal(true)}>Log Stock Movement</Button>
            )}
            {canRequestMaterial && (
              <Button onClick={() => setReqModal(true)}><Plus className="w-4 h-4" /> New Material Request</Button>
            )}
          </>
        }
      />

      <FilterTabs
        active={tab}
        onChange={changeTab}
        tabs={[
          { id: 'requests', label: 'Requisitions', count: materialRequests.length },
          { id: 'quotes', label: 'Quotations', count: quotations.length },
          { id: 'pos', label: 'Purchase Orders', count: purchaseOrders.length },
          { id: 'materials', label: 'Materials', count: materials.length },
          { id: 'deliveries', label: 'Deliveries', count: purchaseOrders.filter((p) => ['approved', 'in_transit', 'delivered'].includes(p.status)).length },
          { id: 'suppliers', label: 'Suppliers', count: suppliers.length },
        ]}
      />

      {tab === 'requests' && (
        materialRequests.length === 0 ? (
          <EmptyState
            icon={<Package className="w-5 h-5" />}
            title="No procurement requests yet."
            description="Submit a material requisition to start approvals, RFQs, quotation comparisons, and purchase order tracking."
            action={
              canRequestMaterial ? (
                <Button onClick={() => setReqModal(true)}>
                  <Plus className="w-4 h-4" /> New Material Request
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-4">
            {materialRequests.map((mr) => {
              const stageIdx = Math.max(0, STAGES.findIndex((s) => s.id === mr.stage));
              return (
                <Panel key={mr.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                    <div>
                      <div className="font-mono text-xs text-slate-500">{mr.code} · {mr.projectName} · Requested {mr.createdAt}</div>
                      <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">{mr.materialName} — {mr.quantity} {mr.unit}</h3>
                      <div className="text-xs text-slate-600 mt-0.5">{mr.specification}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold tabular-nums">{formatCurrency(mr.estimatedTotal)}</div>
                      <StatusText status={mr.stage} />
                    </div>
                  </div>
                  <WorkflowStepper steps={STAGES} currentIndex={stageIdx} />
                </Panel>
              );
            })}
          </div>
        )
      )}

      {tab === 'quotes' && (
        quotations.length === 0 ? (
          <EmptyState
            icon={<Package className="w-5 h-5" />}
            title="No supplier quotations received."
            description="Quotations submitted against active RFQs will appear here for specification-aware comparison."
          />
        ) : (
          <Panel className="p-5">
            <div className="mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900">Supplier Quotation Comparison</h2>
              <p className="text-xs text-slate-600 mt-1">
                CONSTRUXA never automatically selects the lowest price when specifications, availability, or delivery timelines differ.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[820px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                    <th className="p-3 font-medium">Supplier</th>
                    <th className="p-3 font-medium">Specification Match</th>
                    <th className="p-3 font-medium">Availability</th>
                    <th className="p-3 font-medium text-right">Unit</th>
                    <th className="p-3 font-medium text-right">Delivery</th>
                    <th className="p-3 font-medium text-right">Total Landed</th>
                    <th className="p-3 font-medium text-right">ETA</th>
                    <th className="p-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quotations.map((q) => (
                    <tr key={q.id}>
                      <td className="p-3">
                        <div className="font-medium text-slate-900">{q.supplierName}</div>
                        <div className="text-xs text-slate-500">Valid {q.validUntil} · {q.qualityCertification}</div>
                      </td>
                      <td className="p-3">
                        <StatusText status={q.specificationMatch} />
                        <div className="text-xs text-slate-600 mt-0.5 max-w-xs">{q.specNotes}</div>
                      </td>
                      <td className="p-3"><StatusText status={q.availability} /></td>
                      <td className="p-3 font-mono tabular-nums text-right">{formatCurrency(q.unitPrice)}</td>
                      <td className="p-3 font-mono tabular-nums text-right">{formatCurrency(q.deliveryCost)}</td>
                      <td className="p-3 font-mono tabular-nums text-right font-semibold">{formatCurrency(q.totalPrice)}</td>
                      <td className="p-3 font-mono tabular-nums text-right">{q.deliveryDays}d</td>
                      <td className="p-3 text-right">
                        {canCreatePo ? (
                          <Button size="sm" variant="outline" onClick={() => handleCreatePoFromQuote(q.id)}>
                            Draft PO
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">View only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'pos' && (
        purchaseOrders.length === 0 ? (
          <EmptyState
            icon={<Package className="w-5 h-5" />}
            title="No purchase orders created."
            description="Draft purchase orders from approved supplier quotations to track dispatch and receipt."
          />
        ) : (
          <div className="space-y-4">
            {purchaseOrders.map((po) => (
              <Panel key={po.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div>
                    <div className="font-mono text-xs text-slate-500">{po.poNumber} · {po.projectName} · Created by {po.createdBy}</div>
                    <h3 className="font-display text-base font-semibold text-slate-900">{po.materialSummary}</h3>
                    <div className="text-xs text-slate-600 mt-0.5">Supplier: {po.supplierName} · Deliver to {po.deliveryLocation} · Expected {po.expectedDelivery}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-base font-semibold tabular-nums">{formatCurrency(po.totalAmount)}</div>
                    <StatusText status={po.status} />
                  </div>
                </div>
                <ProgressBar value={po.deliveryProgress} tone={po.status === 'delivered' ? 'positive' : 'brand'} />
                <div className="mt-3 flex flex-wrap gap-2">
                  {po.status === 'approved' && canCreatePo && (
                    <Button size="sm" variant="outline" onClick={() => updatePoDeliveryStatus(po.id, 'in_transit', 40)}>Mark Dispatched</Button>
                  )}
                  {po.status === 'in_transit' && canManageStock && (
                    <Button size="sm" onClick={() => updatePoDeliveryStatus(po.id, 'delivered', 100)}>Confirm Receipt (GRN)</Button>
                  )}
                </div>
              </Panel>
            ))}
          </div>
        )
      )}

      {tab === 'deliveries' && (
        purchaseOrders.length === 0 ? (
          <EmptyState
            icon={<Truck className="w-5 h-5" />}
            title="No active or completed deliveries."
            description="Dispatched purchase orders and goods received milestones will appear here."
          />
        ) : (
          <Panel className="overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <Truck className="w-4 h-4 text-slate-500" />
              <h2 className="font-display text-base font-semibold text-slate-900">Active & Completed Deliveries</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {purchaseOrders.map((po) => (
                <div key={po.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-900">{po.poNumber} — {po.materialSummary}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{po.supplierName} → {po.deliveryLocation} · ETA {po.expectedDelivery}</div>
                    <div className="mt-2 max-w-md">
                      <ProgressBar value={po.deliveryProgress} tone={po.status === 'delivered' ? 'positive' : 'brand'} />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusText status={po.status} />
                    {po.status === 'approved' && canCreatePo && (
                      <Button size="sm" variant="outline" onClick={() => updatePoDeliveryStatus(po.id, 'in_transit', 50)}>Dispatch</Button>
                    )}
                    {po.status === 'in_transit' && canManageStock && (
                      <Button size="sm" onClick={() => updatePoDeliveryStatus(po.id, 'delivered', 100)}>Confirm Delivery</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        )
      )}

      {tab === 'materials' && (
        <div className="space-y-6">
          {materials.length === 0 ? (
            <EmptyState
              icon={<Package className="w-5 h-5" />}
              title="Your material inventory is currently empty."
              description="Inventory balances populate when goods receipts or stock movements are recorded by the backend."
              action={canManageStock ? <Button variant="outline" onClick={() => setMovModal(true)}>Log Stock Movement</Button> : undefined}
            />
          ) : (
            <Panel className="overflow-x-auto">
              <table className="w-full text-sm min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                    <th className="p-3 font-medium">SKU / Material</th>
                    <th className="p-3 font-medium">Category & Spec</th>
                    <th className="p-3 font-medium">Location</th>
                    <th className="p-3 font-medium text-right">Available</th>
                    <th className="p-3 font-medium text-right">Reorder At</th>
                    <th className="p-3 font-medium">Stock State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materials.map((m) => {
                    const low = m.availableQty <= m.reorderLevel;
                    return (
                      <tr key={m.id}>
                        <td className="p-3">
                          <div className="font-medium text-slate-900">{m.name}</div>
                          <div className="font-mono text-xs text-slate-500">{m.sku}</div>
                        </td>
                        <td className="p-3 text-xs text-slate-600">{m.category} · {m.specification}</td>
                        <td className="p-3 text-xs text-slate-700">{m.location}</td>
                        <td className="p-3 font-mono tabular-nums text-right font-semibold">{m.availableQty} {m.unit}</td>
                        <td className="p-3 font-mono tabular-nums text-right text-slate-500">{m.reorderLevel} {m.unit}</td>
                        <td className="p-3"><StatusText status={low ? 'at_risk' : 'in_stock'} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Panel>
          )}

          <Panel className="p-5">
            <h2 className="font-display text-base font-semibold mb-3">Recent Stock Movements</h2>
            {stockMovements.length === 0 ? (
              <p className="text-xs text-slate-500">No stock movements recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {stockMovements.map((sm) => (
                  <div key={sm.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                    <div>
                      <strong className="text-slate-900 uppercase font-mono mr-2">{sm.type}</strong>
                      {sm.materialName} — {sm.quantity} {sm.unit} ({sm.projectName})
                    </div>
                    <span className="text-slate-500 font-mono">{sm.reference} · {sm.date} · {sm.recordedBy}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="space-y-4">
          {suppliers.length > 0 && (
            <div className="relative max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={supQuery} onChange={(e) => setSupQuery(e.target.value)} placeholder="Search supplier or material category..." className="pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md w-full" />
            </div>
          )}
          {activeSuppliers.length === 0 ? (
            <EmptyState
              icon={<Truck className="w-5 h-5" />}
              title={suppliers.length === 0 ? 'No suppliers registered.' : 'No matching suppliers.'}
              description={
                suppliers.length === 0
                  ? 'Registered and verified suppliers will appear here once onboarded through the supplier directory API.'
                  : 'Try adjusting your search query.'
              }
              action={suppliers.length > 0 ? <Button variant="outline" onClick={() => setSupQuery('')}>Clear Search</Button> : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {activeSuppliers.map((sup) => (
                <Panel key={sup.id} className="p-5 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">{sup.businessName}</h3>
                      <div className="text-xs text-slate-500">{sup.location} · {sup.registrationNumber}</div>
                    </div>
                    <StatusText status={sup.verificationStatus} />
                  </div>
                  <p className="text-xs text-slate-600 mt-3">{sup.deliveryCapability}</p>
                  <div className="text-xs text-slate-700 mt-3 pt-3 border-t border-slate-100">
                    Categories: {sup.categories.join(' · ')}
                  </div>
                  <div className="text-xs text-slate-500 mt-2">
                    Contact: {sup.contactName} · {sup.phone}
                  </div>
                </Panel>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal open={reqModal} onClose={() => setReqModal(false)} title="Submit Material Request">
        <form onSubmit={handleNewRequest} className="space-y-4">
          {projects.length === 0 && (
            <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
              No projects are available yet. Create a project before submitting material requisitions.
            </div>
          )}
          <FormField label="Project" required>
            <select value={effectiveProjectId} disabled={projects.length === 0} onChange={(e) => setReqForm({ ...reqForm, projectId: e.target.value })} className={inputClass}>
              {projects.length === 0 && <option value="">No projects available</option>}
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </FormField>
          <FormField label="Material Name" required><input required value={reqForm.materialName} onChange={(e) => setReqForm({ ...reqForm, materialName: e.target.value })} className={inputClass} /></FormField>
          <FormField label="Specification" required><input required value={reqForm.specification} onChange={(e) => setReqForm({ ...reqForm, specification: e.target.value })} className={inputClass} /></FormField>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Quantity"><input type="number" required value={reqForm.quantity} onChange={(e) => setReqForm({ ...reqForm, quantity: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Unit"><input value={reqForm.unit} onChange={(e) => setReqForm({ ...reqForm, unit: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Est. Total ($)"><input type="number" value={reqForm.estimatedTotal} onChange={(e) => setReqForm({ ...reqForm, estimatedTotal: e.target.value })} className={inputClass} /></FormField>
          </div>
          <FormField label="Required By"><input type="date" value={reqForm.neededBy} onChange={(e) => setReqForm({ ...reqForm, neededBy: e.target.value })} className={inputClass} /></FormField>
          <FormField label="Notes"><textarea rows={2} value={reqForm.notes} onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })} className={inputClass} /></FormField>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReqModal(false)}>Cancel</Button>
            <Button type="submit" disabled={projects.length === 0}>Submit Requisition</Button>
          </div>
        </form>
      </Modal>

      <Modal open={movModal} onClose={() => setMovModal(false)} title="Record Stock Movement">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const mat = materials.find((m) => m.id === effectiveMaterialId);
            if (!mat) {
              pushToast('Material required', 'Add material SKUs to inventory before recording stock movements.', 'warning');
              return;
            }
            recordStockMovement({
              materialId: mat.id,
              materialName: mat.name,
              type: movForm.type,
              quantity: Number(movForm.quantity) || 1,
              unit: mat.unit,
              projectName: movForm.projectName,
              recordedBy: currentUser?.name || 'User',
              reference: movForm.reference,
            });
            setMovModal(false);
          }}
          className="space-y-4"
        >
          {materials.length === 0 && (
            <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
              No material SKUs are available yet. Register inventory items before logging movements.
            </div>
          )}
          <FormField label="Material" required>
            <select value={effectiveMaterialId} disabled={materials.length === 0} onChange={(e) => setMovForm({ ...movForm, materialId: e.target.value })} className={inputClass}>
              {materials.length === 0 && <option value="">No materials available</option>}
              {materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.availableQty} {m.unit})</option>)}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Movement Type">
              <select value={movForm.type} onChange={(e) => setMovForm({ ...movForm, type: e.target.value as typeof movForm.type })} className={inputClass}>
                <option value="receipt">Receipt (+)</option>
                <option value="consumption">Consumption (-)</option>
                <option value="issuance">Issuance (-)</option>
                <option value="transfer">Transfer</option>
              </select>
            </FormField>
            <FormField label="Quantity"><input type="number" min="1" required value={movForm.quantity} onChange={(e) => setMovForm({ ...movForm, quantity: e.target.value })} className={inputClass} /></FormField>
          </div>
          <FormField label="Project"><input value={movForm.projectName} onChange={(e) => setMovForm({ ...movForm, projectName: e.target.value })} className={inputClass} /></FormField>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMovModal(false)}>Cancel</Button>
            <Button type="submit" disabled={materials.length === 0}>Record Movement</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
