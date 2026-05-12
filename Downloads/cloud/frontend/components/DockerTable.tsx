'use client';

import { Play, Square, Trash2, FileText, RefreshCw, Link2 } from 'lucide-react';

interface Container {
  id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  ports: string;
}

interface DockerTableProps {
  containers: Container[];
  onStart: (id: string) => void;
  onStop: (id: string) => void;
  onRemove: (id: string) => void;
  onLogs: (id: string) => void;
  onLink?: (container: Container) => void;
  // Which containers have available binding rules (Link button enabled)
  linkable?: Record<string, boolean>;
  loading?: boolean;
}

const stateColors: Record<string, string> = {
  running: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
  exited: 'bg-red-100 text-red-700 border border-red-200',
  paused: 'bg-stone-100 text-zinc-500 border border-zinc-200',
  created: 'bg-orange-100 text-orange-700 border border-orange-200',
  restarting: 'bg-orange-100 text-orange-700 border border-orange-200 animate-pulse',
};

export default function DockerTable({
  containers,
  onStart,
  onStop,
  onRemove,
  onLogs,
  onLink,
  linkable = {},
  loading,
}: DockerTableProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center h-32 text-zinc-500 text-sm">
        <RefreshCw className="w-4 h-4 animate-spin mr-2 text-orange-500" strokeWidth={1.8} />
        Loading containers
      </div>
    );
  }

  if (containers.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-zinc-500 text-sm">
        No containers found
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-stone-50 text-zinc-600 text-xs uppercase tracking-wider border-b border-zinc-200">
            <th className="text-left py-3 px-5 font-medium">Name</th>
            <th className="text-left py-3 px-5 font-medium">Image</th>
            <th className="text-left py-3 px-5 font-medium">Status</th>
            <th className="text-left py-3 px-5 font-medium">Ports</th>
            <th className="text-right py-3 px-5 font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {containers.map((container) => {
            const stateColor = stateColors[container.state] || stateColors.exited;
            const isRunning = container.state === 'running';
            return (
              <tr
                key={container.id}
                className="border-t border-zinc-100 hover:bg-stone-50 transition-colors"
              >
                <td className="py-3.5 px-5">
                  <span className="font-mono text-zinc-900 text-xs">{container.name}</span>
                  <span className="text-zinc-400 text-[10px] ml-2 font-mono tabular-nums">
                    {container.id.slice(0, 8)}
                  </span>
                </td>
                <td className="py-3.5 px-5 text-zinc-600 font-mono text-xs truncate max-w-[180px]">
                  {container.image}
                </td>
                <td className="py-3.5 px-5">
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-xs ${stateColor}`}
                  >
                    {container.state}
                  </span>
                </td>
                <td className="py-3.5 px-5 text-zinc-600 font-mono text-xs truncate max-w-[160px]">
                  {container.ports || '—'}
                </td>
                <td className="py-3.5 px-5">
                  <div className="flex items-center justify-end gap-1.5">
                    {isRunning ? (
                      <button
                        onClick={() => onStop(container.id)}
                        className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-orange-500 flex items-center justify-center transition-colors"
                        title="Stop"
                      >
                        <Square className="w-3.5 h-3.5" strokeWidth={1.8} />
                      </button>
                    ) : (
                      <button
                        onClick={() => onStart(container.id)}
                        className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-orange-500 flex items-center justify-center transition-colors"
                        title="Start"
                      >
                        <Play className="w-3.5 h-3.5" strokeWidth={1.8} />
                      </button>
                    )}
                    <button
                      onClick={() => onLogs(container.id)}
                      className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 hover:text-zinc-900 flex items-center justify-center transition-colors"
                      title="Logs"
                    >
                      <FileText className="w-3.5 h-3.5" strokeWidth={1.8} />
                    </button>
                    {onLink && linkable[container.name] && (
                      <button
                        onClick={() => onLink(container)}
                        className="w-8 h-8 rounded-full bg-orange-100 hover:bg-orange-500 hover:text-white text-orange-600 flex items-center justify-center transition-colors"
                        title="Link to another container"
                      >
                        <Link2 className="w-3.5 h-3.5" strokeWidth={2} />
                      </button>
                    )}
                    <button
                      onClick={() => onRemove(container.id)}
                      className="w-8 h-8 rounded-full bg-stone-100 hover:bg-red-100 text-zinc-700 hover:text-red-600 flex items-center justify-center transition-colors"
                      title="Remove"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
