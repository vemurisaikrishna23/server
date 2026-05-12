import { Router, Request, Response } from 'express';
import { exec } from '../services/ssh.service.js';

interface Params {
  serverId: string;
}

const router = Router({ mergeParams: true });

// Quoting helper — wraps strings in POSIX-safe single quotes
function q(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

function sudoPrefix(password?: string): string {
  if (!password) return 'sudo -n';
  return `echo ${q(password)} | sudo -S -p ''`;
}

function isValidPath(p: string): boolean {
  // Must be absolute, no shell metacharacters except / . _ - ~ (we expand ~ later)
  if (!p || p.length > 2048) return false;
  if (!p.startsWith('/') && !p.startsWith('~')) return false;
  // Reject anything with backticks, $, ; etc — paths use these very rarely
  if (/[`$;<>&|"'\n\r]/.test(p)) return false;
  return true;
}

// GET /list?path=/etc/nginx
router.get('/list', async (req: Request<Params>, res: Response) => {
  const path = String(req.query.path || '/');
  const sudoPassword = req.query.sudo ? String(req.query.sudo) : undefined;
  if (!isValidPath(path)) return res.status(400).json({ error: 'Invalid path' });

  const sudo = sudoPrefix(sudoPassword);
  // Use find -printf which is Linux/GNU; falls back gracefully if not available
  // Output format: <type-char>|<size>|<modified-epoch>|<name>
  const cmd = `${sudo ? sudo + ' ' : ''}find ${q(path)} -maxdepth 1 -mindepth 1 \\( -type f -o -type d -o -type l \\) -printf '%y|%s|%T@|%f\\n' 2>&1 | sort`;
  try {
    const { stdout, code } = await exec(req.params.serverId, cmd, 15000);
    if (/permission denied|password is required/i.test(stdout)) {
      return res.status(403).json({ error: 'Permission denied', needsSudo: true });
    }
    if (code !== 0 && /no such file/i.test(stdout)) {
      return res.status(404).json({ error: 'Path not found' });
    }
    const entries = stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split('|');
        if (parts.length < 4) return null;
        const [type, size, mtime, ...nameParts] = parts;
        const typeMap: Record<string, 'directory' | 'file' | 'symlink' | 'other'> = {
          d: 'directory',
          f: 'file',
          l: 'symlink',
        };
        return {
          name: nameParts.join('|'),
          type: typeMap[type] || 'other',
          size: parseInt(size) || 0,
          modified: parseFloat(mtime) || 0,
        };
      })
      .filter(Boolean);
    // Sort: directories first, then files, alphabetical
    entries.sort((a: any, b: any) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    res.json({ path, entries });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /read?path=/etc/nginx/nginx.conf
router.get('/read', async (req: Request<Params>, res: Response) => {
  const path = String(req.query.path || '');
  const sudoPassword = req.query.sudo ? String(req.query.sudo) : undefined;
  if (!isValidPath(path)) return res.status(400).json({ error: 'Invalid path' });

  const sudo = sudoPrefix(sudoPassword);
  // Cap reads at 5MB so we don't try to load a 1GB log file in the browser
  const cmd = `${sudo ? sudo + ' ' : ''}sh -c 'if [ ! -f ${q(path)} ]; then echo __CP_NOT_FILE__; exit 1; fi; size=$(stat -c %s ${q(path)} 2>/dev/null || stat -f %z ${q(path)}); if [ "$size" -gt 5242880 ]; then echo __CP_TOO_LARGE__; exit 1; fi; ${sudo} base64 -w0 ${q(path)} 2>/dev/null || ${sudo} base64 ${q(path)}'`;
  try {
    const { stdout } = await exec(req.params.serverId, cmd, 30000);
    if (stdout.includes('__CP_NOT_FILE__')) return res.status(400).json({ error: 'Not a regular file' });
    if (stdout.includes('__CP_TOO_LARGE__')) return res.status(413).json({ error: 'File exceeds 5MB limit' });
    if (/permission denied|password is required/i.test(stdout)) {
      return res.status(403).json({ error: 'Permission denied', needsSudo: true });
    }
    const b64 = stdout.replace(/\s+/g, '');
    try {
      const content = Buffer.from(b64, 'base64').toString('utf8');
      // Reject if non-UTF8 binary (heuristic: lots of null bytes)
      const nullCount = (content.match(/\x00/g) || []).length;
      if (nullCount > 50) return res.status(415).json({ error: 'Binary file' });
      res.json({ path, content });
    } catch {
      res.status(500).json({ error: 'Could not decode file' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /write { path, content, sudoPassword? }
router.post('/write', async (req: Request<Params>, res: Response) => {
  const { path, content, sudoPassword } = req.body as {
    path: string;
    content: string;
    sudoPassword?: string;
  };
  if (!isValidPath(path)) return res.status(400).json({ error: 'Invalid path' });
  if (typeof content !== 'string') return res.status(400).json({ error: 'content must be a string' });
  if (content.length > 5 * 1024 * 1024) return res.status(413).json({ error: 'Content exceeds 5MB' });

  // Write via base64 + tee for binary-safe transmission. Use sudo tee so we can
  // write to root-owned paths if a sudo password is provided.
  const sudo = sudoPrefix(sudoPassword);
  const b64 = Buffer.from(content, 'utf8').toString('base64');
  const dir = path.substring(0, path.lastIndexOf('/')) || '/';
  const cmd =
    `${sudo} mkdir -p ${q(dir)} && ` +
    `echo ${q(b64)} | base64 -d | ${sudo} tee ${q(path)} > /dev/null && ` +
    `echo "OK"`;
  try {
    const { stdout, code } = await exec(req.params.serverId, cmd, 30000);
    if (/permission denied|password is required/i.test(stdout)) {
      return res.status(403).json({ error: 'Permission denied', needsSudo: true });
    }
    if (code !== 0 || !stdout.includes('OK')) {
      return res.status(500).json({ error: stdout || 'Write failed' });
    }
    res.json({ success: true, path, size: content.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /mkdir { path, sudoPassword? }
router.post('/mkdir', async (req: Request<Params>, res: Response) => {
  const { path, sudoPassword } = req.body as { path: string; sudoPassword?: string };
  if (!isValidPath(path)) return res.status(400).json({ error: 'Invalid path' });
  const sudo = sudoPrefix(sudoPassword);
  try {
    const { stdout, code } = await exec(req.params.serverId, `${sudo} mkdir -p ${q(path)} 2>&1`, 10000);
    if (code !== 0) return res.status(500).json({ error: stdout || 'mkdir failed' });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /delete { path, sudoPassword?, recursive? }
router.post('/delete', async (req: Request<Params>, res: Response) => {
  const { path, sudoPassword, recursive } = req.body as {
    path: string;
    sudoPassword?: string;
    recursive?: boolean;
  };
  if (!isValidPath(path)) return res.status(400).json({ error: 'Invalid path' });
  // Refuse to delete the root or top-level dirs
  if (/^\/(bin|boot|dev|etc|lib|proc|root|sbin|sys|usr|var)?$/i.test(path.replace(/\/$/, ''))) {
    return res.status(400).json({ error: 'Refusing to delete protected system path' });
  }
  const sudo = sudoPrefix(sudoPassword);
  const flag = recursive ? '-rf' : '-f';
  try {
    const { stdout, code } = await exec(req.params.serverId, `${sudo} rm ${flag} ${q(path)} 2>&1`, 15000);
    if (code !== 0) return res.status(500).json({ error: stdout || 'delete failed' });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
