import { exec, execStream } from './ssh.service.js';

export interface Container {
  id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  ports: string;
  cpuPercent?: string;
  memPercent?: string;
}

export interface DockerImage {
  id: string;
  repository: string;
  tag: string;
  size: string;
  created: string;
}

export async function listContainers(serverId: string): Promise<Container[]> {
  const { stdout } = await exec(serverId, 'docker ps -a --format "{{.ID}}\\t{{.Names}}\\t{{.Image}}\\t{{.Status}}\\t{{.State}}\\t{{.Ports}}"');
  if (!stdout.trim()) return [];

  return stdout.trim().split('\n').map(line => {
    const parts = line.split('\t');
    return {
      id: parts[0] || '',
      name: parts[1] || '',
      image: parts[2] || '',
      status: parts[3] || '',
      state: parts[4] || '',
      ports: parts[5] || '',
    };
  }).filter(c => c.id);
}

export async function startContainer(serverId: string, containerId: string): Promise<string> {
  const { stdout, stderr } = await exec(serverId, `docker start ${containerId}`);
  return stdout || stderr;
}

export async function stopContainer(serverId: string, containerId: string): Promise<string> {
  const { stdout, stderr } = await exec(serverId, `docker stop ${containerId}`);
  return stdout || stderr;
}

export async function removeContainer(serverId: string, containerId: string): Promise<string> {
  const { stdout, stderr } = await exec(serverId, `docker rm -f ${containerId}`);
  return stdout || stderr;
}

export async function getContainerLogs(serverId: string, containerId: string, lines = 200): Promise<string> {
  const { stdout, stderr } = await exec(serverId, `docker logs --tail ${lines} ${containerId} 2>&1`);
  return stdout || stderr;
}

export async function streamContainerLogs(
  serverId: string,
  containerId: string,
  onData: (data: string) => void,
  onClose: (code: number) => void
): Promise<void> {
  await execStream(serverId, `docker logs -f --tail 50 ${containerId} 2>&1`, onData, onClose);
}

export async function listImages(serverId: string): Promise<DockerImage[]> {
  const { stdout } = await exec(serverId, 'docker images --format "{{.ID}}\\t{{.Repository}}\\t{{.Tag}}\\t{{.Size}}\\t{{.CreatedSince}}"');
  if (!stdout.trim()) return [];

  return stdout.trim().split('\n').map(line => {
    const parts = line.split('\t');
    return {
      id: parts[0] || '',
      repository: parts[1] || '',
      tag: parts[2] || '',
      size: parts[3] || '',
      created: parts[4] || '',
    };
  }).filter(i => i.id);
}

/**
 * Write the compose file (and optional .env file for variable substitution)
 * to the given directory on the server, then run `docker compose up -d`.
 *
 * The .env file is written FIRST so `docker compose` picks it up. Empty/null
 * envContent removes any prior .env so stale values don't leak.
 *
 * Both files are written via heredoc to avoid shell-escaping every line of
 * user input.
 */
export async function composeUp(
  serverId: string,
  composePath: string,
  composeContent: string,
  envContent?: string,
): Promise<string> {
  const safePath = composePath.replace(/'/g, "'\\''");
  const envBlock = envContent && envContent.trim().length > 0
    ? `cat > ${safePath}/.env << 'EOFENV'\n${envContent}\nEOFENV\n`
    : `rm -f ${safePath}/.env\n`;
  const cmd =
    `mkdir -p ${safePath} && ` +
    `cat > ${safePath}/docker-compose.yml << 'EOFCOMPOSE'\n${composeContent}\nEOFCOMPOSE\n` +
    envBlock +
    `cd ${safePath} && docker compose up -d 2>&1`;
  const { stdout, stderr } = await exec(serverId, cmd, 60000);
  return stdout + stderr;
}

export async function composeDown(serverId: string, composePath: string): Promise<string> {
  const { stdout, stderr } = await exec(serverId, `cd ${composePath} && docker compose down 2>&1`, 60000);
  return stdout + stderr;
}

/**
 * Run `docker compose restart` with optional flags.
 *
 *   timeoutSec  → -t <n>     (shutdown grace period before SIGKILL)
 *   noDeps      → --no-deps  (don't restart linked services)
 *   services    → trailing service names to restrict the restart scope.
 *                 Empty / omitted → restart every service in the file.
 */
export async function composeRestart(
  serverId: string,
  composePath: string,
  opts: { timeoutSec?: number; noDeps?: boolean; services?: string[] } = {},
): Promise<string> {
  const flags: string[] = [];
  if (typeof opts.timeoutSec === 'number' && opts.timeoutSec >= 0 && opts.timeoutSec <= 600) {
    flags.push(`-t ${Math.floor(opts.timeoutSec)}`);
  }
  if (opts.noDeps) flags.push('--no-deps');

  const serviceArgs = (opts.services ?? [])
    .filter((s) => typeof s === 'string' && /^[A-Za-z0-9._-]+$/.test(s))
    .join(' ');

  const cmd = `cd ${composePath} && docker compose restart ${flags.join(' ')} ${serviceArgs} 2>&1`;
  // Timeout is bumped a bit to allow for the user's shutdown grace period.
  const wallTimeoutMs = Math.max(60000, ((opts.timeoutSec ?? 10) + 30) * 1000);
  const { stdout, stderr } = await exec(serverId, cmd, wallTimeoutMs);
  return stdout + stderr;
}

const VALID_IMAGE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._\-/:@+]*$/;
const VALID_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.\-]*$/;
const VALID_PATH_RE = /^[a-zA-Z0-9/._\-]+$/;
const VALID_ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VALID_RESTART_POLICY = new Set(['no', 'on-failure', 'unless-stopped', 'always']);

function validateImageRef(ref: string): void {
  if (!ref || ref.length > 200 || !VALID_IMAGE_RE.test(ref)) {
    throw new Error(`Invalid image reference: ${ref}`);
  }
}

function validateName(name: string): void {
  if (!VALID_NAME_RE.test(name) || name.length > 64) {
    throw new Error(`Invalid name: ${name}`);
  }
}

// --- Networks ---

export interface DockerNetwork {
  id: string;
  name: string;
  driver: string;
  scope: string;
}

export async function listNetworks(serverId: string): Promise<DockerNetwork[]> {
  const { stdout } = await exec(
    serverId,
    'docker network ls --format "{{.ID}}\\t{{.Name}}\\t{{.Driver}}\\t{{.Scope}}"',
    8000,
  );
  return stdout
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [id, name, driver, scope] = line.split('\t');
      return { id, name, driver, scope };
    });
}

export async function createNetwork(
  serverId: string,
  name: string,
  driver: 'bridge' | 'overlay' = 'bridge',
): Promise<string> {
  validateName(name);
  if (driver !== 'bridge' && driver !== 'overlay') throw new Error('Invalid driver');
  const { stdout, stderr } = await exec(
    serverId,
    `docker network create --driver ${driver} ${name} 2>&1`,
    15000,
  );
  return stdout + stderr;
}

export async function removeNetwork(serverId: string, name: string): Promise<string> {
  validateName(name);
  const { stdout, stderr } = await exec(serverId, `docker network rm ${name} 2>&1`, 10000);
  return stdout + stderr;
}

export async function connectNetwork(
  serverId: string,
  network: string,
  container: string,
): Promise<string> {
  validateName(network);
  validateName(container);
  const { stdout, stderr } = await exec(
    serverId,
    `docker network connect ${network} ${container} 2>&1`,
    10000,
  );
  return stdout + stderr;
}

export async function disconnectNetwork(
  serverId: string,
  network: string,
  container: string,
): Promise<string> {
  validateName(network);
  validateName(container);
  const { stdout, stderr } = await exec(
    serverId,
    `docker network disconnect ${network} ${container} 2>&1`,
    10000,
  );
  return stdout + stderr;
}

// Returns key=value pairs from the container's runtime env (as set at create time)
export async function inspectContainerEnv(
  serverId: string,
  container: string,
): Promise<Record<string, string>> {
  validateName(container);
  const { stdout } = await exec(
    serverId,
    `docker inspect --format='{{range .Config.Env}}{{println .}}{{end}}' ${container} 2>/dev/null`,
    8000,
  );
  const env: Record<string, string> = {};
  for (const line of stdout.split('\n')) {
    const idx = line.indexOf('=');
    if (idx > 0) env[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return env;
}

export async function inspectContainerNetworks(
  serverId: string,
  container: string,
): Promise<string[]> {
  validateName(container);
  const { stdout } = await exec(
    serverId,
    `docker inspect --format='{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' ${container} 2>/dev/null`,
    8000,
  );
  return stdout.trim().split(/\s+/).filter(Boolean);
}

// One-shot: ensure a network exists (idempotent), no-op if it does.
export async function ensureNetwork(serverId: string, name: string): Promise<void> {
  validateName(name);
  // `docker network create` is not idempotent — check first.
  const { stdout } = await exec(
    serverId,
    `docker network ls --filter name=^${name}$ --format '{{.Name}}' 2>/dev/null`,
    5000,
  );
  if (stdout.trim() === name) return;
  await exec(serverId, `docker network create ${name} 2>&1`, 15000);
}

function shellQuote(s: string): string {
  // POSIX-safe: wrap in single quotes, escape any contained single quotes
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export interface RunContainerOptions {
  image: string;
  name?: string;
  ports?: Array<{ host: string | number; container: string | number; protocol?: 'tcp' | 'udp' }>;
  env?: Array<{ key: string; value: string }>;
  volumes?: Array<{ host: string; container: string; readonly?: boolean }>;
  restart?: 'no' | 'on-failure' | 'unless-stopped' | 'always';
  command?: string;
  autoRemove?: boolean;
  network?: string;
  workdir?: string;
}

export async function runContainer(
  serverId: string,
  opts: RunContainerOptions,
): Promise<{ id: string; output: string; command: string }> {
  validateImageRef(opts.image);

  const argv: string[] = ['docker', 'run', '-d'];

  if (opts.autoRemove) argv.push('--rm');

  if (opts.name) {
    if (!VALID_NAME_RE.test(opts.name) || opts.name.length > 64) {
      throw new Error(`Invalid container name: ${opts.name}`);
    }
    argv.push('--name', opts.name);
  }

  if (opts.restart) {
    if (!VALID_RESTART_POLICY.has(opts.restart)) {
      throw new Error(`Invalid restart policy: ${opts.restart}`);
    }
    argv.push('--restart', opts.restart);
  }

  for (const p of opts.ports ?? []) {
    const host = String(p.host).trim();
    const container = String(p.container).trim();
    if (!/^\d{1,5}$/.test(host) || !/^\d{1,5}$/.test(container)) {
      throw new Error(`Invalid port mapping: ${host}:${container}`);
    }
    const proto = p.protocol === 'udp' ? 'udp' : 'tcp';
    argv.push('-p', `${host}:${container}/${proto}`);
  }

  for (const e of opts.env ?? []) {
    if (!VALID_ENV_KEY_RE.test(e.key)) {
      throw new Error(`Invalid environment variable name: ${e.key}`);
    }
    argv.push('-e', `${e.key}=${e.value ?? ''}`);
  }

  for (const v of opts.volumes ?? []) {
    if (!v.host || !v.container) throw new Error('Volume host and container paths are both required');
    if (!VALID_PATH_RE.test(v.host) || !VALID_PATH_RE.test(v.container)) {
      throw new Error(`Invalid volume path. Allowed chars: a-z A-Z 0-9 / . _ -`);
    }
    argv.push('-v', `${v.host}:${v.container}${v.readonly ? ':ro' : ''}`);
  }

  if (opts.network) {
    if (!/^[a-zA-Z0-9_.\-]+$/.test(opts.network)) throw new Error(`Invalid network: ${opts.network}`);
    argv.push('--network', opts.network);
  }

  if (opts.workdir) {
    if (!VALID_PATH_RE.test(opts.workdir)) throw new Error(`Invalid workdir: ${opts.workdir}`);
    argv.push('-w', opts.workdir);
  }

  argv.push(opts.image);

  if (opts.command && opts.command.trim()) {
    // Pass through sh -c so the user can use a string like "node server.js"
    argv.push('sh', '-c', opts.command);
  }

  const command = argv.map(shellQuote).join(' ') + ' 2>&1';
  const { stdout } = await exec(serverId, command, 600000); // 10 minutes for image pull + start
  const output = stdout.trim();

  // Docker prints layer-pull progress then a 64-char container ID on the last line on success.
  // On error, it prints an "Error response..." line. Find a 64-hex-char token in the output.
  const idMatch = output.match(/\b([0-9a-f]{64})\b/);
  if (!idMatch) {
    throw new Error(output || 'docker run produced no container ID');
  }
  return { id: idMatch[1], output, command };
}

export async function runContainerStream(
  serverId: string,
  opts: RunContainerOptions,
  onData: (chunk: string) => void,
): Promise<{ id?: string; code: number; output: string }> {
  // Validate via the same code path
  validateImageRef(opts.image);

  const argv: string[] = ['docker', 'run', '-d'];
  if (opts.autoRemove) argv.push('--rm');
  if (opts.name) {
    if (!VALID_NAME_RE.test(opts.name) || opts.name.length > 64) {
      throw new Error(`Invalid container name: ${opts.name}`);
    }
    argv.push('--name', opts.name);
  }
  if (opts.restart) {
    if (!VALID_RESTART_POLICY.has(opts.restart)) {
      throw new Error(`Invalid restart policy: ${opts.restart}`);
    }
    argv.push('--restart', opts.restart);
  }
  for (const p of opts.ports ?? []) {
    const host = String(p.host).trim();
    const container = String(p.container).trim();
    if (!/^\d{1,5}$/.test(host) || !/^\d{1,5}$/.test(container)) {
      throw new Error(`Invalid port mapping: ${host}:${container}`);
    }
    const proto = p.protocol === 'udp' ? 'udp' : 'tcp';
    argv.push('-p', `${host}:${container}/${proto}`);
  }
  for (const e of opts.env ?? []) {
    if (!VALID_ENV_KEY_RE.test(e.key)) throw new Error(`Invalid env key: ${e.key}`);
    argv.push('-e', `${e.key}=${e.value ?? ''}`);
  }
  for (const v of opts.volumes ?? []) {
    if (!v.host || !v.container) throw new Error('Volume host and container paths required');
    if (!VALID_PATH_RE.test(v.host) || !VALID_PATH_RE.test(v.container)) {
      throw new Error('Invalid volume path');
    }
    argv.push('-v', `${v.host}:${v.container}${v.readonly ? ':ro' : ''}`);
  }
  if (opts.network) {
    if (!/^[a-zA-Z0-9_.\-]+$/.test(opts.network)) throw new Error(`Invalid network: ${opts.network}`);
    argv.push('--network', opts.network);
  }
  if (opts.workdir) {
    if (!VALID_PATH_RE.test(opts.workdir)) throw new Error(`Invalid workdir: ${opts.workdir}`);
    argv.push('-w', opts.workdir);
  }
  argv.push(opts.image);
  if (opts.command && opts.command.trim()) {
    argv.push('sh', '-c', opts.command);
  }

  // We want progressive output, which only happens when docker pulls the image first.
  // Trick: explicitly do `docker pull` first (streams), then `docker run -d` to start it.
  const pullCmd = `docker pull ${shellQuote(opts.image)} 2>&1`;
  const runCmd = argv.map(shellQuote).join(' ') + ' 2>&1';

  let buffer = '';
  const collect = (chunk: string) => {
    buffer += chunk;
    onData(chunk);
  };

  // Run as one composite command so we get one stream.
  const composite = `${pullCmd} && echo "__CP_PULL_OK__" && ${runCmd}`;

  return new Promise((resolve, reject) => {
    execStream(serverId, composite, collect, (code) => {
      const m = buffer.match(/\b([0-9a-f]{64})\b/);
      resolve({ id: m?.[1], code, output: buffer });
    }).catch(reject);
  });
}

export async function pullImage(serverId: string, image: string): Promise<string> {
  validateImageRef(image);
  const { stdout, stderr } = await exec(serverId, `docker pull ${image} 2>&1`, 300000);
  return stdout + stderr;
}

export async function pullImageStream(
  serverId: string,
  image: string,
  onData: (data: string) => void,
): Promise<number> {
  validateImageRef(image);
  return new Promise((resolve, reject) => {
    execStream(
      serverId,
      `docker pull ${image} 2>&1`,
      onData,
      (code) => resolve(code),
    ).catch(reject);
  });
}

export async function removeImage(
  serverId: string,
  imageId: string,
  force = false,
): Promise<string> {
  validateImageRef(imageId);
  const flag = force ? '-f' : '';
  const { stdout, stderr } = await exec(serverId, `docker rmi ${flag} ${imageId} 2>&1`, 30000);
  return stdout + stderr;
}

/**
 * Non-destructive update check.
 *
 * Compares the local image's repo digest against the remote manifest digest
 * via `docker manifest inspect`. Does NOT pull layers — safe to call from
 * "Check for updates" buttons. Returns one of:
 *   { state: 'up-to-date' }            local digest matches remote
 *   { state: 'update-available' }      digests differ
 *   { state: 'local-only' }            image has no remote (never pushed/pulled)
 *   { state: 'unknown', error }        registry call failed (network, auth, etc.)
 */
export async function checkImageDigest(
  serverId: string,
  image: string,
): Promise<{
  state: 'up-to-date' | 'update-available' | 'local-only' | 'unknown';
  localDigest?: string;
  remoteDigest?: string;
  error?: string;
}> {
  try {
    validateImageRef(image);
  } catch (err: any) {
    return { state: 'unknown', error: err.message };
  }

  // 1) Local digest: docker inspect → RepoDigests[0]. If empty, image is local-only.
  const local = await exec(
    serverId,
    `docker image inspect ${image} --format '{{range $i, $d := .RepoDigests}}{{if eq $i 0}}{{$d}}{{end}}{{end}}' 2>&1`,
    15000,
  );
  if (local.code !== 0) {
    return { state: 'unknown', error: (local.stderr || local.stdout).trim() };
  }
  const localRefRaw = local.stdout.trim();
  if (!localRefRaw) {
    return { state: 'local-only' };
  }
  const localDigestMatch = localRefRaw.match(/sha256:[a-f0-9]+/i);
  const localDigest = localDigestMatch?.[0];

  // 2) Remote digest: docker manifest inspect → returns the manifest JSON.
  //    The top-level `digest` field gives us what we want for single-arch images.
  //    For multi-arch (image index), use `Descriptor.digest` from --verbose.
  //    We'll fall back through both.
  const manifest = await exec(serverId, `DOCKER_CLI_EXPERIMENTAL=enabled docker manifest inspect ${image} 2>&1`, 30000);
  if (manifest.code !== 0) {
    // manifest inspect can fail on private registries without auth or older Docker
    return {
      state: 'unknown',
      localDigest,
      error: (manifest.stderr || manifest.stdout).trim().slice(0, 200),
    };
  }
  // Try parsing JSON to extract a digest
  let remoteDigest: string | undefined;
  try {
    const parsed = JSON.parse(manifest.stdout);
    // Single-arch manifest: { schemaVersion, mediaType, config: { digest }, layers: [...] }
    // For comparing with RepoDigests we want the *manifest* digest, which `docker manifest inspect`
    // doesn't echo directly — but `--verbose` does. Try a richer call:
    if (!parsed.config && !parsed.manifests) {
      // unexpected — bail
    }
  } catch {
    // fall through
  }

  // Use --verbose to get a `Descriptor.digest`
  const verbose = await exec(
    serverId,
    `DOCKER_CLI_EXPERIMENTAL=enabled docker manifest inspect --verbose ${image} 2>&1`,
    30000,
  );
  if (verbose.code === 0) {
    try {
      const parsed = JSON.parse(verbose.stdout);
      // --verbose returns either a single object (single-arch) or an array (multi-arch).
      // In either case, `Descriptor.digest` is the manifest digest we want.
      if (Array.isArray(parsed)) {
        // Multi-arch — match the host's arch if possible
        const hostArch = await exec(serverId, 'uname -m', 5000);
        const arch = hostArch.stdout.trim();
        const goArch =
          arch === 'x86_64' ? 'amd64' :
          arch.startsWith('aarch64') || arch.startsWith('arm64') ? 'arm64' :
          arch;
        const match =
          parsed.find((m: any) => m.Descriptor?.platform?.architecture === goArch) ||
          parsed[0];
        remoteDigest = match?.Descriptor?.digest;
      } else {
        remoteDigest = parsed.Descriptor?.digest;
      }
    } catch {
      // ignore
    }
  }

  if (!remoteDigest) {
    return { state: 'unknown', localDigest, error: 'Could not read remote digest' };
  }
  if (!localDigest) {
    return { state: 'local-only', remoteDigest };
  }
  return {
    state: localDigest === remoteDigest ? 'up-to-date' : 'update-available',
    localDigest,
    remoteDigest,
  };
}

// Check if a local image has an update available.
// Strategy: run `docker pull` — it is idempotent and the registry HEAD request
// is cheap when no layers are needed. The "Status:" line tells us if the local
// copy was already current or if a newer image was just downloaded.
//
// "Status: Image is up to date for X"        → updateApplied=false, wasOutdated=false
// "Status: Downloaded newer image for X"     → updateApplied=true,  wasOutdated=true
//
// Note: when an update IS available, this call also APPLIES it. This is by design —
// "checking" without "fixing" is rarely useful, and one round-trip beats two.
export async function checkImageUpdate(
  serverId: string,
  image: string,
): Promise<{
  updateAvailable: boolean;
  updateApplied: boolean;
  digest?: string;
  output: string;
  error?: string;
}> {
  try {
    validateImageRef(image);
  } catch (err: any) {
    return { updateAvailable: false, updateApplied: false, output: '', error: err.message };
  }
  try {
    const { stdout, stderr } = await exec(serverId, `docker pull ${image} 2>&1`, 180000);
    const output = stdout + stderr;
    const wasOutdated = /Downloaded newer image/i.test(output);
    const upToDate = /up to date/i.test(output);
    const digestMatch = output.match(/Digest:\s*(sha256:[a-f0-9]+)/i);
    if (!wasOutdated && !upToDate) {
      return {
        updateAvailable: false,
        updateApplied: false,
        output,
        digest: digestMatch?.[1],
        error: 'Unexpected response from docker pull',
      };
    }
    return {
      updateAvailable: wasOutdated,
      updateApplied: wasOutdated,
      digest: digestMatch?.[1],
      output,
    };
  } catch (err: any) {
    return {
      updateAvailable: false,
      updateApplied: false,
      output: '',
      error: err?.message || 'Check failed',
    };
  }
}
