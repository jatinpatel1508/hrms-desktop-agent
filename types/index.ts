export enum ScreenshotType {
  FULL = 'full',
  BLURRED = 'blurred',
  THUMBNAIL = 'thumbnail',
}

export interface TimeLog {
  id: string;
  userId: string;
  projectId?: string;
  startTime: Date;
  endTime?: Date;
  duration: number;
  idleTime: number;
  description?: string;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  billingRate?: number;
  isActive: boolean;
}

export interface AppUsageLog {
  id: string;
  userId: string;
  appName: string;
  windowTitle?: string;
  startTime: Date;
  endTime?: Date;
  duration: number;
  isProductive: boolean;
}

