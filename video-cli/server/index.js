import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readdir, readFile, stat, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { spawn } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import yaml from 'js-yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(join(ROOT, 'client')));

// ─── State ───────────────────────────────────────────────────────────
const activePipelines = new Map();   // id -> { process, log[], status, project, style }
const wsClients = new Set();

// ─── WebSocket broadcast ─────────────────────────────────────────────
wss.on('connection', (ws) => {
  wsClients.add(ws);
  ws.on('close', () => wsClients.delete(ws));
});

function broadcast(type, data) {
  const msg = JSON.stringify({ type, ...data });
  for (const ws of wsClients) {
    if (ws.readyState === 1) ws.send(msg);
  }
}

// ─── API: List styles ────────────────────────────────────────────────
app.get('/api/styles', async (req, res) => {
  try {
    const stylesDir = join(ROOT, 'styles');
    const files = await readdir(stylesDir);
    const styles = [];
    for (const f of files) {
      if (!f.endsWith('.yaml')) continue;
      const raw = await readFile(join(stylesDir, f), 'utf-8');
      const parsed = yaml.load(raw);
      styles.push({ file: f, ...parsed });
    }
    res.json(styles);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── API: List projects ──────────────────────────────────────────────
app.get('/api/projects', async (req, res) => {
  try {
    const projDir = join(ROOT, 'projects');
    if (!existsSync(projDir)) return res.json([]);
    const dirs = await readdir(projDir, { withFileTypes: true });
    const projects = [];
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const pDir = join(projDir, d.name);
      const info = { name: d.name, artifacts: {} };
      // Check what artifacts exist
      for (const sub of ['plans', 'exports', 'variants', 'ingest', 'cuts', 'logs']) {
        const subPath = join(pDir, sub);
        if (existsSync(subPath)) {
          const files = await readdir(subPath);
          info.artifacts[sub] = files;
        }
      }
      // Check for postmortem
      const pmPath = join(pDir, 'postmortem.json');
      if (existsSync(pmPath)) {
        info.postmortem = JSON.parse(await readFile(pmPath, 'utf-8'));
      }
      // Check for plan
      const planPath = join(pDir, 'plans', 'edit_plan.md');
      if (existsSync(planPath)) {
        info.plan = await readFile(planPath, 'utf-8');
      }
      // Check for hooks
      const hooksPath = join(pDir, 'plans', 'hooks.json');
      if (existsSync(hooksPath)) {
        info.hooks = JSON.parse(await readFile(hooksPath, 'utf-8'));
      }
      const s = await stat(pDir);
      info.created = s.birthtime;
      info.modified = s.mtime;
      projects.push(info);
    }
    projects.sort((a, b) => new Date(b.modified) - new Date(a.modified));
    res.json(projects);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── API: Get project detail ─────────────────────────────────────────
app.get('/api/projects/:name', async (req, res) => {
  try {
    const pDir = join(ROOT, 'projects', req.params.name);
    if (!existsSync(pDir)) return res.status(404).json({ error: 'Project not found' });
    const info = { name: req.params.name, artifacts: {} };
    for (const sub of ['plans', 'exports', 'variants', 'ingest', 'cuts', 'logs', 'package']) {
      const subPath = join(pDir, sub);
      if (existsSync(subPath)) {
        info.artifacts[sub] = await readdir(subPath);
      }
    }
    const pmPath = join(pDir, 'postmortem.json');
    if (existsSync(pmPath)) info.postmortem = JSON.parse(await readFile(pmPath, 'utf-8'));
    const planPath = join(pDir, 'plans', 'edit_plan.md');
    if (existsSync(planPath)) info.plan = await readFile(planPath, 'utf-8');
    const hooksPath = join(pDir, 'plans', 'hooks.json');
    if (existsSync(hooksPath)) info.hooks = JSON.parse(await readFile(hooksPath, 'utf-8'));
    const beatPath = join(pDir, 'plans', 'beat_map.json');
    if (existsSync(beatPath)) info.beatMap = JSON.parse(await readFile(beatPath, 'utf-8'));
    res.json(info);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── API: Read a file from a project ─────────────────────────────────
app.get('/api/projects/:name/file/*', async (req, res) => {
  try {
    const filePath = join(ROOT, 'projects', req.params.name, req.params[0]);
    if (!existsSync(filePath)) return res.status(404).json({ error: 'File not found' });
    const ext = filePath.split('.').pop().toLowerCase();
    if (['mp4', 'wav', 'mp3'].includes(ext)) {
      res.sendFile(filePath);
    } else {
      const content = await readFile(filePath, 'utf-8');
      res.type('text/plain').send(content);
    }
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── API: Launch pipeline ────────────────────────────────────────────
app.post('/api/pipeline/launch', async (req, res) => {
  const { style, inputPath, project, language, whisperModel } = req.body;
  if (!style || !inputPath || !project) {
    return res.status(400).json({ error: 'style, inputPath, and project are required' });
  }

  const id = uuidv4();
  const args = [
    '-ExecutionPolicy', 'Bypass', '-File', join(ROOT, 'ship.ps1'),
    '-Style', style, '-Input', inputPath, '-Project', project
  ];
  if (language) args.push('-Language', language);
  if (whisperModel) args.push('-WhisperModel', whisperModel);

  const proc = spawn('powershell.exe', args, { cwd: ROOT, shell: false });

  const pipeline = {
    id, project, style, status: 'running',
    startTime: new Date().toISOString(),
    log: [], step: 0, totalSteps: 9
  };
  activePipelines.set(id, pipeline);

  const stepRegex = /^\[(\d+)\]/;

  proc.stdout.on('data', (data) => {
    const lines = data.toString().split('\n').filter(l => l.trim());
    for (const line of lines) {
      pipeline.log.push({ time: Date.now(), text: line.trim() });
      const m = line.match(stepRegex);
      if (m) pipeline.step = parseInt(m[1]);
      broadcast('pipeline:log', { id, line: line.trim(), step: pipeline.step });
    }
  });

  proc.stderr.on('data', (data) => {
    const line = data.toString().trim();
    if (line) {
      pipeline.log.push({ time: Date.now(), text: `[stderr] ${line}` });
      broadcast('pipeline:log', { id, line: `[stderr] ${line}`, step: pipeline.step });
    }
  });

  proc.on('close', (code) => {
    pipeline.status = code === 0 ? 'complete' : 'failed';
    pipeline.endTime = new Date().toISOString();
    broadcast('pipeline:done', { id, status: pipeline.status, code });
  });

  pipeline.process = proc;
  res.json({ id, project, style, status: 'running' });
});

// ─── API: Pipeline status ────────────────────────────────────────────
app.get('/api/pipeline/:id', (req, res) => {
  const p = activePipelines.get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Pipeline not found' });
  const { process: _, ...safe } = p;
  res.json(safe);
});

// ─── API: List active pipelines ──────────────────────────────────────
app.get('/api/pipelines', (req, res) => {
  const list = [];
  for (const [id, p] of activePipelines) {
    const { process: _, ...safe } = p;
    list.push({ id, ...safe });
  }
  res.json(list);
});

// ─── API: System health ──────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  const checks = {};
  // Check ffmpeg
  try {
    const p = spawn('ffmpeg', ['-version'], { shell: true });
    await new Promise((resolve) => p.on('close', resolve));
    checks.ffmpeg = true;
  } catch { checks.ffmpeg = false; }
  // Check python
  try {
    const p = spawn('python', ['--version'], { shell: true });
    await new Promise((resolve) => p.on('close', resolve));
    checks.python = true;
  } catch { checks.python = false; }
  checks.styles = existsSync(join(ROOT, 'styles'));
  checks.tools = existsSync(join(ROOT, 'tools'));
  checks.assets = existsSync(join(ROOT, 'assets'));
  res.json(checks);
});

// ─── Fallback to SPA ─────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(join(ROOT, 'client', 'index.html'));
});

// ─── Start ───────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3333;
server.listen(PORT, () => {
  console.log(`\n  🎬 Video CLI Dashboard running at http://localhost:${PORT}\n`);
});
