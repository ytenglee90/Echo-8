'use client';

import { useRef, useState } from 'react';

interface NamedItem { id: string; name: string }

/** Shared inline-edit lifecycle; the caller retains ownership of its public rename command. */
export function useInlineRename(
  rename: (id: string, name: string) => Promise<boolean>,
  onError: (message: string) => void,
) {
  const [editingProjectId, setEditingProjectId] = useState<string>();
  const [editingProjectName, setEditingProjectName] = useState('');
  const cancelled = useRef(false);
  const startRename = (item: NamedItem) => {
    cancelled.current = false;
    onError('');
    setEditingProjectId(item.id);
    setEditingProjectName(item.name);
  };
  const cancelRename = () => { cancelled.current = true; setEditingProjectId(undefined); };
  const finishRename = async (item: NamedItem) => {
    if (cancelled.current) { cancelled.current = false; return; }
    const name = editingProjectName.trim();
    if (!name) { onError('书籍名称不能为空'); return; }
    if (name === item.name || await rename(item.id, name)) setEditingProjectId(undefined);
  };
  return { editingProjectId, editingProjectName, setEditingProjectName, startRename, finishRename, cancelRename };
}

export function BookNameEditor({ project, rename, busy, className }: {
  project: NamedItem;
  rename: ReturnType<typeof useInlineRename>;
  busy: string;
  className: string;
}) {
  if (rename.editingProjectId === project.id) {
    return (
      <input
        aria-label={`修改书籍名称：${project.name}`}
        autoFocus
        disabled={busy === `rename:${project.id}`}
        maxLength={120}
        value={rename.editingProjectName}
        onBlur={() => void rename.finishRename(project)}
        onChange={(event) => rename.setEditingProjectName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            event.preventDefault();
            rename.cancelRename();
          }
        }}
      />
    );
  }
  return (
    <button
      className={className}
      type="button"
      aria-label={`重命名书籍：${project.name}`}
      title="双击修改名称"
      disabled={Boolean(busy)}
      onDoubleClick={() => rename.startRename(project)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === 'F2') rename.startRename(project);
      }}
    >{project.name}</button>
  );
}
