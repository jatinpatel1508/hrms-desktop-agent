import axios, { AxiosInstance } from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';

export class ApiClient {
  private client: AxiosInstance;
  private token: string | null = null;
  private storagePath: string;

  constructor(baseURL: string) {
    this.client = axios.create({
      baseURL,
      timeout: 10000,
    });

    // Get storage path
    const userDataPath = app.getPath('userData');
    this.storagePath = path.join(userDataPath, 'auth.json');

    // Load token from storage
    this.loadToken();
  }

  setToken(token: string) {
    this.token = token;
    this.client.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    this.saveToken(token);
  }

  private loadToken() {
    try {
      if (fs.existsSync(this.storagePath)) {
        const data = JSON.parse(fs.readFileSync(this.storagePath, 'utf-8'));
        if (data.token) {
          this.token = data.token;
          this.client.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
        }
      }
    } catch (error) {
      console.error('Error loading token:', error);
    }
  }

  private saveToken(token: string) {
    try {
      const data = { token };
      fs.writeFileSync(this.storagePath, JSON.stringify(data), 'utf-8');
    } catch (error) {
      console.error('Error saving token:', error);
    }
  }

  async login(email: string, password: string) {
    const response = await this.client.post('/auth/login', { email, password });
    if (response.data.access_token) {
      this.setToken(response.data.access_token);
    }
    return response.data;
  }

  async createTimeLog(data: any) {
    return this.client.post('/time-logs', data);
  }

  async updateTimeLog(id: string, data: any) {
    return this.client.patch(`/time-logs/${id}`, data);
  }

  async getActiveTimeLog() {
    return this.client.get('/time-logs/active');
  }

  async createAppUsageLog(data: any) {
    return this.client.post('/app-usage', data);
  }

  async createAppUsageLogBatch(data: any[]) {
    return this.client.post('/app-usage/batch', data);
  }

  async uploadScreenshot(file: Buffer, metadata: any) {
    const FormData = require('form-data');
    const formData = new FormData();
    formData.append('file', file, {
      filename: 'screenshot.png',
      contentType: 'image/png',
    });
    formData.append('type', metadata.type);
    formData.append('capturedAt', metadata.capturedAt.toISOString());

    return this.client.post('/screenshots', formData, {
      headers: {
        ...formData.getHeaders(),
      },
    });
  }

  async getProjects() {
    return this.client.get('/projects');
  }

  async getTasks(projectId?: string) {
    const params = projectId ? { projectId } : {};
    return this.client.get('/tasks', { params });
  }

  async getSettings() {
    return this.client.get('/settings');
  }

  async getSetting(key: string) {
    return this.client.get(`/settings/${key}/value`);
  }
}

