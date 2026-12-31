import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { EmployeeRecord, RecruitmentCandidate } from '../../types/construxa';
import { formatCurrency } from '../../services/apiAdapter';
import {
  Button,
  Drawer,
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

const VALID_TABS = new Set(['directory', 'recruitment', 'attendance', 'leave', 'departments', 'payroll', 'performance', 'training']);
const STAGES: RecruitmentCandidate['stage'][] = ['applied', 'screening', 'interview', 'offer', 'hired'];

export const WorkforcePage: React.FC = () => {
  const {
    employees,
    leaveRequests,
    recruitment,
    performanceReviews,
    trainingRecords,
    payrollRecords,
    company,
    roles,
    projects,
    addEmployee,
    addLeaveRequest,
    addCandidate,
    advanceCandidateStage,
    advancePayrollStatus,
    currentUser,
    hasPermission,
  } = useApp();

  const canManageWorkforce = hasPermission('workforce.manage');
  const canManageRecruitment = hasPermission('hr.recruitment');
  const canManagePayroll = hasPermission('hr.payroll');

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState(initialTab && VALID_TABS.has(initialTab) ? initialTab : 'directory');

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q && VALID_TABS.has(q) && q !== tab) setTab(q);
  }, [searchParams, tab]);

  const changeTab = (next: string) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const [query, setQuery] = useState('');
  const [selectedEmp, setSelectedEmp] = useState<EmployeeRecord | null>(null);
  const [addModal, setAddModal] = useState(false);
  const [leaveModal, setLeaveModal] = useState(false);
  const [candModal, setCandModal] = useState(false);

  const [empForm, setEmpForm] = useState({
    name: '',
    email: '',
    phone: '',
    position: '',
    department: company.departments[0]?.name || 'Operations',
    roleId: 'employee',
    status: 'invited' as 'active' | 'invited',
  });

  const [leaveForm, setLeaveForm] = useState({
    type: 'Annual' as 'Annual' | 'Sick' | 'Emergency' | 'Unpaid',
    startDate: '',
    endDate: '',
    days: '',
    reason: '',
  });

  const [candForm, setCandForm] = useState({
    name: '',
    roleApplied: '',
    department: company.departments[0]?.name || 'Operations',
    experienceYears: '',
    email: '',
  });

  const filtered = employees.filter(
    (e) =>
      e.name.toLowerCase().includes(query.toLowerCase()) ||
      e.position.toLowerCase().includes(query.toLowerCase()) ||
      e.department.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Workforce & Human Resources"
        subtitle="Directory, recruitment pipeline, attendance, leave management, departments & roles, payroll preparation, performance, and training."
        action={
          <>
            {tab === 'recruitment' && canManageRecruitment && (
              <Button variant="outline" onClick={() => setCandModal(true)}>
                <Plus className="w-4 h-4" /> Add Candidate
              </Button>
            )}
            <Button variant="outline" onClick={() => setLeaveModal(true)}>Request Leave</Button>
            {canManageWorkforce && (
              <Button onClick={() => setAddModal(true)}><Plus className="w-4 h-4" /> Register / Invite Employee</Button>
            )}
          </>
        }
      />

      <FilterTabs
        active={tab}
        onChange={changeTab}
        tabs={[
          { id: 'directory', label: 'Employees', count: employees.length },
          { id: 'recruitment', label: 'Recruitment', count: recruitment.length },
          { id: 'attendance', label: 'Attendance' },
          { id: 'leave', label: 'Leave', count: leaveRequests.length },
          { id: 'departments', label: 'Departments & Roles', count: company.departments.length },
          { id: 'payroll', label: 'Payroll', count: payrollRecords.length },
          { id: 'performance', label: 'Performance', count: performanceReviews.length },
          { id: 'training', label: 'Training & Docs', count: trainingRecords.length },
        ]}
      />

      {tab === 'directory' && (
        <div className="space-y-4">
          {employees.length > 0 && (
            <div className="relative max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, role, or department..." className="pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md w-full" />
            </div>
          )}
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title={employees.length === 0 ? 'No employees have been added.' : 'No matching employees.'}
              description={
                employees.length === 0
                  ? 'Register or invite team members to assign roles, departments, and project access.'
                  : 'Try adjusting your search query.'
              }
              action={
                employees.length === 0 ? (
                  canManageWorkforce ? (
                    <Button onClick={() => setAddModal(true)}>
                      <Plus className="w-4 h-4" /> Register / Invite Employee
                    </Button>
                  ) : undefined
                ) : (
                  <Button variant="outline" onClick={() => setQuery('')}>Clear Search</Button>
                )
              }
            />
          ) : (
            <Panel className="overflow-x-auto">
              <table className="w-full text-sm min-w-[740px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                    <th className="p-3 font-medium">Employee</th>
                    <th className="p-3 font-medium">Position & Department</th>
                    <th className="p-3 font-medium">Projects</th>
                    <th className="p-3 font-medium text-right">Attendance</th>
                    <th className="p-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((emp) => (
                    <tr key={emp.id} onClick={() => setSelectedEmp(emp)} className="hover:bg-slate-50 cursor-pointer">
                      <td className="p-3">
                        <div className="font-medium text-slate-900">{emp.name}</div>
                        <div className="font-mono text-xs text-slate-500">{emp.employeeCode} · {emp.email}</div>
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-medium text-slate-800">{emp.position}</div>
                        <div className="text-slate-500">{emp.department}</div>
                      </td>
                      <td className="p-3 text-xs text-slate-600">{emp.assignedProjectIds.length} assigned</td>
                      <td className="p-3 font-mono tabular-nums text-right text-xs">{emp.attendanceRate}%</td>
                      <td className="p-3"><StatusText status={emp.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
        </div>
      )}

      {tab === 'recruitment' && (
        recruitment.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No candidates in the recruitment pipeline."
            description="Add applicants to track screening, interviews, offers, and onboarding."
            action={
              canManageRecruitment ? (
                <Button variant="outline" onClick={() => setCandModal(true)}>
                  <Plus className="w-4 h-4" /> Add Candidate
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Panel className="overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">Recruitment Pipeline</h2>
                <p className="text-xs text-slate-500">Advance candidates from screening through offer and onboarding.</p>
              </div>
              {canManageRecruitment && (
                <Button size="sm" variant="outline" onClick={() => setCandModal(true)}>
                  <Plus className="w-3.5 h-3.5" /> Add Candidate
                </Button>
              )}
            </div>
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <th className="p-3 font-medium">Candidate</th>
                  <th className="p-3 font-medium">Role & Department</th>
                  <th className="p-3 font-medium text-right">Experience</th>
                  <th className="p-3 font-medium">Stage</th>
                  <th className="p-3 font-medium text-right">Advance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recruitment.map((c) => {
                  const idx = STAGES.indexOf(c.stage);
                  const nextStage = idx >= 0 && idx < STAGES.length - 1 ? STAGES[idx + 1] : null;
                  return (
                    <tr key={c.id}>
                      <td className="p-3">
                        <div className="font-medium text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500">{c.email}</div>
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-medium text-slate-800">{c.roleApplied}</div>
                        <div className="text-slate-500">{c.department}</div>
                      </td>
                      <td className="p-3 text-right font-mono text-xs">{c.experienceYears} yrs</td>
                      <td className="p-3"><StatusText status={c.stage === 'hired' ? 'completed' : c.stage === 'offer' ? 'approved' : 'in_progress'} /></td>
                      <td className="p-3 text-right">
                        {nextStage ? (
                          canManageRecruitment ? (
                            <Button size="sm" variant="outline" onClick={() => advanceCandidateStage(c.id, nextStage)}>
                              Move to {nextStage}
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-400">Restricted</span>
                          )
                        ) : (
                          <span className="text-xs text-emerald-700 font-medium">Hired</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        )
      )}

      {tab === 'attendance' && (
        employees.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No employees have been added."
            description="Attendance rates appear once employees are registered and site check-ins are recorded by the backend."
            action={
              canManageWorkforce ? (
                <Button onClick={() => setAddModal(true)}>
                  <Plus className="w-4 h-4" /> Register / Invite Employee
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Panel className="p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">Workforce Attendance Rates</h2>
            <div className="space-y-3">
              {employees.map((e) => (
                <div key={e.id} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-900">{e.name} — {e.department} ({e.shift})</span>
                    <span className="font-mono tabular-nums text-slate-700">{e.attendanceRate}%</span>
                  </div>
                  <ProgressBar value={e.attendanceRate} tone={e.attendanceRate < 85 ? 'warning' : 'positive'} />
                </div>
              ))}
            </div>
          </Panel>
        )
      )}

      {tab === 'departments' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {company.departments.map((d) => (
              <Panel key={d.id} className="p-5">
                <h3 className="font-display text-base font-semibold text-slate-900">{d.name}</h3>
                <div className="text-xs text-slate-600 mt-1">Head: {d.headName} ({d.headRole})</div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between text-xs text-slate-600 font-mono">
                  <span>{d.memberCount} members</span>
                  <span>Budget ${d.budgetAllocation.toLocaleString()}</span>
                </div>
              </Panel>
            ))}
          </div>
          <Panel className="p-5">
            <h2 className="font-display text-base font-semibold mb-3">Active System Roles</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {roles.map((r) => (
                <div key={r.id} className="p-3 border border-slate-200 rounded-md">
                  <div className="font-semibold text-slate-900">{r.name} {r.isCustom && <span className="text-blue-700">(Custom)</span>}</div>
                  <div className="text-slate-600 mt-0.5">{r.description}</div>
                  <div className="text-slate-400 mt-1 font-mono">{r.permissions.length} permissions · {r.modules.length} modules</div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'payroll' && (
        payrollRecords.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No payroll batches prepared."
            description="Payroll preparation records appear here once connected to workforce and finance records."
          />
        ) : (
          <Panel className="overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">Payroll Preparation Batches</h2>
              <p className="text-xs text-slate-500">HR prepares payroll batches for Finance authorization and final disbursement.</p>
            </div>
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <th className="p-3 font-medium">Period</th>
                  <th className="p-3 font-medium">Department</th>
                  <th className="p-3 font-medium text-right">Headcount</th>
                  <th className="p-3 font-medium text-right">Gross</th>
                  <th className="p-3 font-medium text-right">Net Payable</th>
                  <th className="p-3 font-medium">Status</th>
                  <th className="p-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payrollRecords.map((pr) => (
                  <tr key={pr.id}>
                    <td className="p-3 font-mono text-xs">{pr.period}</td>
                    <td className="p-3 font-medium text-slate-900">{pr.department}</td>
                    <td className="p-3 text-right font-mono text-xs">{pr.headcount}</td>
                    <td className="p-3 text-right font-mono text-xs">{formatCurrency(pr.grossAmount)}</td>
                    <td className="p-3 text-right font-mono text-xs font-semibold">{formatCurrency(pr.netPayable)}</td>
                    <td className="p-3"><StatusText status={pr.status === 'finance_approved' ? 'approved' : pr.status === 'hr_prepared' ? 'pending' : pr.status} /></td>
                    <td className="p-3 text-right">
                      {pr.status === 'draft' && canManagePayroll && (
                        <Button size="sm" variant="outline" onClick={() => advancePayrollStatus(pr.id, 'hr_prepared')}>
                          Submit to Finance
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )
      )}

      {tab === 'performance' && (
        performanceReviews.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No performance reviews recorded."
            description="Employee review cycles and evaluations will appear here once submitted."
          />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <th className="p-3 font-medium">Employee</th>
                  <th className="p-3 font-medium">Period & Reviewer</th>
                  <th className="p-3 font-medium">Rating</th>
                  <th className="p-3 font-medium">Notes</th>
                  <th className="p-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {performanceReviews.map((pr) => (
                  <tr key={pr.id}>
                    <td className="p-3">
                      <div className="font-medium text-slate-900">{pr.employeeName}</div>
                      <div className="text-xs text-slate-500">{pr.department}</div>
                    </td>
                    <td className="p-3 text-xs">{pr.period} · {pr.reviewer}</td>
                    <td className="p-3 text-xs font-medium text-slate-800">{pr.rating}</td>
                    <td className="p-3 text-xs text-slate-600 max-w-xs">{pr.notes}</td>
                    <td className="p-3"><StatusText status={pr.status === 'completed' ? 'completed' : 'in_progress'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )
      )}

      {tab === 'training' && (
        trainingRecords.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No training sessions scheduled."
            description="Safety briefings, certifications, and upskilling programs will appear here."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {trainingRecords.map((tr) => (
              <Panel key={tr.id} className="p-5 space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-slate-500">{tr.category} · {tr.provider}</div>
                    <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">{tr.title}</h3>
                  </div>
                  <StatusText status={tr.status === 'upcoming' ? 'pending' : tr.status} />
                </div>
                <div className="text-xs text-slate-600 pt-2 border-t border-slate-100 flex justify-between font-mono">
                  <span>{tr.participants} participants</span>
                  <span>{tr.scheduledDate}</span>
                </div>
              </Panel>
            ))}
          </div>
        )
      )}

      {tab === 'leave' && (
        leaveRequests.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No leave requests submitted."
            description="Employees can request annual, sick, emergency, or unpaid leave for review."
            action={<Button variant="outline" onClick={() => setLeaveModal(true)}>Request Leave</Button>}
          />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <th className="p-3 font-medium">Employee</th>
                  <th className="p-3 font-medium">Leave Type</th>
                  <th className="p-3 font-medium">Dates</th>
                  <th className="p-3 font-medium">Reason</th>
                  <th className="p-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaveRequests.map((lv) => (
                  <tr key={lv.id}>
                    <td className="p-3"><div className="font-medium">{lv.employeeName}</div><div className="text-xs text-slate-500">{lv.department}</div></td>
                    <td className="p-3 text-xs">{lv.type} ({lv.days}d)</td>
                    <td className="p-3 font-mono text-xs">{lv.startDate} → {lv.endDate}</td>
                    <td className="p-3 text-xs text-slate-600">{lv.reason}</td>
                    <td className="p-3"><StatusText status={lv.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )
      )}

      <Drawer
        open={Boolean(selectedEmp)}
        onClose={() => setSelectedEmp(null)}
        title={selectedEmp?.name || ''}
        subtitle={selectedEmp ? `${selectedEmp.position} · ${selectedEmp.employeeCode}` : ''}
      >
        {selectedEmp && (
          <div className="space-y-5 text-sm">
            <div className="space-y-2 pb-4 border-b border-slate-200">
              <div className="flex justify-between"><span className="text-slate-500">Email</span><span>{selectedEmp.email}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Phone</span><span className="font-mono">{selectedEmp.phone}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Department</span><span>{selectedEmp.department}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Shift</span><span>{selectedEmp.shift}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Attendance</span><span className="font-mono">{selectedEmp.attendanceRate}%</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Status</span><StatusText status={selectedEmp.status} /></div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">Assigned Roles</div>
              <div className="text-xs text-slate-600">
                {selectedEmp.roleIds.map((rid) => roles.find((r) => r.id === rid)?.name || rid).join(' · ')}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">Assigned Projects</div>
              <ul className="space-y-1 text-xs text-slate-700">
                {selectedEmp.assignedProjectIds.map((pid) => (
                  <li key={pid}>{projects.find((p) => p.id === pid)?.name || pid}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">Employee Documents</div>
              <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                {selectedEmp.documents.map((doc) => <li key={doc}>{doc}</li>)}
                {selectedEmp.documents.length === 0 && <li>No documents uploaded yet.</li>}
              </ul>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={addModal} onClose={() => setAddModal(false)} title="Register or Invite Employee">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addEmployee({
              name: empForm.name,
              email: empForm.email,
              phone: empForm.phone || 'Pending',
              position: empForm.position || 'Team Member',
              department: empForm.department,
              roleIds: [empForm.roleId],
              assignedProjectIds: projects[0]?.id ? [projects[0].id] : [],
              status: empForm.status,
              attendanceRate: 100,
              shift: 'Day (07:30–17:00)',
              joinDate: new Date().toISOString().slice(0, 10),
              documents: [],
            });
            setAddModal(false);
            setEmpForm({ ...empForm, name: '', email: '', phone: '', position: '' });
          }}
          className="space-y-4"
        >
          <FormField label="Full Name" required><input required value={empForm.name} onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })} className={inputClass} /></FormField>
          <FormField label="Email" required><input type="email" required value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} className={inputClass} /></FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Job Position" required><input required value={empForm.position} onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })} className={inputClass} placeholder="e.g. Site Engineer" /></FormField>
            <FormField label="Department">
              <select value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })} className={inputClass}>
                {company.departments.length > 0 ? (
                  company.departments.map((d) => <option key={d.id}>{d.name}</option>)
                ) : (
                  <option value="Operations">Operations</option>
                )}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="System Role">
              <select value={empForm.roleId} onChange={(e) => setEmpForm({ ...empForm, roleId: e.target.value })} className={inputClass}>
                {roles.filter((r) => r.id !== 'supplier' && r.id !== 'private_engineer').map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Onboarding Status">
              <select value={empForm.status} onChange={(e) => setEmpForm({ ...empForm, status: e.target.value as 'active' | 'invited' })} className={inputClass}>
                <option value="invited">Send Invitation</option>
                <option value="active">Register Active</option>
              </select>
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddModal(false)}>Cancel</Button>
            <Button type="submit">Save Employee</Button>
          </div>
        </form>
      </Modal>

      <Modal open={leaveModal} onClose={() => setLeaveModal(false)} title="Submit Leave Request">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addLeaveRequest({
              employeeId: currentUser?.id || '',
              employeeName: currentUser?.name || 'Employee',
              department: currentUser?.department || 'Operations',
              type: leaveForm.type,
              startDate: leaveForm.startDate,
              endDate: leaveForm.endDate,
              days: Number(leaveForm.days) || 1,
              reason: leaveForm.reason,
            });
            setLeaveModal(false);
            setLeaveForm({ type: 'Annual', startDate: '', endDate: '', days: '', reason: '' });
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Type">
              <select value={leaveForm.type} onChange={(e) => setLeaveForm({ ...leaveForm, type: e.target.value as typeof leaveForm.type })} className={inputClass}>
                <option>Annual</option><option>Sick</option><option>Emergency</option><option>Unpaid</option>
              </select>
            </FormField>
            <FormField label="Days"><input type="number" min="1" value={leaveForm.days} onChange={(e) => setLeaveForm({ ...leaveForm, days: e.target.value })} className={inputClass} /></FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Start Date"><input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} className={inputClass} /></FormField>
            <FormField label="End Date"><input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} className={inputClass} /></FormField>
          </div>
          <FormField label="Reason" required><textarea required rows={2} value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className={inputClass} /></FormField>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLeaveModal(false)}>Cancel</Button>
            <Button type="submit">Submit Request</Button>
          </div>
        </form>
      </Modal>

      <Modal open={candModal} onClose={() => setCandModal(false)} title="Add Recruitment Candidate">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addCandidate({
              name: candForm.name,
              roleApplied: candForm.roleApplied,
              department: candForm.department,
              experienceYears: Number(candForm.experienceYears) || 0,
              email: candForm.email,
              stage: 'applied',
            });
            setCandModal(false);
            setCandForm({ ...candForm, name: '', roleApplied: '', email: '' });
          }}
          className="space-y-4"
        >
          <FormField label="Full Name" required><input required value={candForm.name} onChange={(e) => setCandForm({ ...candForm, name: e.target.value })} className={inputClass} /></FormField>
          <FormField label="Email" required><input type="email" required value={candForm.email} onChange={(e) => setCandForm({ ...candForm, email: e.target.value })} className={inputClass} /></FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Role Applied" required><input required value={candForm.roleApplied} onChange={(e) => setCandForm({ ...candForm, roleApplied: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Experience (Years)"><input type="number" min="0" value={candForm.experienceYears} onChange={(e) => setCandForm({ ...candForm, experienceYears: e.target.value })} className={inputClass} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCandModal(false)}>Cancel</Button>
            <Button type="submit">Add to Pipeline</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
