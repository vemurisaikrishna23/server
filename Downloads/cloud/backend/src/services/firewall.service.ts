import { exec, execStream } from './ssh.service.js';

export interface FirewallRule {
  number: number;
  to: string;       // "22/tcp", "80", "Anywhere"
  action: string;   // "ALLOW IN", "DENY IN", etc.
  from: string;     // "Anywhere", "1.2.3.4"
}

export interface FirewallStatus {
  installed: boolean;
  active: boolean;
  defaultIncoming?: string;
  defaultOutgoing?: string;
  rules: FirewallRule[];
  needsSudoPassword?: boolean;
  error?: string;
}

function sudoPrefix(password?: string): string {
  if (!password) return 'sudo -n';
  const escaped = password.replace(/'/g, `'\\''`);
  return `echo '${escaped}' | sudo -S -p ''`;
}

export async function getFirewallStatus(
  serverId: string,
  sudoPassword?: string,
): Promise<FirewallStatus> {
  try {
    // Check if ufw is installed at all
    const { stdout: which } = await exec(
      serverId,
      'command -v ufw 2>/dev/null || echo NOT_FOUND',
      5000,
    );
    if (!which.trim() || which.trim() === 'NOT_FOUND') {
      return { installed: false, active: false, rules: [] };
    }

    // ufw status requires root — try with provided sudo password
    const sudo = sudoPrefix(sudoPassword);
    const { stdout } = await exec(serverId, `${sudo} ufw status verbose 2>&1`, 8000);

    if (/password is required|incorrect password|a terminal is required/i.test(stdout)) {
      return {
        installed: true,
        active: false,
        rules: [],
        needsSudoPassword: true,
      };
    }

    const active = /Status:\s*active/i.test(stdout);
    const defaultMatch = stdout.match(
      /Default:\s+(\w+)\s*\(incoming\),\s*(\w+)\s*\(outgoing\)/i,
    );

    const rules: FirewallRule[] = [];
    const lines = stdout.split('\n');
    let inSection = false;
    let counter = 0;
    for (const line of lines) {
      if (/^-+\s+/.test(line) || /^-{2,}$/.test(line.trim())) {
        inSection = true;
        continue;
      }
      if (!inSection) continue;
      if (!line.trim()) continue;
      // Skip header
      if (/^To\s+Action\s+From/i.test(line)) continue;

      // Match formats:
      //   "22/tcp                     ALLOW IN    Anywhere"
      //   "22/tcp (v6)                ALLOW IN    Anywhere (v6)"
      //   "[ 1] 22/tcp                ALLOW IN    Anywhere"
      const m = line.match(
        /^\s*(?:\[\s*(\d+)\s*\]\s+)?(\S+(?:\s+\([\w\d]+\))?)\s+(ALLOW IN|DENY IN|REJECT IN|LIMIT IN|ALLOW|DENY|REJECT|LIMIT)\s+(.+?)\s*$/i,
      );
      if (m) {
        rules.push({
          number: m[1] ? parseInt(m[1]) : ++counter,
          to: m[2].trim(),
          action: m[3].trim(),
          from: m[4].trim(),
        });
      }
    }

    return {
      installed: true,
      active,
      defaultIncoming: defaultMatch?.[1],
      defaultOutgoing: defaultMatch?.[2],
      rules,
    };
  } catch (err: any) {
    return { installed: false, active: false, rules: [], error: err.message };
  }
}

interface AddRuleOpts {
  action: 'allow' | 'deny' | 'reject' | 'limit';
  port: number;
  protocol?: 'tcp' | 'udp';
  from?: string; // optional source IP/CIDR
}

const VALID_IP_RE = /^[\d.:a-fA-F/]+$/;

export async function addFirewallRule(
  serverId: string,
  sudoPassword: string | undefined,
  opts: AddRuleOpts,
): Promise<{ success: boolean; output: string }> {
  if (!['allow', 'deny', 'reject', 'limit'].includes(opts.action)) {
    throw new Error('Invalid action');
  }
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) {
    throw new Error('Invalid port');
  }
  if (opts.protocol && opts.protocol !== 'tcp' && opts.protocol !== 'udp') {
    throw new Error('Invalid protocol');
  }
  if (opts.from && !VALID_IP_RE.test(opts.from)) {
    throw new Error('Invalid source IP/CIDR');
  }

  const sudo = sudoPrefix(sudoPassword);
  const proto = opts.protocol ? `/${opts.protocol}` : '';
  let cmd: string;
  if (opts.from) {
    const protoArg = opts.protocol ? ` proto ${opts.protocol}` : '';
    cmd = `${sudo} ufw ${opts.action} from ${opts.from} to any port ${opts.port}${protoArg} 2>&1`;
  } else {
    cmd = `${sudo} ufw ${opts.action} ${opts.port}${proto} 2>&1`;
  }

  const { stdout, code } = await exec(serverId, cmd, 15000);
  return { success: code === 0 && !/error/i.test(stdout), output: stdout };
}

export async function removeFirewallRule(
  serverId: string,
  sudoPassword: string | undefined,
  ruleNumber: number,
): Promise<{ success: boolean; output: string }> {
  if (!Number.isInteger(ruleNumber) || ruleNumber < 1) throw new Error('Invalid rule number');
  const sudo = sudoPrefix(sudoPassword);
  const { stdout, code } = await exec(
    serverId,
    `${sudo} ufw --force delete ${ruleNumber} 2>&1`,
    15000,
  );
  return { success: code === 0, output: stdout };
}

export async function enableFirewall(
  serverId: string,
  sudoPassword: string | undefined,
): Promise<{ success: boolean; output: string }> {
  const sudo = sudoPrefix(sudoPassword);
  // CRITICAL: always allow SSH (port 22) BEFORE enabling, or the user gets locked out.
  // `ufw --force enable` skips the interactive "you may be disconnected" prompt.
  const cmd =
    `${sudo} ufw allow 22/tcp 2>&1 && ${sudo} ufw --force enable 2>&1`;
  const { stdout, code } = await exec(serverId, cmd, 20000);
  return { success: code === 0, output: stdout };
}

export async function disableFirewall(
  serverId: string,
  sudoPassword: string | undefined,
): Promise<{ success: boolean; output: string }> {
  const sudo = sudoPrefix(sudoPassword);
  const { stdout, code } = await exec(
    serverId,
    `${sudo} ufw --force disable 2>&1`,
    15000,
  );
  return { success: code === 0, output: stdout };
}

export async function installFirewall(
  serverId: string,
  sudoPassword: string | undefined,
  onData: (data: string) => void,
): Promise<number> {
  const sudo = sudoPrefix(sudoPassword);
  const script = `
set -e
echo "=== Installing UFW ==="
if command -v apt-get >/dev/null 2>&1; then
  ${sudo} apt-get update 2>&1 | tail -5
  ${sudo} DEBIAN_FRONTEND=noninteractive apt-get install -y ufw 2>&1 | tail -10
elif command -v dnf >/dev/null 2>&1; then
  ${sudo} dnf install -y ufw 2>&1 | tail -10
elif command -v yum >/dev/null 2>&1; then
  ${sudo} yum install -y epel-release 2>&1 | tail -5
  ${sudo} yum install -y ufw 2>&1 | tail -10
else
  echo "ERROR: No supported package manager"
  exit 1
fi
ufw --version
echo "Done."
`;
  return new Promise((resolve, reject) => {
    const wrapped = `bash -lc ${JSON.stringify(script)}`;
    execStream(serverId, wrapped, onData, (code) => resolve(code)).catch(reject);
  });
}

// Best-effort external reachability check from this backend's perspective.
// Times out at 4s. If we can connect, the port is reachable from the internet.
export async function checkPortReachable(
  host: string,
  port: number,
): Promise<{ reachable: boolean; ms: number; error?: string }> {
  const net = await import('net');
  const start = Date.now();
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let resolved = false;
    const done = (reachable: boolean, error?: string) => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve({ reachable, ms: Date.now() - start, error });
    };
    socket.setTimeout(4000);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false, 'timeout'));
    socket.once('error', (e) => done(false, e.message));
    socket.connect(port, host);
  });
}
