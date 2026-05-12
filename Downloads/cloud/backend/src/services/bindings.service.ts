import { exec } from './ssh.service.js';
import {
  RunContainerOptions,
  inspectContainerEnv,
  ensureNetwork,
  connectNetwork,
  runContainer,
} from './docker.service.js';

const SHARED_NETWORK = 'cloudpanel-net';

export interface BindingRule {
  id: string;
  label: string;
  sourceImagePattern: RegExp;
  targetImagePattern: RegExp;
  hostEnvKey: string;
  targetPort: number;
  // env values to pull from target → source
  credMappings: Array<{ from: string[]; to: string }>;
  // Some apps cache DB connection info in a config file written to their volume
  // (e.g. WordPress writes wp-config.php on first boot and ignores env vars after).
  // After recreating the source container, these files must be removed so the new
  // env values take effect. Path is INSIDE the container.
  resetFilesInVolume?: Array<{ containerPath: string; files: string[] }>;
}

export const BINDING_RULES: BindingRule[] = [
  {
    id: 'wordpress-mysql',
    label: 'WordPress → MySQL/MariaDB',
    sourceImagePattern: /^(.*\/)?wordpress(:|$)/i,
    targetImagePattern: /^(.*\/)?(mysql|mariadb)(:|$)/i,
    hostEnvKey: 'WORDPRESS_DB_HOST',
    targetPort: 3306,
    credMappings: [
      { from: ['MYSQL_ROOT_PASSWORD', 'MARIADB_ROOT_PASSWORD'], to: 'WORDPRESS_DB_PASSWORD' },
      { from: ['MYSQL_DATABASE', 'MARIADB_DATABASE'], to: 'WORDPRESS_DB_NAME' },
    ],
    // wp-config.php is written on first boot and is sticky — env var changes are
    // ignored after that. Delete it so the new container regenerates it from env.
    resetFilesInVolume: [{ containerPath: '/var/www/html', files: ['wp-config.php'] }],
  },
  {
    id: 'ghost-mysql',
    label: 'Ghost → MySQL/MariaDB',
    sourceImagePattern: /^(.*\/)?ghost(:|$)/i,
    targetImagePattern: /^(.*\/)?(mysql|mariadb)(:|$)/i,
    hostEnvKey: 'database__connection__host',
    targetPort: 3306,
    credMappings: [
      { from: ['MYSQL_ROOT_PASSWORD', 'MARIADB_ROOT_PASSWORD'], to: 'database__connection__password' },
      { from: ['MYSQL_DATABASE', 'MARIADB_DATABASE'], to: 'database__connection__database' },
    ],
  },
  {
    id: 'nextcloud-mysql',
    label: 'Nextcloud → MySQL/MariaDB',
    sourceImagePattern: /^(.*\/)?nextcloud(:|$)/i,
    targetImagePattern: /^(.*\/)?(mysql|mariadb)(:|$)/i,
    hostEnvKey: 'MYSQL_HOST',
    targetPort: 3306,
    credMappings: [
      { from: ['MYSQL_ROOT_PASSWORD', 'MARIADB_ROOT_PASSWORD'], to: 'MYSQL_PASSWORD' },
      { from: ['MYSQL_DATABASE', 'MARIADB_DATABASE'], to: 'MYSQL_DATABASE' },
    ],
  },
  {
    id: 'nextcloud-postgres',
    label: 'Nextcloud → PostgreSQL',
    sourceImagePattern: /^(.*\/)?nextcloud(:|$)/i,
    targetImagePattern: /^(.*\/)?postgres(:|$)/i,
    hostEnvKey: 'POSTGRES_HOST',
    targetPort: 5432,
    credMappings: [
      { from: ['POSTGRES_PASSWORD'], to: 'POSTGRES_PASSWORD' },
      { from: ['POSTGRES_DB'], to: 'POSTGRES_DB' },
    ],
  },
];

export function findRulesForSource(sourceImage: string): BindingRule[] {
  return BINDING_RULES.filter((r) => r.sourceImagePattern.test(sourceImage));
}

export function findRule(sourceImage: string, targetImage: string): BindingRule | null {
  return (
    BINDING_RULES.find(
      (r) => r.sourceImagePattern.test(sourceImage) && r.targetImagePattern.test(targetImage),
    ) ?? null
  );
}

// Reconstruct full run options from a running container's `docker inspect` output
export async function getContainerRunConfig(
  serverId: string,
  container: string,
): Promise<RunContainerOptions> {
  const { stdout } = await exec(serverId, `docker inspect ${container}`, 10000);
  const arr = JSON.parse(stdout);
  if (!Array.isArray(arr) || arr.length === 0) throw new Error(`Container not found: ${container}`);
  const data = arr[0];

  // Ports
  const ports: NonNullable<RunContainerOptions['ports']> = [];
  const portBindings = data.HostConfig?.PortBindings || {};
  for (const containerSpec of Object.keys(portBindings)) {
    const [port, proto] = containerSpec.split('/');
    const bindings = portBindings[containerSpec] || [];
    for (const b of bindings) {
      if (b.HostPort) {
        ports.push({
          host: b.HostPort,
          container: port,
          protocol: proto === 'udp' ? 'udp' : 'tcp',
        });
      }
    }
  }

  // Env vars
  const env: NonNullable<RunContainerOptions['env']> = [];
  for (const line of data.Config?.Env || []) {
    const idx = line.indexOf('=');
    if (idx > 0) env.push({ key: line.slice(0, idx), value: line.slice(idx + 1) });
  }

  // Volume mounts (only bind mounts — skip anonymous volumes which won't be valid paths)
  const volumes: NonNullable<RunContainerOptions['volumes']> = [];
  for (const m of data.Mounts || []) {
    if (m.Type === 'bind' && m.Source && m.Destination) {
      volumes.push({
        host: m.Source,
        container: m.Destination,
        readonly: m.RW === false,
      });
    }
  }

  // Restart policy
  const rp = data.HostConfig?.RestartPolicy?.Name;
  const restart =
    rp === 'always' || rp === 'unless-stopped' || rp === 'on-failure' ? rp : ('no' as const);

  // Network
  const networkMode = data.HostConfig?.NetworkMode;
  const network =
    networkMode && networkMode !== 'default' && networkMode !== 'bridge'
      ? networkMode
      : undefined;

  return {
    image: data.Config?.Image || data.Image,
    name: (data.Name || '').replace(/^\//, ''),
    ports,
    env,
    volumes,
    restart,
    network,
  };
}

export interface BindResult {
  sourceContainerId: string;
  sourceName: string;
  targetName: string;
  rule: BindingRule;
  changes: Record<string, string>;
  log: string[];
  healthy?: boolean;
  crashLogs?: string;
}

export async function bindContainers(
  serverId: string,
  sourceName: string,
  targetName: string,
): Promise<BindResult> {
  const log: string[] = [];
  const push = (msg: string) => {
    log.push(msg);
  };

  // 1. Read both containers
  push(`Inspecting source ${sourceName}…`);
  const sourceConfig = await getContainerRunConfig(serverId, sourceName);

  push(`Reading credentials from ${targetName}…`);
  const targetEnv = await inspectContainerEnv(serverId, targetName);
  const targetConfig = await getContainerRunConfig(serverId, targetName);

  // 2. Find a matching rule
  const rule = findRule(sourceConfig.image, targetConfig.image);
  if (!rule) {
    throw new Error(
      `No binding rule matches ${sourceConfig.image} → ${targetConfig.image}. Add one in bindings.service.ts.`,
    );
  }
  push(`Matched rule: ${rule.label}`);

  // 3. Compute env changes
  const changes: Record<string, string> = {
    [rule.hostEnvKey]: `${targetName}:${rule.targetPort}`,
  };
  for (const map of rule.credMappings) {
    for (const src of map.from) {
      if (targetEnv[src] !== undefined) {
        changes[map.to] = targetEnv[src];
        break;
      }
    }
  }
  push(`Will update ${Object.keys(changes).length} env var(s) on ${sourceName}.`);

  // 4. Ensure shared network exists
  push(`Ensuring network "${SHARED_NETWORK}"…`);
  await ensureNetwork(serverId, SHARED_NETWORK);

  // 5. Connect target to shared network (best-effort, idempotent)
  try {
    await connectNetwork(serverId, SHARED_NETWORK, targetName);
    push(`Connected ${targetName} to ${SHARED_NETWORK}.`);
  } catch (err: any) {
    if (!/already exists|already connected/i.test(err.message)) throw err;
    push(`${targetName} was already on ${SHARED_NETWORK}.`);
  }

  // 6. Build the new run config for source
  const newEnv = sourceConfig.env!.filter((e) => !(e.key in changes));
  for (const [k, v] of Object.entries(changes)) {
    newEnv.push({ key: k, value: v });
  }

  const newConfig: RunContainerOptions = {
    ...sourceConfig,
    env: newEnv,
    network: SHARED_NETWORK,
  };

  // 7. Remove the old source container (we will reuse the name).
  // Bind-mounted volumes survive — only the container is destroyed.
  push(`Removing old ${sourceName}…`);
  try {
    await exec(serverId, `docker rm -f ${sourceName} 2>&1`, 30000);
  } catch (err: any) {
    if (!/No such container/i.test(err.message)) throw err;
  }

  // 7b. Reset config files cached in volumes that would override env vars.
  // Critical for apps like WordPress that write wp-config.php on first boot.
  for (const reset of rule.resetFilesInVolume ?? []) {
    const vol = sourceConfig.volumes?.find((v) => v.container === reset.containerPath);
    if (!vol) continue;
    for (const file of reset.files) {
      push(`Resetting ${file} in ${vol.host}…`);
      // Use a one-shot alpine container so root permissions inside the volume
      // aren't a problem regardless of how the file was written originally.
      const target = vol.host.replace(/'/g, `'\\''`);
      const safeFile = file.replace(/'/g, `'\\''`);
      try {
        await exec(
          serverId,
          `docker run --rm -v '${target}':/__cp_target alpine sh -c 'rm -f /__cp_target/${safeFile}' 2>&1`,
          30000,
        );
      } catch (err: any) {
        push(`Warning: could not reset ${file}: ${err.message}`);
      }
    }
  }

  // 8. Run the new source container with the same name + updated config
  push(`Starting new ${sourceName} on ${SHARED_NETWORK}…`);
  const result = await runContainer(serverId, newConfig);
  push(`✓ Started ${result.id.slice(0, 12)}`);

  // 9. Verify the new container actually stayed up (didn't crash immediately).
  // Some apps crash within seconds if the DB connection is still wrong.
  await new Promise((r) => setTimeout(r, 4000));
  let healthy = true;
  let crashLogs = '';
  try {
    const { stdout } = await exec(
      serverId,
      `docker inspect --format='{{.State.Status}}|{{.State.ExitCode}}|{{.State.Error}}' ${sourceName} 2>/dev/null`,
      5000,
    );
    const [status, exitCodeStr, stateErr] = stdout.trim().split('|');
    if (status !== 'running') {
      healthy = false;
      push(`⚠ New ${sourceName} is in state "${status}" (exit ${exitCodeStr || '?'})`);
      if (stateErr) push(`  state error: ${stateErr}`);
      // Capture the last few log lines to surface the actual error
      try {
        const tail = await exec(
          serverId,
          `docker logs --tail 30 ${sourceName} 2>&1`,
          10000,
        );
        crashLogs = tail.stdout.trim();
        push(`  --- last log lines ---`);
        for (const line of crashLogs.split('\n').slice(-15)) push(`  ${line}`);
      } catch {}
    } else {
      push(`✓ ${sourceName} is running healthily`);
    }
  } catch (err: any) {
    push(`Warning: could not verify state: ${err.message}`);
  }

  return {
    sourceContainerId: result.id,
    sourceName,
    targetName,
    rule,
    changes,
    log,
    healthy,
    crashLogs: crashLogs || undefined,
  };
}
