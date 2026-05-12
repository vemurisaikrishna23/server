'use client';

import { useEffect, useState } from 'react';
import { X, Link2, ArrowRight, Loader, CheckCircle2, XCircle, Database, Globe } from 'lucide-react';
import { dockerApi } from '../api/client';

interface Container {
  id: string;
  name: string;
  image: string;
  state: string;
}

interface Rule {
  id: string;
  label: string;
  targetImagePattern: string;
  hostEnvKey: string;
  targetPort: number;
}

type Step = 'pick-target' | 'confirm' | 'binding' | 'success' | 'failed';

export default function BindContainerModal({
  serverId,
  source,
  allContainers,
  onClose,
  onComplete,
}: {
  serverId: string;
  source: Container;
  allContainers: Container[];
  onClose: () => void;
  onComplete?: () => void;
}) {
  const [step, setStep] = useState<Step>('pick-target');
  const [rules, setRules] = useState<Rule[]>([]);
  const [candidates, setCandidates] = useState<Container[]>([]);
  const [target, setTarget] = useState<Container | null>(null);
  const [loadingRules, setLoadingRules] = useState(true);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await dockerApi.bindingCandidates(serverId, source.image);
        if (cancelled) return;
        const ruleList: Rule[] = r.data;
        setRules(ruleList);
        // Find candidate containers matching any of the rule target patterns
        const matched = allContainers.filter((c) => {
          if (c.name === source.name) return false;
          return ruleList.some((rule) => {
            try {
              return new RegExp(rule.targetImagePattern, 'i').test(c.image);
            } catch {
              return false;
            }
          });
        });
        setCandidates(matched);
      } catch (err: any) {
        setError(err?.response?.data?.error || err.message);
      } finally {
        if (!cancelled) setLoadingRules(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverId, source.image, source.name, allContainers]);

  const matchedRuleFor = (cand: Container): Rule | null => {
    for (const r of rules) {
      try {
        if (new RegExp(r.targetImagePattern, 'i').test(cand.image)) return r;
      } catch {}
    }
    return null;
  };

  const doBind = async () => {
    if (!target) return;
    setStep('binding');
    setError(null);
    try {
      const r = await dockerApi.bind(serverId, source.name, target.name);
      setResult(r.data);
      setStep('success');
      onComplete?.();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Bind failed');
      setStep('failed');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-zinc-200 flex-shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-semibold heading-italic text-zinc-900 flex items-center gap-2">
              <Link2 className="w-5 h-5 text-orange-500" strokeWidth={2} />
              {step === 'success' ? 'Containers linked' : 'Link container'}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {step === 'pick-target' && `Pick what to link ${source.name} to`}
              {step === 'confirm' && `Review changes to ${source.name}`}
              {step === 'binding' && 'Reconfiguring containers…'}
              {step === 'success' && 'Both containers are on the same network'}
              {step === 'failed' && (error || 'Failed')}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors flex-shrink-0 ml-3"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-5 space-y-4">
          {/* Source banner */}
          <div className="bg-stone-50 rounded-2xl p-4 flex items-center gap-3 border border-zinc-200">
            <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center flex-shrink-0">
              <Globe className="w-4 h-4 text-orange-500" strokeWidth={1.8} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-zinc-900 font-mono">{source.name}</p>
              <p className="text-xs text-zinc-500 font-mono truncate">{source.image}</p>
            </div>
            <ArrowRight className="w-4 h-4 text-zinc-500 flex-shrink-0" />
            {target ? (
              <div className="bg-orange-100 border border-orange-200 rounded-xl px-3 py-2 flex items-center gap-2 min-w-0 flex-1">
                <Database className="w-4 h-4 text-orange-600 flex-shrink-0" strokeWidth={1.8} />
                <div className="min-w-0">
                  <p className="text-xs text-orange-700 font-mono truncate">{target.name}</p>
                  <p className="text-[10px] text-zinc-500 font-mono truncate">{target.image}</p>
                </div>
              </div>
            ) : (
              <div className="bg-stone-100 border border-dashed border-zinc-300 rounded-xl px-3 py-2 text-xs text-zinc-500 flex-1 text-center">
                pick a target →
              </div>
            )}
          </div>

          {/* Pick target step */}
          {step === 'pick-target' && (
            <>
              {loadingRules ? (
                <div className="flex items-center gap-2 text-sm text-zinc-600 py-6 justify-center">
                  <Loader className="w-4 h-4 animate-spin" /> Finding compatible containers…
                </div>
              ) : rules.length === 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-700">
                  <p className="font-medium mb-1">No automatic binding for this image</p>
                  <p className="text-amber-600 text-xs">
                    No predefined rules for <code className="text-amber-700">{source.image}</code>.
                    The current set supports WordPress, Ghost, and Nextcloud as sources.
                  </p>
                </div>
              ) : candidates.length === 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-700">
                  <p className="font-medium mb-1">No matching containers running</p>
                  <p className="text-amber-600 text-xs">
                    Deploy a compatible container first (
                    {rules.map((r) => r.targetImagePattern.replace(/[^a-z|/]/gi, '')).join(', ')}
                    ), then come back here.
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-2">
                    Compatible containers ({candidates.length})
                  </p>
                  <div className="space-y-2">
                    {candidates.map((c) => {
                      const rule = matchedRuleFor(c);
                      const isSelected = target?.name === c.name;
                      return (
                        <button
                          key={c.id}
                          onClick={() => setTarget(c)}
                          className={`w-full text-left rounded-2xl p-3 border transition-colors ${
                            isSelected
                              ? 'bg-orange-50 border-orange-300'
                              : 'bg-stone-50 border-zinc-200 hover:border-orange-200'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <Database className="w-4 h-4 text-orange-500 flex-shrink-0" strokeWidth={1.8} />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-zinc-900 font-mono">{c.name}</p>
                              <p className="text-xs text-zinc-500 font-mono truncate">{c.image}</p>
                              {rule && (
                                <p className="text-[10px] text-zinc-400 mt-0.5">{rule.label}</p>
                              )}
                            </div>
                            <span
                              className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                c.state === 'running'
                                  ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                                  : 'bg-stone-100 text-zinc-500'
                              }`}
                            >
                              {c.state}
                            </span>
                            {isSelected && (
                              <CheckCircle2 className="w-4 h-4 text-orange-500 flex-shrink-0" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {target && (
                <button
                  onClick={() => setStep('confirm')}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </>
          )}

          {/* Confirm step */}
          {step === 'confirm' && target && (
            <>
              <div className="bg-stone-50 rounded-2xl p-4 border border-zinc-200 space-y-3">
                <p className="text-xs text-zinc-600 uppercase tracking-wider">What will happen</p>
                <ol className="space-y-2 text-xs text-zinc-700">
                  <li className="flex gap-2">
                    <span className="text-orange-500 font-bold">1.</span>
                    <span>
                      Create shared network <code className="text-orange-600">cloudpanel-net</code>{' '}
                      if it doesn't exist
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-orange-500 font-bold">2.</span>
                    <span>
                      Connect <code className="text-zinc-900">{target.name}</code> to{' '}
                      <code className="text-orange-600">cloudpanel-net</code>
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-orange-500 font-bold">3.</span>
                    <span>
                      Remove the current <code className="text-zinc-900">{source.name}</code>{' '}
                      <span className="text-zinc-500">(preserves volumes — data is safe)</span>
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-orange-500 font-bold">4.</span>
                    <span>
                      Recreate <code className="text-zinc-900">{source.name}</code> on{' '}
                      <code className="text-orange-600">cloudpanel-net</code> with the right
                      database env vars
                    </span>
                  </li>
                </ol>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setStep('pick-target')}
                  className="px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors"
                >
                  Back
                </button>
                <button
                  onClick={doBind}
                  className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
                >
                  <Link2 className="w-4 h-4" strokeWidth={2} />
                  Link them
                </button>
              </div>
            </>
          )}

          {/* Binding step */}
          {step === 'binding' && (
            <div className="flex flex-col items-center gap-3 py-10">
              <Loader className="w-6 h-6 animate-spin text-orange-500" />
              <p className="text-sm text-zinc-600">Reconfiguring…</p>
              <p className="text-xs text-zinc-400">This usually takes 10–20 seconds.</p>
            </div>
          )}

          {/* Success step */}
          {step === 'success' && result && (
            <>
              {result.healthy === false ? (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
                  <div className="flex items-center gap-2 text-amber-700 mb-2">
                    <XCircle className="w-4 h-4" />
                    <span className="font-medium text-sm">Linked, but {source.name} crashed</span>
                  </div>
                  <p className="text-xs text-zinc-700 mb-2">
                    Containers are joined on the shared network, but the new container exited.
                    Check the log below for the reason.
                  </p>
                  {result.crashLogs && (
                    <pre className="bg-zinc-900 rounded-xl border border-amber-200 p-3 text-[10px] text-orange-300 font-mono max-h-40 overflow-auto whitespace-pre-wrap break-all">
                      {result.crashLogs}
                    </pre>
                  )}
                </div>
              ) : (
                <div className="bg-gradient-to-br from-emerald-50 to-transparent border border-emerald-200 rounded-2xl p-5">
                  <div className="flex items-center gap-2 text-emerald-700 mb-3">
                    <CheckCircle2 className="w-4 h-4" />
                    <span className="font-medium text-sm">Linked successfully</span>
                  </div>
                  <p className="text-xs text-zinc-700">
                    <code className="text-zinc-900">{source.name}</code> can now reach{' '}
                    <code className="text-zinc-900">{target?.name}</code> via the shared network.
                  </p>
                </div>
              )}

              {result.changes && Object.keys(result.changes).length > 0 && (
                <div className="bg-stone-50 rounded-2xl p-4 border border-zinc-200">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-2">
                    Updated environment
                  </p>
                  <div className="space-y-1">
                    {Object.entries(result.changes).map(([k, v]: any) => (
                      <div key={k} className="flex items-start justify-between gap-3 text-xs font-mono">
                        <span className="text-zinc-600">{k}</span>
                        <span className="text-zinc-700 break-all text-right">
                          {/password|secret|key/i.test(k) ? '••••••••' : String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.log && (
                <details>
                  <summary className="text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer">
                    View log
                  </summary>
                  <pre className="mt-2 bg-zinc-900 rounded-2xl border border-zinc-800 p-3 text-[10px] text-orange-300 font-mono max-h-48 overflow-auto whitespace-pre-wrap break-all">
                    {result.log.join('\n')}
                  </pre>
                </details>
              )}

              <button
                onClick={onClose}
                className="w-full px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
              >
                Done
              </button>
            </>
          )}

          {/* Failed step */}
          {step === 'failed' && (
            <>
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
                <div className="flex items-start gap-2 text-red-700">
                  <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <div className="flex-1">
                    <p className="font-medium text-sm">Link failed</p>
                    <p className="text-xs text-red-600 mt-1 break-all">{error}</p>
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setStep('pick-target')}
                  className="flex-1 px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-900 text-sm transition-colors"
                >
                  Try again
                </button>
                <button
                  onClick={onClose}
                  className="px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors"
                >
                  Close
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
