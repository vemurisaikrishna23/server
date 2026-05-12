import axios from 'axios';

const client = axios.create({
  baseURL: '/api',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

// Servers
export const serversApi = {
  list: () => client.get('/servers'),
  get: (id: string) => client.get(`/servers/${id}`),
  create: (data: any) => client.post('/servers', data),
  update: (id: string, data: any) => client.put(`/servers/${id}`, data),
  delete: (id: string) => client.delete(`/servers/${id}`),
  test: (id: string) => client.post(`/servers/${id}/test`),
  metrics: (id: string) => client.get(`/servers/${id}/metrics`),
  systemInfo: (id: string) => client.get(`/servers/${id}/system`),
};

// Docker
export const dockerApi = {
  listContainers: (serverId: string) => client.get(`/servers/${serverId}/docker/containers`),
  runContainer: (serverId: string, opts: any) =>
    client.post(`/servers/${serverId}/docker/containers/run`, opts, { timeout: 600000 }),
  startContainer: (serverId: string, containerId: string) =>
    client.post(`/servers/${serverId}/docker/containers/${containerId}/start`),
  stopContainer: (serverId: string, containerId: string) =>
    client.post(`/servers/${serverId}/docker/containers/${containerId}/stop`),
  restartContainer: (serverId: string, containerId: string) =>
    client.post(`/servers/${serverId}/docker/containers/${containerId}/restart`),
  removeContainer: (serverId: string, containerId: string) =>
    client.delete(`/servers/${serverId}/docker/containers/${containerId}`),
  getContainerLogs: (serverId: string, containerId: string, lines = 200) =>
    client.get(`/servers/${serverId}/docker/containers/${containerId}/logs?lines=${lines}`),
  listImages: (serverId: string) => client.get(`/servers/${serverId}/docker/images`),
  pullImage: (serverId: string, image: string) =>
    client.post(`/servers/${serverId}/docker/images/pull`, { image }, { timeout: 300000 }),
  checkImageUpdate: (serverId: string, image: string) =>
    client.post(`/servers/${serverId}/docker/images/check`, { image }, { timeout: 60000 }),
  // Non-destructive check — compares local vs remote digest, does NOT pull layers.
  checkImageDigest: (serverId: string, image: string) =>
    client.post(`/servers/${serverId}/docker/images/check-digest`, { image }, { timeout: 60000 }),
  removeImage: (serverId: string, imageId: string, force = false) =>
    client.delete(`/servers/${serverId}/docker/images/${encodeURIComponent(imageId)}?force=${force}`),
  composeUp: (
    serverId: string,
    composePath: string,
    composeContent: string,
    envContent?: string,
  ) =>
    client.post(`/servers/${serverId}/docker/compose/up`, {
      composePath,
      composeContent,
      envContent,
    }),
  composeDown: (serverId: string, composePath: string) =>
    client.post(`/servers/${serverId}/docker/compose/down`, { composePath }),
  composeRestart: (
    serverId: string,
    composePath: string,
    opts?: { timeoutSec?: number; noDeps?: boolean; services?: string[] },
  ) =>
    client.post(
      `/servers/${serverId}/docker/compose/restart`,
      { composePath, ...opts },
      { timeout: 120000 },
    ),
  setupStatus: (serverId: string) => client.get(`/servers/${serverId}/docker/setup/status`),
  // Networks
  listNetworks: (serverId: string) => client.get(`/servers/${serverId}/docker/networks`),
  createNetwork: (serverId: string, name: string, driver?: 'bridge' | 'overlay') =>
    client.post(`/servers/${serverId}/docker/networks`, { name, driver }),
  removeNetwork: (serverId: string, name: string) =>
    client.delete(`/servers/${serverId}/docker/networks/${encodeURIComponent(name)}`),
  connectNetwork: (serverId: string, network: string, container: string) =>
    client.post(`/servers/${serverId}/docker/networks/${encodeURIComponent(network)}/connect`, {
      container,
    }),
  disconnectNetwork: (serverId: string, network: string, container: string) =>
    client.post(`/servers/${serverId}/docker/networks/${encodeURIComponent(network)}/disconnect`, {
      container,
    }),
  ensureNetwork: (serverId: string, name: string) =>
    client.post(`/servers/${serverId}/docker/networks/ensure`, { name }),
  inspectEnv: (serverId: string, containerId: string) =>
    client.get(`/servers/${serverId}/docker/containers/${encodeURIComponent(containerId)}/inspect/env`),
  inspectNetworks: (serverId: string, containerId: string) =>
    client.get(`/servers/${serverId}/docker/containers/${encodeURIComponent(containerId)}/inspect/networks`),
  // Bindings
  bindingRules: (serverId: string) => client.get(`/servers/${serverId}/docker/bindings/rules`),
  bindingCandidates: (serverId: string, sourceImage: string) =>
    client.get(
      `/servers/${serverId}/docker/bindings/candidates?sourceImage=${encodeURIComponent(sourceImage)}`,
    ),
  bind: (serverId: string, source: string, target: string) =>
    client.post(
      `/servers/${serverId}/docker/bindings`,
      { source, target },
      { timeout: 120000 },
    ),
};

// Deployments
export const deploymentsApi = {
  list: () => client.get('/deployments'),
  create: (data: any) => client.post('/deployments', data),
  update: (id: string, data: any) => client.put(`/deployments/${id}`, data),
  delete: (id: string) => client.delete(`/deployments/${id}`),
  deploy: (id: string) => client.post(`/deployments/${id}/deploy`),
  status: (id: string) => client.get(`/deployments/${id}/status`),
};

// Domains
export const domainsApi = {
  list: () => client.get('/domains'),
  create: (data: any) => client.post('/domains', data),
  update: (id: string, data: any) => client.put(`/domains/${id}`, data),
  delete: (id: string) => client.delete(`/domains/${id}`),
  applyNginx: (id: string, sudoPassword?: string) =>
    client.post(`/domains/${id}/nginx/apply`, { sudoPassword }, { timeout: 90000 }),
  enableSSL: (id: string, sudoPassword?: string) =>
    client.post(`/domains/${id}/ssl/enable`, { sudoPassword }, { timeout: 240000 }),
  sslStatus: (id: string) => client.get(`/domains/${id}/ssl/status`),
  setupStatus: (serverId: string) => client.get(`/domains/_/setup/status/${serverId}`),
  dnsLookup: (domain: string) => client.get(`/domains/_/dns/${encodeURIComponent(domain)}`),
};

// File browser
export const filesApi = {
  list: (serverId: string, path: string, sudoPassword?: string) =>
    client.get(`/servers/${serverId}/files/list`, {
      params: { path, sudo: sudoPassword },
    }),
  read: (serverId: string, path: string, sudoPassword?: string) =>
    client.get(`/servers/${serverId}/files/read`, {
      params: { path, sudo: sudoPassword },
      timeout: 60000,
    }),
  write: (serverId: string, path: string, content: string, sudoPassword?: string) =>
    client.post(
      `/servers/${serverId}/files/write`,
      { path, content, sudoPassword },
      { timeout: 60000 },
    ),
  mkdir: (serverId: string, path: string, sudoPassword?: string) =>
    client.post(`/servers/${serverId}/files/mkdir`, { path, sudoPassword }),
  delete: (serverId: string, path: string, sudoPassword?: string, recursive = false) =>
    client.post(`/servers/${serverId}/files/delete`, { path, sudoPassword, recursive }),
};

// Firewall
export const firewallApi = {
  status: (serverId: string, sudoPassword?: string) =>
    client.post(`/servers/${serverId}/firewall/status`, { sudoPassword }),
  addRule: (
    serverId: string,
    opts: {
      action: 'allow' | 'deny' | 'reject' | 'limit';
      port: number;
      protocol?: 'tcp' | 'udp';
      from?: string;
      sudoPassword?: string;
    },
  ) => client.post(`/servers/${serverId}/firewall/rules`, opts),
  deleteRule: (serverId: string, ruleNumber: number, sudoPassword?: string) =>
    client.post(`/servers/${serverId}/firewall/rules/${ruleNumber}/delete`, { sudoPassword }),
  enable: (serverId: string, sudoPassword?: string) =>
    client.post(`/servers/${serverId}/firewall/enable`, { sudoPassword }),
  disable: (serverId: string, sudoPassword?: string) =>
    client.post(`/servers/${serverId}/firewall/disable`, { sudoPassword }),
  reachable: (serverId: string, port: number) =>
    client.get(`/servers/${serverId}/firewall/reachable/${port}`),
};

// Dashboard aggregates
export const dashboardApi = {
  containers: () => client.get('/dashboard/containers'),
  pipelineRuns: (days = 7) => client.get(`/dashboard/pipeline-runs?days=${days}`),
  activity: (limit = 10) => client.get(`/dashboard/activity?limit=${limit}`),
};

// CI/CD
export const cicdApi = {
  list: () => client.get('/pipelines'),
  create: (data: any) => client.post('/pipelines', data),
  update: (id: string, data: any) => client.put(`/pipelines/${id}`, data),
  delete: (id: string) => client.delete(`/pipelines/${id}`),
  run: (id: string) => client.post(`/pipelines/${id}/run`),
  runs: (id: string) => client.get(`/pipelines/${id}/runs`),
};

/**
 * AI command palette — Phase 1 read-only Q&A.
 * Larger timeout because the LLM may chain multiple SSH tool calls.
 */
export const aiApi = {
  command: (prompt: string, pageContext?: string) =>
    client.post('/ai/command', { prompt, pageContext }, { timeout: 120000 }),
};

export default client;
