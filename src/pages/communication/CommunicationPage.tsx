import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, MessageSquare, Send } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Button, EmptyState, FilterTabs, inputClass, Panel, SectionHeader } from '../../components/ui/Primitives';

export const CommunicationPage: React.FC = () => {
  const { threads, notifications, sendMessage, markNotificationRead, markAllNotificationsRead } = useApp();
  const [tab, setTab] = useState('discussions');
  const [activeThreadId, setActiveThreadId] = useState(threads[0]?.id || '');
  const [draft, setDraft] = useState('');

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0];

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !activeThread) return;
    sendMessage(activeThread.id, draft.trim());
    setDraft('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Communication & Notifications"
        subtitle="Project discussions, procurement threads, announcements, and workflow notification center."
      />

      <FilterTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'discussions', label: 'Discussions & Threads', count: threads.length },
          { id: 'notifications', label: 'Notifications Center', count: notifications.filter((n) => !n.read).length },
        ]}
      />

      {tab === 'discussions' && (
        threads.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="w-5 h-5" />}
            title="No discussion threads yet."
            description="Project, procurement, and team communication threads will appear here once synced from the backend."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[460px]">
            <Panel className="lg:col-span-4 divide-y divide-slate-100 overflow-hidden">
              {threads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveThreadId(t.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    t.id === activeThread?.id ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[11px] uppercase text-slate-500 font-medium">{t.channel}</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">{t.title}</div>
                  <div className="text-xs text-slate-500 mt-1 truncate">{t.participants.join(', ')}</div>
                </button>
              ))}
            </Panel>

            <Panel className="lg:col-span-8 flex flex-col">
              {activeThread && (
                <>
                  <div className="p-4 border-b border-slate-200">
                    <h2 className="font-display text-base font-semibold text-slate-900">{activeThread.title}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Participants: {activeThread.participants.join(' · ')}</p>
                  </div>
                  <div className="flex-1 p-5 space-y-4 overflow-y-auto">
                    {activeThread.messages.map((m) => (
                      <div key={m.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                        <div className="flex justify-between text-xs mb-1">
                          <strong className="text-slate-900">{m.sender} <span className="font-normal text-slate-500">· {m.role}</span></strong>
                          <span className="text-slate-400 font-mono">{m.timestamp}</span>
                        </div>
                        <p className="text-sm text-slate-700 leading-relaxed">{m.text}</p>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleSend} className="p-4 border-t border-slate-200 flex gap-2">
                    <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Write a message to this thread..." className={inputClass} />
                    <Button type="submit"><Send className="w-4 h-4" /> Send</Button>
                  </form>
                </>
              )}
            </Panel>
          </div>
        )
      )}

      {tab === 'notifications' && (
        notifications.length === 0 ? (
          <EmptyState
            icon={<Bell className="w-5 h-5" />}
            title="No notifications."
            description="Workflow approvals, assignments, and procurement alerts will appear here."
          />
        ) : (
          <Panel className="p-5">
            {notifications.some((n) => !n.read) && (
              <div className="flex justify-end mb-4">
                <Button size="sm" variant="outline" onClick={markAllNotificationsRead}>Mark All Read</Button>
              </div>
            )}
            <div className="divide-y divide-slate-100">
              {notifications.map((n) => (
                <div key={n.id} className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${n.read ? 'opacity-75' : ''}`}>
                  <div>
                    <div className="text-xs text-slate-500 capitalize">{n.category} · {n.timestamp} {!n.read && '· Unread'}</div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">{n.title}</div>
                    <div className="text-xs text-slate-600">{n.message}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {!n.read && (
                      <button type="button" onClick={() => markNotificationRead(n.id)} className="text-xs text-slate-600 hover:underline cursor-pointer">
                        Mark read
                      </button>
                    )}
                    <Link to={n.targetRoute} className="text-xs font-medium text-blue-700 hover:underline">Open</Link>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        )
      )}
    </div>
  );
};
