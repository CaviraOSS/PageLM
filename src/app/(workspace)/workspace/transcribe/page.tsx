'use client';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { createToolState, downloadToolText } from '../studio/tool-state';
import TranscribePage, { type TranscribeModel } from './TranscribePage';

type Materials = NonNullable<TranscribeModel['materials']>;

const transcript = createToolState({
  recording: null as File | null, text: '', busy: false, done: false,
  error: '', notice: '', materials: null as Materials | null,
});

function validMaterials(value: Partial<Materials> | null | undefined): value is Materials {
  const list = (items: unknown): items is string[] =>
    Array.isArray(items) && items.length <= 12 && items.every(item => typeof item === 'string');
  const guide = value?.studyGuide;
  return typeof value?.summary === 'string' && list(value.keyPoints) && list(value.topics) &&
    list(value.categories) && list(value.searchableKeywords) && !!guide &&
    list(guide.mainConcepts) && list(guide.questions) && list(guide.takeaways) &&
    Array.isArray(guide.importantTerms) && guide.importantTerms.length <= 12 &&
    guide.importantTerms.every(item => item && typeof item.term === 'string' && typeof item.definition === 'string');
}

function selectFile(file: File) {
  if (!file.size || file.size > 10 * 1024 * 1024 || !/^(audio|video)\//.test(file.type)) {
    transcript.update({ recording: null, error: 'Choose a non-empty audio or video file up to 10 MB.' });
  } else {
    transcript.update({ recording: file, error: '' });
  }
}

async function submit() {
  const { recording, busy } = transcript.read();
  if (!recording || busy) return;
  transcript.update({ busy: true, error: '' });
  try {
    const form = new FormData();
    form.set('file', recording);
    const response = await fetch('/transcriber', { method: 'POST', body: form });
    if (!response.ok) {
      const data = response.status === 400 ? await response.json().catch(() => ({})) : {};
      throw new Error(data.error === 'google audio exceeds 60 seconds' ? 'Google transcription supports recordings up to 60 seconds.'
        : data.error === 'invalid google audio' ? 'Google transcription could not read this recording.'
        : response.status === 429 ? 'Transcription is busy. Try again shortly.'
        : 'Could not transcribe this recording. Check the format and provider.');
    }
    const data = await response.json();
    if (typeof data.transcription !== 'string') throw new Error('Could not read the transcription response.');
    const materials = validMaterials(data.studyMaterials) ? data.studyMaterials : null;
    const notice = data.studyMaterialsError || (data.studyMaterials && !materials)
      ? 'Study materials could not be generated; your transcript is available.'
      : data.studyMaterialsTruncated ? 'Study materials use the first 50,000 characters of the transcript.' : '';
    transcript.update({ text: data.transcription, done: true, materials, notice });
  } catch (error) {
    transcript.update({ error: error instanceof Error ? error.message : 'Could not transcribe this recording.' });
  } finally {
    transcript.update({ busy: false });
  }
}

export default function Page() {
  const { navigate, toast } = useWorkspace();
  const { recording, ...model } = transcript.useSnapshot();
  return <TranscribePage model={{
    ...model,
    filename: recording?.name ?? '',
    back: () => navigate('practice'),
    selectFile, submit,
    setText: text => transcript.update({ text }),
    exportText: () => { if (model.text) downloadToolText('pagelm-transcript.txt', model.text, toast); },
  }} />;
}
