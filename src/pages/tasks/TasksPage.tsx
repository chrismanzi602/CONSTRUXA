import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TaskItem, TaskStatus } from '../../types/construxa';
import {
  Button,
  Drawer,
  EmptyState,
  FilterTabs,
  FormField,
  inputClass,
  Modal,
  Panel,
  SectionHeader,
  StatusText,
} from '../../components/ui/Primitives';

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'not_started', label: 'Not Started' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'under_review', label: 'Under Review' },
  { id: 'delayed', label: 'Delayed' },
  { id: 'completed', label: 'Completed' },
];

export const TasksPage: React.FC = () => {
  const { tasks, projects, employees, hasPermission, pushToast, addTask, updateTaskStatus, addTaskComment } = useApp();
  const canManageTasks = hasPermission('tasks.manage');
  const canUpdateStatus = canManageTasks || hasPermission('tasks.update_own');
  const canCreateProject = hasPermission('projects.create');

  const [view, setView] = useState('list');
  const [projectFilter, setProjectFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [commentText, setCommentText] = useState('');

  const [form, setForm] = useState({
    projectId: projects[0]?.id || '',
    title: '',
    description: '',
    assigneeId: '',
    priority: 'medium' as 'low' | 'medium' | 'high' | 'critical',
    startDate: new Date().toISOString().slice(0, 10),
    dueDate: '',
  });

  const effectiveProjectId = projects.some((p) => p.id === form.projectId) ? form.projectId : projects[0]?.id || '';
  const filtered = tasks.filter((t) => projectFilter === 'all' || t.projectId === projectFilter);
  const liveSelected = selectedTask ? tasks.find((t) => t.id === selectedTask.id) || null : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Tasks & Activities"
        subtitle="Manage field activities across list, Kanban board, and deadline calendar views."
        action={
          canManageTasks ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4" /> Create Task
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          active={view}
          onChange={setView}
          tabs={[
            { id: 'list', label: 'List View', count: filtered.length },
            { id: 'kanban', label: 'Kanban Board' },
            { id: 'calendar', label: 'Schedule View' },
          ]}
        />
        <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md">
          <option value="all">All Projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {view === 'list' && (
        filtered.length === 0 ? (
          <EmptyState
            icon={<CheckSquare className="w-5 h-5" />}
            title="No tasks created yet."
            description="Create tasks and assign them to team members to track progress and deadlines."
            action={
              canManageTasks ? (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="w-4 h-4" /> Create Task
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <th className="p-3 font-medium">Task</th>
                  <th className="p-3 font-medium">Project</th>
                  <th className="p-3 font-medium">Assignee</th>
                  <th className="p-3 font-medium">Priority</th>
                  <th className="p-3 font-medium">Due Date</th>
                  <th className="p-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((t) => (
                  <tr key={t.id} onClick={() => setSelectedTask(t)} className="hover:bg-slate-50 cursor-pointer">
                    <td className="p-3">
                      <div className="font-medium text-slate-900">{t.title}</div>
                      <div className="font-mono text-xs text-slate-500">{t.code}</div>
                    </td>
                    <td className="p-3 text-xs text-slate-700">{t.projectName}</td>
                    <td className="p-3 text-xs text-slate-700">{t.assigneeName}</td>
                    <td className="p-3"><StatusText status={t.priority} /></td>
                    <td className="p-3 font-mono text-xs">{t.dueDate}</td>
                    <td className="p-3"><StatusText status={t.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )
      )}

      {view === 'kanban' && (
        filtered.length === 0 ? (
          <EmptyState
            icon={<CheckSquare className="w-5 h-5" />}
            title="No tasks on the board yet."
            description="Create tasks to organize field work across Not Started, In Progress, Under Review, Delayed, and Completed."
            action={
              canManageTasks ? (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="w-4 h-4" /> Create Task
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {COLUMNS.map((col) => {
              const colTasks = filtered.filter((t) => t.status === col.id);
              return (
                <div key={col.id} className="bg-slate-100 rounded-lg p-3 min-h-[240px]">
                  <div className="flex items-center justify-between mb-3 px-1">
                    <span className="text-xs font-semibold text-slate-800">{col.label}</span>
                    <span className="font-mono text-xs text-slate-500">{colTasks.length}</span>
                  </div>
                  <div className="space-y-2.5">
                    {colTasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTask(t)}
                        className="w-full text-left p-3 bg-white border border-slate-200 rounded-md hover:border-blue-700 cursor-pointer"
                      >
                        <div className="font-mono text-[11px] text-slate-500">{t.code} · {t.dueDate}</div>
                        <div className="text-xs font-semibold text-slate-900 mt-1">{t.title}</div>
                        <div className="text-[11px] text-slate-600 mt-1">{t.assigneeName}</div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {view === 'calendar' && (
        filtered.length === 0 ? (
          <EmptyState
            icon={<CheckSquare className="w-5 h-5" />}
            title="No scheduled task deadlines."
            description="Once tasks with due dates are added, they will appear chronologically here."
            action={
              canManageTasks ? (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="w-4 h-4" /> Create Task
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Panel className="p-5">
            <h2 className="font-display text-base font-semibold mb-4">Chronological Deadline Schedule</h2>
            <div className="divide-y divide-slate-100">
              {[...filtered]
                .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
                .map((t) => (
                  <div key={t.id} onClick={() => setSelectedTask(t)} className="py-3 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 -mx-2 px-2 rounded">
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-xs font-semibold text-slate-700 w-24 shrink-0">{t.dueDate || 'No date'}</span>
                      <div>
                        <div className="text-sm font-medium text-slate-900">{t.title}</div>
                        <div className="text-xs text-slate-500">{t.projectName} · {t.assigneeName}</div>
                      </div>
                    </div>
                    <StatusText status={t.status} />
                  </div>
                ))}
            </div>
          </Panel>
        )
      )}

      <Drawer
        open={Boolean(liveSelected)}
        onClose={() => setSelectedTask(null)}
        title={liveSelected?.title || ''}
        subtitle={liveSelected ? `${liveSelected.code} · ${liveSelected.projectName}` : ''}
      >
        {liveSelected && (
          <div className="space-y-5 text-sm">
            <p className="text-slate-700 leading-relaxed">{liveSelected.description}</p>
            <div className="space-y-2 pb-4 border-b border-slate-200 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">Assignee</span><span className="font-medium">{liveSelected.assigneeName}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Priority</span><StatusText status={liveSelected.priority} /></div>
              <div className="flex justify-between"><span className="text-slate-500">Due Date</span><span className="font-mono">{liveSelected.dueDate}</span></div>
            </div>
            <FormField label="Update Status">
              <select
                value={liveSelected.status}
                disabled={!canUpdateStatus}
                onChange={(e) => updateTaskStatus(liveSelected.id, e.target.value as TaskStatus)}
                className={inputClass}
              >
                {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                <option value="cancelled">Cancelled</option>
              </select>
            </FormField>
            <div className="pt-2 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-800 mb-3">Comments ({liveSelected.comments.length})</div>
              <div className="space-y-2.5 mb-3">
                {liveSelected.comments.map((c) => (
                  <div key={c.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
                    <div className="font-semibold text-slate-900">{c.author} <span className="font-normal text-slate-500">· {c.timestamp}</span></div>
                    <p className="text-slate-700 mt-1">{c.text}</p>
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!commentText.trim()) return;
                  addTaskComment(liveSelected.id, commentText.trim());
                  setCommentText('');
                }}
                className="flex gap-2"
              >
                <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Add update or feedback..." className={inputClass} />
                <Button type="submit" size="sm">Post</Button>
              </form>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Task / Activity">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const p = projects.find((x) => x.id === effectiveProjectId);
            const emp = employees.find((x) => x.id === form.assigneeId);
            if (!p) {
              pushToast('Project required', 'Create a project before adding tasks.', 'warning');
              return;
            }
            if (!form.title.trim()) {
              pushToast('Task title required', 'Enter a title for this task before saving.', 'warning');
              return;
            }
            addTask({
              projectId: p.id,
              projectName: p.name,
              title: form.title.trim(),
              description: form.description.trim(),
              assigneeId: emp?.id || '',
              assigneeName: emp?.name || 'Unassigned',
              priority: form.priority,
              status: 'not_started',
              startDate: form.startDate,
              dueDate: form.dueDate,
              progress: 0,
            });
            setCreateOpen(false);
            setForm({ ...form, title: '', description: '' });
          }}
          className="space-y-4"
        >
          {projects.length === 0 && (
            <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
              No projects are available yet.{' '}
              {canCreateProject ? (
                <Link to="/app/projects" onClick={() => setCreateOpen(false)} className="font-semibold underline">
                  Create a project first
                </Link>
              ) : (
                'Ask an administrator or project manager to create a project first.'
              )}
              .
            </div>
          )}
          <FormField label="Task Title" required><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} /></FormField>
          <FormField label="Project" required>
            <select
              value={effectiveProjectId}
              disabled={projects.length === 0}
              onChange={(e) => setForm({ ...form, projectId: e.target.value })}
              className={inputClass}
            >
              {projects.length === 0 && <option value="">No projects available</option>}
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Assignee">
              <select value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })} className={inputClass}>
                <option value="">Unassigned</option>
                {employees.map((em) => <option key={em.id} value={em.id}>{em.name}</option>)}
              </select>
            </FormField>
            <FormField label="Priority">
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as typeof form.priority })} className={inputClass}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option>
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Start Date"><input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Deadline"><input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputClass} /></FormField>
          </div>
          <FormField label="Instructions"><textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} /></FormField>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={projects.length === 0}>Create Task</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
