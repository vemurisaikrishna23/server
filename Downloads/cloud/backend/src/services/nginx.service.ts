import { exec } from './ssh.service.js';

export interface DomainConfig {
  domain: string;
  targetPort: number;
  sslEnabled?: boolean;
  sslEmail?: string;
}

export function generateNginxConfig(config: DomainConfig): string {
  const { domain, targetPort, sslEnabled } = config;

  if (sslEnabled) {
    return `server {
    listen 80;
    server_name ${domain};
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl;
    server_name ${domain};

    ssl_certificate /etc/letsencrypt/live/${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${domain}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    location / {
        proxy_pass http://127.0.0.1:${targetPort};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}`;
  }

  return `server {
    listen 80;
    server_name ${domain};

    location / {
        proxy_pass http://127.0.0.1:${targetPort};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}`;
}

function sudoPrefix(password?: string): string {
  if (!password) return 'sudo -n';
  const escaped = password.replace(/'/g, `'\\''`);
  return `echo '${escaped}' | sudo -S -p ''`;
}

export async function applyNginxConfig(
  serverId: string,
  domain: string,
  configContent: string,
  sudoPassword?: string,
): Promise<{ success: boolean; output: string }> {
  const safeDomain = domain.replace(/[^a-zA-Z0-9.-]/g, '');
  const configPath = `/etc/nginx/sites-available/${safeDomain}`;
  const enabledPath = `/etc/nginx/sites-enabled/${safeDomain}`;

  const sudo = sudoPrefix(sudoPassword);

  // Write the config via tee through sudo. We base64-encode the content to
  // avoid any shell-escaping headaches with $, `, ', \ etc.
  const b64 = Buffer.from(configContent, 'utf8').toString('base64');

  const commands = [
    `${sudo} mkdir -p /etc/nginx/sites-available /etc/nginx/sites-enabled`,
    `echo '${b64}' | base64 -d | ${sudo} tee ${configPath} > /dev/null`,
    `${sudo} ln -sf ${configPath} ${enabledPath}`,
    // Ensure the main nginx.conf includes sites-enabled (default on Debian/Ubuntu, missing on RHEL)
    `${sudo} sh -c 'grep -q "sites-enabled" /etc/nginx/nginx.conf || sed -i "/http {/a \\\\    include /etc/nginx/sites-enabled/*;" /etc/nginx/nginx.conf'`,
    `${sudo} nginx -t 2>&1`,
    `${sudo} systemctl reload nginx 2>&1 || ${sudo} service nginx reload 2>&1`,
  ].join(' && ');

  try {
    const { stdout, stderr, code } = await exec(serverId, commands, 60000);
    return {
      success: code === 0,
      output: stdout + stderr,
    };
  } catch (err: any) {
    return { success: false, output: err.message };
  }
}

export async function enableSSL(
  serverId: string,
  domain: string,
  email: string,
  sudoPassword?: string,
): Promise<{ success: boolean; output: string }> {
  const safeDomain = domain.replace(/[^a-zA-Z0-9.-]/g, '');
  const sudo = sudoPrefix(sudoPassword);
  const safeEmail = email.replace(/[^a-zA-Z0-9._\-+@]/g, '');

  try {
    const { stdout, stderr, code } = await exec(
      serverId,
      `${sudo} certbot --nginx -d ${safeDomain} --non-interactive --agree-tos --redirect -m ${safeEmail} 2>&1`,
      180000,
    );
    return {
      success: code === 0,
      output: stdout + stderr,
    };
  } catch (err: any) {
    return { success: false, output: err.message };
  }
}

export async function removeNginxConfig(
  serverId: string,
  domain: string,
  sudoPassword?: string,
): Promise<{ success: boolean; output: string }> {
  const safeDomain = domain.replace(/[^a-zA-Z0-9.-]/g, '');
  const sudo = sudoPrefix(sudoPassword);
  const commands = [
    `${sudo} rm -f /etc/nginx/sites-enabled/${safeDomain}`,
    `${sudo} rm -f /etc/nginx/sites-available/${safeDomain}`,
    `${sudo} nginx -t 2>&1`,
    `${sudo} systemctl reload nginx 2>&1 || ${sudo} service nginx reload 2>&1`,
  ].join(' && ');
  try {
    const { stdout, stderr, code } = await exec(serverId, commands, 30000);
    return { success: code === 0, output: stdout + stderr };
  } catch (err: any) {
    return { success: false, output: err.message };
  }
}

export async function getSSLStatus(serverId: string, domain: string): Promise<{ valid: boolean; expiry?: string; output: string }> {
  const safeDomain = domain.replace(/[^a-zA-Z0-9.-]/g, '');

  try {
    const { stdout, stderr } = await exec(
      serverId,
      `certbot certificates -d ${safeDomain} 2>&1 | grep -E 'Expiry|VALID|INVALID'`,
      15000
    );
    const output = stdout + stderr;
    return {
      valid: output.includes('VALID'),
      expiry: output.match(/Expiry Date: (.+)/)?.[1],
      output,
    };
  } catch (err: any) {
    return { valid: false, output: err.message };
  }
}
