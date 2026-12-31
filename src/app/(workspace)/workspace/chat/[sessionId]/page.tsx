import ChatPage from '../ChatPage';

export default async function ConversationPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <ChatPage key={sessionId} sessionId={sessionId} />;
}
