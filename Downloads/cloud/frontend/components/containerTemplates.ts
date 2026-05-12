export type Category = 'database' | 'web' | 'tools' | 'monitoring' | 'storage' | 'app';

export interface TemplateField {
  key: string;          // env var name (e.g. POSTGRES_PASSWORD) or '__port__N' / '__name__'
  label: string;        // user-facing label
  hint?: string;
  default?: string;
  type?: 'text' | 'password' | 'port';
  generate?: boolean;   // show "Generate" button (passwords)
  required?: boolean;
}

export interface Template {
  id: string;
  name: string;
  tagline: string;
  emoji: string;       // visual icon (kept simple)
  accent: string;      // tailwind color for the card accent
  category: Category;
  image: string;
  ports: Array<{ host: string; container: string; protocol?: 'tcp' | 'udp'; primary?: boolean }>;
  env?: Array<{ key: string; value: string; generate?: boolean }>;
  volumes?: Array<{ host: string; container: string; readonly?: boolean }>;
  command?: string;
  fields: TemplateField[]; // editable subset shown in the configure step
  restart: 'unless-stopped' | 'always' | 'no' | 'on-failure';
  connection?: {
    type: 'db' | 'web' | 'cache' | 'object-store';
    primaryPortIndex?: number;
    connectionString?: string; // {KEY} = env var, {host}, {port}
    usernameKey?: string;
    passwordKey?: string;
    databaseKey?: string;
    webUiPortIndex?: number;
  };
  // If set, the configure step offers to link this container to an existing one
  // (e.g. WordPress → MySQL). The frontend handles network creation + credential
  // extraction automatically.
  link?: {
    label: string;                    // "Link to database"
    imagePattern: string;             // regex, e.g. "^(mysql|mariadb)"
    hostKey: string;                  // env var that should receive "<target>:<port>"
    targetPort: number;
    hint?: string;                    // shown beneath the dropdown
    credMappings?: Array<{            // pull env vars from the target into this container
      from: string[];                 // try these source keys in order
      to: string;
    }>;
  };
  docsUrl?: string;
}

export const TEMPLATES: Template[] = [
  {
    id: 'postgres',
    name: 'PostgreSQL',
    tagline: 'Relational database',
    emoji: '🐘',
    accent: 'from-blue-500/20 to-blue-700/5',
    category: 'database',
    image: 'postgres:16-alpine',
    ports: [{ host: '5432', container: '5432', primary: true }],
    env: [{ key: 'POSTGRES_PASSWORD', value: '', generate: true }],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/var/lib/postgresql/data' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: 'POSTGRES_PASSWORD', label: 'Database password', type: 'password', generate: true, required: true },
      { key: 'POSTGRES_DB', label: 'Database name', default: 'postgres' },
      { key: 'POSTGRES_USER', label: 'Username', default: 'postgres' },
      { key: '__port__0', label: 'Host port', default: '5432', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: {
      type: 'db',
      primaryPortIndex: 0,
      connectionString: 'postgres://{POSTGRES_USER}:{POSTGRES_PASSWORD}@{host}:{port}/{POSTGRES_DB}',
      usernameKey: 'POSTGRES_USER',
      passwordKey: 'POSTGRES_PASSWORD',
      databaseKey: 'POSTGRES_DB',
    },
    docsUrl: 'https://hub.docker.com/_/postgres',
  },
  {
    id: 'mysql',
    name: 'MySQL',
    tagline: 'Popular relational DB',
    emoji: '🐬',
    accent: 'from-orange-500/20 to-orange-700/5',
    category: 'database',
    image: 'mysql:8',
    ports: [{ host: '3306', container: '3306', primary: true }],
    env: [
      { key: 'MYSQL_ROOT_PASSWORD', value: '', generate: true },
      { key: 'MYSQL_DATABASE', value: 'app' },
    ],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/var/lib/mysql' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: 'MYSQL_ROOT_PASSWORD', label: 'Root password', type: 'password', generate: true, required: true },
      { key: 'MYSQL_DATABASE', label: 'Database name', default: 'app' },
      { key: '__port__0', label: 'Host port', default: '3306', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: {
      type: 'db',
      primaryPortIndex: 0,
      connectionString: 'mysql://root:{MYSQL_ROOT_PASSWORD}@{host}:{port}/{MYSQL_DATABASE}',
      passwordKey: 'MYSQL_ROOT_PASSWORD',
      databaseKey: 'MYSQL_DATABASE',
    },
  },
  {
    id: 'mariadb',
    name: 'MariaDB',
    tagline: 'MySQL-compatible drop-in',
    emoji: '🦭',
    accent: 'from-amber-500/20 to-amber-700/5',
    category: 'database',
    image: 'mariadb:11',
    ports: [{ host: '3306', container: '3306', primary: true }],
    env: [
      { key: 'MARIADB_ROOT_PASSWORD', value: '', generate: true },
      { key: 'MARIADB_DATABASE', value: 'app' },
    ],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/var/lib/mysql' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: 'MARIADB_ROOT_PASSWORD', label: 'Root password', type: 'password', generate: true, required: true },
      { key: 'MARIADB_DATABASE', label: 'Database name', default: 'app' },
      { key: '__port__0', label: 'Host port', default: '3306', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: {
      type: 'db',
      primaryPortIndex: 0,
      connectionString: 'mysql://root:{MARIADB_ROOT_PASSWORD}@{host}:{port}/{MARIADB_DATABASE}',
      passwordKey: 'MARIADB_ROOT_PASSWORD',
    },
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    tagline: 'Document database',
    emoji: '🍃',
    accent: 'from-emerald-500/20 to-emerald-700/5',
    category: 'database',
    image: 'mongo:7',
    ports: [{ host: '27017', container: '27017', primary: true }],
    env: [
      { key: 'MONGO_INITDB_ROOT_USERNAME', value: 'admin' },
      { key: 'MONGO_INITDB_ROOT_PASSWORD', value: '', generate: true },
    ],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/data/db' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: 'MONGO_INITDB_ROOT_USERNAME', label: 'Root username', default: 'admin' },
      { key: 'MONGO_INITDB_ROOT_PASSWORD', label: 'Root password', type: 'password', generate: true, required: true },
      { key: '__port__0', label: 'Host port', default: '27017', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: {
      type: 'db',
      primaryPortIndex: 0,
      connectionString: 'mongodb://{MONGO_INITDB_ROOT_USERNAME}:{MONGO_INITDB_ROOT_PASSWORD}@{host}:{port}/',
      usernameKey: 'MONGO_INITDB_ROOT_USERNAME',
      passwordKey: 'MONGO_INITDB_ROOT_PASSWORD',
    },
  },
  {
    id: 'redis',
    name: 'Redis',
    tagline: 'In-memory cache & store',
    emoji: '🔴',
    accent: 'from-red-500/20 to-red-700/5',
    category: 'database',
    image: 'redis:7-alpine',
    ports: [{ host: '6379', container: '6379', primary: true }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: '__port__0', label: 'Host port', default: '6379', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: {
      type: 'cache',
      primaryPortIndex: 0,
      connectionString: 'redis://{host}:{port}',
    },
  },
  {
    id: 'nginx',
    name: 'nginx',
    tagline: 'Web server / reverse proxy',
    emoji: '🌐',
    accent: 'from-green-500/20 to-green-700/5',
    category: 'web',
    image: 'nginx:latest',
    ports: [{ host: '80', container: '80', primary: true }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: '__port__0', label: 'Host port', default: '80', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: { type: 'web', primaryPortIndex: 0 },
  },
  {
    id: 'caddy',
    name: 'Caddy',
    tagline: 'Auto-HTTPS web server',
    emoji: '🛡',
    accent: 'from-cyan-500/20 to-cyan-700/5',
    category: 'web',
    image: 'caddy:latest',
    ports: [
      { host: '80', container: '80', primary: true },
      { host: '443', container: '443' },
    ],
    volumes: [
      { host: '/var/lib/cloudpanel/{name}/data', container: '/data' },
      { host: '/var/lib/cloudpanel/{name}/config', container: '/config' },
    ],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: '__port__0', label: 'HTTP port', default: '80', type: 'port' },
      { key: '__port__1', label: 'HTTPS port', default: '443', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: { type: 'web', primaryPortIndex: 1 },
  },
  {
    id: 'portainer',
    name: 'Portainer',
    tagline: 'Docker management UI',
    emoji: '🚢',
    accent: 'from-sky-500/20 to-sky-700/5',
    category: 'tools',
    image: 'portainer/portainer-ce:latest',
    ports: [{ host: '9000', container: '9000', primary: true }],
    volumes: [
      { host: '/var/run/docker.sock', container: '/var/run/docker.sock' },
      { host: '/var/lib/cloudpanel/{name}', container: '/data' },
    ],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: '__port__0', label: 'Web UI port', default: '9000', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: { type: 'web', primaryPortIndex: 0 },
  },
  {
    id: 'code-server',
    name: 'VS Code (code-server)',
    tagline: 'Full VS Code in browser — extensions + terminal',
    emoji: '💻',
    accent: 'from-blue-500/20 to-indigo-700/5',
    category: 'tools',
    image: 'codercom/code-server:latest',
    ports: [{ host: '8443', container: '8080', primary: true }],
    env: [
      { key: 'PASSWORD', value: '', generate: true },
      { key: 'DOCKER_USER', value: 'root' },
    ],
    volumes: [
      { host: '/opt', container: '/home/coder/project' },
      { host: '/var/lib/cloudpanel/{name}', container: '/home/coder/.local/share/code-server' },
      { host: '/var/run/docker.sock', container: '/var/run/docker.sock' },
    ],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: 'PASSWORD', label: 'Editor password', type: 'password', generate: true, required: true },
      { key: '__port__0', label: 'Web UI port', default: '8443', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: {
      type: 'web',
      primaryPortIndex: 0,
      passwordKey: 'PASSWORD',
    },
    docsUrl: 'https://github.com/coder/code-server',
  },
  {
    id: 'watchtower',
    name: 'Watchtower',
    tagline: 'Auto-update containers',
    emoji: '⏰',
    accent: 'from-slate-500/20 to-slate-700/5',
    category: 'tools',
    image: 'containrrr/watchtower:latest',
    ports: [],
    volumes: [{ host: '/var/run/docker.sock', container: '/var/run/docker.sock' }],
    fields: [{ key: '__name__', label: 'Container name' }],
    restart: 'unless-stopped',
  },
  {
    id: 'uptime-kuma',
    name: 'Uptime Kuma',
    tagline: 'Self-hosted uptime monitor',
    emoji: '📡',
    accent: 'from-yellow-500/20 to-yellow-700/5',
    category: 'monitoring',
    image: 'louislam/uptime-kuma:1',
    ports: [{ host: '3001', container: '3001', primary: true }],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/app/data' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: '__port__0', label: 'Web UI port', default: '3001', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: { type: 'web', primaryPortIndex: 0 },
  },
  {
    id: 'grafana',
    name: 'Grafana',
    tagline: 'Metrics dashboards',
    emoji: '📊',
    accent: 'from-orange-500/20 to-red-700/5',
    category: 'monitoring',
    image: 'grafana/grafana:latest',
    ports: [{ host: '3000', container: '3000', primary: true }],
    env: [{ key: 'GF_SECURITY_ADMIN_PASSWORD', value: '', generate: true }],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/var/lib/grafana' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: 'GF_SECURITY_ADMIN_PASSWORD', label: 'Admin password', type: 'password', generate: true, required: true },
      { key: '__port__0', label: 'Web UI port', default: '3000', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: { type: 'web', primaryPortIndex: 0, passwordKey: 'GF_SECURITY_ADMIN_PASSWORD' },
  },
  {
    id: 'minio',
    name: 'MinIO',
    tagline: 'S3-compatible object storage',
    emoji: '🪣',
    accent: 'from-rose-500/20 to-rose-700/5',
    category: 'storage',
    image: 'minio/minio:latest',
    ports: [
      { host: '9000', container: '9000', primary: true },
      { host: '9001', container: '9001' },
    ],
    env: [
      { key: 'MINIO_ROOT_USER', value: 'admin' },
      { key: 'MINIO_ROOT_PASSWORD', value: '', generate: true },
    ],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/data' }],
    command: 'minio server /data --console-address :9001',
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: 'MINIO_ROOT_USER', label: 'Admin user', default: 'admin' },
      { key: 'MINIO_ROOT_PASSWORD', label: 'Admin password', type: 'password', generate: true, required: true },
      { key: '__port__0', label: 'S3 API port', default: '9000', type: 'port' },
      { key: '__port__1', label: 'Console port', default: '9001', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: {
      type: 'object-store',
      primaryPortIndex: 1,
      usernameKey: 'MINIO_ROOT_USER',
      passwordKey: 'MINIO_ROOT_PASSWORD',
    },
  },
  {
    id: 'vaultwarden',
    name: 'Vaultwarden',
    tagline: 'Bitwarden-compatible password vault',
    emoji: '🔐',
    accent: 'from-violet-500/20 to-violet-700/5',
    category: 'app',
    image: 'vaultwarden/server:latest',
    ports: [{ host: '8081', container: '80', primary: true }],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/data' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: '__port__0', label: 'Web UI port', default: '8081', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: { type: 'web', primaryPortIndex: 0 },
  },
  {
    id: 'n8n',
    name: 'n8n',
    tagline: 'Workflow automation',
    emoji: '⚡',
    accent: 'from-pink-500/20 to-pink-700/5',
    category: 'app',
    image: 'n8nio/n8n:latest',
    ports: [{ host: '5678', container: '5678', primary: true }],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/home/node/.n8n' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: '__port__0', label: 'Web UI port', default: '5678', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: { type: 'web', primaryPortIndex: 0 },
  },
  {
    id: 'wordpress',
    name: 'WordPress',
    tagline: 'Blogging / CMS — links to MySQL or MariaDB',
    emoji: '📝',
    accent: 'from-indigo-500/20 to-indigo-700/5',
    category: 'app',
    image: 'wordpress:latest',
    ports: [{ host: '8082', container: '80', primary: true }],
    env: [
      { key: 'WORDPRESS_DB_HOST', value: '' },
      { key: 'WORDPRESS_DB_USER', value: 'root' },
      { key: 'WORDPRESS_DB_PASSWORD', value: '' },
      { key: 'WORDPRESS_DB_NAME', value: 'wordpress' },
    ],
    volumes: [{ host: '/var/lib/cloudpanel/{name}', container: '/var/www/html' }],
    fields: [
      { key: '__name__', label: 'Container name' },
      { key: 'WORDPRESS_DB_HOST', label: 'DB host', hint: 'auto-filled if you link a database above', required: true },
      { key: 'WORDPRESS_DB_USER', label: 'DB user', default: 'root' },
      { key: 'WORDPRESS_DB_PASSWORD', label: 'DB password', type: 'password', required: true },
      { key: 'WORDPRESS_DB_NAME', label: 'DB name', default: 'wordpress' },
      { key: '__port__0', label: 'Web UI port', default: '8082', type: 'port' },
    ],
    restart: 'unless-stopped',
    connection: { type: 'web', primaryPortIndex: 0 },
    link: {
      label: 'Link to database',
      imagePattern: '^(mysql|mariadb|library/mysql|library/mariadb)',
      hostKey: 'WORDPRESS_DB_HOST',
      targetPort: 3306,
      hint: 'Picks an existing MySQL/MariaDB container, joins them on a shared network, and auto-fills credentials.',
      credMappings: [
        { from: ['MYSQL_ROOT_PASSWORD', 'MARIADB_ROOT_PASSWORD'], to: 'WORDPRESS_DB_PASSWORD' },
        { from: ['MYSQL_DATABASE', 'MARIADB_DATABASE'], to: 'WORDPRESS_DB_NAME' },
      ],
    },
  },
];

export const CATEGORIES: { id: Category | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'database', label: 'Databases' },
  { id: 'web', label: 'Web' },
  { id: 'tools', label: 'Tools' },
  { id: 'monitoring', label: 'Monitoring' },
  { id: 'storage', label: 'Storage' },
  { id: 'app', label: 'Apps' },
];

// --- helpers ---

export function generatePassword(length = 20): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const arr = new Uint32Array(length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * 0xffffffff);
  }
  let out = '';
  for (let i = 0; i < length; i++) out += chars[arr[i] % chars.length];
  return out;
}

export function generateNameSuffix(): string {
  const a = Math.floor(Math.random() * 0x10000)
    .toString(36)
    .padStart(3, '0');
  return a.slice(0, 4);
}

export function defaultContainerName(template: Template): string {
  return `${template.id}-${generateNameSuffix()}`;
}

export function renderConnection(
  template: Template,
  values: Record<string, string>,
  host: string,
  containerName: string,
): { url?: string; webUrl?: string; lines: { label: string; value: string; secret?: boolean }[] } {
  const lines: { label: string; value: string; secret?: boolean }[] = [];
  if (!template.connection) {
    return { lines };
  }
  const primaryIdx = template.connection.primaryPortIndex ?? 0;
  const primaryPort = values[`__port__${primaryIdx}`] || template.ports[primaryIdx]?.host || '';

  lines.push({ label: 'Host', value: host });
  lines.push({ label: 'Port', value: primaryPort });

  if (template.connection.usernameKey) {
    lines.push({ label: 'Username', value: values[template.connection.usernameKey] || '' });
  }
  if (template.connection.passwordKey) {
    lines.push({
      label: 'Password',
      value: values[template.connection.passwordKey] || '',
      secret: true,
    });
  }
  if (template.connection.databaseKey) {
    lines.push({ label: 'Database', value: values[template.connection.databaseKey] || '' });
  }

  let url: string | undefined;
  if (template.connection.connectionString) {
    url = template.connection.connectionString
      .replace(/\{host\}/g, host)
      .replace(/\{port\}/g, primaryPort)
      .replace(/\{([A-Z_][A-Z0-9_]*)\}/g, (_, k) => values[k] || '');
  }

  const webUrl = template.connection.type === 'web' || template.connection.type === 'object-store'
    ? `http://${host}:${primaryPort}`
    : undefined;

  return { url, webUrl, lines };
}
