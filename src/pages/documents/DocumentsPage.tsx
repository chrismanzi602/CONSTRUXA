import React, { useState } from 'react';
import { FileText, Plus, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DocumentItem } from '../../types/construxa';
import {
  Button,
  Drawer,
  EmptyState,
  FormField,
  inputClass,
  Modal,
  Panel,
  SectionHeader,
  StatusText,
} from '../../components/ui/Primitives';

const CATEGORIES: DocumentItem['category'][] = [
  'Contracts',
  'Drawings',
  'Technical Specifications',
  'Invoices',
  'Purchase Orders',
  'Site Reports',
  'Financial Reports',
  'Employee Documents',
  'Supplier Documents',
];

export const DocumentsPage: React.FC = () => {
  const { documents, projects, currentUser, hasPermission, addDocument } = useApp();
  const canUpload = hasPermission('documents.upload');
  const [catFilter, setCatFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<DocumentItem | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'Drawings' as DocumentItem['category'],
    projectId: projects[0]?.id || '',
    accessLevel: 'Project Team' as DocumentItem['accessLevel'],
    fileName: '',
    fileSize: '',
  });

  const formatFileSize = (bytes: number): string => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${bytes} B`;
  };

  const filtered = documents.filter((d) => {
    const matchCat = catFilter === 'All' || d.category === catFilter;
    const matchQ = d.title.toLowerCase().includes(query.toLowerCase());
    return matchCat && matchQ;
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Document Management"
        subtitle="Centralized repository for drawings, contracts, site reports, invoices, and compliance records with version history."
        action={canUpload ? <Button onClick={() => setUploadOpen(true)}><Plus className="w-4 h-4" /> Register Document</Button> : undefined}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {['All', ...CATEGORIES.slice(0, 6)].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                catFilter === cat ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search documents..." className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-52" />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title={documents.length === 0 ? 'No documents uploaded.' : 'No matching documents.'}
          description={
            documents.length === 0
              ? 'Register drawings, contracts, site reports, invoices, or compliance records to track versions and approvals.'
              : 'Try clearing your search term or selecting a different category.'
          }
          action={
            documents.length === 0 ? (
              canUpload ? (
                <Button onClick={() => setUploadOpen(true)}>
                  <Plus className="w-4 h-4" /> Register Document
                </Button>
              ) : undefined
            ) : (
              <Button variant="outline" onClick={() => { setQuery(''); setCatFilter('All'); }}>
                Clear Filters
              </Button>
            )
          }
        />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full text-sm min-w-[740px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                <th className="p-3 font-medium">Document</th>
                <th className="p-3 font-medium">Category</th>
                <th className="p-3 font-medium">Project</th>
                <th className="p-3 font-medium">Access</th>
                <th className="p-3 font-medium">Version</th>
                <th className="p-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((d) => (
                <tr key={d.id} onClick={() => setSelected(d)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      <div>
                        <div className="font-medium text-slate-900">{d.title}</div>
                        <div className="text-xs text-slate-500">{d.uploadedBy} · {d.updatedAt} · {d.size}</div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 text-xs text-slate-700">{d.category}</td>
                  <td className="p-3 text-xs text-slate-600">{d.projectName || 'Company-wide'}</td>
                  <td className="p-3 text-xs text-slate-600">{d.accessLevel}</td>
                  <td className="p-3 font-mono text-xs">{d.version}</td>
                  <td className="p-3"><StatusText status={d.approvalStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      <Drawer open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.title || ''} subtitle={selected ? `${selected.category} · ${selected.version}` : ''}>
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="p-6 bg-slate-50 border border-slate-200 rounded-md text-center text-xs text-slate-600">
              Document preview frame ready for backend object storage URL ({selected.fileType} · {selected.size}).
            </div>
            <div className="space-y-2 pb-4 border-b border-slate-200 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">Access Scope</span><span>{selected.accessLevel}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Approval Status</span><StatusText status={selected.approvalStatus} /></div>
              <div className="flex justify-between"><span className="text-slate-500">Owner</span><span>{selected.uploadedBy}</span></div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-800 mb-2">Version History</div>
              <div className="space-y-2">
                {selected.versions.map((v) => (
                  <div key={v.version} className="p-3 border border-slate-200 rounded-md text-xs">
                    <div className="font-mono font-semibold text-slate-900">{v.version} <span className="font-normal text-slate-500">· {v.date} · {v.author}</span></div>
                    <p className="text-slate-600 mt-1">{v.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Register Document">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const proj = projects.find((p) => p.id === form.projectId);
            addDocument({
              title: form.title || form.fileName || 'Uploaded Document',
              category: form.category,
              projectId: proj?.id,
              projectName: proj?.name,
              version: 'v1.0',
              uploadedBy: currentUser?.name || 'User',
              size: form.fileSize || 'Pending upload',
              accessLevel: form.accessLevel,
              approvalStatus: 'pending_review',
              fileType: form.fileName.includes('.') ? form.fileName.split('.').pop()?.toUpperCase() || 'FILE' : 'FILE',
            });
            setUploadOpen(false);
            setForm({ ...form, title: '', fileName: '', fileSize: '' });
          }}
          className="space-y-4"
        >
          <FormField label="Document Title" required><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} /></FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as DocumentItem['category'] })} className={inputClass}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="Access Scope">
              <select value={form.accessLevel} onChange={(e) => setForm({ ...form, accessLevel: e.target.value as DocumentItem['accessLevel'] })} className={inputClass}>
                <option>Project Team</option><option>Executive</option><option>Finance Only</option><option>Public Client</option>
              </select>
            </FormField>
          </div>
          <FormField label="Linked Project">
            <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className={inputClass}>
              <option value="">Company-wide</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </FormField>
          <FormField label="Select File">
            <input
              type="file"
              className="text-xs pt-1"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setForm({
                  ...form,
                  fileName: file?.name || '',
                  fileSize: file ? formatFileSize(file.size) : '',
                });
              }}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button type="submit">Register Document</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
