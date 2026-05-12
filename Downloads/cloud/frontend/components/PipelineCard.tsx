'use client';

import {
  Play, Trash2, Clock, CheckCircle, XCircle, Loader, Bell, ArrowUpRight,
} from 'lucide-react';

interface Pipeline {
  id: string;
  name: string;
  server_id: string;
  trigger_type: string;
  status: string;
  last_run?: string;
  steps: any[];
}

interface PipelineCardProps {
  pipeline: Pipeline;
  serverName?: string;
  onRun: (id: string) => void;
  onDelete: (id: string) => void;
  onViewRuns: (id: string) => void;
}

const statusIcons: Record<string, React.ReactNode> = {
  idle: <Clock className="w-3 h-3 text-zinc-500" strokeWidth={1.8} />,
  running: <Loader className="w-3 h-3 text-orange-500 animate-spin" strokeWidth={1.8} />,
  success: <CheckCircle className="w-3 h-3 text-emerald-600" strokeWidth={1.8} />,
  failed: <XCircle className="w-3 h-3 text-red-600" strokeWidth={1.8} />,
};

const statusBadge: Record<string, string> = {
  idle: 'bg-stone-100 text-zinc-500 border border-zinc-200',
  running: 'bg-orange-100 text-orange-700 border border-orange-200 animate-pulse',
  success: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
  failed: 'bg-red-100 text-red-700 border border-red-200',
};

export default function PipelineCard({
  pipeline,
  serverName,
  onRun,
  onDelete,
  onViewRuns,
}: PipelineCardProps) {
  return (
    <div className="relative bg-white rounded-3xl p-6 border border-zinc-200 transition-colors duration-300 hover:bg-stone-50">
      <div className="flex gap-1.5 absolute top-5 right-5 z-10">
        <button className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors" aria-label="Notify">
          <Bell className="w-3 h-3" strokeWidth={1.8} />
        </button>
        <button
          onClick={() => onViewRuns(pipeline.id)}
          className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
          aria-label="Open"
        >
          <ArrowUpRight className="w-3 h-3" strokeWidth={1.8} />
        </button>
      </div>

      <div className="flex items-start justify-between mb-4 pr-16">
        <div>
          <h3 className="text-base font-medium text-zinc-900">{pipeline.name}</h3>
          <p className="text-xs text-zinc-500 mt-0.5">{serverName || pipeline.server_id}</p>
        </div>
      </div>

      <div className="mb-4">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${statusBadge[pipeline.status] || statusBadge.idle}`}
        >
          {statusIcons[pipeline.status] || statusIcons.idle}
          {pipeline.status}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mb-5 pt-4 border-t border-zinc-200 text-xs text-zinc-500">
        <span>
          <span className="text-zinc-600 mr-1">Trigger</span>
          {pipeline.trigger_type}
        </span>
        <span>
          <span className="text-zinc-600 mr-1">Steps</span>
          <span className="tabular-nums">{pipeline.steps?.length ?? 0}</span>
        </span>
        {pipeline.last_run && (
          <span>
            <span className="text-zinc-600 mr-1">Last</span>
            {new Date(pipeline.last_run).toLocaleDateString()}
          </span>
        )}
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => onRun(pipeline.id)}
          disabled={pipeline.status === 'running'}
          className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors"
        >
          <Play className="w-3 h-3" strokeWidth={2} />
          Run
        </button>
        <button
          onClick={() => onViewRuns(pipeline.id)}
          className="flex-1 text-center text-xs py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 hover:text-zinc-900 transition-colors"
        >
          History
        </button>
        <button
          onClick={() => onDelete(pipeline.id)}
          className="p-2 rounded-full bg-stone-100 hover:bg-red-100 text-zinc-600 hover:text-red-600 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />
        </button>
      </div>
    </div>
  );
}
