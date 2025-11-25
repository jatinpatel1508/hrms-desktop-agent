import { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { AppTracker } from '../services/app-tracker';
import { ScreenshotCapture } from '../services/screenshot-capture';
import { IdleDetector } from '../services/idle-detector';
import { TimeLogger } from '../services/time-logger';
import { ApiClient } from '../services/api-client';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let appTracker: AppTracker;
let screenshotCapture: ScreenshotCapture;
let idleDetector: IdleDetector;
let timeLogger: TimeLogger;
let apiClient: ApiClient;

const isDev = process.env.NODE_ENV === 'development';

// Setup IPC handler for login (will be initialized after apiClient is created)
let loginHandler: ((event: any, data: { email: string; password: string }) => Promise<any>) | null = null;

function setupLoginHandler() {
  if (loginHandler) return; // Already set up
  
  loginHandler = async (event: any, { email, password }: { email: string; password: string }) => {
    try {
      const result = await apiClient.login(email, password);
      return { success: true, data: result };
    } catch (error: any) {
      return {
        success: false,
        error: error.response?.data?.message || 'Invalid credentials',
      };
    }
  };
  
  ipcMain.handle('login', loginHandler);
}

function setupIpcHandlers() {
  // Get projects handler
  ipcMain.handle('get-projects', async () => {
    try {
      if (!apiClient) {
        throw new Error('API client not initialized');
      }
      const response = await apiClient.getProjects();
      return response.data || [];
    } catch (error: any) {
      console.error('Error getting projects:', error);
      return [];
    }
  });

  // Get tasks handler
  ipcMain.handle('get-tasks', async (event, projectId?: string) => {
    try {
      if (!apiClient) {
        throw new Error('API client not initialized');
      }
      const response = await apiClient.getTasks(projectId);
      return response.data || [];
    } catch (error: any) {
      console.error('Error getting tasks:', error);
      return [];
    }
  });

  // Start tracking handler
  ipcMain.on('start-tracking', async (event, projectId: string | null, taskId: string | null) => {
    try {
      if (timeLogger) {
        console.log('Main process: Starting tracking with projectId:', projectId, 'taskId:', taskId);
        await timeLogger.startTracking(projectId || undefined, taskId || undefined);
        // Send status update to renderer
        if (mainWindow) {
          const status = timeLogger.getStatus();
          mainWindow.webContents.send('status-update', {
            isTracking: status.isTracking,
            isIdle: status.isIdle,
            projectId: status.projectId,
            taskId: status.taskId,
            startTime: status.startTime,
          });
        }
      }
    } catch (error: any) {
      console.error('Error starting tracking:', error);
      // Send error to renderer
      if (mainWindow) {
        mainWindow.webContents.send('tracking-error', {
          message: error.response?.data?.message || error.message || 'Failed to start tracking',
        });
      }
    }
  });

  // Stop tracking handler
  ipcMain.on('stop-tracking', async () => {
    try {
      if (timeLogger) {
        await timeLogger.stopTracking();
        // Send status update to renderer
        if (mainWindow) {
          const status = timeLogger.getStatus();
          mainWindow.webContents.send('status-update', {
            isTracking: status.isTracking,
            isIdle: status.isIdle,
            projectId: status.projectId,
            taskId: status.taskId,
            startTime: status.startTime,
          });
        }
      }
    } catch (error) {
      console.error('Error stopping tracking:', error);
    }
  });

  // Set project handler
  ipcMain.on('set-project', async (event, projectId: string) => {
    try {
      if (timeLogger) {
        timeLogger.setProject(projectId);
        // Send status update to renderer
        if (mainWindow) {
          const status = timeLogger.getStatus();
          mainWindow.webContents.send('status-update', {
            isTracking: status.isTracking,
            isIdle: status.isIdle,
            projectId: status.projectId,
            taskId: status.taskId,
          });
        }
      }
    } catch (error) {
      console.error('Error setting project:', error);
    }
  });

  // Set task handler
  ipcMain.on('set-task', async (event, taskId: string | null) => {
    try {
      if (timeLogger) {
        timeLogger.setTask(taskId);
        // Send status update to renderer
        if (mainWindow) {
          const status = timeLogger.getStatus();
          mainWindow.webContents.send('status-update', {
            isTracking: status.isTracking,
            isIdle: status.isIdle,
            projectId: status.projectId,
            taskId: status.taskId,
          });
        }
      }
    } catch (error) {
      console.error('Error setting task:', error);
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 400,
    height: 600,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
    show: false,
    frame: false,
    resizable: false,
  });

  // Try multiple possible paths for renderer HTML
  const possiblePaths = [
    path.join(__dirname, '../renderer/index.html'), // From dist/main/
    path.join(process.cwd(), 'renderer/index.html'), // From project root
    path.join(__dirname, '../../renderer/index.html'), // Alternative
  ];
  
  const rendererPath = possiblePaths.find(p => fs.existsSync(p));
  if (rendererPath) {
    mainWindow.loadFile(rendererPath);
    // Show window when ready
    mainWindow.once('ready-to-show', () => {
      mainWindow?.show();
    });
  } else {
    console.error('Renderer HTML not found. Tried:', possiblePaths);
    // Show window anyway
    mainWindow.show();
  }
  
  if (isDev) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray() {
  // Try multiple possible icon paths
  const possibleIconPaths = [
    path.join(__dirname, '../assets/icon.png'),
    path.join(process.cwd(), 'assets/icon.png'),
    path.join(__dirname, '../../assets/icon.png'),
  ];
  
  let iconPath = possibleIconPaths.find(p => fs.existsSync(p));
  if (!iconPath) {
    iconPath = possibleIconPaths[0]; // Fallback to first path
  }
  
  const icon = nativeImage.createFromPath(iconPath);
  
  tray = new Tray(icon);
  
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show Window',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
        } else {
          createWindow();
        }
      },
    },
    {
      label: 'Start Tracking',
      click: () => {
        timeLogger.startTracking();
      },
    },
    {
      label: 'Stop Tracking',
      click: () => {
        timeLogger.stopTracking();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setToolTip('HRMS Time Tracker');
  tray.setContextMenu(contextMenu);

  tray.on('click', () => {
    if (mainWindow) {
      mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
    } else {
      createWindow();
    }
  });
}

async function checkAuthentication(): Promise<boolean> {
  try {
    // Try to get settings to verify token is valid
    await apiClient.getSettings();
    return true;
  } catch (error: any) {
    if (error.response?.status === 401) {
      return false;
    }
    // For other errors, assume not authenticated
    return false;
  }
}

async function showLoginWindow(): Promise<boolean> {
  return new Promise((resolve) => {
    const loginWindow = new BrowserWindow({
      width: 400,
      height: 500,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false,
      },
      modal: true,
      resizable: false,
      show: false,
    });

    // Create login HTML content
    const loginHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>Login - HRMS Time Tracker</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #f5f5f5;
            display: flex;
            justify-content: center;
            align-items: center;
            height: 100vh;
            padding: 20px;
          }
          .login-container {
            background: white;
            padding: 40px;
            border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            width: 100%;
            max-width: 350px;
          }
          h2 { margin-bottom: 30px; text-align: center; color: #333; }
          .form-group { margin-bottom: 20px; }
          label { display: block; margin-bottom: 5px; color: #555; font-size: 14px; }
          input {
            width: 100%;
            padding: 12px;
            border: 1px solid #ddd;
            border-radius: 4px;
            font-size: 14px;
          }
          button {
            width: 100%;
            padding: 12px;
            background: #4a90e2;
            color: white;
            border: none;
            border-radius: 4px;
            font-size: 16px;
            cursor: pointer;
            margin-top: 10px;
          }
          button:hover { background: #357abd; }
          button:disabled { background: #ccc; cursor: not-allowed; }
          .error {
            color: #d32f2f;
            font-size: 12px;
            margin-top: 5px;
            display: none;
          }
          .error.show { display: block; }
        </style>
      </head>
      <body>
        <div class="login-container">
          <h2>HRMS Time Tracker</h2>
          <form id="loginForm">
            <div class="form-group">
              <label for="email">Email</label>
              <input type="email" id="email" required autocomplete="email">
            </div>
            <div class="form-group">
              <label for="password">Password</label>
              <input type="password" id="password" required autocomplete="current-password">
            </div>
            <div class="error" id="error"></div>
            <button type="submit" id="submitBtn">Login</button>
          </form>
        </div>
        <script>
          const { ipcRenderer } = require('electron');
          const form = document.getElementById('loginForm');
          const errorDiv = document.getElementById('error');
          const submitBtn = document.getElementById('submitBtn');
          
          form.addEventListener('submit', async (e) => {
            e.preventDefault();
            submitBtn.disabled = true;
            errorDiv.classList.remove('show');
            errorDiv.textContent = '';
            
            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;
            
            try {
              const result = await ipcRenderer.invoke('login', { email, password });
              if (result.success) {
                ipcRenderer.send('login-success');
              } else {
                errorDiv.textContent = result.error || 'Login failed';
                errorDiv.classList.add('show');
                submitBtn.disabled = false;
              }
            } catch (error) {
              errorDiv.textContent = 'Login failed. Please try again.';
              errorDiv.classList.add('show');
              submitBtn.disabled = false;
            }
          });
        </script>
      </body>
      </html>
    `;

    loginWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(loginHTML)}`);
    loginWindow.show();

    // Handle login success
    ipcMain.once('login-success', () => {
      loginWindow.close();
      resolve(true);
    });

    loginWindow.on('closed', () => {
      resolve(false);
    });
  });
}

async function initializeApp() {
  // Initialize API client first
  apiClient = new ApiClient(process.env.API_URL || 'http://localhost:3000');
  
  // Setup IPC handlers
  setupLoginHandler();
  setupIpcHandlers();

  // Check if authenticated
  let isAuthenticated = await checkAuthentication();

  if (!isAuthenticated) {
    // Show login window
    const loginSuccess = await showLoginWindow();
    if (!loginSuccess) {
      app.quit();
      return;
    }
    // Verify authentication after login
    isAuthenticated = await checkAuthentication();
    if (!isAuthenticated) {
      console.error('Authentication failed after login');
      app.quit();
      return;
    }
  }

  // Initialize services after authentication
  timeLogger = new TimeLogger(apiClient);
  appTracker = new AppTracker(apiClient);
  screenshotCapture = new ScreenshotCapture(apiClient);
  idleDetector = new IdleDetector();

  // Start services
  appTracker.start();
  screenshotCapture.start();
  idleDetector.start((isIdle: boolean) => {
    timeLogger.setIdle(isIdle);
    // Send status update to renderer when idle state changes
    if (mainWindow) {
      const status = timeLogger.getStatus();
      mainWindow.webContents.send('status-update', {
        isTracking: status.isTracking,
        isIdle: status.isIdle,
      });
    }
  });
  timeLogger.startTracking();

  createTray();
  createWindow();
  
  // Send initial status update and reload projects after window is ready
  if (mainWindow) {
      mainWindow.webContents.once('did-finish-load', () => {
      const status = timeLogger.getStatus();
      mainWindow?.webContents.send('status-update', {
        isTracking: status.isTracking,
        isIdle: status.isIdle,
        projectId: status.projectId,
        taskId: status.taskId,
        startTime: status.startTime,
      });
      // Reload projects when window is ready
      mainWindow?.webContents.send('reload-projects');
    });
  }
}

app.whenReady().then(() => {
  initializeApp();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  // Cleanup
  if (appTracker) appTracker.stop();
  if (screenshotCapture) screenshotCapture.stop();
  if (idleDetector) idleDetector.stop();
  if (timeLogger) timeLogger.stopTracking();
});

