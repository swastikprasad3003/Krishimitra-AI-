import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  FileCode2,
  Loader2,
  RotateCcw,
  Save,
  X,
  AlertTriangle,
} from 'lucide-react';

interface FileEntry {
  path: string;
  label: string;
}

type Status = 'idle' | 'loading' | 'saving' | 'saved' | 'error';

async function fetchFiles(): Promise<string[]> {
  const res = await fetch('/__editor/files');
  if (!res.ok) throw new Error(`File list failed (${res.status})`);
  const payload = (await res.json()) as { files?: string[] };
  return payload.files ?? [];
}

export default function DevCodeEditor() {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [activePath, setActivePath] = useState<string>('src/App.tsx');
  const [content, setContent] = useState('');
  const [original, setOriginal] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const dirty = content !== original;
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await fetchFiles();
        if (cancelled) return;
        setFiles(
          list.map((path) => ({
            path,
            label: path.replace(/^src\//, ''),
          })),
        );
      } catch (err) {
        if (!cancelled) {
          setMessage(err instanceof Error ? err.message : 'Could not list files');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const loadFile = useCallback(async (path: string) => {
    setStatus('loading');
    setMessage(null);
    try {
      const res = await fetch(`/__editor/file?path=${encodeURIComponent(path)}`);
      const payload = (await res.json()) as { content?: string; error?: string };
      if (!res.ok || typeof payload.content !== 'string') {
        throw new Error(payload.error ?? `Could not read ${path}`);
      }
      setActivePath(path);
      setContent(payload.content);
      setOriginal(payload.content);
      setStatus('idle');
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : 'Could not read file');
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadFile(activePath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = useCallback(async () => {
    if (statusRef.current === 'saving') return;
    setStatus('saving');
    setMessage(null);
    try {
      const res = await fetch('/__editor/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: activePath, content }),
      });
      const payload = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) throw new Error(payload.error ?? 'Save failed');
      setOriginal(content);
      setStatus('saved');
      setMessage('Saved — Vite hot-reloaded the preview.');
      window.setTimeout(() => {
        setStatus((current) => (current === 'saved' ? 'idle' : current));
      }, 2400);
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : 'Save failed');
    }
  }, [activePath, content]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, save]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-5 right-5 z-[70] inline-flex items-center gap-2 rounded-full border border-cyan-500/40 bg-[#0b101b] px-4 py-2.5 text-xs font-semibold text-cyan-300 shadow-lg shadow-cyan-500/10 hover:border-cyan-400 hover:text-cyan-200 transition-colors"
        aria-expanded={open}
        aria-controls="dev-code-editor"
      >
        <Code2 className="h-4 w-4" />
        {open ? 'Close editor' : 'Edit code'}
      </button>

      {open && (
        <div
          id="dev-code-editor"
          role="dialog"
          aria-label="Source editor"
          className="fixed bottom-20 right-4 z-[70] flex h-[min(72vh,640px)] w-[min(1000px,94vw)] flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#080d18] shadow-2xl shadow-black/60"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-[#0b101b] px-3 py-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
              <FileCode2 className="h-4 w-4 text-cyan-400" />
              Source editor
              <span className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] font-mono font-normal text-slate-400">
                dev only
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`text-[11px] font-mono ${
                  status === 'error'
                    ? 'text-rose-400'
                    : status === 'saved'
                      ? 'text-emerald-400'
                      : 'text-slate-500'
                }`}
              >
                {status === 'saving'
                  ? 'saving…'
                  : status === 'saved'
                    ? 'saved'
                    : dirty
                      ? 'unsaved changes'
                      : 'in sync'}
              </span>
              <button
                type="button"
                onClick={() => void loadFile(activePath)}
                title="Reload from disk"
                className="rounded-md border border-slate-700 p-1 text-slate-400 hover:border-cyan-500/60 hover:text-cyan-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={!dirty || status === 'saving'}
                className="inline-flex items-center gap-1 rounded-md bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
              >
                {status === 'saving' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : status === 'saved' ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <Save className="h-3 w-3" />
                )}
                Save
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close editor"
                className="rounded-md border border-slate-700 p-1 text-slate-400 hover:border-rose-500/60 hover:text-rose-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1">
            <aside className="hidden w-48 shrink-0 flex-col overflow-y-auto border-r border-slate-800 bg-[#070b14] py-2 sm:flex">
              {files.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => void loadFile(file.path)}
                  className={`truncate px-3 py-1.5 text-left font-mono text-[11px] transition-colors ${
                    activePath === file.path
                      ? 'bg-cyan-500/10 text-cyan-300'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                  title={file.path}
                >
                  {file.label}
                </button>
              ))}
              {files.length === 0 && (
                <span className="px-3 py-2 text-[11px] text-slate-500">No files found</span>
              )}
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 font-mono text-[11px] text-slate-400">
                <span className="truncate">{activePath}</span>
                <select
                  value={activePath}
                  onChange={(event) => void loadFile(event.target.value)}
                  className="max-w-[45%] rounded border border-slate-700 bg-[#080d18] px-1.5 py-1 text-[10px] text-slate-300 sm:hidden"
                  aria-label="Select file"
                >
                  {files.map((file) => (
                    <option key={file.path} value={file.path}>
                      {file.label}
                    </option>
                  ))}
                </select>
                <span>{content.split('\n').length} lines</span>
              </div>

              <textarea
                ref={textareaRef}
                value={content}
                onChange={(event) => {
                  setContent(event.target.value);
                  if (status === 'saved') setStatus('idle');
                }}
                spellCheck={false}
                aria-label={`Editing ${activePath}`}
                className="min-h-0 flex-1 resize-none bg-[#080d18] px-3 py-2 font-mono text-[12px] leading-relaxed text-slate-200 outline-none"
              />

              {message && (
                <div
                  className={`flex items-center gap-1.5 border-t border-slate-800 px-3 py-1.5 text-[11px] ${
                    status === 'error' ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {status === 'error' ? (
                    <AlertTriangle className="h-3 w-3" />
                  ) : (
                    <Check className="h-3 w-3" />
                  )}
                  {message}
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-slate-800 bg-[#070b14] px-3 py-1.5 text-[10px] text-slate-500">
            Saves write straight to <span className="font-mono text-slate-400">src/</span> and Vite
            hot-reloads the app. Edits are dev-server only and are not part of the production build.
          </div>
        </div>
      )}
    </>
  );
}
