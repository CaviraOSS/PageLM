import Session from '../../../_design/Session';

export default async function ConversationPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <Session key={sessionId} sessionId={sessionId} />;
}
