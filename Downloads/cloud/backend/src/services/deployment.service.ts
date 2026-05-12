import { execStream } from './ssh.service.js';
import db from '../db/index.js';

export interface DeploymentRecord {
  id: string;
  server_id: string;
  name: string;
  repo_url?: string;
  branch?: string;
  deploy_path?: string;
  deploy_script?: string;
  env_vars: string;
}

export function buildDeployCommand(dep: DeploymentRecord): string {
  const envVars: Record<string, string> = JSON.parse(dep.env_vars || '{}');
  const envExports = Object.entries(envVars)
    .map(([k, v]) => `export ${k}=${JSON.stringify(v)}`)
    .join(' && ');

  const parts: string[] = ['set -e'];
  if (envExports) parts.push(envExports);

  if (dep.deploy_path) {
    parts.push(`mkdir -p ${dep.deploy_path}`);
    parts.push(`cd ${dep.deploy_path}`);
  }
  if (dep.repo_url) {
    const branch = dep.branch || 'main';
    parts.push(
      `if [ ! -d ".git" ]; then ` +
        `git clone --branch ${branch} ${dep.repo_url} . 2>&1 || git clone ${dep.repo_url} . 2>&1; ` +
        `else ` +
        `git fetch --all 2>&1 && git checkout ${branch} 2>&1 && git pull origin ${branch} 2>&1; ` +
        `fi`,
    );
  }
  if (dep.deploy_script) parts.push(dep.deploy_script);
  if (parts.length === 1) parts.push('echo "No deploy actions defined"');

  return `bash -c ${JSON.stringify(parts.join(' && '))}`;
}

export async function runDeploymentStream(
  deploymentId: string,
  onData: (data: string) => void,
): Promise<{ code: number; output: string }> {
  const dep = db
    .prepare('SELECT * FROM deployments WHERE id = ?')
    .get(deploymentId) as DeploymentRecord | undefined;
  if (!dep) throw new Error('Deployment not found');

  db.prepare("UPDATE deployments SET status = 'deploying' WHERE id = ?").run(deploymentId);

  const command = buildDeployCommand(dep);
  let buffer = '';
  const collect = (chunk: string) => {
    buffer += chunk;
    onData(chunk);
  };

  return new Promise((resolve, reject) => {
    execStream(dep.server_id, command, collect, (code) => {
      const status = code === 0 ? 'success' : 'failed';
      db.prepare(
        "UPDATE deployments SET status=?, last_deployed=CURRENT_TIMESTAMP, last_output=? WHERE id=?",
      ).run(status, buffer.slice(-15000), deploymentId);
      resolve({ code, output: buffer });
    }).catch(reject);
  });
}
