export type DeployCategory = 'app' | 'static' | 'database' | 'custom';

export interface DeploymentField {
  key: string;
  label: string;
  hint?: string;
  default?: string;
  required?: boolean;
  type?: 'text' | 'port';
}

export interface DeploymentTemplate {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  accent: string;
  category: DeployCategory;
  exampleRepo?: string;
  exampleBranch?: string;
  exampleSubdir?: string;
  exampleNote?: string;
  fields: DeploymentField[];
  // Generates the deploy_script body. Receives form values + repo path.
  // The deploy mechanism already runs git clone/pull before this script.
  buildScript: (values: Record<string, string>) => string;
}

const cleanName = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '') || 'app';

export const DEPLOY_TEMPLATES: DeploymentTemplate[] = [
  {
    id: 'docker',
    name: 'Docker app',
    tagline: 'Repos with a Dockerfile — build & run',
    emoji: '🐳',
    accent: 'from-blue-500/20 to-blue-700/5',
    category: 'app',
    exampleRepo: 'https://github.com/dockersamples/node-bulletin-board.git',
    exampleBranch: 'master',
    exampleSubdir: 'bulletin-board-app',
    exampleNote: 'A small Node.js Express bulletin board (~50 LOC)',
    fields: [
      { key: 'name', label: 'Name / container', hint: 'a-z, digits, hyphens', required: true },
      { key: 'port', label: 'Host port', default: '8090', type: 'port', required: true },
      { key: 'containerPort', label: 'Container port', default: '8080', type: 'port' },
      { key: 'subdir', label: 'Dockerfile dir (optional)', hint: 'leave blank if Dockerfile is at repo root' },
    ],
    buildScript: (v) => {
      const name = cleanName(v.name);
      const port = v.port || '8090';
      const containerPort = v.containerPort || '8080';
      const subdir = (v.subdir || '').trim();
      const cd = subdir ? `cd ${JSON.stringify(subdir)} && ` : '';
      return `${cd}docker build -t ${name}:latest .
docker stop ${name} 2>/dev/null || true
docker rm ${name} 2>/dev/null || true
docker run -d --name ${name} --restart unless-stopped -p ${port}:${containerPort} ${name}:latest
echo "──────────"
echo "✓ Container ${name} running"
echo "  http://$(hostname -I 2>/dev/null | awk '{print $1}'):${port}"`;
    },
  },
  {
    id: 'docker-compose',
    name: 'Docker Compose',
    tagline: 'Repos with docker-compose.yml',
    emoji: '🛠',
    accent: 'from-cyan-500/20 to-cyan-700/5',
    category: 'app',
    exampleRepo: 'https://github.com/dockersamples/example-voting-app.git',
    exampleBranch: 'main',
    exampleNote: 'Microservices voting app (web + redis + worker + db + result)',
    fields: [
      { key: 'name', label: 'Project name', required: true },
      { key: 'composeFile', label: 'Compose file', default: 'docker-compose.yml' },
    ],
    buildScript: (v) => {
      const name = cleanName(v.name);
      const file = v.composeFile || 'docker-compose.yml';
      return `docker compose -p ${name} -f ${JSON.stringify(file)} pull
docker compose -p ${name} -f ${JSON.stringify(file)} up -d --build
docker compose -p ${name} -f ${JSON.stringify(file)} ps
echo "──────────"
echo "✓ Compose project '${name}' deployed"`;
    },
  },
  {
    id: 'static-site',
    name: 'Static site',
    tagline: 'HTML/CSS/JS served via nginx',
    emoji: '📄',
    accent: 'from-emerald-500/20 to-emerald-700/5',
    category: 'static',
    exampleRepo: 'https://github.com/cloudacademy/static-website-example.git',
    exampleBranch: 'master',
    exampleNote: 'A simple Bootstrap landing page',
    fields: [
      { key: 'name', label: 'Container name', required: true },
      { key: 'port', label: 'Host port', default: '8080', type: 'port', required: true },
      { key: 'docroot', label: 'Site root', default: '.', hint: 'subdir relative to the deploy path' },
    ],
    buildScript: (v) => {
      const name = cleanName(v.name);
      const port = v.port || '8080';
      const docroot = v.docroot || '.';
      return `# Resolve absolute path of the doc root so docker -v works regardless of cwd
ABS_ROOT="$(pwd)/${docroot}"
docker stop ${name} 2>/dev/null || true
docker rm ${name} 2>/dev/null || true
docker run -d --name ${name} --restart unless-stopped \\
  -p ${port}:80 \\
  -v "$ABS_ROOT":/usr/share/nginx/html:ro \\
  nginx:alpine
echo "──────────"
echo "✓ Static site ${name} live"
echo "  http://$(hostname -I 2>/dev/null | awk '{print $1}'):${port}"`;
    },
  },
  {
    id: 'nextjs',
    name: 'Next.js',
    tagline: 'npm install && build && start (in Docker)',
    emoji: '▲',
    accent: 'from-zinc-500/20 to-zinc-700/5',
    category: 'app',
    exampleRepo: 'https://github.com/vercel/next.js.git',
    exampleBranch: 'canary',
    exampleSubdir: 'examples/hello-world',
    exampleNote: 'The vercel/next.js hello-world example',
    fields: [
      { key: 'name', label: 'Container name', required: true },
      { key: 'port', label: 'Host port', default: '3000', type: 'port', required: true },
      { key: 'subdir', label: 'App dir (optional)' },
      { key: 'node', label: 'Node version', default: '20-alpine' },
    ],
    buildScript: (v) => {
      const name = cleanName(v.name);
      const port = v.port || '3000';
      const subdir = (v.subdir || '').trim();
      const cd = subdir ? `cd ${JSON.stringify(subdir)} && ` : '';
      const node = v.node || '20-alpine';
      return `${cd}cat > Dockerfile.cloudpanel <<'DOCKERFILE'
FROM node:${node} AS deps
WORKDIR /app
COPY package*.json ./
RUN npm install --legacy-peer-deps
FROM node:${node}
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
DOCKERFILE
docker build -f Dockerfile.cloudpanel -t ${name}:latest .
docker stop ${name} 2>/dev/null || true
docker rm ${name} 2>/dev/null || true
docker run -d --name ${name} --restart unless-stopped -p ${port}:3000 ${name}:latest
echo "──────────"
echo "✓ Next.js app ${name} live at http://$(hostname -I 2>/dev/null | awk '{print $1}'):${port}"`;
    },
  },
  {
    id: 'python',
    name: 'Python web app',
    tagline: 'requirements.txt → gunicorn',
    emoji: '🐍',
    accent: 'from-yellow-500/20 to-yellow-700/5',
    category: 'app',
    exampleRepo: 'https://github.com/docker/awesome-compose.git',
    exampleBranch: 'master',
    exampleSubdir: 'flask',
    exampleNote: 'The Flask example from awesome-compose',
    fields: [
      { key: 'name', label: 'Container name', required: true },
      { key: 'port', label: 'Host port', default: '5000', type: 'port', required: true },
      { key: 'subdir', label: 'App dir (optional)' },
      { key: 'module', label: 'WSGI module', default: 'app:app', hint: 'e.g. mysite.wsgi:application' },
    ],
    buildScript: (v) => {
      const name = cleanName(v.name);
      const port = v.port || '5000';
      const subdir = (v.subdir || '').trim();
      const cd = subdir ? `cd ${JSON.stringify(subdir)} && ` : '';
      const mod = v.module || 'app:app';
      return `${cd}cat > Dockerfile.cloudpanel <<'DOCKERFILE'
FROM python:3.12-slim
WORKDIR /app
COPY requirements*.txt ./
RUN pip install --no-cache-dir -r requirements.txt && pip install --no-cache-dir gunicorn
COPY . .
EXPOSE 5000
CMD ["gunicorn", "-b", "0.0.0.0:5000", "${mod}"]
DOCKERFILE
docker build -f Dockerfile.cloudpanel -t ${name}:latest .
docker stop ${name} 2>/dev/null || true
docker rm ${name} 2>/dev/null || true
docker run -d --name ${name} --restart unless-stopped -p ${port}:5000 ${name}:latest
echo "──────────"
echo "✓ Python app ${name} live at http://$(hostname -I 2>/dev/null | awk '{print $1}'):${port}"`;
    },
  },
  {
    id: 'php',
    name: 'PHP / Apache',
    tagline: 'A repo of .php files served via Apache',
    emoji: '🐘',
    accent: 'from-purple-500/20 to-purple-700/5',
    category: 'app',
    exampleRepo: 'https://github.com/docker-library/docs.git',
    exampleBranch: 'master',
    exampleSubdir: 'php',
    fields: [
      { key: 'name', label: 'Container name', required: true },
      { key: 'port', label: 'Host port', default: '8088', type: 'port', required: true },
      { key: 'subdir', label: 'Site dir (optional)' },
    ],
    buildScript: (v) => {
      const name = cleanName(v.name);
      const port = v.port || '8088';
      const subdir = (v.subdir || '').trim();
      const cd = subdir ? `cd ${JSON.stringify(subdir)} && ` : '';
      return `${cd}ABS="$(pwd)"
docker stop ${name} 2>/dev/null || true
docker rm ${name} 2>/dev/null || true
docker run -d --name ${name} --restart unless-stopped \\
  -p ${port}:80 \\
  -v "$ABS":/var/www/html \\
  php:8.3-apache
echo "──────────"
echo "✓ PHP site ${name} live at http://$(hostname -I 2>/dev/null | awk '{print $1}'):${port}"`;
    },
  },
  {
    id: 'custom',
    name: 'Custom script',
    tagline: 'Write your own deploy script — full control',
    emoji: '⚙️',
    accent: 'from-rose-500/20 to-rose-700/5',
    category: 'custom',
    fields: [
      { key: 'name', label: 'Deployment name', required: true },
      { key: 'script', label: 'Deploy script', required: true, hint: 'Shell commands. Runs after git clone/pull in the deploy path.' },
    ],
    buildScript: (v) => v.script || 'echo "no script"',
  },
];

// Helpers

export function suggestDeployPath(name: string): string {
  return `/opt/cloudpanel/${cleanName(name)}`;
}

export function defaultName(template: DeploymentTemplate): string {
  const suffix = Math.floor(Math.random() * 0x10000)
    .toString(36)
    .padStart(3, '0')
    .slice(0, 4);
  return `${template.id}-${suffix}`;
}
