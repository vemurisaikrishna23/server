import { exec, execStream } from './ssh.service.js';

export interface DockerStatus {
  installed: boolean;
  running: boolean;
  version?: string;
  composeInstalled?: boolean;
  composeVersion?: string;
  error?: string;
}

export async function getDockerStatus(serverId: string): Promise<DockerStatus> {
  try {
    const { stdout: versionOut } = await exec(
      serverId,
      'docker --version 2>/dev/null || true',
      8000,
    );
    const installed = versionOut.trim().length > 0;

    if (!installed) return { installed: false, running: false };

    const { stdout: runningOut } = await exec(
      serverId,
      'docker info >/dev/null 2>&1 && echo running || echo stopped',
      8000,
    );
    const running = runningOut.trim() === 'running';

    const { stdout: composeOut } = await exec(
      serverId,
      'docker compose version 2>/dev/null || docker-compose --version 2>/dev/null || true',
      8000,
    );
    const composeInstalled = composeOut.trim().length > 0;

    return {
      installed,
      running,
      version: versionOut.trim(),
      composeInstalled,
      composeVersion: composeOut.trim() || undefined,
    };
  } catch (err: any) {
    return { installed: false, running: false, error: err.message };
  }
}

function sudoPrefix(password?: string): string {
  if (!password) return 'sudo -n';
  const escaped = password.replace(/'/g, `'\\''`);
  return `echo '${escaped}' | sudo -S -p ''`;
}

const INSTALL_SCRIPT = (sudo: string) => `
set -e
echo "=== [1/5] Detecting OS ==="
if [ -f /etc/os-release ]; then
  . /etc/os-release
  echo "OS: $NAME $VERSION_ID"
else
  echo "WARNING: /etc/os-release not found"
fi

if command -v docker >/dev/null 2>&1; then
  echo "Docker is already installed: $(docker --version)"
  echo "=== Skipping installation ==="
  exit 0
fi

echo "=== [2/5] Downloading Docker install script ==="
curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
chmod +x /tmp/get-docker.sh

echo "=== [3/5] Installing Docker (this may take a few minutes) ==="
${sudo} sh /tmp/get-docker.sh

echo "=== [4/5] Configuring Docker service ==="
${sudo} usermod -aG docker "$(whoami)" 2>/dev/null || true
${sudo} systemctl enable docker 2>/dev/null || true
${sudo} systemctl start docker 2>/dev/null || true

echo "=== [5/5] Verifying installation ==="
docker --version 2>/dev/null || ${sudo} docker --version
echo ""
echo "Docker installed successfully."
echo "NOTE: You may need to log out and back in for docker group membership to apply."
rm -f /tmp/get-docker.sh
`;

const UNINSTALL_SCRIPT = (sudo: string) => `
set +e
echo "=== [1/4] Stopping Docker service ==="
${sudo} systemctl stop docker 2>/dev/null
${sudo} systemctl stop docker.socket 2>/dev/null
${sudo} systemctl stop containerd 2>/dev/null

echo "=== [2/4] Removing Docker packages ==="
if command -v apt-get >/dev/null 2>&1; then
  echo "Detected apt-get (Debian/Ubuntu)"
  ${sudo} apt-get purge -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin docker-ce-rootless-extras docker.io docker-doc docker-compose podman-docker 2>&1 | tail -20
  ${sudo} apt-get autoremove -y 2>&1 | tail -10
elif command -v dnf >/dev/null 2>&1; then
  echo "Detected dnf (Fedora/RHEL)"
  ${sudo} dnf remove -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin 2>&1 | tail -20
elif command -v yum >/dev/null 2>&1; then
  echo "Detected yum (CentOS/RHEL)"
  ${sudo} yum remove -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin 2>&1 | tail -20
else
  echo "WARNING: No supported package manager found"
fi

echo "=== [3/4] Removing Docker data directories ==="
${sudo} rm -rf /var/lib/docker /var/lib/containerd /etc/docker 2>/dev/null
${sudo} rm -rf /var/run/docker.sock 2>/dev/null

echo "=== [4/4] Removing Docker group ==="
${sudo} groupdel docker 2>/dev/null || true

echo ""
if command -v docker >/dev/null 2>&1; then
  echo "Docker binary still present at $(which docker) — uninstall partially completed."
  exit 1
else
  echo "Docker uninstalled successfully."
  exit 0
fi
`;

export async function installDocker(
  serverId: string,
  sudoPassword: string | undefined,
  onData: (data: string) => void,
): Promise<number> {
  const script = INSTALL_SCRIPT(sudoPrefix(sudoPassword));
  return runScript(serverId, script, onData);
}

export async function uninstallDocker(
  serverId: string,
  sudoPassword: string | undefined,
  onData: (data: string) => void,
): Promise<number> {
  const script = UNINSTALL_SCRIPT(sudoPrefix(sudoPassword));
  return runScript(serverId, script, onData);
}

export async function startDockerService(
  serverId: string,
  sudoPassword: string | undefined,
  onData: (data: string) => void,
): Promise<number> {
  const sudo = sudoPrefix(sudoPassword);
  const script = `
set -e
echo "Starting Docker service..."
${sudo} systemctl start docker
${sudo} systemctl enable docker
echo "Docker service started."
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
    execStream(
      serverId,
      wrapped,
      (chunk) => onData(chunk),
      (code) => resolve(code),
    ).catch(reject);
  });
}
