import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Monitor, Sofa, Server, Eye, X } from 'lucide-react';
import { OfficeSceneManager } from '../office/OfficeSceneManager';
import type { CameraPreset, OfficeActivityState, WorkerSnapshot } from '../types/terminal';

interface OfficeViewportProps {
  activity: OfficeActivityState;
}

const PRESETS: Array<{ id: CameraPreset; label: string; icon: typeof Eye }> = [
  { id: 'overview', label: 'Overview', icon: Eye },
  { id: 'desks', label: 'Desks', icon: Monitor },
  { id: 'lounge', label: 'Lounge', icon: Sofa },
  { id: 'server', label: 'Server', icon: Server },
];

export function OfficeViewport({ activity }: OfficeViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<OfficeSceneManager | null>(null);

  const [activePreset, setActivePreset] = useState<CameraPreset>('overview');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [selectedWorker, setSelectedWorker] = useState<WorkerSnapshot | null>(null);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const manager = new OfficeSceneManager(container, {
      onSelectWorker: (snapshot) => setSelectedWorker(snapshot),
      onContextLost: () => setContextLost(true),
    });
    managerRef.current = manager;

    return () => {
      manager.dispose();
      managerRef.current = null;
    };
  }, []);

  useEffect(() => {
    managerRef.current?.setActivity(activity);
  }, [activity]);

  const handlePreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    managerRef.current?.setCameraPreset(preset);
  };

  const isWorking = activity.state === 'working';
  const shortCmd = activity.command ? activity.command.split(/\s+/).slice(0, 2).join(' ') : '';

  return (
    <div className="relative w-full h-full bg-[#111722] select-none overflow-hidden">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top-Left Clean Title & Office State (Static Typography, No Pulsating Dots) */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-3 rounded-lg border border-white/10 bg-[#0d121a]/88 px-3 py-1.5 text-xs text-slate-200">
        <span className="font-semibold tracking-tight text-white whitespace-nowrap">
          Kantor 3D
        </span>
        <span className="text-slate-500" aria-hidden="true">/</span>
        <span className={isWorking ? 'font-medium text-emerald-400 whitespace-nowrap' : 'font-medium text-sky-300 whitespace-nowrap'}>
          {isWorking ? `Bekerja${shortCmd ? ` (${shortCmd})` : ''}` : 'Santai (Idle)'}
        </span>
      </div>

      {/* Selected Worker Inspection Card (if user clicks a 3D character) */}
      {selectedWorker && (
        <div className="absolute top-3 right-3 z-10 flex items-start gap-3 rounded-lg border border-white/10 bg-[#0d121a]/92 px-3 py-2 text-xs text-slate-200 max-w-[240px]">
          <div className="min-w-0">
            <div className="font-semibold text-white truncate">{selectedWorker.name}</div>
            <div className="text-slate-400 truncate">{selectedWorker.role}</div>
            <div className="mt-1 text-emerald-300 truncate">{selectedWorker.activityText}</div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedWorker(null)}
            aria-label="Close worker card"
            className="text-slate-400 hover:text-white p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Bottom-Center Camera Dock */}
      <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1 flex items-center gap-1 rounded-md border border-white/10 bg-[#0d121a]/88 px-2.5 py-0.5 text-[11px] font-medium text-slate-300 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3" />
              <span>Kamera</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" />
              <span>Sembunyikan</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-white/10 bg-[#0d121a]/90 p-1">
            {PRESETS.map((preset) => {
              const Icon = preset.icon;
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePreset(preset.id)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0d121a] text-center p-4">
          <p className="text-sm font-medium text-slate-200">Konteks WebGL terputus.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
          >
            Muat Ulang 3D
          </button>
        </div>
      )}
    </div>
  );
}
