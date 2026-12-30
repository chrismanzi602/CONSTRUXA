import React, { useMemo, useState } from 'react';
import { Plus, Wrench } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { EquipmentItem } from '../../types/construxa';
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

export const EquipmentPage: React.FC = () => {
  const { equipment, projects, hasPermission, addEquipment } = useApp();
  const canManageEquipment = hasPermission('equipment.manage');
  const [filter, setFilter] = useState<string>('all');
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    category: 'Heavy Plant' as EquipmentItem['category'],
    assignedProject: projects[0]?.name || 'Central Yard',
    operator: '',
    utilizationPercent: '',
    nextMaintenance: '',
    status: 'active' as EquipmentItem['status'],
  });

  const filtered = useMemo(
    () => (filter === 'all' ? equipment : equipment.filter((e) => e.status === filter)),
    [equipment, filter]
  );

  const avgUtil =
    equipment.length > 0
      ? Math.round(equipment.reduce((sum, e) => sum + e.utilizationPercent, 0) / equipment.length)
      : 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    addEquipment({
      ...form,
      utilizationPercent: Number(form.utilizationPercent) || 0,
    });
    setOpen(false);
    setForm({ ...form, name: '', operator: '' });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Equipment & Plant Fleet"
        subtitle="Track heavy machinery, lifting gear, utilization rates, operator assignments, and preventative maintenance dates."
        action={
          canManageEquipment ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Register Equipment
            </Button>
          ) : undefined
        }
      />

      <IntegrationNoticeBanner message="Equipment fleet logs, telemetry, and maintenance scheduling connect via GET/POST /api/equipment." />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Total Fleet Units" value={String(equipment.length)} note="Tracked assets" />
        <MetricTile label="Active on Sites" value={String(equipment.filter((e) => e.status === 'active').length)} tone="positive" />
        <MetricTile label="In Maintenance" value={String(equipment.filter((e) => e.status === 'maintenance').length)} tone="warning" />
        <MetricTile label="Average Utilization" value={`${avgUtil}%`} note="Across all registered units" />
      </div>

      <FilterTabs
        active={filter}
        onChange={setFilter}
        tabs={[
          { id: 'all', label: 'All Units', count: equipment.length },
          { id: 'active', label: 'Active', count: equipment.filter((e) => e.status === 'active').length },
          { id: 'maintenance', label: 'Maintenance', count: equipment.filter((e) => e.status === 'maintenance').length },
          { id: 'idle', label: 'Idle', count: equipment.filter((e) => e.status === 'idle').length },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Wrench className="w-5 h-5" />}
          title={equipment.length === 0 ? 'No equipment assets registered.' : 'No equipment matches this filter.'}
          description={
            equipment.length === 0
              ? 'Register heavy plant, lifting gear, vehicles, or site tools to track utilization and service schedules.'
              : 'Try switching status filters.'
          }
          action={
            equipment.length === 0 && canManageEquipment ? (
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Register Equipment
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
                  <th className="text-left px-5 py-3 font-medium">Code</th>
                  <th className="text-left px-5 py-3 font-medium">Equipment & Category</th>
                  <th className="text-left px-5 py-3 font-medium">Assigned Project</th>
                  <th className="text-left px-5 py-3 font-medium">Operator</th>
                  <th className="text-left px-5 py-3 font-medium w-40">Utilization</th>
                  <th className="text-left px-5 py-3 font-medium">Next Service</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((eq) => (
                  <tr key={eq.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-700">{eq.code}</td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 flex items-center gap-2">
                        <Wrench className="w-3.5 h-3.5 text-slate-400" />
                        {eq.name}
                      </div>
                      <div className="text-xs text-slate-500">{eq.category}</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{eq.assignedProject}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">{eq.operator}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <ProgressBar value={eq.utilizationPercent} tone={eq.utilizationPercent > 80 ? 'positive' : 'brand'} />
                        <span className="font-mono tabular-nums text-xs text-slate-600 w-9 text-right">{eq.utilizationPercent}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs font-mono text-slate-500">{eq.nextMaintenance}</td>
                    <td className="px-5 py-3">
                      <StatusText status={eq.status === 'maintenance' ? 'pending' : eq.status === 'idle' ? 'draft' : eq.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Register Equipment Asset">
        <form onSubmit={submit} className="space-y-4">
          <FormField label="Equipment Name" required>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Tower Crane TC-80" className={inputClass} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as EquipmentItem['category'] })} className={inputClass}>
                <option>Heavy Plant</option>
                <option>Lifting</option>
                <option>Concrete</option>
                <option>Power & Tools</option>
                <option>Vehicles</option>
              </select>
            </FormField>
            <FormField label="Assigned Project">
              <select value={form.assignedProject} onChange={(e) => setForm({ ...form, assignedProject: e.target.value })} className={inputClass}>
                {projects.map((p) => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
                <option value="Central Yard">Central Yard</option>
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Operator" required>
              <input required value={form.operator} onChange={(e) => setForm({ ...form, operator: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Utilization (%)">
              <input type="number" min="0" max="100" value={form.utilizationPercent} onChange={(e) => setForm({ ...form, utilizationPercent: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Next Service">
              <input type="date" value={form.nextMaintenance} onChange={(e) => setForm({ ...form, nextMaintenance: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Add to Fleet</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
