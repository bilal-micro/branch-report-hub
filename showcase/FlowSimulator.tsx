import { useEffect, useMemo, useRef, useState } from 'react';

export type NodeId =
  | 'userEnter'
  | 'mainWindow'
  | 'uploadFile'
  | 'pushData'
  | 'firebase'
  | 'drive'
  | 'getFiles'
  | 'sendEmail';

export type NodeState = 'idle' | 'processing' | 'success' | 'error';
export type ScenarioId = 'standard' | 'batch' | 'errors';
type EdgeId = 'auth' | 'lookup' | 'enter' | 'create' | 'download' | 'send' | 'acct' | 'upload' | 'labs' | 'fetch' | 'mail';
type Layer = 'client' | 'service' | 'data' | 'external';
type LogKind = 'info' | 'success' | 'error' | 'warn';

interface NodeDef {
  id: NodeId;
  x: number;
  y: number;
  w: number;
  h: number;
  layer: Layer;
  title: string;
  sub: string;
}

interface EdgeDef {
  id: EdgeId;
  d: string;
  label: string;
  labelX: number;
  labelY: number;
  dashed?: boolean;
}

interface LogSpec {
  when: 'start' | 'end';
  tag: string;
  kind: LogKind;
  msg: string;
}

interface FlowStep {
  dur: number;
  edge?: EdgeId;
  from?: NodeId;
  to?: NodeId;
  pulse?: NodeId;
  title: string;
  outcome?: 'success' | 'error';
  badgeTo?: NodeId;
  badge?: string;
  setAtEnd?: Partial<Record<NodeId, NodeState>>;
  logs: LogSpec[];
}

interface PreparedEvent extends FlowStep {
  start: number;
  end: number;
}

export interface LogEntry {
  key: string;
  tag: string;
  msg: string;
  kind: LogKind;
  at: number;
}

interface ScenarioDef {
  label: string;
  events: FlowStep[];
}

const NODES: Record<NodeId, NodeDef> = {
  userEnter: { id: 'userEnter', x: 20, y: 30, w: 190, h: 78, layer: 'client', title: 'UserEnter', sub: 'WPF sign-in · Admin / Labs' },
  mainWindow: { id: 'mainWindow', x: 260, y: 30, w: 190, h: 78, layer: 'client', title: 'MainWindow', sub: 'Role-gated navigation' },
  uploadFile: { id: 'uploadFile', x: 520, y: 30, w: 190, h: 78, layer: 'service', title: 'addData + UploadFile', sub: 'Firebase Storage PutAsync' },
  pushData: { id: 'pushData', x: 770, y: 30, w: 200, h: 78, layer: 'service', title: 'AddUser + PushData', sub: 'RTDB Accounts / Labs' },
  firebase: { id: 'firebase', x: 330, y: 215, w: 340, h: 96, layer: 'data', title: 'Firebase RTDB & Storage', sub: 'Accounts/ · Labs/ · Reports/' },
  drive: { id: 'drive', x: 770, y: 225, w: 200, h: 80, layer: 'external', title: 'UploadFileDrive', sub: 'Drive v3 + writer permission' },
  getFiles: { id: 'getFiles', x: 20, y: 410, w: 190, h: 78, layer: 'service', title: 'selectDate + getFiles', sub: 'Desktop batch download' },
  sendEmail: { id: 'sendEmail', x: 770, y: 410, w: 200, h: 78, layer: 'external', title: 'SendEmail', sub: 'Gmail v1 · Base64Url raw' },
};

const NODE_IDS = Object.keys(NODES) as NodeId[];

const EDGES: EdgeDef[] = [
  { id: 'auth', d: 'M 210 69 L 260 69', label: 'auth ok', labelX: 235, labelY: 58 },
  { id: 'lookup', d: 'M 115 108 C 115 190, 220 250, 330 252', label: 'Labs/ + Accounts/', labelX: 120, labelY: 188, dashed: true },
  { id: 'enter', d: 'M 450 69 L 520 69', label: 'Enter Data', labelX: 485, labelY: 58 },
  { id: 'create', d: 'M 415 108 C 540 185, 870 185, 870 108', label: 'Create New User · Admin', labelX: 689, labelY: 178 },
  { id: 'download', d: 'M 300 108 C 235 220, 95 290, 100 410', label: 'Download Data', labelX: 155, labelY: 284 },
  { id: 'send', d: 'M 435 108 C 560 160, 820 160, 860 225', label: 'Send To Master · Admin', labelX: 650, labelY: 171 },
  { id: 'acct', d: 'M 830 108 C 800 165, 700 185, 640 215', label: 'Set Accounts/ + Labs/', labelX: 746, labelY: 186 },
  { id: 'upload', d: 'M 615 108 C 612 155, 600 190, 585 215', label: 'PutAsync Reports/…', labelX: 662, labelY: 176 },
  { id: 'labs', d: 'M 145 410 C 250 355, 350 350, 400 311', label: 'GET Labs/', labelX: 155, labelY: 382 },
  { id: 'fetch', d: 'M 420 311 C 370 365, 260 355, 165 410', label: 'Download URL + bytes', labelX: 320, labelY: 382 },
  { id: 'mail', d: 'M 870 305 L 870 410', label: 'fileId → link', labelX: 940, labelY: 362 },
];

const SCENARIOS: Record<ScenarioId, ScenarioDef> = {
  standard: {
    label: 'Standard Report Flow',
    events: [
      {
        dur: 1400, edge: 'auth', from: 'userEnter', to: 'mainWindow', title: 'Lab sign-in',
        badgeTo: 'mainWindow', badge: 'Lab role',
        logs: [
          { when: 'start', tag: 'UserEnter.signIn', kind: 'info', msg: 'Lab_North credentials validated via getDataAccounts.Get() + getAccountData("Lab_North")' },
          { when: 'end', tag: 'MainWindow.xaml.cs', kind: 'success', msg: 'User != "Admin" → CreateUserBtn and SendFileToMasterBtn collapsed' },
        ],
      },
      {
        dur: 1100, edge: 'enter', from: 'mainWindow', to: 'uploadFile', title: 'Open report upload',
        logs: [
          { when: 'start', tag: 'MainWindow.enterData', kind: 'info', msg: 'new addData(User: "Lab_North")' },
          { when: 'end', tag: 'addData.xaml.cs', kind: 'info', msg: 'OpenFileDialog → C:\\Reports\\Lab_North_2026-12.xlsx' },
        ],
      },
      {
        dur: 1700, edge: 'upload', from: 'uploadFile', to: 'firebase', title: 'Upload monthly workbook',
        logs: [
          { when: 'start', tag: 'UploadFile.Upload', kind: 'info', msg: 'PutAsync → Reports/Lab_North:2026-12.xlsx (bucket com-<sanitized>.appspot.com)' },
          { when: 'end', tag: 'UploadFile.Upload', kind: 'success', msg: 'ProgressChanged at 100% → MessageBox "done"' },
        ],
      },
      {
        dur: 1200, edge: 'auth', from: 'userEnter', to: 'mainWindow', title: 'Admin sign-in',
        badgeTo: 'mainWindow', badge: 'Admin',
        logs: [
          { when: 'start', tag: 'UserEnter.signIn', kind: 'info', msg: '"Admin" literal matched at UserEnter.xaml.cs:33 (password redacted)' },
          { when: 'end', tag: 'MainWindow.xaml.cs', kind: 'success', msg: 'Admin controls visible: Create New User · Send To Master' },
        ],
      },
      {
        dur: 1200, edge: 'download', from: 'mainWindow', to: 'getFiles', title: 'Open download window',
        logs: [
          { when: 'start', tag: 'MainWindow.Download', kind: 'info', msg: 'selectDate(User: "Admin")' },
          { when: 'end', tag: 'selectDate.xaml.cs', kind: 'info', msg: 'DatePicker "12/27/2026" → getFiles("C:/").GET("Admin", date) — ctor path unused' },
        ],
      },
      {
        dur: 1600, edge: 'fetch', from: 'firebase', to: 'getFiles', title: 'Download report from Storage',
        badgeTo: 'getFiles', badge: '200 OK',
        logs: [
          { when: 'start', tag: 'getDataAccounts.Get', kind: 'info', msg: 'GET Labs/ → string-parsed list [Lab_North, Lab_South, Lab_East, Lab_West]' },
          { when: 'end', tag: 'getFiles.GET', kind: 'success', msg: 'GetDownloadUrlAsync + WebClient.DownloadFileTaskAsync → Desktop\\Lab_North.xlsx' },
        ],
      },
      {
        dur: 900, pulse: 'getFiles', title: 'Report saved to Desktop',
        setAtEnd: { getFiles: 'success' },
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'success', msg: 'MessageBox "Lab_North:2026-12 Done" → final "Done"' },
        ],
      },
      {
        dur: 1500, edge: 'send', from: 'mainWindow', to: 'drive', title: 'Send To Master',
        logs: [
          { when: 'start', tag: 'MainWindow.SendFile', kind: 'info', msg: 'new SendFileToMaster() (button hidden for lab users)' },
          { when: 'end', tag: 'SendFileToMaster.SendEmail', kind: 'info', msg: 'Validated file path, recipient email, and subject' },
        ],
      },
      {
        dur: 1600, edge: 'mail', from: 'drive', to: 'sendEmail', title: 'Drive upload → Gmail link',
        badgeTo: 'sendEmail', badge: 'Drive OK',
        logs: [
          { when: 'start', tag: 'UploadFileDrive.Upload', kind: 'info', msg: 'Files.Create + Permissions.Create(role=writer) → fileId "demoFileId01"' },
          { when: 'end', tag: 'SendFileToMaster.SendEmail', kind: 'info', msg: 'Link https://drive.google.com/file/d/demoFileId01/view' },
        ],
      },
      {
        dur: 1300, pulse: 'sendEmail', title: 'Email delivery',
        setAtEnd: { sendEmail: 'success' },
        logs: [
          { when: 'start', tag: 'SendEmail.Send', kind: 'info', msg: 'Users.Messages.Send(raw Base64Url, "me") — HTML body contains the Drive link' },
          { when: 'end', tag: 'SendFileToMaster.SendEmail', kind: 'success', msg: 'MessageBox "Done" — distribution complete' },
        ],
      },
    ],
  },
  batch: {
    label: 'Admin Batch Sync',
    events: [
      {
        dur: 1000, edge: 'auth', from: 'userEnter', to: 'mainWindow', title: 'Admin sign-in',
        badgeTo: 'mainWindow', badge: 'Admin',
        logs: [
          { when: 'start', tag: 'UserEnter.signIn', kind: 'info', msg: '"Admin" literal matched (UserEnter.xaml.cs:33)' },
          { when: 'end', tag: 'MainWindow.xaml.cs', kind: 'success', msg: 'Admin session active' },
        ],
      },
      {
        dur: 950, edge: 'download', from: 'mainWindow', to: 'getFiles', title: 'Choose batch date',
        logs: [
          { when: 'start', tag: 'MainWindow.Download', kind: 'info', msg: 'selectDate(User: "Admin")' },
          { when: 'end', tag: 'selectDate.xaml.cs', kind: 'info', msg: 'getFiles.GET("Admin", "12/27/2026") — date.Split(\'/\') → month=12, year=2026' },
        ],
      },
      {
        dur: 1100, edge: 'labs', from: 'getFiles', to: 'firebase', title: 'Enumerate Labs/',
        logs: [
          { when: 'start', tag: 'getDataAccounts.Get', kind: 'info', msg: 'GET Labs/ → raw body string-parsed into lab names' },
          { when: 'end', tag: 'getFiles.GET', kind: 'success', msg: 'Admin branch: 4 labs queued sequentially [Lab_North, Lab_South, Lab_East, Lab_West]' },
        ],
      },
      {
        dur: 820, edge: 'fetch', from: 'firebase', to: 'getFiles', title: 'Lab_North report',
        badgeTo: 'getFiles', badge: '1 / 4',
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'info', msg: 'GetDownloadUrlAsync → Reports/Lab_North:2026-12.xlsx' },
          { when: 'end', tag: 'getFiles.GET', kind: 'success', msg: 'DownloadFileTaskAsync → Desktop\\Lab_North.xlsx' },
        ],
      },
      {
        dur: 820, edge: 'fetch', from: 'firebase', to: 'getFiles', title: 'Lab_South report',
        badgeTo: 'getFiles', badge: '2 / 4',
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'info', msg: 'GetDownloadUrlAsync → Reports/Lab_South:2026-12.xlsx' },
          { when: 'end', tag: 'getFiles.GET', kind: 'success', msg: 'DownloadFileTaskAsync → Desktop\\Lab_South.xlsx' },
        ],
      },
      {
        dur: 820, edge: 'fetch', from: 'firebase', to: 'getFiles', title: 'Lab_East report',
        badgeTo: 'getFiles', badge: '3 / 4',
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'info', msg: 'GetDownloadUrlAsync → Reports/Lab_East:2026-12.xlsx' },
          { when: 'end', tag: 'getFiles.GET', kind: 'success', msg: 'DownloadFileTaskAsync → Desktop\\Lab_East.xlsx' },
        ],
      },
      {
        dur: 820, edge: 'fetch', from: 'firebase', to: 'getFiles', title: 'Lab_West report',
        badgeTo: 'getFiles', badge: '4 / 4',
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'info', msg: 'GetDownloadUrlAsync → Reports/Lab_West:2026-12.xlsx' },
          { when: 'end', tag: 'getFiles.GET', kind: 'success', msg: 'DownloadFileTaskAsync → Desktop\\Lab_West.xlsx' },
        ],
      },
      {
        dur: 900, pulse: 'getFiles', title: 'Batch complete',
        setAtEnd: { getFiles: 'success' },
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'success', msg: 'Loop exhausted → MessageBox "Done" (4/4 reports on Desktop)' },
        ],
      },
    ],
  },
  errors: {
    label: 'Missing Report & Errors',
    events: [
      {
        dur: 900, edge: 'auth', from: 'userEnter', to: 'mainWindow', title: 'Admin sign-in',
        badgeTo: 'mainWindow', badge: 'Admin',
        logs: [
          { when: 'start', tag: 'UserEnter.signIn', kind: 'info', msg: '"Admin" literal matched (UserEnter.xaml.cs:33)' },
        ],
      },
      {
        dur: 900, edge: 'download', from: 'mainWindow', to: 'getFiles', title: 'Open download window',
        logs: [
          { when: 'start', tag: 'MainWindow.Download', kind: 'info', msg: 'selectDate(User: "Admin")' },
          { when: 'end', tag: 'selectDate.xaml.cs', kind: 'info', msg: 'getFiles("C:/").GET("Admin", "12/27/2026") — async Task not awaited by caller' },
        ],
      },
      {
        dur: 1000, edge: 'labs', from: 'getFiles', to: 'firebase', title: 'Enumerate Labs/',
        logs: [
          { when: 'start', tag: 'getDataAccounts.Get', kind: 'info', msg: 'GET Labs/ → [Lab_North, Lab_South, Lab_East, Lab_West]' },
          { when: 'end', tag: 'getFiles.GET', kind: 'info', msg: '4 labs queued sequentially' },
        ],
      },
      {
        dur: 1000, edge: 'fetch', from: 'firebase', to: 'getFiles', title: 'Lab_East → 404', outcome: 'error',
        badgeTo: 'getFiles', badge: '404',
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'info', msg: 'GetDownloadUrlAsync → Reports/Lab_East:2026-12.xlsx' },
          { when: 'end', tag: 'getFiles.GET', kind: 'error', msg: 'ex.Message.Contains("404") → MessageBox "Lab_East Not Found"' },
        ],
      },
      {
        dur: 1100, edge: 'fetch', from: 'firebase', to: 'getFiles', title: 'Lab_South → network error', outcome: 'error',
        badgeTo: 'getFiles', badge: 'Network',
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'info', msg: 'GetDownloadUrlAsync → Reports/Lab_South:2026-12.xlsx' },
          { when: 'end', tag: 'getFiles.GET', kind: 'error', msg: 'Non-404 exception → MessageBox "Check Internet Connection" — loop continues' },
        ],
      },
      {
        dur: 1200, edge: 'fetch', from: 'firebase', to: 'getFiles', title: 'Lab_West → 200 OK', outcome: 'success',
        badgeTo: 'getFiles', badge: '200 OK',
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'info', msg: 'GetDownloadUrlAsync → Reports/Lab_West:2026-12.xlsx' },
          { when: 'end', tag: 'getFiles.GET', kind: 'success', msg: 'DownloadFileTaskAsync → Desktop\\Lab_West.xlsx' },
        ],
      },
      {
        dur: 1100, pulse: 'getFiles', title: 'Done + caveats',
        setAtEnd: { getFiles: 'success' },
        logs: [
          { when: 'start', tag: 'getFiles.GET', kind: 'success', msg: 'Per-lab catch block isolates failures → final MessageBox "Done"' },
          { when: 'end', tag: 'getFiles.cs:60-63', kind: 'warn', msg: 'Lab branch mismatch: requests Reports/{User}.xlsx and saves {Desktop}{User}.xlsx (missing backslash) vs upload Reports/{Lab}:{year}-{month}.xlsx' },
        ],
      },
    ],
  },
};

const LAYER_STYLE: Record<Layer, { stroke: string; fill: string }> = {
  client: { stroke: '#2f7fb5', fill: '#0d2136' },
  service: { stroke: '#6d5bb8', fill: '#1b1533' },
  data: { stroke: '#b06227', fill: '#291a0e' },
  external: { stroke: '#5c6f86', fill: '#141d2b' },
};

const STATE_STYLE: Record<Exclude<NodeState, 'idle'>, { stroke: string; filter: string }> = {
  processing: { stroke: '#fbbf24', filter: 'drop-shadow(0 0 9px rgba(251,191,36,.45))' },
  success: { stroke: '#34d399', filter: 'drop-shadow(0 0 8px rgba(52,211,153,.28))' },
  error: { stroke: '#fb7185', filter: 'drop-shadow(0 0 9px rgba(251,113,133,.42))' },
};

const BADGE_COLOR: Record<NodeState, string> = {
  idle: '#38bdf8',
  processing: '#fbbf24',
  success: '#34d399',
  error: '#fb7185',
};

const LOG_COLOR: Record<LogKind, string> = {
  info: '#38bdf8',
  success: '#34d399',
  error: '#fb7185',
  warn: '#fbbf24',
};

const SCENARIO_ORDER: ScenarioId[] = ['standard', 'batch', 'errors'];

function prepareTimeline(steps: FlowStep[]): { events: PreparedEvent[]; totalMs: number } {
  const events: PreparedEvent[] = [];
  let cursor = 0;
  for (const step of steps) {
    const start = cursor;
    const end = cursor + step.dur;
    events.push({ ...step, start, end });
    cursor = end;
  }
  return { events, totalMs: cursor };
}

function computeFrameState(now: number, events: PreparedEvent[]) {
  const states = {} as Record<NodeId, NodeState>;
  NODE_IDS.forEach((id) => {
    states[id] = 'idle';
  });
  const badges: Partial<Record<NodeId, string>> = {};
  let activeEvent: PreparedEvent | null = null;
  for (const ev of events) {
    if (now >= ev.end) {
      if (ev.from) states[ev.from] = 'success';
      if (ev.to) states[ev.to] = ev.outcome ?? 'success';
      if (ev.setAtEnd) {
        (Object.keys(ev.setAtEnd) as NodeId[]).forEach((key) => {
          const value = ev.setAtEnd?.[key];
          if (value) states[key] = value;
        });
      }
      if (ev.badgeTo && ev.badge) badges[ev.badgeTo] = ev.badge;
    } else if (now > ev.start) {
      activeEvent = ev;
      if (ev.from) states[ev.from] = 'processing';
      if (ev.to) states[ev.to] = 'processing';
      if (ev.pulse) states[ev.pulse] = 'processing';
      break;
    } else {
      break;
    }
  }
  return { states, badges, activeEvent };
}

function collectLogs(now: number, events: PreparedEvent[]): LogEntry[] {
  const out: LogEntry[] = [];
  events.forEach((ev, ei) => {
    ev.logs.forEach((entry, li) => {
      const at = entry.when === 'end' ? ev.end : ev.start;
      const visible = entry.when === 'end' ? now >= at : now > at;
      if (visible) {
        out.push({ key: `${ei}-${li}`, tag: entry.tag, msg: entry.msg, kind: entry.kind, at });
      }
    });
  });
  out.sort((a, b) => a.at - b.at);
  return out;
}

export default function FlowSimulator() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('standard');
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);

  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});
  const packetRef = useRef<SVGGElement | null>(null);
  const headRef = useRef<SVGCircleElement | null>(null);
  const coreRef = useRef<SVGCircleElement | null>(null);
  const trailRefs = useRef<Array<SVGCircleElement | null>>([]);
  const logListRef = useRef<HTMLDivElement | null>(null);

  const { events, totalMs } = useMemo(() => prepareTimeline(SCENARIOS[scenarioId].events), [scenarioId]);
  const snapshot = useMemo(() => computeFrameState(timeMs, events), [timeMs, events]);
  const visibleLogs = useMemo(() => collectLogs(timeMs, events), [timeMs, events]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (!last) last = now;
      const dt = Math.min(80, now - last);
      last = now;
      setTimeMs((prev) => Math.min(totalMs, prev + dt * speed));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, totalMs]);

  useEffect(() => {
    if (playing && totalMs > 0 && timeMs >= totalMs) setPlaying(false);
  }, [playing, timeMs, totalMs]);

  const activeEdge = snapshot.activeEvent?.edge;

  useEffect(() => {
    const group = packetRef.current;
    if (!group) return;
    if (!activeEdge || !snapshot.activeEvent) {
      group.setAttribute('opacity', '0');
      return;
    }
    const path = pathRefs.current[activeEdge];
    if (!path) {
      group.setAttribute('opacity', '0');
      return;
    }
    const len = path.getTotalLength();
    const p = Math.max(0, Math.min(1, (timeMs - snapshot.activeEvent.start) / snapshot.activeEvent.dur));
    group.setAttribute('opacity', '1');
    trailRefs.current.forEach((circle, i) => {
      if (!circle) return;
      const tp = Math.max(0, Math.min(1, p - i * 0.022));
      const point = path.getPointAtLength(tp * len);
      circle.setAttribute('cx', point.x.toFixed(1));
      circle.setAttribute('cy', point.y.toFixed(1));
      circle.setAttribute('opacity', p > 0.004 ? String(Math.max(0, 0.42 - i * 0.1)) : '0');
    });
    const head = path.getPointAtLength(p * len);
    headRef.current?.setAttribute('cx', head.x.toFixed(1));
    headRef.current?.setAttribute('cy', head.y.toFixed(1));
    coreRef.current?.setAttribute('cx', head.x.toFixed(1));
    coreRef.current?.setAttribute('cy', head.y.toFixed(1));
  }, [timeMs, activeEdge, snapshot.activeEvent]);

  useEffect(() => {
    const list = logListRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [visibleLogs.length]);

  const isComplete = totalMs > 0 && timeMs >= totalMs;
  const status = playing ? 'RUNNING' : isComplete ? 'COMPLETE' : timeMs > 0 ? 'PAUSED' : 'IDLE';
  const statusColor = playing ? '#38bdf8' : isComplete ? '#34d399' : timeMs > 0 ? '#fbbf24' : '#8ea3c2';

  const stepEvent = useMemo(() => {
    if (snapshot.activeEvent) return snapshot.activeEvent;
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (timeMs >= events[i].end) return events[i];
    }
    return null;
  }, [snapshot.activeEvent, events, timeMs]);

  const stepTitle = isComplete ? 'Scenario complete' : stepEvent ? stepEvent.title : 'Ready';

  function chooseScenario(id: ScenarioId) {
    setPlaying(false);
    setTimeMs(0);
    setScenarioId(id);
  }

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (isComplete) setTimeMs(0);
    setPlaying(true);
  }

  function reset() {
    setPlaying(false);
    setTimeMs(0);
  }

  return (
    <div className="flex h-[720px] max-h-[90vh] min-h-[600px] flex-col gap-2.5 overflow-hidden rounded-2xl border border-[#1e2d47] bg-[#070d19] p-3.5 font-sans text-slate-100">
      <header className="flex flex-none items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-gradient-to-br from-sky-400 to-violet-400 text-[12px] font-extrabold tracking-wider text-slate-950 shadow-[0_0_22px_rgba(56,189,248,0.35)]">
            WS
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-bold tracking-tight">
              WaterCompanySharedFolder
              <span className="ml-2 rounded-full border border-sky-400/35 bg-sky-400/10 px-2 py-0.5 align-middle font-mono text-[9px] font-semibold text-sky-300">
                .NET 4.8 · WPF
              </span>
            </h1>
            <p className="truncate text-[11px] text-slate-400">Zero-server monthly Excel report exchange — verified code-path simulator</p>
          </div>
        </div>
        <div className="flex flex-none items-center gap-2.5">
          <span className="rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold tracking-widest" style={{ color: statusColor, borderColor: `${statusColor}66`, backgroundColor: `${statusColor}14` }}>
            {status}
          </span>
          <span className="min-w-[58px] text-right font-mono text-[11px] text-slate-400">T+{(timeMs / 1000).toFixed(1)}s</span>
        </div>
      </header>

      <section className="flex flex-none flex-wrap items-center gap-2" aria-label="Scenarios">
        {SCENARIO_ORDER.map((id, index) => {
          const active = scenarioId === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => chooseScenario(id)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition ${
                active
                  ? 'border-sky-400/55 bg-sky-400/10 text-slate-100 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.12)]'
                  : 'border-[#1e2d47] bg-[#0d1628] text-slate-400 hover:border-[#2b4166] hover:text-slate-100'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]' : 'bg-slate-600'}`} />
              {SCENARIOS[id].label}
              <span className={`rounded border px-1 py-px font-mono text-[9px] ${active ? 'border-sky-400/35 text-sky-300' : 'border-[#1e2d47] text-slate-500'}`}>
                S{index + 1}
              </span>
            </button>
          );
        })}
        <span className="ml-auto whitespace-nowrap font-mono text-[10px] text-slate-600">Local simulation · no network · sanitized payloads</span>
      </section>

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_330px]">
        <section
          className="relative flex min-h-0 flex-col overflow-hidden rounded-[14px] border border-[#1e2d47] bg-[#0d1628] p-2.5"
          style={{
            backgroundImage:
              'linear-gradient(rgba(30,45,71,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(30,45,71,0.35) 1px, transparent 1px), radial-gradient(700px 380px at 50% 35%, rgba(56,189,248,0.06), transparent 70%)',
            backgroundSize: '28px 28px, 28px 28px, 100% 100%',
          }}
          aria-label="Topology"
        >
          <svg viewBox="0 0 1000 560" preserveAspectRatio="xMidYMid meet" className="block h-full min-h-0 w-full" role="img" aria-label="Architecture topology of the WPF desktop client, Firebase, and Google APIs">
            <defs>
              <marker id="fs-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#4b6186" />
              </marker>
              <marker id="fs-arrow-active" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#38bdf8" />
              </marker>
              <radialGradient id="fs-packet-grad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="45%" stopColor="#7dd3fc" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </radialGradient>
              <filter id="fs-packet-blur" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="2.4" />
              </filter>
            </defs>

            <g>
              {EDGES.map((edge) => {
                const active = edge.id === activeEdge;
                return (
                  <g key={edge.id}>
                    <path
                      ref={(el) => {
                        pathRefs.current[edge.id] = el;
                      }}
                      d={edge.d}
                      fill="none"
                      strokeDasharray={edge.dashed ? '6 5' : undefined}
                      markerEnd={active ? 'url(#fs-arrow-active)' : 'url(#fs-arrow)'}
                      style={{
                        stroke: active ? '#38bdf8' : edge.dashed ? '#2a3a55' : '#2f4263',
                        strokeWidth: active ? 2.6 : 1.7,
                        filter: active ? 'drop-shadow(0 0 5px rgba(56,189,248,0.55))' : undefined,
                        transition: 'stroke 150ms ease',
                      }}
                    />
                    <text
                      x={edge.labelX}
                      y={edge.labelY}
                      textAnchor="middle"
                      fill="#7d93b3"
                      stroke="#0b1424"
                      strokeWidth={4}
                      paintOrder="stroke"
                      fontSize={9.5}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                      style={{ pointerEvents: 'none' }}
                    >
                      {edge.label}
                    </text>
                  </g>
                );
              })}
            </g>

            <g>
              {NODE_IDS.map((id) => {
                const node = NODES[id];
                const state = snapshot.states[id];
                const badge = snapshot.badges[id];
                const base = LAYER_STYLE[node.layer];
                const stateStyle = state === 'idle' ? null : STATE_STYLE[state];
                const activeNode = !!snapshot.activeEvent && (snapshot.activeEvent.from === id || snapshot.activeEvent.to === id || snapshot.activeEvent.pulse === id);
                return (
                  <g key={id} data-node={id}>
                    <rect
                      x={node.x}
                      y={node.y}
                      width={node.w}
                      height={node.h}
                      rx={10}
                      fill={base.fill}
                      stroke={stateStyle ? stateStyle.stroke : base.stroke}
                      strokeWidth={1.6}
                      style={{ filter: stateStyle?.filter, transition: 'stroke 150ms ease' }}
                    />
                    {state === 'processing' && (
                      <rect x={node.x} y={node.y} width={node.w} height={node.h} rx={10} fill="none" stroke="#fbbf24" strokeWidth={1.6} opacity={activeNode ? 0.9 : 0.6}>
                        <animate attributeName="stroke-opacity" values="1;0.45;1" dur="1.05s" repeatCount="indefinite" />
                      </rect>
                    )}
                    <circle cx={node.x + node.w - 14} cy={node.y + 14} r={4} fill={BADGE_COLOR[state]} />
                    <text x={node.x + 14} y={node.y + 31} fill="#eef5ff" fontSize={13} fontWeight={700} fontFamily="system-ui, -apple-system, Segoe UI, sans-serif">
                      {node.title}
                    </text>
                    <text x={node.x + 14} y={node.y + 50} fill="#8ea3c2" fontSize={10} fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">
                      {node.sub}
                    </text>
                    {badge && (
                      <text x={node.x + node.w - 12} y={node.y + node.h - 10} textAnchor="end" fill={BADGE_COLOR[state]} fontSize={9} fontWeight={700} fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">
                        {badge}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>

            <g ref={packetRef} opacity={0}>
              {[0, 1, 2, 3].map((i) => (
                <circle
                  key={i}
                  ref={(el) => {
                    trailRefs.current[i] = el;
                  }}
                  r={5 - i * 0.7}
                  fill={i < 2 ? '#7dd3fc' : '#38bdf8'}
                  opacity={0}
                />
              ))}
              <circle ref={headRef} r={4.4} fill="url(#fs-packet-grad)" filter="url(#fs-packet-blur)" />
              <circle ref={coreRef} r={2.2} fill="#f0f9ff" />
            </g>
          </svg>

          <div className="flex flex-none items-center gap-2.5 px-1 pt-0.5">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#1a2942]">
              <span
                className="block h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-400 shadow-[0_0_10px_rgba(56,189,248,0.55)]"
                style={{ width: `${totalMs ? Math.min(100, (timeMs / totalMs) * 100) : 0}%`, transition: 'width 120ms linear' }}
              />
            </div>
            <span className="max-w-[46%] truncate font-mono text-[10px] text-slate-400">{stepTitle}</span>
          </div>
        </section>

        <aside className="flex min-h-0 flex-col overflow-hidden rounded-[14px] border border-[#1e2d47] bg-[#0d1628]" aria-label="Live event log">
          <div className="flex flex-none items-center justify-between border-b border-[#1e2d47] px-3 py-2.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            <span>Live event log</span>
            <span className="font-mono text-[10px] tracking-normal text-sky-400">
              {visibleLogs.length} {visibleLogs.length === 1 ? 'EVENT' : 'EVENTS'}
            </span>
          </div>
          <div ref={logListRef} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2.5 py-2">
            {visibleLogs.length === 0 ? (
              <div className="px-1 py-1.5 text-[11.5px] leading-relaxed text-slate-600">
                Pick a scenario and press Play to trace the verified call path. Payloads are sanitized placeholders.
              </div>
            ) : (
              visibleLogs.map((entry) => (
                <div key={entry.key} className="rounded-lg border border-[#172640] bg-[#111d33]/70 px-2.5 py-1.5" style={{ borderLeft: `2px solid ${LOG_COLOR[entry.kind]}` }}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold" style={{ color: LOG_COLOR[entry.kind] }}>{entry.tag}</span>
                    <span className="font-mono text-[9.5px] text-slate-600">T+{(entry.at / 1000).toFixed(1)}s</span>
                  </div>
                  <div className="break-words font-mono text-[10.7px] leading-relaxed text-[#c3d2e8]">{entry.msg}</div>
                </div>
              ))
            )}
          </div>
        </aside>
      </main>

      <footer className="flex flex-none items-center justify-between gap-3 rounded-xl border border-[#1e2d47] bg-[#0d1628] px-2.5 py-1.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            className="min-w-[98px] rounded-lg bg-gradient-to-br from-sky-400 via-sky-300 to-violet-400 px-3 py-1.5 text-[12px] font-semibold text-slate-950 shadow-[0_0_18px_rgba(56,189,248,0.28)] transition hover:brightness-105 active:translate-y-px"
          >
            {playing ? '⏸ Pause' : isComplete ? '▶ Replay' : '▶ Play'}
          </button>
          <button
            type="button"
            onClick={reset}
            className="rounded-lg border border-[#2a3d5d] bg-[#111d33] px-3 py-1.5 text-[12px] font-semibold text-slate-100 transition hover:border-[#3d5884] hover:bg-[#152542] active:translate-y-px"
          >
            ↺ Reset
          </button>
          <button
            type="button"
            onClick={() => setSpeed((prev) => (prev === 1 ? 2 : 1))}
            aria-label="Toggle playback speed"
            className="min-w-[52px] rounded-lg border border-sky-400/35 bg-[#111d33] px-3 py-1.5 font-mono text-[12px] font-semibold text-sky-300 transition hover:border-sky-400/60 hover:bg-[#152542] active:translate-y-px"
          >
            {speed}×
          </button>
        </div>
        <div className="hidden flex-wrap items-center gap-3 md:flex" aria-label="Legend">
          {[
            ['#38bdf8', 'WPF client'],
            ['#a78bfa', 'Service logic'],
            ['#fb923c', 'Firebase / storage'],
            ['#94a3b8', 'Google API'],
            ['#34d399', 'Success'],
            ['#fb7185', 'Error'],
          ].map(([color, label]) => (
            <span key={label} className="inline-flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
              <span className="inline-block h-2.5 w-2.5 rounded-[3px] border-[1.5px]" style={{ color, borderColor: color, backgroundColor: `${color}2e` }} />
              {label}
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}
