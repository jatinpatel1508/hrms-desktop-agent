import { ApiClient } from './api-client';

export class TimeLogger {
  private currentTimeLogId: string | null = null;
  private currentProjectId: string | null = null;
  private currentTaskId: string | null = null;
  private startTime: Date | null = null;
  private isTracking = false;
  private isIdle = false;
  private idleStartTime: Date | null = null;
  private totalIdleTime = 0; // in seconds
  private updateInterval: NodeJS.Timeout | null = null;

  constructor(private apiClient: ApiClient) {}

  async startTracking(projectId?: string, taskId?: string) {
    if (this.isTracking) {
      await this.stopTracking();
    }

    this.currentProjectId = projectId || null;
    this.currentTaskId = taskId || null;
    this.startTime = new Date();
    this.isTracking = true;
    this.totalIdleTime = 0;

    try {
      const payload: any = {
        startTime: this.startTime.toISOString(),
        duration: 0,
        idleTime: 0,
      };
      
      // Only include projectId and taskId if they have values (not null)
      if (this.currentProjectId) {
        payload.projectId = this.currentProjectId;
      }
      if (this.currentTaskId) {
        payload.taskId = this.currentTaskId;
        // If taskId is provided but projectId is not, we should still include projectId
        // The backend will validate the relationship
      }
      
      console.log('TimeLogger: Creating time log with payload:', payload);
      const response = await this.apiClient.createTimeLog(payload);

      this.currentTimeLogId = response.data.id;

      // Update every minute
      this.updateInterval = setInterval(() => this.updateTimeLog(), 60000);
    } catch (error) {
      console.error('Error starting time log:', error);
      this.isTracking = false;
    }
  }

  async stopTracking() {
    if (!this.isTracking) return;

    this.isTracking = false;

    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }

    if (this.currentTimeLogId && this.startTime) {
      const endTime = new Date();
      const duration = Math.floor((endTime.getTime() - this.startTime.getTime()) / 1000);

      try {
        await this.apiClient.updateTimeLog(this.currentTimeLogId, {
          endTime: endTime.toISOString(),
          duration: duration - this.totalIdleTime,
          idleTime: this.totalIdleTime,
        });

        this.currentTimeLogId = null;
        this.startTime = null;
        this.totalIdleTime = 0;
      } catch (error) {
        console.error('Error stopping time log:', error);
      }
    }
  }

  setIdle(idle: boolean) {
    if (this.isIdle === idle) return;

    this.isIdle = idle;

    if (idle) {
      this.idleStartTime = new Date();
    } else if (this.idleStartTime) {
      const idleDuration = Math.floor(
        (new Date().getTime() - this.idleStartTime.getTime()) / 1000,
      );
      this.totalIdleTime += idleDuration;
      this.idleStartTime = null;
    }
  }

  setProject(projectId: string) {
    this.currentProjectId = projectId;
    // Clear task when project changes
    this.currentTaskId = null;
    if (this.currentTimeLogId) {
      const payload: any = { projectId };
      // Only include taskId if we want to explicitly set it to null (which we don't - we just omit it)
      // If we need to clear taskId, we can send undefined or omit it
      this.apiClient.updateTimeLog(this.currentTimeLogId, payload);
    }
  }

  setTask(taskId: string | null) {
    this.currentTaskId = taskId;
    if (this.currentTimeLogId) {
      const payload: any = {};
      // Only include taskId if it has a value
      if (taskId) {
        payload.taskId = taskId;
      }
      this.apiClient.updateTimeLog(this.currentTimeLogId, payload);
    }
  }

  private async updateTimeLog() {
    if (!this.isTracking || !this.currentTimeLogId || !this.startTime) return;

    const now = new Date();
    const duration = Math.floor((now.getTime() - this.startTime.getTime()) / 1000);
    const currentIdleTime = this.isIdle && this.idleStartTime
      ? this.totalIdleTime + Math.floor((now.getTime() - this.idleStartTime.getTime()) / 1000)
      : this.totalIdleTime;

    try {
      await this.apiClient.updateTimeLog(this.currentTimeLogId, {
        duration: duration - currentIdleTime,
        idleTime: currentIdleTime,
      });
    } catch (error) {
      console.error('Error updating time log:', error);
    }
  }

  getStatus() {
    return {
      isTracking: this.isTracking,
      isIdle: this.isIdle,
      projectId: this.currentProjectId,
      taskId: this.currentTaskId,
      startTime: this.startTime,
      totalIdleTime: this.totalIdleTime,
    };
  }
}

