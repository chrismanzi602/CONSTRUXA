import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Package, Plus, Truck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatCurrency } from '../../services/apiAdapter';
import {
  Button,
  EmptyState,
  FilterTabs,
  FormField,
  inputClass,
  IntegrationNoticeBanner,
  MetricTile,
  Modal,
  Panel,
  ProgressBar,
  SectionHeader,
  StatusText,
} from '../../components/ui/Primitives';

const VALID_SUPPLIER_TABS = new Set(['rfqs', 'quotes', 'orders', 'catalogue', 'profile']);

export const SupplierWorkspacePage: React.FC = () => {
  const {
    currentUser,
    suppliers,
    materialRequests,
    quotations,
    purchaseOrders,
    pushToast,
    submitSupplierQuotation,
    updatePoDeliveryStatus,
    addSupplierProduct,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const mySupplier = currentUser?.email ? suppliers.find((s) => s.email === currentUser.email) || null : null;
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState(initialTab && VALID_SUPPLIER_TABS.has(initialTab) ? initialTab : 'rfqs');

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q && VALID_SUPPLIER_TABS.has(q) && q !== tab) setTab(q);
  }, [searchParams, tab]);

  const changeTab = (next: string) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const [quoteModalReq, setQuoteModalReq] = useState<string | null>(null);
  const [prodModal, setProdModal] = useState(false);

  const [quoteForm, setQuoteForm] = useState({
    unitPrice: '',
    deliveryCost: '',
    deliveryDays: '',
    specMatch: 'exact' as 'exact' | 'equivalent' | 'partial_diff',
    specNotes: '',
    validUntil: '',
  });

  const [prodForm, setProdForm] = useState({ name: '', specification: '', unit: 'Unit', indicativePrice: '' });

  const myQuotes = mySupplier ? quotations.filter((q) => q.supplierId === mySupplier.id) : [];
  const myOrders = mySupplier ? purchaseOrders.filter((p) => p.supplierId === mySupplier.id) : [];
  const myProducts = mySupplier ? mySupplier.products : [];

  const handleSubmitQuote = (e: React.FormEvent) => {
    e.preventDefault();
    const req = materialRequests.find((r) => r.id === quoteModalReq);
    if (!req || !mySupplier) {
      pushToast('Unable to submit offer', 'Your supplier profile or the selected RFQ could not be verified.', 'warning');
      return;
    }
    const unitPrice = Number(quoteForm.unitPrice) || 0;
    const deliveryCost = Number(quoteForm.deliveryCost) || 0;
    submitSupplierQuotation({
      requestId: req.id,
      supplierId: mySupplier.id,
      supplierName: mySupplier.businessName,
      materialName: req.materialName,
      specificationMatch: quoteForm.specMatch,
      specNotes: quoteForm.specNotes,
      quantity: req.quantity,
      unit: req.unit,
      unitPrice,
      deliveryCost,
      totalPrice: unitPrice * req.quantity + deliveryCost,
      deliveryDays: Number(quoteForm.deliveryDays) || 0,
      availability: 'in_stock',
      validUntil: quoteForm.validUntil,
      qualityCertification: 'Pending review',
    });
    setQuoteModalReq(null);
  };

  return (
    <div className="space-y-6">
      <IntegrationNoticeBanner message="Supplier Portal separates business registration, verification status, quotation submissions, and order fulfillment. No fabricated verification ratings are displayed." />

      <SectionHeader
        title={mySupplier ? `${mySupplier.businessName} — Supplier Portal` : 'Supplier Portal'}
        subtitle={
          mySupplier
            ? `Registration ${mySupplier.registrationNumber} · Verification: ${mySupplier.verificationStatus.replace(/_/g, ' ')}`
            : 'Supplier profile and RFQs will appear once loaded from backend.'
        }
        action={<Button onClick={() => setProdModal(true)} disabled={!mySupplier}><Plus className="w-4 h-4" /> Add Product</Button>}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Incoming RFQs" value={materialRequests.length ? `${materialRequests.length}` : '—'} />
        <MetricTile label="Submitted Quotations" value={myQuotes.length ? `${myQuotes.length}` : '—'} />
        <MetricTile label="Purchase Orders" value={myOrders.length ? `${myOrders.length}` : '—'} />
        <MetricTile label="Catalogue Products" value={myProducts.length ? `${myProducts.length}` : '—'} />
      </div>

      <FilterTabs
        active={tab}
        onChange={changeTab}
        tabs={[
          { id: 'rfqs', label: 'Incoming RFQs', count: materialRequests.length },
          { id: 'quotes', label: 'Submitted Offers', count: myQuotes.length },
          { id: 'orders', label: 'Orders & Delivery', count: myOrders.length },
          { id: 'catalogue', label: 'Catalogue', count: myProducts.length },
          { id: 'profile', label: 'Verification & Profile' },
        ]}
      />

      {tab === 'rfqs' && (
        materialRequests.length === 0 ? (
          <EmptyState
            icon={<Package className="w-5 h-5" />}
            title="No incoming RFQs"
            description="Quotation requests issued to your supplier profile will appear here."
          />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <th className="p-3 font-medium">Request</th>
                  <th className="p-3 font-medium">Material & Spec</th>
                  <th className="p-3 font-medium">Quantity</th>
                  <th className="p-3 font-medium">Needed By</th>
                  <th className="p-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {materialRequests.map((mr) => (
                  <tr key={mr.id}>
                    <td className="p-3 font-mono text-xs">{mr.code}</td>
                    <td className="p-3">
                      <div className="font-medium text-slate-900">{mr.materialName}</div>
                      <div className="text-xs text-slate-500">{mr.specification}</div>
                    </td>
                    <td className="p-3 font-mono tabular-nums">{mr.quantity} {mr.unit}</td>
                    <td className="p-3 text-xs">{mr.neededBy}</td>
                    <td className="p-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => setQuoteModalReq(mr.id)}>Submit Offer</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )
      )}

      {tab === 'quotes' && (
        myQuotes.length === 0 ? (
          <EmptyState
            icon={<Package className="w-5 h-5" />}
            title="No submitted quotations"
            description="Respond to an incoming RFQ to record a supplier quotation."
          />
        ) : (
          <Panel className="p-5 divide-y divide-slate-100">
            {myQuotes.map((q) => (
              <div key={q.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-sm text-slate-900">{q.materialName} ({q.quantity} {q.unit})</div>
                  <div className="text-xs text-slate-500">Valid until {q.validUntil} · Lead time {q.deliveryDays} days · Spec: {q.specificationMatch}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-semibold tabular-nums">{formatCurrency(q.totalPrice)}</div>
                  <StatusText status={q.status} />
                </div>
              </div>
            ))}
          </Panel>
        )
      )}

      {tab === 'orders' && (
        myOrders.length === 0 ? (
          <EmptyState
            icon={<Truck className="w-5 h-5" />}
            title="No purchase orders awarded yet"
            description="Authorized purchase orders assigned to your business will appear here."
          />
        ) : (
          <div className="space-y-4">
            {myOrders.map((po) => (
              <Panel key={po.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div>
                    <div className="font-mono text-xs text-slate-500">{po.poNumber} · {po.projectName}</div>
                    <h3 className="font-display text-base font-semibold text-slate-900">{po.materialSummary}</h3>
                    <div className="text-xs text-slate-600 mt-0.5">Deliver to: {po.deliveryLocation} · Expected {po.expectedDelivery}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-semibold tabular-nums">{formatCurrency(po.totalAmount)}</div>
                    <StatusText status={po.status} />
                  </div>
                </div>
                <ProgressBar value={po.deliveryProgress} tone={po.status === 'delivered' ? 'positive' : 'brand'} />
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => updatePoDeliveryStatus(po.id, 'in_transit', 65)}>
                    <Truck className="w-3.5 h-3.5" /> Mark In Transit (65%)
                  </Button>
                  <Button size="sm" onClick={() => updatePoDeliveryStatus(po.id, 'delivered', 100)}>
                    Confirm Delivery (100%)
                  </Button>
                </div>
              </Panel>
            ))}
          </div>
        )
      )}

      {tab === 'catalogue' && (
        myProducts.length === 0 ? (
          <EmptyState
            icon={<Package className="w-5 h-5" />}
            title="No catalogue products listed"
            description="Add your supplied materials, specifications, and indicative unit prices once your profile is active."
          />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="w-full text-sm min-w-[600px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <th className="p-3 font-medium">Product</th>
                  <th className="p-3 font-medium">Specification</th>
                  <th className="p-3 font-medium">Availability</th>
                  <th className="p-3 font-medium text-right">Indicative Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myProducts.map((prod) => (
                  <tr key={prod.id}>
                    <td className="p-3 font-medium text-slate-900">{prod.name}</td>
                    <td className="p-3 text-xs text-slate-600">{prod.specification}</td>
                    <td className="p-3"><StatusText status={prod.stockStatus} /></td>
                    <td className="p-3 font-mono tabular-nums text-right">{formatCurrency(prod.indicativePrice)} / {prod.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )
      )}

      {tab === 'profile' && (
        mySupplier ? (
          <Panel className="p-6 space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><span className="text-xs text-slate-500 block">Contact Person</span><strong>{mySupplier.contactName}</strong></div>
              <div><span className="text-xs text-slate-500 block">Location</span><strong>{mySupplier.location}</strong></div>
              <div><span className="text-xs text-slate-500 block">Delivery Capability</span><span>{mySupplier.deliveryCapability}</span></div>
              <div><span className="text-xs text-slate-500 block">Verification Status</span><StatusText status={mySupplier.verificationStatus} /></div>
            </div>
            <div className="pt-4 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-700 mb-2">Submitted Compliance Documents</div>
              {mySupplier.documents.length === 0 ? (
                <p className="text-xs text-slate-500">No compliance documents uploaded.</p>
              ) : (
                <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1">
                  {mySupplier.documents.map((d) => <li key={d}>{d}</li>)}
                </ul>
              )}
            </div>
          </Panel>
        ) : (
          <EmptyState
            icon={<Package className="w-5 h-5" />}
            title="Supplier profile unavailable"
            description="No supplier business profile has been loaded for this account yet."
          />
        )
      )}

      <Modal open={Boolean(quoteModalReq)} onClose={() => setQuoteModalReq(null)} title="Submit Supplier Quotation">
        <form onSubmit={handleSubmitQuote} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Unit Price (USD)" required><input type="number" min="0" required value={quoteForm.unitPrice} onChange={(e) => setQuoteForm({ ...quoteForm, unitPrice: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Delivery Cost (USD)" required><input type="number" min="0" required value={quoteForm.deliveryCost} onChange={(e) => setQuoteForm({ ...quoteForm, deliveryCost: e.target.value })} className={inputClass} /></FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Lead Time (Days)"><input type="number" min="0" value={quoteForm.deliveryDays} onChange={(e) => setQuoteForm({ ...quoteForm, deliveryDays: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Valid Until"><input type="date" value={quoteForm.validUntil} onChange={(e) => setQuoteForm({ ...quoteForm, validUntil: e.target.value })} className={inputClass} /></FormField>
          </div>
          <FormField label="Specification Match">
            <select value={quoteForm.specMatch} onChange={(e) => setQuoteForm({ ...quoteForm, specMatch: e.target.value as typeof quoteForm.specMatch })} className={inputClass}>
              <option value="exact">Exact Match</option>
              <option value="equivalent">Equivalent (Lab Sheet Attached)</option>
              <option value="partial_diff">Partial Difference (Needs Engineer Review)</option>
            </select>
          </FormField>
          <FormField label="Specification & Quality Notes"><textarea rows={2} value={quoteForm.specNotes} onChange={(e) => setQuoteForm({ ...quoteForm, specNotes: e.target.value })} className={inputClass} /></FormField>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setQuoteModalReq(null)}>Cancel</Button>
            <Button type="submit">Submit Offer</Button>
          </div>
        </form>
      </Modal>

      <Modal open={prodModal} onClose={() => setProdModal(false)} title="Add Catalogue Product">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!mySupplier) {
              pushToast('Profile required', 'Your supplier profile must be loaded before adding catalogue products.', 'warning');
              return;
            }
            addSupplierProduct(mySupplier.id, {
              id: `sp-${Date.now()}`,
              name: prodForm.name,
              specification: prodForm.specification,
              unit: prodForm.unit,
              indicativePrice: Number(prodForm.indicativePrice) || 0,
              stockStatus: 'in_stock',
            });
            setProdModal(false);
            setProdForm({ name: '', specification: '', unit: 'Unit', indicativePrice: '' });
          }}
          className="space-y-4"
        >
          <FormField label="Product Name" required><input required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className={inputClass} /></FormField>
          <FormField label="Specification" required><input required value={prodForm.specification} onChange={(e) => setProdForm({ ...prodForm, specification: e.target.value })} className={inputClass} /></FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Unit"><input value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Indicative Unit Price (USD)" required><input type="number" min="0" required value={prodForm.indicativePrice} onChange={(e) => setProdForm({ ...prodForm, indicativePrice: e.target.value })} className={inputClass} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setProdModal(false)}>Cancel</Button>
            <Button type="submit">Save Product</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
