import { Router, Request, Response } from 'express';
import * as dockerService from '../services/docker.service.js';
import { getDockerStatus } from '../services/docker-setup.service.js';
import { bindContainers, BINDING_RULES, findRulesForSource } from '../services/bindings.service.js';

interface DockerParams {
  id: string;
  containerId?: string;
  imageId?: string;
  networkName?: string;
}

const router = Router({ mergeParams: true });

router.get('/setup/status', async (req: Request<DockerParams>, res: Response) => {
  try {
    const status = await getDockerStatus(req.params.id);
    res.json(status);
  } catch (err: any) {
    res.json({ installed: false, running: false, error: err.message });
  }
});

router.post('/containers/run', async (req: Request<DockerParams>, res: Response) => {
  try {
    const result = await dockerService.runContainer(req.params.id, req.body);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/containers', async (req: Request<DockerParams>, res: Response) => {
  try {
    const containers = await dockerService.listContainers(req.params.id);
    res.json(containers);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/containers/:containerId/start', async (req: Request<DockerParams>, res: Response) => {
  try {
    const output = await dockerService.startContainer(req.params.id, req.params.containerId!);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/containers/:containerId/stop', async (req: Request<DockerParams>, res: Response) => {
  try {
    const output = await dockerService.stopContainer(req.params.id, req.params.containerId!);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/containers/:containerId', async (req: Request<DockerParams>, res: Response) => {
  try {
    const output = await dockerService.removeContainer(req.params.id, req.params.containerId!);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/containers/:containerId/logs', async (req: Request<DockerParams>, res: Response) => {
  try {
    const lines = parseInt(req.query.lines as string) || 200;
    const logs = await dockerService.getContainerLogs(req.params.id, req.params.containerId!, lines);
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/images', async (req: Request<DockerParams>, res: Response) => {
  try {
    const images = await dockerService.listImages(req.params.id);
    res.json(images);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/images/pull', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { image } = req.body as { image?: string };
    if (!image) return res.status(400).json({ error: 'image is required' });
    const output = await dockerService.pullImage(req.params.id, image);
    const upToDate = /up to date/i.test(output);
    const downloaded = /downloaded newer image/i.test(output);
    res.json({ success: true, output, upToDate, downloaded });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/images/check', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { image } = req.body as { image?: string };
    if (!image) return res.status(400).json({ error: 'image is required' });
    const result = await dockerService.checkImageUpdate(req.params.id, image);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Non-destructive digest check — compares local vs remote without pulling.
 * Use this for "Check for updates" buttons. Pair with the existing pull
 * stream when the user explicitly wants to apply.
 */
router.post('/images/check-digest', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { image } = req.body as { image?: string };
    if (!image) return res.status(400).json({ error: 'image is required' });
    const result = await dockerService.checkImageDigest(req.params.id, image);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/images/:imageId', async (req: Request<DockerParams>, res: Response) => {
  try {
    const force = req.query.force === 'true';
    const output = await dockerService.removeImage(req.params.id, req.params.imageId!, force);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- Bindings (link two containers) ---

router.get('/bindings/rules', async (_req, res) => {
  res.json(
    BINDING_RULES.map((r) => ({
      id: r.id,
      label: r.label,
      sourceImagePattern: r.sourceImagePattern.source,
      targetImagePattern: r.targetImagePattern.source,
      hostEnvKey: r.hostEnvKey,
      targetPort: r.targetPort,
    })),
  );
});

router.get('/bindings/candidates', async (req: Request<DockerParams>, res: Response) => {
  // Given a source image, returns rules that can be applied and the matcher regex
  // for finding target containers in the existing list.
  const sourceImage = String(req.query.sourceImage || '');
  if (!sourceImage) return res.status(400).json({ error: 'sourceImage required' });
  const rules = findRulesForSource(sourceImage).map((r) => ({
    id: r.id,
    label: r.label,
    targetImagePattern: r.targetImagePattern.source,
    hostEnvKey: r.hostEnvKey,
    targetPort: r.targetPort,
  }));
  res.json(rules);
});

router.post('/bindings', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { source, target } = req.body as { source?: string; target?: string };
    if (!source || !target) {
      return res.status(400).json({ error: 'source and target are required' });
    }
    const result = await bindContainers(req.params.id, source, target);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// --- Networks ---

router.get('/networks', async (req: Request<DockerParams>, res: Response) => {
  try {
    const nets = await dockerService.listNetworks(req.params.id);
    res.json(nets);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/networks', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { name, driver = 'bridge' } = req.body as { name?: string; driver?: 'bridge' | 'overlay' };
    if (!name) return res.status(400).json({ error: 'name is required' });
    const output = await dockerService.createNetwork(req.params.id, name, driver);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/networks/:networkName', async (req: Request<DockerParams>, res: Response) => {
  try {
    const output = await dockerService.removeNetwork(req.params.id, req.params.networkName!);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/networks/:networkName/connect', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { container } = req.body as { container?: string };
    if (!container) return res.status(400).json({ error: 'container is required' });
    const output = await dockerService.connectNetwork(req.params.id, req.params.networkName!, container);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.post(
  '/networks/:networkName/disconnect',
  async (req: Request<DockerParams>, res: Response) => {
    try {
      const { container } = req.body as { container?: string };
      if (!container) return res.status(400).json({ error: 'container is required' });
      const output = await dockerService.disconnectNetwork(
        req.params.id,
        req.params.networkName!,
        container,
      );
      res.json({ success: true, output });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  },
);

router.post('/networks/ensure', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { name } = req.body as { name?: string };
    if (!name) return res.status(400).json({ error: 'name is required' });
    await dockerService.ensureNetwork(req.params.id, name);
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/containers/:containerId/inspect/env', async (req: Request<DockerParams>, res: Response) => {
  try {
    const env = await dockerService.inspectContainerEnv(req.params.id, req.params.containerId!);
    res.json(env);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get(
  '/containers/:containerId/inspect/networks',
  async (req: Request<DockerParams>, res: Response) => {
    try {
      const nets = await dockerService.inspectContainerNetworks(
        req.params.id,
        req.params.containerId!,
      );
      res.json(nets);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  },
);

router.post('/compose/up', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { composePath = '/tmp/compose', composeContent = '', envContent } = req.body as {
      composePath?: string;
      composeContent?: string;
      envContent?: string;
    };
    const output = await dockerService.composeUp(req.params.id, composePath, composeContent, envContent);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/compose/down', async (req: Request<DockerParams>, res: Response) => {
  try {
    const { composePath = '/tmp/compose' } = req.body;
    const output = await dockerService.composeDown(req.params.id, composePath);
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/compose/restart', async (req: Request<DockerParams>, res: Response) => {
  try {
    const {
      composePath = '/tmp/compose',
      timeoutSec,
      noDeps,
      services,
    } = req.body as {
      composePath?: string;
      timeoutSec?: number;
      noDeps?: boolean;
      services?: string[];
    };
    const output = await dockerService.composeRestart(req.params.id, composePath, {
      timeoutSec,
      noDeps,
      services,
    });
    res.json({ success: true, output });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
