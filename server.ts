import { createServer } from 'http';
import next from 'next';
import { Server } from 'socket.io';
import { attachSocketHandlers } from './src/server/socketHandlers';

const dev = process.env.NODE_ENV !== 'production';
const hostname = '0.0.0.0';
const port = parseInt(process.env.PORT || '3000', 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    handle(req, res);
  });

  const io = new Server(httpServer, {
    cors: {
      origin: false,
    },
    pingInterval: 20000,
    pingTimeout: 20000,
  });

  const { cleanup } = attachSocketHandlers(io);

  httpServer.listen(port, hostname, () => {
    console.log(`> Imposter Word Game ready on http://localhost:${port}`);
  });

  const shutdown = () => {
    cleanup();
    io.close(() => {
      httpServer.close(() => {
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
});
