declare module 'active-win' {
  interface WindowInfo {
    platform: 'macos' | 'windows' | 'linux';
    title: string;
    id?: number;
    bounds: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    owner: {
      name: string;
      processId: number;
      path: string;
      bundleId?: string;
    };
    memoryUsage?: number;
  }

  function activeWin(): Promise<WindowInfo | undefined>;
  export = activeWin;
}

