'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { useWorkspace } from '../../_components/WorkspaceProvider';

const SessionsPage = dynamic(() => import('./SessionsPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Sessions…" />,
});

export default function Page() {
  const { chat, ready, navigate, layout, toast } = useWorkspace();
  const chats = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const pending = useSyncExternalStore(chat.subscribe, () => chats.filter(item => chat.read(item.id).pending)
    .map(item => item.id).join(','), () => '');
  const [deleting, setDeleting] = useState<string[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);

  useEffect(() => {
    if (ready) void chat.refresh().catch(() => toast('Could not load sessions.'));
  }, [chat, ready, toast]);

  async function deleteSession(id: string) {
    const session = chats.find(item => item.id === id);
    if (!session || chat.read(id).pending || deleting.includes(id)) return;
    if (!window.confirm(`Delete "${session.title}" and its messages, uploaded text and unsent draft?`)) return;
    setDeleting(current => [...current, id]);
    try {
      const response = await fetch(`/chats/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!response.ok) {
        throw new Error(response.status === 409 ? 'Wait for this answer to finish before deleting the session.'
          : response.status === 503 ? 'Chat deletion is unavailable because of the database configuration. Contact the administrator.'
          : 'Could not delete the session.');
      }
      chat.forget(id);
      setDeleted(current => [...current, id]);
      void chat.refresh().catch(() => {});
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not delete the session.');
    } finally {
      setDeleting(current => current.filter(item => item !== id));
    }
  }

  return <SessionsPage model={{
    title: layout === 'workspace' ? 'Sessions' : 'History',
    sessions: chats.filter(item => !deleted.includes(item.id)).map(item => ({
      id: item.id, title: item.title, when: new Date(item.at).toLocaleDateString(),
      disabled: deleting.includes(item.id) || pending.split(',').includes(item.id),
    })),
    newSession: () => navigate('learn'),
    openSession: id => navigate(`learn/${encodeURIComponent(id)}`),
    deleteSession,
  }} />;
}
