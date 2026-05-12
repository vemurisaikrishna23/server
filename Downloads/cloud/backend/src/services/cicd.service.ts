import { v4 as uuidv4 } from 'uuid';
import { Server as SocketServer } from 'socket.io';
import { exec, execStream } from './ssh.service.js';
import db from '../db/index.js';

export interface PipelineStep {
  id: string;
  type: 'git_pull' | 'npm_install' | 'npm_build' | 'run_command' | 'docker_build' | 'docker_push' | 'restart_service' | 'notify';
  config: Record<string, string>;
}

let ioInstance: SocketServer | null = null;

export function setupCICD(io: SocketServer): void {
  ioInstance = io;
}

function buildStepCommand(step: PipelineStep, workDir: string): string {
  switch (step.type) {
    case 'git_pull':
      return `cd ${workDir} && git pull origin ${step.config.branch || 'main'}`;
    case 'npm_install':
      return `cd ${workDir} && npm install`;
    case 'npm_build':
      return `cd ${workDir} && npm run build`;
    case 'run_command':
      return `cd ${workDir} && ${step.config.command || 'echo no command'}`;
    case 'docker_build':
      return `cd ${workDir} && docker build -t ${step.config.tag || 'app:latest'} .`;
    case 'docker_push':
      return `docker push ${step.config.tag || 'app:latest'}`;
    case 'restart_service':
      return `systemctl restart ${step.config.service || 'app'} || pm2 restart ${step.config.service || 'app'}`;
    case 'notify':
      return `echo "Notification: ${step.config.message || 'Pipeline step completed'}"`;
    default:
      return 'echo "Unknown step type"';
  }
}

export async function runPipeline(pipelineId: string): Promise<string> {
  const pipeline = db.prepare('SELECT * FROM pipelines WHERE id = ?').get(pipelineId) as any;
  if (!pipeline) throw new Error('Pipeline not found');

  const runId = uuidv4();
  db.prepare(`INSERT INTO pipeline_runs (id, pipeline_id, status, output, started_at) VALUES (?, ?, 'running', '', CURRENT_TIMESTAMP)`).run(runId, pipelineId);
  db.prepare(`UPDATE pipelines SET status = 'running', last_run = CURRENT_TIMESTAMP WHERE id = ?`).run(pipelineId);

  const steps: PipelineStep[] = JSON.parse(pipeline.steps || '[]');
  const workDir = pipeline.work_dir || '/tmp';
  let fullOutput = '';
  let success = true;

  const appendOutput = (text: string) => {
    fullOutput += text;
    db.prepare('UPDATE pipeline_runs SET output = ? WHERE id = ?').run(fullOutput, runId);
    if (ioInstance) {
      ioInstance.of('/metrics').emit(`pipeline:${pipelineId}:output`, text);
    }
  };

  try {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      appendOutput(`\n[Step ${i + 1}/${steps.length}] ${step.type}\n`);

      const command = buildStepCommand(step, workDir);

      await new Promise<void>((resolve, reject) => {
        execStream(
          pipeline.server_id,
          command,
          (data) => appendOutput(data),
          (code) => {
            if (code !== 0) {
              appendOutput(`\n[Step ${i + 1}] FAILED with exit code ${code}\n`);
              success = false;
              reject(new Error(`Step ${i + 1} failed`));
            } else {
              appendOutput(`\n[Step ${i + 1}] OK\n`);
              resolve();
            }
          }
        ).catch(reject);
      });

      if (!success) break;
    }
  } catch (err: any) {
    appendOutput(`\nError: ${err.message}\n`);
    success = false;
  }

  const finalStatus = success ? 'success' : 'failed';
  db.prepare(`UPDATE pipeline_runs SET status = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ?`).run(finalStatus, runId);
  db.prepare(`UPDATE pipelines SET status = ?, last_output = ? WHERE id = ?`).run(finalStatus, fullOutput.slice(-5000), pipelineId);

  return runId;
}
