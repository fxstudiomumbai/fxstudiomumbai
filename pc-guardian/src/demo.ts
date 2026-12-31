import type {
  AdvancedAction, Api, DupGroup, FileItem, FolderItem, JunkCat, Proc, StartupItem, SystemStatus,
} from './types';
import { GB, MB, sleep } from './utils/format';

const now = () => Math.floor(Date.now() / 1000);
const day = 86400;

const sys = {
  total: 476 * GB,
  used: 436 * GB,
  ramTotal: 16 * GB,
  ramUsed: 12.1 * GB,
  boot: Date.now() - 3.2 * day * 1000,
};

function p(
  pid: number, name: string, cpu: number, memMB: number, threads: number, ageMin: number,
  hasWindow = false, foreground = false, prot = false, user = 'You',
): Proc {
  return { pid, name, cpu, memMB, threads, ageMin, hasWindow, foreground, protected: prot, user };
}

let procs: Proc[] = [
  p(4, 'System', 0.4, 0.1, 190, 4600, false, false, true, 'SYSTEM'),
  p(1032, 'svchost.exe', 0.2, 48, 12, 4600, false, false, true, 'SYSTEM'),
  p(2210, 'MsMpEng.exe', 1.9, 262, 28, 4600, false, false, true, 'SYSTEM'),
  p(3304, 'explorer.exe', 0.6, 142, 74, 4500, true, false, true),
  p(5120, 'chrome.exe', 6.1, 824, 38, 310, true, true),
  p(5908, 'Code.exe', 2.2, 541, 31, 220, true),
  p(6120, 'Teams.exe', 0.1, 412, 46, 4400),
  p(6240, 'Spotify.exe', 0.3, 291, 33, 2100),
  p(6388, 'OneDrive.exe', 0.0, 121, 18, 4500),
  p(6402, 'Dropbox.exe', 0.0, 163, 24, 4500),
  p(6511, 'AdobeCollabSync.exe', 0.0, 95, 9, 4400),
  p(6530, 'AdobeUpdateService.exe', 0.0, 38, 6, 4400),
  p(6602, 'GoogleUpdate.exe', 0.0, 22, 4, 4400),
  p(6710, 'EpicGamesLauncher.exe', 0.1, 381, 52, 4300),
  p(6822, 'steamwebhelper.exe', 0.4, 266, 21, 4300),
  p(6990, 'Discord.exe', 0.6, 334, 40, 3900),
  p(7120, 'node.exe', 0.0, 212, 11, 1700),
  p(7234, 'com.docker.backend.exe', 1.1, 781, 64, 2800),
  p(7311, 'RtkAudUService64.exe', 0.0, 14, 5, 4500),
  p(7420, 'Widgets.exe', 0.0, 71, 14, 4500),
  p(7512, 'SearchApp.exe', 0.0, 121, 19, 4500),
  p(7600, 'WhatsApp.exe', 0.2, 238, 30, 1200),
];

const f = (path: string, size: number, ageDays: number): FileItem => ({
  path, size, modified: now() - ageDays * day,
});

let files: FileItem[] = [
  f('C:\\Users\\You\\AppData\\Local\\Docker\\wsl\\data\\ext4.vhdx', 38.4 * GB, 2),
  f('C:\\hiberfil.sys', 12.7 * GB, 40),
  f('C:\\Users\\You\\Videos\\Screen Recordings\\project-demo-raw.mp4', 9.8 * GB, 210),
  f('C:\\Users\\You\\Downloads\\Win11_23H2_English_x64.iso', 6.3 * GB, 380),
  f('C:\\Users\\You\\Downloads\\ubuntu-22.04.3-desktop-amd64.iso', 4.7 * GB, 520),
  f('C:\\Games\\Steam\\steamapps\\shadercache\\shader_backup.bin', 4.2 * GB, 90),
  f('C:\\Users\\You\\AppData\\Local\\Temp\\installer_cache_9f3a.tmp', 3.6 * GB, 150),
  f('C:\\Users\\You\\Documents\\VMs\\kali-linux.vdi', 3.4 * GB, 301),
  f('C:\\Users\\You\\Downloads\\Adobe_Photoshop_Setup.zip', 2.9 * GB, 440),
  f('C:\\Users\\You\\Videos\\wedding-footage-4k.mov', 2.6 * GB, 700),
  f('C:\\Windows.old\\Windows\\SoftwareDistribution\\backup.cab', 2.3 * GB, 260),
  f('C:\\Users\\You\\AppData\\Local\\CrashDumps\\chrome.exe.8812.dmp', 1.9 * GB, 33),
  f('C:\\Users\\You\\Downloads\\dataset_final_v3.csv', 1.6 * GB, 120),
  f('C:\\Users\\You\\Desktop\\old-backup-2021.zip', 1.4 * GB, 1100),
  f('C:\\Users\\You\\Music\\Podcasts\\archive.wav', 1.1 * GB, 600),
  f('C:\\Users\\You\\AppData\\Local\\Packages\\Spotify\\cache.db', 920 * MB, 12),
  f('C:\\Users\\You\\Downloads\\node_modules_backup.7z', 810 * MB, 250),
  f('C:\\Users\\You\\Pictures\\RAW\\IMG_dump_2022.tar', 760 * MB, 900),
  f('C:\\ProgramData\\Package Cache\\vs_installer_cache.exe', 640 * MB, 400),
  f('C:\\Users\\You\\Downloads\\setup_unity_hub_2023.exe', 480 * MB, 300),
  f('C:\\Users\\You\\AppData\\Roaming\\Code\\logs\\exthost.log', 330 * MB, 14),
  f('C:\\Users\\You\\Downloads\\conference-talk.mkv', 290 * MB, 160),
  f('C:\\Users\\You\\Documents\\Archive\\thesis-drafts.zip', 190 * MB, 800),
  f('C:\\Users\\You\\Downloads\\game_patch_1.2.exe', 140 * MB, 70),
  f('C:\\Users\\You\\Downloads\\Zoom_Installer.exe', 110 * MB, 130),
];

let folders: FolderItem[] = [
  { path: 'C:\\Users\\You\\AppData', size: 92.4 * GB, files: 188240 },
  { path: 'C:\\Windows', size: 61.8 * GB, files: 241900 },
  { path: 'C:\\Program Files', size: 49.3 * GB, files: 96310 },
  { path: 'C:\\Users\\You\\Downloads', size: 41.7 * GB, files: 1980 },
  { path: 'C:\\Games', size: 38.2 * GB, files: 22850 },
  { path: 'C:\\Users\\You\\Videos', size: 29.5 * GB, files: 214 },
  { path: 'C:\\Program Files (x86)', size: 22.9 * GB, files: 61200 },
  { path: 'C:\\ProgramData', size: 14.1 * GB, files: 48320 },
  { path: 'C:\\Users\\You\\Documents', size: 11.6 * GB, files: 9120 },
  { path: 'C:\\Windows.old', size: 8.8 * GB, files: 112000 },
  { path: 'C:\\hiberfil.sys', size: 12.7 * GB, files: 1 },
  { path: 'C:\\Users\\You\\Pictures', size: 6.4 * GB, files: 4380 },
].sort((a, b) => b.size - a.size);

let dups: DupGroup[] = [
  { id: 'd1', size: 1.4 * GB, files: ['C:\\Users\\You\\Desktop\\old-backup-2021.zip', 'C:\\Users\\You\\Documents\\Archive\\old-backup-2021 (1).zip', 'C:\\Users\\You\\Downloads\\old-backup-2021.zip'] },
  { id: 'd2', size: 810 * MB, files: ['C:\\Users\\You\\Downloads\\node_modules_backup.7z', 'C:\\Users\\You\\Documents\\Dev\\node_modules_backup.7z'] },
  { id: 'd3', size: 480 * MB, files: ['C:\\Users\\You\\Downloads\\setup_unity_hub_2023.exe', 'C:\\Users\\You\\Desktop\\setup_unity_hub_2023 - Copy.exe'] },
  { id: 'd4', size: 140 * MB, files: ['C:\\Users\\You\\Downloads\\game_patch_1.2.exe', 'C:\\Users\\You\\Downloads\\game_patch_1.2 (2).exe', 'C:\\Games\\Installers\\game_patch_1.2.exe'] },
  { id: 'd5', size: 64 * MB, files: ['C:\\Users\\You\\Pictures\\Trip\\panorama.psd', 'C:\\Users\\You\\Pictures\\Trip\\backup\\panorama.psd'] },
];

let junk: JunkCat[] = [
  { id: 'user_temp', label: 'User temp files', description: 'Temporary files left behind by apps (%TEMP%)', risk: 'safe', size: 5.8 * GB, files: 14210 },
  { id: 'win_temp', label: 'Windows temp files', description: 'System-wide temporary files', risk: 'safe', size: 1.2 * GB, files: 2310 },
  { id: 'wu_cache', label: 'Windows Update downloads', description: 'Installer files already applied by Windows Update', risk: 'low', size: 7.4 * GB, files: 4120 },
  { id: 'browser', label: 'Browser caches', description: 'Chrome & Edge cached web content (logins are kept)', risk: 'safe', size: 3.9 * GB, files: 31870 },
  { id: 'thumbs', label: 'Thumbnail cache', description: 'Explorer picture thumbnails, rebuilt automatically', risk: 'safe', size: 640 * MB, files: 14 },
  { id: 'crash', label: 'Crash dumps & error reports', description: 'Memory dumps and Windows Error Reporting files', risk: 'safe', size: 2.3 * GB, files: 87 },
  { id: 'recycle', label: 'Recycle Bin', description: 'Files you already deleted', risk: 'low', size: 4.6 * GB, files: 318 },
];

let startup: StartupItem[] = [
  { id: 'user|Discord', name: 'Discord', command: 'C:\\Users\\You\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe', scope: 'user', impact: 'High', enabled: true },
  { id: 'user|Spotify', name: 'Spotify', command: 'C:\\Users\\You\\AppData\\Roaming\\Spotify\\Spotify.exe /minimized', scope: 'user', impact: 'High', enabled: true },
  { id: 'user|EpicGamesLauncher', name: 'Epic Games Launcher', command: 'C:\\Program Files (x86)\\Epic Games\\Launcher\\EpicGamesLauncher.exe -silent', scope: 'user', impact: 'High', enabled: true },
  { id: 'user|OneDrive', name: 'OneDrive', command: '"C:\\Users\\You\\AppData\\Local\\Microsoft\\OneDrive\\OneDrive.exe" /background', scope: 'user', impact: 'High', enabled: true },
  { id: 'machine|AdobeGCInvoker', name: 'Adobe GC Invoker', command: 'C:\\Program Files (x86)\\Common Files\\Adobe\\AdobeGCClient\\AGCInvokerUtility.exe', scope: 'machine', impact: 'Medium', enabled: true },
  { id: 'machine|RtkAudUService', name: 'Realtek Audio', command: 'C:\\Windows\\System32\\RtkAudUService64.exe -background', scope: 'machine', impact: 'Low', enabled: true },
];

const advanced: AdvancedAction[] = [
  { id: 'hibernate', label: 'Turn off hibernation', description: 'Deletes hiberfil.sys (often 4-12 GB). Fast Startup is disabled too.', estimate: 12.7 * GB, needsAdmin: true },
  { id: 'dism', label: 'Windows component cleanup', description: 'DISM StartComponentCleanup removes superseded update files. Takes a few minutes.', estimate: 0, needsAdmin: true },
];

const jitter = (v: number, amt: number) => Math.max(0, +(v + (Math.random() - 0.5) * amt).toFixed(1));

export function createDemoApi(): Api {
  return {
    mode: 'demo',
    async status(): Promise<SystemStatus> {
      await sleep(120);
      return {
        hostname: 'DEMO-PC', os: 'Windows 11 (demo)', drive: 'C:',
        total: sys.total, used: sys.used, free: sys.total - sys.used,
        cpu: jitter(17, 14), ramTotal: sys.ramTotal, ramUsed: sys.ramUsed,
        uptime: Math.floor((Date.now() - sys.boot) / 1000), isAdmin: true,
      };
    },
    async processes() {
      await sleep(350);
      return procs.map((x) => ({ ...x, cpu: x.cpu > 0.5 ? jitter(x.cpu, 1.2) : x.cpu }));
    },
    async kill(pids) {
      await sleep(400);
      const killed: number[] = [];
      const failed: { pid: number; reason: string }[] = [];
      let freed = 0;
      for (const pid of pids) {
        const proc = procs.find((x) => x.pid === pid);
        if (!proc) failed.push({ pid, reason: 'Already closed' });
        else if (proc.protected) failed.push({ pid, reason: 'Protected system process' });
        else {
          killed.push(pid);
          freed += proc.memMB;
        }
      }
      procs = procs.filter((x) => !killed.includes(x.pid));
      sys.ramUsed = Math.max(2 * GB, sys.ramUsed - freed * MB);
      return { killed, failed, freedMB: +freed.toFixed(1) };
    },
    async largeFiles(_path, minMB, limit) {
      await sleep(1100);
      const list = files.filter((x) => x.size >= minMB * MB).sort((a, b) => b.size - a.size).slice(0, limit);
      return { files: list, scanned: 412_380, seconds: 1.1 };
    },
    async folders() {
      await sleep(900);
      return folders.map((x) => ({ ...x }));
    },
    async duplicates(_path, minMB) {
      await sleep(1300);
      return dups.filter((g) => g.size >= minMB * MB).map((g) => ({ ...g }));
    },
    async deleteFiles(paths) {
      await sleep(500);
      let freed = 0;
      let deleted = 0;
      const failed: string[] = [];
      for (const path of paths) {
        if (/hiberfil\.sys$/i.test(path)) {
          failed.push(path);
          continue;
        }
        const size = files.find((x) => x.path === path)?.size
          ?? dups.find((g) => g.files.includes(path))?.size ?? 0;
        freed += size;
        deleted++;
      }
      const ok = paths.filter((x) => !failed.includes(x));
      files = files.filter((x) => !ok.includes(x.path));
      folders = folders.filter((x) => !ok.includes(x.path));
      dups = dups
        .map((g) => ({ ...g, files: g.files.filter((x) => !ok.includes(x)) }))
        .filter((g) => g.files.length > 1);
      sys.used -= freed;
      return { deleted, freed, failed };
    },
    async junk() {
      await sleep(800);
      return junk.map((x) => ({ ...x }));
    },
    async clean(ids) {
      await sleep(900 + ids.length * 250);
      const results: Record<string, number> = {};
      let total = 0;
      junk = junk.map((j) => {
        if (!ids.includes(j.id)) return j;
        results[j.id] = j.size;
        total += j.size;
        return { ...j, size: 0, files: 0 };
      });
      sys.used -= total;
      return { freed: total, results };
    },
    async startup() {
      await sleep(300);
      return startup.map((x) => ({ ...x }));
    },
    async disableStartup(id) {
      await sleep(300);
      startup = startup.filter((x) => x.id !== id);
    },
    async advanced() {
      await sleep(200);
      return advanced.map((x) => ({ ...x }));
    },
    async runAdvanced(id) {
      await sleep(id === 'dism' ? 2600 : 1200);
      const a = advanced.find((x) => x.id === id);
      const freed = id === 'dism' ? 3.8 * GB : a?.estimate ?? 0;
      if (a) a.estimate = 0;
      sys.used -= freed;
      files = files.filter((x) => !/hiberfil\.sys$/i.test(x.path) || id !== 'hibernate');
      return { freed, message: 'Done' };
    },
  };
}
