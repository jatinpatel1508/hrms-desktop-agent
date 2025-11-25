import screenshot from 'screenshot-desktop';
import sharp from 'sharp';
import { ApiClient } from './api-client';
import { ScreenshotType } from '../types';

export class ScreenshotCapture {
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning = false;
  private captureInterval = 5 * 60 * 1000; // 5 minutes default
  private screenshotType: ScreenshotType = ScreenshotType.FULL;
  private blurAmount = 10;

  constructor(private apiClient: ApiClient) {
    this.loadSettings();
  }

  private async loadSettings() {
    try {
      const intervalSetting = await this.apiClient.getSetting('screenshot_interval');
      if (intervalSetting?.data) {
        this.captureInterval = parseInt(intervalSetting.data) * 60 * 1000;
      }

      const typeSetting = await this.apiClient.getSetting('screenshot_type');
      if (typeSetting?.data) {
        this.screenshotType = typeSetting.data as ScreenshotType;
      }

      const blurSetting = await this.apiClient.getSetting('screenshot_blur');
      if (blurSetting?.data) {
        this.blurAmount = parseInt(blurSetting.data);
      }
    } catch (error) {
      console.error('Error loading screenshot settings:', error);
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.capture();
    this.intervalId = setInterval(() => this.capture(), this.captureInterval);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
  }

  private async capture() {
    try {
      let imageBuffer = await screenshot({ format: 'png' });

      // Process image based on type
      if (this.screenshotType === ScreenshotType.BLURRED) {
        imageBuffer = await sharp(imageBuffer)
          .blur(this.blurAmount)
          .png()
          .toBuffer();
      } else if (this.screenshotType === ScreenshotType.THUMBNAIL) {
        imageBuffer = await sharp(imageBuffer)
          .resize(320, 240, { fit: 'inside' })
          .png()
          .toBuffer();
      }

      // Upload to server
      await this.apiClient.uploadScreenshot(imageBuffer, {
        type: this.screenshotType,
        capturedAt: new Date(),
      });
    } catch (error) {
      console.error('Error capturing screenshot:', error);
    }
  }

  updateSettings(interval?: number, type?: ScreenshotType, blur?: number) {
    if (interval !== undefined) {
      this.captureInterval = interval * 60 * 1000;
      if (this.isRunning) {
        this.stop();
        this.start();
      }
    }
    if (type !== undefined) {
      this.screenshotType = type;
    }
    if (blur !== undefined) {
      this.blurAmount = blur;
    }
  }
}

