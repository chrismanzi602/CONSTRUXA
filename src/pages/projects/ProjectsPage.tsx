import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Plus, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatCompactCurrency, formatCurrency } from '../../services/apiAdapter';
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
} from '../../components/ui/Primitives';

export const ProjectsPage: React.FC = () => {
  const { projects, addProject, hasPermission, currentUser } = useApp();
  const navigate = useNavigate();
  void navigate;
  const [view, setView] = useState('directory');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    client: '',
    location: '',
    classification: 'Commercial Building',
    budget: '',
    startDate: '',
    expectedCompletion: '',
    managerName: currentUser?.name || '',
    description: '',
  });

  const filtered = projects.filter((p) => {
    const matchStatus = statusFilter === 'all' || p.status === statusFilter;
    const matchQuery =
      p.name.toLowerCase().includes(query.toLowerCase()) ||
      p.code.toLowerCase().includes(query.toLowerCase()) ||
      p.client.toLowerCase().includes(query.toLowerCase());
    return matchStatus && matchQuery;
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    addProject({
      name: form.name.trim(),
      client: form.client.trim(),
      location: form.location.trim(),
      classification: form.classification,
      description: form.description.trim(),
      managerId: currentUser?.id || '',
      managerName: form.managerName.trim(),
      teamMemberIds: currentUser?.id ? [currentUser.id] : [],
      budget: Number(form.budget) || 0,
      status: 'planning',
      progress: 0,
      plannedProgress: 0,
      startDate: form.startDate,
      expectedCompletion: form.expectedCompletion,
      riskLevel: 'low',
    });
    setCreateOpen(false);
    setForm({ ...form, name: '', client: '', location: '', budget: '', description: '' });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Projects Portfolio"
        subtitle="Open any project to manage schedules, budgets, procurement, site reports, workforce, and approvals in context."
        action={
          hasPermission('projects.create') && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4" /> Create Project
            </Button>
          )
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <FilterTabs
          active={view}
          onChange={setView}
          tabs={[
            { id: 'directory', label: 'Project Directory', count: projects.length },
            { id: 'compare', label: 'Compare Projects' },
          ]}
        />
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-48"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="delayed">Delayed</option>
            <option value="at_risk">At Risk</option>
            <option value="planning">Planning</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </div>

      {view === 'directory' && (
        filtered.length === 0 ? (
          <EmptyState
            icon={<Plus className="w-5 h-5" />}
            title="No projects created yet"
            description="Create your first construction project to track budgets, milestones, procurement, and site reporting."
            action={
              hasPermission('projects.create') ? (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="w-4 h-4" /> Create Project
                </Button>
              ) : undefined
            }
          />
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((p) => {
            const pctSpent = Math.round((p.spent / Math.max(p.budget, 1)) * 100);
            return (
              <Panel key={p.id} className="p-5 flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs text-slate-500">{p.code} · {p.classification}</div>
                    <Link to={`/app/projects/${p.id}`} className="font-display text-lg font-semibold text-slate-900 hover:text-blue-700">
                      {p.name}
                    </Link>
                    <div className="text-xs text-slate-600 mt-0.5">{p.client} · {p.location}</div>
                  </div>
                  <StatusText status={p.status} />
                </div>

                <div className="mt-4">
                  <div className="flex justify-between text-xs text-slate-600 mb-1 tabular-nums">
                    <span>Physical progress: <strong className="text-slate-900">{p.progress}%</strong></span>
                    <span>Planned: {p.plannedProgress}%</span>
                  </div>
                  <ProgressBar
                    value={p.progress}
                    planned={p.plannedProgress}
                    tone={p.status === 'delayed' ? 'critical' : p.status === 'at_risk' ? 'warning' : p.status === 'completed' ? 'positive' : 'brand'}
                  />
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Budget</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">{formatCompactCurrency(p.budget)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Spent ({pctSpent}%)</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">{formatCompactCurrency(p.spent)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Target End</span>
                    <span className="font-mono tabular-nums text-slate-800">{p.expectedCompletion}</span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between text-xs">
                  <span className="text-slate-500">PM: {p.managerName}</span>
                  <Link to={`/app/projects/${p.id}`} className="font-medium text-blue-700 hover:underline inline-flex items-center gap-1">
                    Open Workspace <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </Panel>
            );
          })}
        </div>
        )
      )}

      {view === 'compare' && (
        <Panel className="overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                <th className="p-3 font-medium">Project</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 font-medium text-right">Budget</th>
                <th className="p-3 font-medium text-right">Spent</th>
                <th className="p-3 font-medium text-right">Materials</th>
                <th className="p-3 font-medium text-right">Labor</th>
                <th className="p-3 font-medium text-right">Actual / Planned</th>
                <th className="p-3 font-medium">Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="p-3">
                    <Link to={`/app/projects/${p.id}`} className="font-medium text-slate-900 hover:text-blue-700">{p.name}</Link>
                    <div className="text-xs text-slate-500 font-mono">{p.code}</div>
                  </td>
                  <td className="p-3"><StatusText status={p.status} /></td>
                  <td className="p-3 font-mono tabular-nums text-right">{formatCurrency(p.budget)}</td>
                  <td className="p-3 font-mono tabular-nums text-right">{formatCurrency(p.spent)}</td>
                  <td className="p-3 font-mono tabular-nums text-right">{formatCurrency(p.materialCost)}</td>
                  <td className="p-3 font-mono tabular-nums text-right">{formatCurrency(p.laborCost)}</td>
                  <td className="p-3 font-mono tabular-nums text-right">{p.progress}% / {p.plannedProgress}%</td>
                  <td className="p-3 font-mono text-xs">{p.expectedCompletion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create New Project" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Project Name" required><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} placeholder="Project title" /></FormField>
            <FormField label="Client" required><input required value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Location" required><input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Classification">
              <select value={form.classification} onChange={(e) => setForm({ ...form, classification: e.target.value })} className={inputClass}>
                <option>Commercial Building</option>
                <option>Healthcare Facility</option>
                <option>Civil Infrastructure</option>
                <option>Industrial Warehouse</option>
                <option>Residential Development</option>
              </select>
            </FormField>
            <FormField label="Total Budget (USD)" required><input type="number" required value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Project Manager"><input value={form.managerName} onChange={(e) => setForm({ ...form, managerName: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Start Date"><input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Expected Completion"><input type="date" value={form.expectedCompletion} onChange={(e) => setForm({ ...form, expectedCompletion: e.target.value })} className={inputClass} /></FormField>
          </div>
          <FormField label="Scope Description"><textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} /></FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create Project</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
