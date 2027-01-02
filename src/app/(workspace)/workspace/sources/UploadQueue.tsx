'use client';

import { forwardRef, useImperativeHandle, useRef } from 'react';
import { taskPath } from '../planner/task-data';
import { buildSourceUpload } from './source-data';
import UploadDropzone, { type UploadDropzoneHandle } from './UploadDropzone';

export type UploadPicker = { choose: () => void };

const UploadQueue = forwardRef<UploadPicker, {
  taskId: string;
  taskName?: string;
  disabled: boolean;
  toast: (message: string) => void;
  reload: () => Promise<void>;
}>(function UploadQueue({ taskId, taskName, disabled, toast, reload }, ref) {
  const dropRef = useRef<UploadDropzoneHandle>(null);

  useImperativeHandle(ref, () => ({
    choose: () => {
      if (!taskId) {
        toast('Choose a planner task first.');
        return;
      }
      dropRef.current?.choose();
    },
  }), [taskId, toast]);

  return (
    <UploadDropzone
      ref={dropRef}
      accept=".pdf,.docx,.txt,.md"
      endpoint={taskId ? taskPath(taskId) + '/files' : '/tasks'}
      mode="batch"
      disabled={disabled || !taskId}
      title={taskName ? 'Drop study materials for ' + taskName : 'Drop study materials into the tray'}
      subtitle={
        taskId
          ? 'PDF, DOCX, TXT or Markdown · up to 1 MB each · drag & drop or click to browse'
          : 'Choose a planner task above, then drop or browse files · up to 1 MB each'
      }
      validateBatch={files => {
        if (!taskId) return 'Choose a planner task first.';
        try {
          buildSourceUpload(files);
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : 'Unsupported file selection.';
        }
      }}
      onComplete={() => {
        void reload();
        toast('Uploaded study materials.');
      }}
      onError={msg => toast(msg)}
    />
  );
});

export default UploadQueue;
