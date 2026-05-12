import { Server } from 'socket.io';
import {
  installDocker,
  uninstallDocker,
  startDockerService,
} from '../services/docker-setup.service.js';
import { pullImageStream, runContainerStream } from '../services/docker.service.js';
import {
  installNginx,
  uninstallNginx,
  startNginx,
} from '../services/nginx-setup.service.js';
import { installFirewall } from '../services/firewall.service.js';
import { runDeploymentStream } from '../services/deployment.service.js';

export function setupSetupWS(io: Server) {
  const ns = io.of('/setup');

  ns.on('connection', (socket) => {
    let busy = false;

    const run = async (
      action: 'install' | 'uninstall' | 'start',
      serverId: string,
      sudoPassword: string | undefined,
    ) => {
      if (busy) {
        socket.emit('error', 'Another operation is already running on this connection');
        return;
      }
      if (!serverId) {
        socket.emit('error', 'serverId is required');
        return;
      }
      busy = true;
      socket.emit('start', { action });
      try {
        const fn =
          action === 'install'
            ? installDocker
            : action === 'uninstall'
              ? uninstallDocker
              : startDockerService;
        const code = await fn(serverId, sudoPassword, (chunk) => {
          socket.emit('data', chunk);
        });
        socket.emit('done', { code, success: code === 0 });
      } catch (err: any) {
        socket.emit('error', err?.message || 'Operation failed');
      } finally {
        busy = false;
      }
    };

    socket.on('docker-install', ({ serverId, sudoPassword }) =>
      run('install', serverId, sudoPassword),
    );
    socket.on('docker-uninstall', ({ serverId, sudoPassword }) =>
      run('uninstall', serverId, sudoPassword),
    );
    socket.on('docker-start', ({ serverId, sudoPassword }) =>
      run('start', serverId, sudoPassword),
    );

    socket.on('docker-container-run', async ({ serverId, opts }) => {
      if (busy) {
        socket.emit('error', 'Another operation is already running on this connection');
        return;
      }
      if (!serverId || !opts?.image) {
        socket.emit('error', 'serverId and opts.image are required');
        return;
      }
      busy = true;
      socket.emit('start', { action: 'run', image: opts.image });
      try {
        const result = await runContainerStream(serverId, opts, (chunk) => {
          socket.emit('data', chunk);
        });
        socket.emit('done', {
          code: result.code,
          success: result.code === 0 && !!result.id,
          containerId: result.id,
        });
      } catch (err: any) {
        socket.emit('error', err?.message || 'Run failed');
      } finally {
        busy = false;
      }
    });

    socket.on('nginx-install', ({ serverId, sudoPassword }) =>
      runNginx('install', serverId, sudoPassword),
    );
    socket.on('nginx-uninstall', ({ serverId, sudoPassword }) =>
      runNginx('uninstall', serverId, sudoPassword),
    );
    socket.on('nginx-start', ({ serverId, sudoPassword }) =>
      runNginx('start', serverId, sudoPassword),
    );

    async function runNginx(
      action: 'install' | 'uninstall' | 'start',
      serverId: string,
      sudoPassword?: string,
    ) {
      if (busy) {
        socket.emit('error', 'Another operation is already running on this connection');
        return;
      }
      if (!serverId) {
        socket.emit('error', 'serverId is required');
        return;
      }
      busy = true;
      socket.emit('start', { action: `nginx-${action}` });
      try {
        const fn =
          action === 'install' ? installNginx : action === 'uninstall' ? uninstallNginx : startNginx;
        const code = await fn(serverId, sudoPassword, (chunk) => socket.emit('data', chunk));
        socket.emit('done', { code, success: code === 0 });
      } catch (err: any) {
        socket.emit('error', err?.message || 'Operation failed');
      } finally {
        busy = false;
      }
    }

    socket.on('deployment-run', async ({ deploymentId }) => {
      if (busy) {
        socket.emit('error', 'Another operation is already running');
        return;
      }
      if (!deploymentId) {
        socket.emit('error', 'deploymentId is required');
        return;
      }
      busy = true;
      socket.emit('start', { action: 'deployment-run', deploymentId });
      try {
        const result = await runDeploymentStream(deploymentId, (chunk) =>
          socket.emit('data', chunk),
        );
        socket.emit('done', { code: result.code, success: result.code === 0 });
      } catch (err: any) {
        socket.emit('error', err?.message || 'Deploy failed');
      } finally {
        busy = false;
      }
    });

    socket.on('firewall-install', async ({ serverId, sudoPassword }) => {
      if (busy) {
        socket.emit('error', 'Another operation is already running');
        return;
      }
      if (!serverId) {
        socket.emit('error', 'serverId is required');
        return;
      }
      busy = true;
      socket.emit('start', { action: 'firewall-install' });
      try {
        const code = await installFirewall(serverId, sudoPassword, (chunk) =>
          socket.emit('data', chunk),
        );
        socket.emit('done', { code, success: code === 0 });
      } catch (err: any) {
        socket.emit('error', err?.message || 'Install failed');
      } finally {
        busy = false;
      }
    });

    socket.on('docker-image-pull', async ({ serverId, image }) => {
      if (busy) {
        socket.emit('error', 'Another operation is already running on this connection');
        return;
      }
      if (!serverId || !image) {
        socket.emit('error', 'serverId and image are required');
        return;
      }
      busy = true;
      socket.emit('start', { action: 'pull', image });
      try {
        const code = await pullImageStream(serverId, image, (chunk) => {
          socket.emit('data', chunk);
        });
        socket.emit('done', { code, success: code === 0 });
      } catch (err: any) {
        socket.emit('error', err?.message || 'Pull failed');
      } finally {
        busy = false;
      }
    });
  });
}
