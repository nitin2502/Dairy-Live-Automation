'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(__dirname, 'public');
const PLAYWRIGHT_REPORT_DIR = path.join(PROJECT_ROOT, 'playwright-report');
const HISTORY_FILE = path.join(__dirname, 'history.json');
const LOGS_DIR = path.join(__dirname, 'logs');
const HOST = '127.0.0.1';
const PORT = Number(process.env.DASHBOARD_PORT || 4173);

if (!fs.existsSync(LOGS_DIR)) {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

// Predefined test actions mapped strictly to package.json / playwright commands
const TESTS = [
  {
    id: 'login',
    title: 'Login Test',
    description: 'Execute login script',
    commandLabel: 'npm run test:login',
    args: ['run', 'test:login'],
    icon: 'login',
    category: 'auth',
  },
  {
    id: 'login-open',
    title: 'Login (Keep Open)',
    description: 'Login and keep browser open',
    commandLabel: 'npm run test:login-open',
    args: ['run', 'test:login-open'],
    icon: 'window',
    category: 'auth',
  },
  {
    id: 'milk-collection',
    title: 'Milk Collection',
    description: 'Execute milk collection suite',
    commandLabel: 'npm run test:milk-collection',
    args: ['run', 'test:milk-collection'],
    icon: 'droplet',
    category: 'suite',
  },
  {
    id: 'farmer-registration',
    title: 'Farmer Registration',
    description: 'Execute farmer registration',
    commandLabel: 'npm run test:farmer',
    args: ['run', 'test:farmer'],
    icon: 'users',
    category: 'suite',
  },
  {
    id: 'customer-registration',
    title: 'Customer Registration',
    description: 'Execute customer registration',
    commandLabel: 'npm run test:customer',
    args: ['run', 'test:customer'],
    icon: 'user-plus',
    category: 'suite',
  },
  {
    id: 'run-all',
    title: 'Run All Tests',
    description: 'Execute full test suite',
    commandLabel: 'npm test',
    args: ['test'],
    icon: 'play',
    category: 'all',
  },
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
  '.zip': 'application/zip',
  '.webm': 'video/webm',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const ANSI_REGEX = /\u001b\[[0-9;]*[a-zA-Z]/g;

let activeRun = null; // { id, testId, title, startedAt, process, logLines }
let sseClients = new Set();

function loadHistory() {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return [];
    const raw = fs.readFileSync(HISTORY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(history) {
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history.slice(0, 200), null, 2), 'utf8');
}

function stripAnsi(str) {
  return str.replace(ANSI_REGEX, '');
}

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function sendJson(res, statusCode, body) {
  const data = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(data);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function listExcelReports() {
  const entries = fs.readdirSync(PROJECT_ROOT, { withFileTypes: true });
  const reports = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const lower = entry.name.toLowerCase();
    if (!lower.endsWith('.xlsx')) continue;
    // Prioritize generated Live Reports, while still tagging input sheets separately
    const isReport = lower.includes('report');
    if (!isReport) continue;
    const fullPath = path.join(PROJECT_ROOT, entry.name);
    const stat = fs.statSync(fullPath);
    let category = 'Other';
    if (lower.startsWith('milk_collection')) category = 'Milk Collection';
    else if (lower.startsWith('farmer_registration')) category = 'Farmer Registration';
    else if (lower.startsWith('customer_registration')) category = 'Customer Registration';

    reports.push({
      name: entry.name,
      category,
      sizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
    });
  }
  reports.sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));
  return reports;
}

function getPlaywrightReportStatus() {
  const indexPath = path.join(PLAYWRIGHT_REPORT_DIR, 'index.html');
  if (!fs.existsSync(indexPath)) {
    return { exists: false, modifiedAt: null };
  }
  const stat = fs.statSync(indexPath);
  return { exists: true, modifiedAt: stat.mtime.toISOString(), url: '/playwright-report/' };
}

function getStatusPayload() {
  const history = loadHistory();
  const passed = history.filter((h) => h.status === 'passed').length;
  const failed = history.filter((h) => h.status === 'failed').length;
  const stopped = history.filter((h) => h.status === 'stopped').length;
  const excelCount = listExcelReports().length;
  const lastRun = history[0] || null;

  return {
    state: activeRun ? 'running' : 'ready',
    activeRun: activeRun
      ? {
          id: activeRun.id,
          testId: activeRun.testId,
          title: activeRun.title,
          commandLabel: activeRun.commandLabel,
          startedAt: activeRun.startedAt,
        }
      : null,
    stats: {
      totalRuns: history.length,
      passed,
      failed,
      stopped,
      excelReports: excelCount,
    },
    lastRun,
    playwrightReport: getPlaywrightReportStatus(),
  };
}

function safeResolve(baseDir, requestedPath) {
  const normalized = path.normalize(requestedPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const resolved = path.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    return null;
  }
  return resolved;
}

function serveStaticFile(res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
  fs.createReadStream(filePath).pipe(res);
}

function startTestRun(testDef) {
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const startedAt = new Date().toISOString();
  const startTime = Date.now();
  const logFile = path.join(LOGS_DIR, `${runId}.log`);
  const logStream = fs.createWriteStream(logFile, { flags: 'a', encoding: 'utf8' });

  const isWin = process.platform === 'win32';
  const child = isWin
    ? spawn('cmd.exe', ['/c', 'npm', ...testDef.args], {
        cwd: PROJECT_ROOT,
        env: { ...process.env, FORCE_COLOR: '0' },
        windowsHide: true,
      })
    : spawn('npm', testDef.args, {
        cwd: PROJECT_ROOT,
        env: { ...process.env, FORCE_COLOR: '0' },
      });

  const runObj = {
    id: runId,
    testId: testDef.id,
    title: testDef.title,
    commandLabel: testDef.commandLabel,
    startedAt,
    process: child,
    logFile,
    logStream,
    stoppedManually: false,
    bufferedLines: [],
  };
  activeRun = runObj;

  const headerLine = `[${new Date().toLocaleTimeString()}] Starting: ${testDef.title} (${testDef.commandLabel})\n`;
  logStream.write(headerLine);
  runObj.bufferedLines.push(headerLine);

  broadcast('status', getStatusPayload());
  broadcast('log', { runId, text: headerLine, stream: 'system' });

  const handleChunk = (streamName) => (chunk) => {
    const clean = stripAnsi(chunk.toString('utf8'));
    if (!clean) return;
    logStream.write(clean);
    runObj.bufferedLines.push(clean);
    if (runObj.bufferedLines.length > 500) {
      runObj.bufferedLines.splice(0, runObj.bufferedLines.length - 500);
    }
    broadcast('log', { runId, text: clean, stream: streamName });
  };

  child.stdout.on('data', handleChunk('stdout'));
  child.stderr.on('data', handleChunk('stderr'));

  const finalize = (exitCode, errorMessage) => {
    if (!activeRun || activeRun.id !== runId) return;
    const endedAt = new Date().toISOString();
    const durationMs = Date.now() - startTime;
    let status = 'failed';
    if (runObj.stoppedManually) {
      status = 'stopped';
    } else if (exitCode === 0) {
      status = 'passed';
    }

    const footerLine = errorMessage
      ? `\n[${new Date().toLocaleTimeString()}] Error: ${errorMessage}\n`
      : `\n[${new Date().toLocaleTimeString()}] Finished: ${status.toUpperCase()} (exit code ${exitCode ?? 'null'}, ${(durationMs / 1000).toFixed(1)}s)\n`;
    logStream.write(footerLine);
    logStream.end();

    const record = {
      id: runId,
      testId: testDef.id,
      title: testDef.title,
      commandLabel: testDef.commandLabel,
      status,
      exitCode: exitCode ?? null,
      startedAt,
      endedAt,
      durationMs,
      logFile: path.basename(logFile),
    };

    const history = loadHistory();
    history.unshift(record);
    saveHistory(history);

    activeRun = null;
    broadcast('log', { runId, text: footerLine, stream: 'system' });
    broadcast('finished', { record });
    broadcast('status', getStatusPayload());
  };

  child.on('error', (err) => finalize(-1, err.message));
  child.on('close', (code) => finalize(code));

  return runObj;
}

function stopActiveRun() {
  if (!activeRun) return false;
  activeRun.stoppedManually = true;
  const pid = activeRun.process.pid;
  if (process.platform === 'win32' && pid) {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
  } else if (activeRun.process) {
    activeRun.process.kill('SIGTERM');
  }
  return true;
}

function openWithOS(targetPath) {
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/c', 'start', '""', targetPath], {
      detached: true,
      stdio: 'ignore',
      windowsVerbatimArguments: true,
    });
    child.unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [targetPath], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [targetPath], { detached: true, stdio: 'ignore' }).unref();
  }
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = parsedUrl.pathname;

  try {
    // Server-Sent Events stream for live logs & status
    if (req.method === 'GET' && pathname === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`event: status\ndata: ${JSON.stringify(getStatusPayload())}\n\n`);
      if (activeRun && activeRun.bufferedLines.length > 0) {
        res.write(
          `event: log\ndata: ${JSON.stringify({
            runId: activeRun.id,
            text: activeRun.bufferedLines.join(''),
            stream: 'stdout',
          })}\n\n`
        );
      }
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (req.method === 'GET' && pathname === '/api/status') {
      return sendJson(res, 200, getStatusPayload());
    }

    if (req.method === 'GET' && pathname === '/api/tests') {
      return sendJson(res, 200, { tests: TESTS });
    }

    if (req.method === 'POST' && pathname === '/api/run') {
      if (activeRun) {
        return sendJson(res, 409, { error: `Already running: ${activeRun.title}` });
      }
      const body = await readJsonBody(req);
      const testDef = TESTS.find((t) => t.id === body.id);
      if (!testDef) {
        return sendJson(res, 400, { error: 'Unknown test ID' });
      }
      const runObj = startTestRun(testDef);
      return sendJson(res, 200, {
        ok: true,
        run: {
          id: runObj.id,
          testId: runObj.testId,
          title: runObj.title,
          startedAt: runObj.startedAt,
        },
      });
    }

    if (req.method === 'POST' && pathname === '/api/stop') {
      const stopped = stopActiveRun();
      return sendJson(res, 200, { ok: stopped });
    }

    if (req.method === 'GET' && pathname === '/api/history') {
      return sendJson(res, 200, { history: loadHistory() });
    }

    if (req.method === 'DELETE' && pathname === '/api/history') {
      saveHistory([]);
      broadcast('status', getStatusPayload());
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && pathname.startsWith('/api/history/')) {
      const id = decodeURIComponent(pathname.slice('/api/history/'.length));
      const history = loadHistory();
      const record = history.find((h) => h.id === id);
      if (!record) return sendJson(res, 404, { error: 'Run not found' });
      let log = '';
      if (record.logFile) {
        const logPath = safeResolve(LOGS_DIR, record.logFile);
        if (logPath && fs.existsSync(logPath)) {
          log = fs.readFileSync(logPath, 'utf8');
        }
      }
      return sendJson(res, 200, { record, log });
    }

    if (req.method === 'GET' && pathname === '/api/reports/excel') {
      return sendJson(res, 200, { reports: listExcelReports() });
    }

    if (req.method === 'POST' && pathname === '/api/reports/open') {
      const body = await readJsonBody(req);
      const fileName = path.basename(String(body.file || ''));
      if (!fileName.toLowerCase().endsWith('.xlsx')) {
        return sendJson(res, 400, { error: 'Only .xlsx report files can be opened' });
      }
      const target = safeResolve(PROJECT_ROOT, fileName);
      if (!target || !fs.existsSync(target)) {
        return sendJson(res, 404, { error: 'Report file not found' });
      }
      openWithOS(target);
      return sendJson(res, 200, { ok: true, file: fileName });
    }

    if (req.method === 'GET' && pathname === '/api/reports/download') {
      const fileName = path.basename(String(parsedUrl.searchParams.get('file') || ''));
      if (!fileName.toLowerCase().endsWith('.xlsx')) {
        return sendJson(res, 400, { error: 'Invalid file' });
      }
      const target = safeResolve(PROJECT_ROOT, fileName);
      if (!target || !fs.existsSync(target)) {
        return sendJson(res, 404, { error: 'File not found' });
      }
      res.writeHead(200, {
        'Content-Type': MIME_TYPES['.xlsx'],
        'Content-Disposition': `attachment; filename="${fileName.replace(/"/g, '')}"`,
      });
      return fs.createReadStream(target).pipe(res);
    }

    if (req.method === 'POST' && pathname === '/api/reports/open-folder') {
      openWithOS(PROJECT_ROOT);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && pathname === '/api/reports/playwright-status') {
      return sendJson(res, 200, getPlaywrightReportStatus());
    }

    // Serve Playwright HTML report
    if (req.method === 'GET' && (pathname === '/playwright-report' || pathname.startsWith('/playwright-report/'))) {
      const rel = pathname === '/playwright-report' || pathname === '/playwright-report/'
        ? 'index.html'
        : decodeURIComponent(pathname.slice('/playwright-report/'.length));
      const target = safeResolve(PLAYWRIGHT_REPORT_DIR, rel);
      return serveStaticFile(res, target);
    }

    // Serve dashboard static files
    const relPath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
    const staticFile = safeResolve(PUBLIC_DIR, relPath);
    if (staticFile && fs.existsSync(staticFile) && fs.statSync(staticFile).isFile()) {
      return serveStaticFile(res, staticFile);
    }

    return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
  } catch (err) {
    console.error('[Dashboard Server Error]', err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

function findBrowserExecutable() {
  if (process.platform !== 'win32') return null;
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function openDashboardWindow(url) {
  const browserExe = findBrowserExecutable();
  if (browserExe) {
    const child = spawn(browserExe, ['--new-window', `--app=${url}`, '--window-size=1180,820'], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  } else {
    openWithOS(url);
  }
}

const SHOULD_OPEN = process.argv.includes('--open');
const DASHBOARD_URL = `http://${HOST}:${PORT}`;

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.log(`QA Automation Dashboard is already running at ${DASHBOARD_URL}`);
    if (SHOULD_OPEN) {
      openDashboardWindow(DASHBOARD_URL);
      setTimeout(() => process.exit(0), 600);
      return;
    }
    process.exit(0);
  }
  console.error('[Dashboard Server Error]', err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`QA Automation Dashboard running at ${DASHBOARD_URL}`);
  console.log(`Project root: ${PROJECT_ROOT}`);
  if (SHOULD_OPEN) {
    openDashboardWindow(DASHBOARD_URL);
  }
});
