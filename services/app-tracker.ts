import activeWin from 'active-win';
import { ApiClient } from './api-client';

interface AppUsage {
  appName: string;
  windowTitle: string;
  startTime: Date;
  endTime?: Date;
  duration: number;
}

export class AppTracker {
  private intervalId: NodeJS.Timeout | null = null;
  private currentApp: AppUsage | null = null;
  private appUsageBuffer: AppUsage[] = [];
  private readonly bufferSize = 10;
  private readonly trackInterval = 5000; // 5 seconds
  private isRunning = false;

  constructor(private apiClient: ApiClient) {}

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.intervalId = setInterval(() => this.trackApp(), this.trackInterval);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    this.flushBuffer();
  }

  private async trackApp() {
    try {
      const window = await activeWin();
      
      if (!window) {
        return;
      }

      const appName = window.owner.name || 'Unknown';
      const windowTitle = window.title || '';

      if (this.currentApp && this.currentApp.appName === appName) {
        // Same app, update duration
        this.currentApp.duration += this.trackInterval / 1000;
        this.currentApp.endTime = new Date();
      } else {
        // Different app, save previous and start new
        if (this.currentApp) {
          this.currentApp.endTime = new Date();
          this.addToBuffer(this.currentApp);
        }

        this.currentApp = {
          appName,
          windowTitle,
          startTime: new Date(),
          duration: 0,
        };
      }
    } catch (error) {
      console.error('Error tracking app:', error);
    }
  }

  private addToBuffer(appUsage: AppUsage) {
    this.appUsageBuffer.push(appUsage);

    if (this.appUsageBuffer.length >= this.bufferSize) {
      this.flushBuffer();
    }
  }

  private async flushBuffer() {
    if (this.appUsageBuffer.length === 0) return;

    try {
      const logs = this.appUsageBuffer.map((app) => ({
        appName: app.appName,
        windowTitle: app.windowTitle,
        startTime: app.startTime.toISOString(),
        endTime: app.endTime?.toISOString(),
        duration: app.duration,
        isProductive: this.isProductiveApp(app.appName),
      }));

      await this.apiClient.createAppUsageLogBatch(logs);
      this.appUsageBuffer = [];
    } catch (error) {
      console.error('Error flushing app usage buffer:', error);
    }
  }

  private isProductiveApp(appName: string): boolean {
    const productiveApps = [
      'Visual Studio Code',
      'Code',
      'Chrome',
      'Firefox',
      'Safari',
      'Microsoft Edge',
      'Slack',
      'Microsoft Teams',
      'Zoom',
      'Notion',
      'Obsidian',
    ];

    const unproductiveApps = [
      'Steam',
      'Discord',
      'Spotify',
      'YouTube',
      'Netflix',
    ];

    const lowerAppName = appName.toLowerCase();
    
    if (unproductiveApps.some((app) => lowerAppName.includes(app.toLowerCase()))) {
      return false;
    }

    return productiveApps.some((app) => lowerAppName.includes(app.toLowerCase()));
  }
}

