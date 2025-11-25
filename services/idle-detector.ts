import { app, powerMonitor } from 'electron';
import * as os from 'os';

export class IdleDetector {
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning = false;
  private lastActivityTime = Date.now();
  private idleThreshold = 5 * 60 * 1000; // 5 minutes default
  private checkInterval = 10000; // Check every 10 seconds
  private onIdleChangeCallback: ((isIdle: boolean) => void) | null = null;
  private isIdle = false;
  private platform: NodeJS.Platform;

  constructor() {
    this.platform = process.platform;
    this.setupActivityListeners();
  }

  private setupActivityListeners() {
    // Use Electron's powerMonitor for system-level idle detection
    if (powerMonitor) {
      powerMonitor.on('suspend', () => {
        this.setIdle(true);
      });

      powerMonitor.on('resume', () => {
        this.lastActivityTime = Date.now();
        this.setIdle(false);
      });

      powerMonitor.on('lock-screen', () => {
        this.setIdle(true);
      });

      powerMonitor.on('unlock-screen', () => {
        this.lastActivityTime = Date.now();
        this.setIdle(false);
      });
    }

    // Platform-specific activity monitoring
    this.setupPlatformSpecificListeners();
  }

  private setupPlatformSpecificListeners() {
    // For Windows, macOS, and Linux, we'll use a combination of approaches
    // Since native mouse/keyboard hooks require native modules, we'll use
    // a polling approach with system idle time where available
    
    if (this.platform === 'win32') {
      this.setupWindowsListeners();
    } else if (this.platform === 'darwin') {
      this.setupMacOSListeners();
    } else if (this.platform === 'linux') {
      this.setupLinuxListeners();
    }
  }

  private setupWindowsListeners() {
    // Windows: Use GetLastInputInfo API through a native module or polling
    // For now, we'll use a hybrid approach with powerMonitor and polling
    // In production, consider using a native module like 'windows-idle-time'
    try {
      // Try to use native Windows API if available
      // This would require a native module - for now using fallback
      this.usePollingMethod();
    } catch (error) {
      console.warn('Windows-specific idle detection not available, using fallback');
      this.usePollingMethod();
    }
  }

  private setupMacOSListeners() {
    // macOS: Can use IOKit or CGEventSourceSecondsSinceLastEventType
    // For now using polling with powerMonitor
    this.usePollingMethod();
  }

  private setupLinuxListeners() {
    // Linux: Can use X11 XScreenSaverQueryInfo or DBus
    // For now using polling
    this.usePollingMethod();
  }

  private usePollingMethod() {
    // Fallback: Poll system idle time using available APIs
    // This is less accurate but works across all platforms
    // In production, consider using native modules for better accuracy
  }

  start(onIdleChange?: (isIdle: boolean) => void) {
    if (this.isRunning) return;
    this.isRunning = true;
    this.onIdleChangeCallback = onIdleChange || null;
    this.lastActivityTime = Date.now();
    
    // Check idle state periodically
    this.intervalId = setInterval(() => {
      this.checkIdle();
      this.updateLastActivityTime();
    }, this.checkInterval);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
  }

  private async updateLastActivityTime() {
    // Try to get actual system idle time
    // This is a simplified version - in production, use native modules
    try {
      // For now, we'll assume activity if the system is not suspended
      if (powerMonitor && !powerMonitor.getSystemIdleState) {
        // If we can't get system idle state, use time-based detection
        // In a real implementation, you'd use native modules here
        return;
      }
    } catch (error) {
      // Fallback to time-based detection
    }
  }

  private checkIdle() {
    // Calculate time since last known activity
    const timeSinceLastActivity = Date.now() - this.lastActivityTime;
    const shouldBeIdle = timeSinceLastActivity >= this.idleThreshold;

    // Also check system idle state if available
    let systemIdle = false;
    try {
      if (powerMonitor && (powerMonitor as any).getSystemIdleTime) {
        const idleTime = (powerMonitor as any).getSystemIdleTime();
        systemIdle = idleTime >= this.idleThreshold / 1000;
      }
    } catch (error) {
      // System idle time not available, use time-based detection
    }

    const finalIdleState = shouldBeIdle || systemIdle;

    if (finalIdleState !== this.isIdle) {
      this.setIdle(finalIdleState);
    }
  }

  private setIdle(idle: boolean) {
    if (this.isIdle === idle) return;
    
    this.isIdle = idle;
    
    if (idle) {
      // When going idle, don't update lastActivityTime
      // It will be updated when activity resumes
    } else {
      // When resuming from idle, update activity time
      this.lastActivityTime = Date.now();
    }
    
    if (this.onIdleChangeCallback) {
      this.onIdleChangeCallback(idle);
    }
  }

  // Public method to manually update activity (can be called from other services)
  updateActivity() {
    this.lastActivityTime = Date.now();
    if (this.isIdle) {
      this.setIdle(false);
    }
  }

  setIdleThreshold(thresholdMinutes: number) {
    this.idleThreshold = thresholdMinutes * 60 * 1000;
  }

  isCurrentlyIdle(): boolean {
    return this.isIdle;
  }

  getLastActivityTime(): Date {
    return new Date(this.lastActivityTime);
  }
}
