import express from 'express';
import { createServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import cors from 'cors';
import serversRouter from './routes/servers.js';
import dockerRouter from './routes/docker.js';
import deploymentsRouter from './routes/deployments.js';
import domainsRouter from './routes/domains.js';
import cicdRouter from './routes/cicd.js';
import dashboardRouter from './routes/dashboard.js';
import firewallRouter from './routes/firewall.js';
import filesRouter from './routes/files.js';
import aiRouter from './routes/ai.js';
import { setupTerminalWS } from './websockets/terminal.js';
import { setupMetricsWS } from './websockets/metrics.js';
import { setupSetupWS } from './websockets/setup.js';
import { setupMonitoring } from './services/monitoring.service.js';
import { setupCICD } from './services/cicd.service.js';

const app = express();
const httpServer = createServer(app);
const io = new SocketServer(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  transports: ['websocket', 'polling'],
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Routes
app.use('/api/servers', serversRouter);
app.use('/api/servers/:id/docker', dockerRouter);
app.use('/api/deployments', deploymentsRouter);
app.use('/api/domains', domainsRouter);
app.use('/api/pipelines', cicdRouter);
app.use('/api/webhooks', cicdRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/servers/:serverId/firewall', firewallRouter);
app.use('/api/servers/:serverId/files', filesRouter);
app.use('/api/ai', aiRouter);

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// WebSocket handlers
setupTerminalWS(io);
setupMetricsWS(io);
setupSetupWS(io);
setupMonitoring(io);
setupCICD(io);

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`CloudPanel backend running on http://localhost:${PORT}`);
});

export { io };
