export type JobCategory = 'package' | 'build' | 'network' | 'compute' | 'shell' | 'idle';

export interface OfficeActivityState {
  state: 'idle' | 'working';
  command: string;
  category: JobCategory;
  intensity: number;
  childCount: number;
  cwd?: string;
}

export type CameraPreset = 'overview' | 'desks' | 'lounge' | 'server';

export interface WorkerSnapshot {
  id: string;
  name: string;
  role: string;
  activityText: string;
  isWorking: boolean;
}
