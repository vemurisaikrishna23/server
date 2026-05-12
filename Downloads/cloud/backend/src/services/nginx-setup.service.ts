import { exec, execStream } from './ssh.service.js';

export interface NginxStatus {
  nginxInstalled: boolean;
  nginxRunning: boolean;
  nginxVersion?: string;
  certbotInstalled: boolean;
  certbotVersion?: string;
  error?: string;
}

export async function getNginxStatus(serverId: string): Promise<NginxStatus> {
  try {
    const { stdout: nginxVer } = await exec(
      serverId,
      'nginx -v 2>&1 | head -1 || true',
      8000,
    );
    const nginxInstalled = /nginx version/i.test(nginxVer);

    let nginxRunning = false;
    if (nginxInstalled) {
      const { stdout: state } = await exec(
        serverId,
        'systemctl is-active nginx 2>/dev/null || echo inactive',
        8000,
      );
      nginxRunning = state.trim() === 'active';
    }

    const { stdout: certbotVer } = await exec(
      serverId,
      'certbot --version 2>&1 | head -1 || true',
      8000,
    );
    const certbotInstalled = /certbot/i.test(certbotVer);

    return {
      nginxInstalled,
      nginxRunning,
      nginxVersion: nginxInstalled ? nginxVer.trim() : undefined,
      certbotInstalled,
      certbotVersion: certbotInstalled ? certbotVer.trim() : undefined,
    };
  } catch (err: any) {
    return {
      nginxInstalled: false,
      nginxRunning: false,
      certbotInstalled: false,
      error: err.message,
    };
  }
}

function sudoPrefix(password?: string): string {
  if (!password) return 'sudo -n';
  const escaped = password.replace(/'/g, `'\\''`);
  return `echo '${escaped}' | sudo -S -p ''`;
}

const INSTALL_SCRIPT = (sudo: string) => `
set -e
echo "=== [1/4] Detecting OS ==="
if [ -f /etc/os-release ]; then
  . /etc/os-release
  echo "OS: $NAME $VERSION_ID"
else
  echo "WARNING: cannot detect OS"
fi

echo "=== [2/4] Installing nginx + certbot ==="
if command -v apt-get >/dev/null 2>&1; then
  ${sudo} apt-get update 2>&1 | tail -10
  ${sudo} DEBIAN_FRONTEND=noninteractive apt-get install -y nginx certbot python3-certbot-nginx 2>&1 | tail -20
elif command -v dnf >/dev/null 2>&1; then
  ${sudo} dnf install -y nginx certbot python3-certbot-nginx 2>&1 | tail -20
elif command -v yum >/dev/null 2>&1; then
  ${sudo} yum install -y epel-release 2>&1 | tail -10
  ${sudo} yum install -y nginx certbot python3-certbot-nginx 2>&1 | tail -20
else
  echo "ERROR: No supported package manager found"
  exit 1
fi

echo "=== [3/4] Enabling and starting nginx ==="
${sudo} mkdir -p /etc/nginx/sites-available /etc/nginx/sites-enabled
${sudo} systemctl enable nginx 2>&1 || true
${sudo} systemctl start nginx 2>&1 || true

echo "=== [4/4] Verifying ==="
nginx -v 2>&1 || true
certbot --version 2>&1 || true
echo ""
echo "Reverse proxy stack installed."
`;

const UNINSTALL_SCRIPT = (sudo: string) => `
set +e
echo "=== Stopping nginx ==="
${sudo} systemctl stop nginx 2>/dev/null

echo "=== Removing packages ==="
if command -v apt-get >/dev/null 2>&1; then
  ${sudo} apt-get purge -y nginx nginx-common nginx-core certbot python3-certbot-nginx 2>&1 | tail -10
  ${sudo} apt-get autoremove -y 2>&1 | tail -5
elif command -v dnf >/dev/null 2>&1; then
  ${sudo} dnf remove -y nginx certbot python3-certbot-nginx 2>&1 | tail -10
elif command -v yum >/dev/null 2>&1; then
  ${sudo} yum remove -y nginx certbot python3-certbot-nginx 2>&1 | tail -10
fi

echo "Removed."
`;

export async function installNginx(
  serverId: string,
  sudoPassword: string | undefined,
  onData: (data: string) => void,
): Promise<number> {
  return runScript(serverId, INSTALL_SCRIPT(sudoPrefix(sudoPassword)), onData);
}

export async function uninstallNginx(
  serverId: string,
  sudoPassword: string | undefined,
  onData: (data: string) => void,
): Promise<number> {
  return runScript(serverId, UNINSTALL_SCRIPT(sudoPrefix(sudoPassword)), onData);
}

export async function startNginx(
  serverId: string,
  sudoPassword: string | undefined,
  onData: (data: string) => void,
): Promise<number> {
  const sudo = sudoPrefix(sudoPassword);
  const script = `
set -e
${sudo} systemctl start nginx
${sudo} systemctl enable nginx
echo "nginx started."
`;
  return runScript(serverId, script, onData);
}

function runScript(
  serverId: string,
  script: string,
  onData: (data: string) => void,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const wrapped = `bash -lc ${JSON.stringify(script)}`;
    execStream(serverId, wrapped, (chunk) => onData(chunk), (code) => resolve(code)).catch(
      reject,
    );
  });
}
