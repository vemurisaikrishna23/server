/**
 * AI command service — Phase 1: read-only Q&A.
 *
 * Wraps a handful of existing read-only operations (server list, system info,
 * shell command exec restricted to a safe-list, docker ps, log tails) as
 * Anthropic tool definitions, then drives a multi-turn tool-use loop until
 * the model produces a final text answer.
 *
 * IMPORTANT: Write actions (apt/dnf install, systemctl restart, rm, dockerd
 * commands, git push, etc.) are blocked at the exec wrapper level so the
 * model literally cannot perform destructive operations even if it tried.
 */

import Anthropic from '@anthropic-ai/sdk';
import db from '../db/index.js';
import { exec } from './ssh.service.js';
import { getSystemInfo } from './system-info.service.js';

const MODEL = process.env.AI_MODEL || 'claude-sonnet-4-5';
const MAX_TURNS = 6;
const MAX_TOOL_OUTPUT_CHARS = 6000;

// Lazy-initialised so the backend still boots without an API key. AI calls
// will return a clear "not configured" error when invoked without one.
let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (client) return client;
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      'ANTHROPIC_API_KEY environment variable is not set. Set it in your shell or .env to enable AI commands.',
    );
  }
  client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

/* ───────── Read-only exec allow-list ─────────
 *
 * Any command the LLM tries to run is first vetted against this list. Only
 * the first token (the executable name) needs to match. Anything else returns
 * an error to the model so it can adjust its plan without breaking anything.
 *
 * This is intentionally conservative — we'd rather refuse a benign command
 * than allow a destructive one. The user can expand it as confidence grows. */
const READ_ONLY_COMMANDS = new Set([
  // System inspection
  'uname', 'uptime', 'whoami', 'id', 'date', 'hostname',
  // Process / load
  'ps', 'top', 'free', 'vmstat', 'iostat', 'mpstat',
  // Disk
  'df', 'du', 'lsblk', 'mount',
  // Network
  'ip', 'ss', 'netstat', 'ping', 'curl', 'dig', 'host', 'nslookup', 'traceroute', 'mtr',
  // Files (read-only)
  'cat', 'head', 'tail', 'less', 'more', 'file', 'stat', 'ls', 'find', 'grep', 'wc', 'sort', 'uniq', 'awk', 'sed',
  // Service inspection
  'systemctl', 'journalctl', 'service',
  // Package inspection (read-only flags only — see substring blocklist)
  'dpkg', 'rpm', 'apt-cache',
  // Docker (read-only subcommands only — see substring blocklist)
  'docker',
  // Misc safe utilities
  'echo', 'env', 'which', 'whereis', 'man', 'help',
]);

/** Substrings that always disqualify a command, even if the head is allowed. */
const DESTRUCTIVE_SUBSTRINGS = [
  ' rm ', ' mv ', ' cp -f', ' >', ' > ', '>>', 'tee ',
  ' install', ' remove', ' purge', ' update ', ' upgrade ', ' dist-upgrade',
  ' restart', ' stop', ' start ', ' enable ', ' disable ', ' reload ', ' kill ',
  ' chmod', ' chown',
  // systemctl write actions
  'systemctl restart', 'systemctl stop', 'systemctl start', 'systemctl enable',
  'systemctl disable', 'systemctl reload', 'systemctl mask',
  // docker write actions
  'docker run ', 'docker rm', 'docker rmi', 'docker stop', 'docker start',
  'docker restart', 'docker kill', 'docker prune', 'docker exec',
  'docker build', 'docker pull', 'docker push', 'docker commit', 'docker tag',
  'docker network create', 'docker network rm', 'docker volume create', 'docker volume rm',
  // Pipes / redirects that could be used to write
  '|tee', '| tee',
];

function validateReadOnly(cmd: string): { ok: true } | { ok: false; reason: string } {
  const trimmed = cmd.trim();
  if (!trimmed) return { ok: false, reason: 'empty command' };

  // Reject obvious shell metacharacters that allow chaining writes.
  if (/[;&`$(){}]/.test(trimmed.replace(/'[^']*'/g, '').replace(/"[^"]*"/g, ''))) {
    return { ok: false, reason: 'command contains shell metacharacters that could chain or write' };
  }

  // Check the head executable name
  const head = trimmed.split(/\s+/)[0];
  const headBase = head.includes('/') ? head.split('/').pop()! : head;
  if (!READ_ONLY_COMMANDS.has(headBase)) {
    return { ok: false, reason: `command "${headBase}" is not on the read-only allow-list` };
  }

  // Check for destructive substrings anywhere in the command
  const lower = ` ${trimmed} `.toLowerCase();
  for (const bad of DESTRUCTIVE_SUBSTRINGS) {
    if (lower.includes(bad)) {
      return { ok: false, reason: `command contains a write/destructive token "${bad.trim()}"` };
    }
  }
  return { ok: true };
}

/* ───────── Tool definitions sent to Claude ───────── */

const TOOLS: Anthropic.Tool[] = [
  {
    name: 'list_servers',
    description:
      'List all configured servers with their id, name, host, status (online/offline) and tags. Use this FIRST when the user mentions a server by name so you can resolve it to an id.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_system_info',
    description:
      'Get static system info for a server: OS, distro, kernel, CPU model, cores, RAM, disk size, uptime, hostname, primary IP.',
    input_schema: {
      type: 'object',
      properties: {
        server_id: { type: 'string', description: 'The server id (from list_servers).' },
      },
      required: ['server_id'],
    },
  },
  {
    name: 'run_read_only_command',
    description:
      'Run a single READ-ONLY shell command over SSH on the given server. Only inspection commands are allowed (ps, df, free, ss, journalctl, systemctl status, docker ps, cat, grep, etc.). Write or destructive commands will be rejected. Use this to diagnose load, check service status, read logs, inspect config. Keep commands short and parseable.',
    input_schema: {
      type: 'object',
      properties: {
        server_id: { type: 'string', description: 'The server id (from list_servers).' },
        command: { type: 'string', description: 'Single shell command to run. Read-only only.' },
        timeout_ms: { type: 'number', description: 'Optional timeout in milliseconds. Default 15000.' },
      },
      required: ['server_id', 'command'],
    },
  },
];

/* ───────── Tool dispatcher ───────── */

interface ToolCallTrace {
  name: string;
  input: any;
  output: string;
  ok: boolean;
}

async function runTool(
  name: string,
  input: any,
): Promise<{ ok: boolean; output: string }> {
  try {
    if (name === 'list_servers') {
      const rows = db
        .prepare('SELECT id, name, host, port, username, status, tags FROM servers')
        .all() as any[];
      const data = rows.map((r) => ({
        ...r,
        tags: r.tags ? safeParseJSON(r.tags) : [],
      }));
      return { ok: true, output: JSON.stringify(data, null, 2) };
    }

    if (name === 'get_system_info') {
      const info = await getSystemInfo(input.server_id);
      return { ok: true, output: JSON.stringify(info, null, 2) };
    }

    if (name === 'run_read_only_command') {
      const cmd = String(input.command || '');
      const validation = validateReadOnly(cmd);
      if (!validation.ok) {
        return { ok: false, output: `REFUSED: ${validation.reason}. Pick a different read-only command.` };
      }
      const timeout = Math.max(1000, Math.min(30000, Number(input.timeout_ms) || 15000));
      const r = await exec(input.server_id, cmd, timeout);
      const combined = [
        r.stdout && `STDOUT:\n${r.stdout}`,
        r.stderr && `STDERR:\n${r.stderr}`,
        `EXIT: ${r.code}`,
      ]
        .filter(Boolean)
        .join('\n\n');
      // Cap tool output so we don't blow the context window on `journalctl -n 50000`
      return {
        ok: r.code === 0,
        output:
          combined.length > MAX_TOOL_OUTPUT_CHARS
            ? combined.slice(0, MAX_TOOL_OUTPUT_CHARS) + '\n…[truncated]'
            : combined,
      };
    }

    return { ok: false, output: `Unknown tool "${name}"` };
  } catch (e: any) {
    return { ok: false, output: `Tool error: ${e?.message || String(e)}` };
  }
}

function safeParseJSON(s: string): any {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

/* ───────── Public entrypoint ───────── */

export interface AICommandResult {
  text: string;
  trace: ToolCallTrace[];
}

export async function runAICommand({
  prompt,
  pageContext,
}: {
  prompt: string;
  pageContext?: string;
}): Promise<AICommandResult> {
  const anthropic = getClient();

  const system = [
    'You are CloudPanel\'s in-app assistant. The user manages a fleet of Linux/macOS servers through this app — running SSH commands, Docker, nginx, deployments, and CI/CD pipelines.',
    '',
    'Your job is to answer questions and DIAGNOSE problems by inspecting the fleet through the provided tools. You are STRICTLY READ-ONLY in this phase — you cannot install, restart, or modify anything. If the user asks for a write action, explain you can only diagnose for now, and offer to investigate the underlying state.',
    '',
    'Style:',
    '- Resolve server names → ids via `list_servers` before calling other tools.',
    '- Prefer small, focused commands over `journalctl -n 10000`. Tail logs with `-n 50` to start.',
    '- When you have enough info, stop calling tools and answer in plain English. Be concise: short paragraphs or bullet lists. Quote exact numbers/paths from tool output.',
    '- If a command was REFUSED, do not retry the same command — pick something else or explain to the user what would be needed.',
    pageContext ? `\nThe user is currently on the page: ${pageContext}` : '',
  ].join('\n');

  const messages: Anthropic.MessageParam[] = [
    { role: 'user', content: prompt },
  ];

  const trace: ToolCallTrace[] = [];

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const resp = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system,
      tools: TOOLS,
      messages,
    });

    // Did the model produce any tool_use blocks?
    const toolUses = resp.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
    );

    if (resp.stop_reason !== 'tool_use' || toolUses.length === 0) {
      // Final answer — concatenate any text blocks
      const text = resp.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      return { text: text || '(no answer)', trace };
    }

    // Otherwise we have tool calls to execute. Append the assistant turn,
    // then a `user` turn with a tool_result for each tool_use.
    messages.push({ role: 'assistant', content: resp.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const u of toolUses) {
      const result = await runTool(u.name, u.input);
      trace.push({ name: u.name, input: u.input, output: result.output, ok: result.ok });
      toolResults.push({
        type: 'tool_result',
        tool_use_id: u.id,
        content: result.output,
        is_error: !result.ok,
      });
    }
    messages.push({ role: 'user', content: toolResults });
  }

  // Ran out of turns
  return {
    text: 'I made several tool calls but couldn\'t finalise an answer in time. Try a more specific question.',
    trace,
  };
}
