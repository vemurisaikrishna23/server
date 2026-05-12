'use client';

import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { X, CheckCircle2, XCircle, Loader, Download } from 'lucide-react';

function getBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (envUrl) return envUrl;
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

export default function DockerImagePullModal({
  serverId,
  image,
  onClose,
  onComplete,
}: {
  serverId: string;
  image: string;
  onClose: () => void;
  onComplete?: () => void;
}) {
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(true);
  const [done, setDone] = useState(false);
  const [success, setSuccess] = useState<boolean | null>(null);
  const outputRef = useRef<HTMLPreElement>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = io(`${getBackendUrl()}/setup`, {
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('docker-image-pull', { serverId, image });
    });
    socket.on('start', () => {
      setOutput((o) => o + `→ docker pull ${image}\n`);
    });
    socket.on('data', (chunk: string) => {
      setOutput((o) => o + chunk);
    });
    socket.on('done', ({ success: ok, code }: { success: boolean; code: number }) => {
      setRunning(false);
      setDone(true);
      setSuccess(ok);
      setOutput((o) => o + `\n${ok ? '✓' : '✗'} Exit code ${code}\n`);
      onComplete?.();
    });
    socket.on('error', (msg: string) => {
      setOutput((o) => o + `\n✗ ${msg}\n`);
      setRunning(false);
      setDone(true);
      setSuccess(false);
    });
    socket.on('connect_error', (err) => {
      setOutput((o) => o + `\n✗ ${err.message}\n`);
      setRunning(false);
      setDone(true);
      setSuccess(false);
    });

    return () => {
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId, image]);

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [output]);

  const upToDate = /up to date/i.test(output);
  const downloaded = /downloaded newer image/i.test(output);

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-2xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between p-5 border-b border-zinc-200 flex-shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold heading-italic text-zinc-900 flex items-center gap-2">
              <Download className="w-4 h-4 text-orange-500" strokeWidth={2} />
              Pulling image
            </h2>
            <p className="text-xs text-zinc-500 mt-1 font-mono truncate">{image}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors flex-shrink-0 ml-3"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-auto">
          <div className="flex items-center gap-2 text-xs">
            {running ? (
              <>
                <Loader className="w-3 h-3 animate-spin text-orange-500" />
                <span className="text-zinc-600">Streaming pull progress…</span>
              </>
            ) : success && downloaded ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-600">Updated to newer image</span>
              </>
            ) : success && upToDate ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-600">Already up to date</span>
              </>
            ) : success ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-600">Completed</span>
              </>
            ) : (
              <>
                <XCircle className="w-3.5 h-3.5 text-red-600" />
                <span className="text-red-600">Pull failed</span>
              </>
            )}
          </div>

          <pre
            ref={outputRef}
            className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 text-xs text-orange-300 font-mono overflow-auto max-h-[55vh] whitespace-pre-wrap break-all"
          >
            {output || '...'}
          </pre>

          {done && (
            <button
              onClick={onClose}
              className="w-full px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-900 text-sm transition-colors"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
