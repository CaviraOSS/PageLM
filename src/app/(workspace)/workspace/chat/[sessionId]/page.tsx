import ReimaginationSession from '../reimagination/ReimaginationSession';

export default async function ConversationPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <ReimaginationSession key={sessionId} sessionId={sessionId} />;
}
