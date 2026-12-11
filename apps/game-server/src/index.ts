import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { SupabaseClient } from '@supabase/supabase-js';
import Fastify from 'fastify';
import { Server as SocketIOServer } from 'socket.io';
import { assertProductionEnv, loadEnv, type ServerEnv } from './env.js';
import { persistMatchResult } from './persistence.js';
import { RoomManager } from './room-manager.js';
import {
  broadcastFx,
  broadcastSanitizedState,
  registerSocketHandlers,
  type GameIoServer,
} from './socket-handlers.js';
import {
  authenticateSocketToken,
  createSupabaseAdminClient,
} from './supabase.js';

export interface CreateGameServerOptions {
  env?: ServerEnv;
  supabaseAdmin?: SupabaseClient | null;
  botDelayScale?: number;
  disconnectGraceMs?: number;
  roundEndAutoAdvanceMs?: number;
  startCleanupTimer?: boolean;
}

export interface GameServerInstance {
  app: ReturnType<typeof Fastify>;
  io: GameIoServer;
  roomManager: RoomManager;
  env: ServerEnv;
  start: (port?: number) => Promise<number>;
  close: () => Promise<void>;
}

export function createGameServer(
  options: CreateGameServerOptions = {},
): GameServerInstance {
  const env = options.env ?? loadEnv();
  const supabaseAdmin =
    options.supabaseAdmin !== undefined
      ? options.supabaseAdmin
      : createSupabaseAdminClient(env);

  const app = Fastify({ logger: false });
  const startedAt = Date.now();

  let io!: GameIoServer;

  const roomManager = new RoomManager({
    botDelayScale: options.botDelayScale,
    disconnectGraceMs: options.disconnectGraceMs,
    roundEndAutoAdvanceMs: options.roundEndAutoAdvanceMs,
    onStateChange: (roomCode, state) => {
      if (io) {
        broadcastSanitizedState(io, roomCode, state);
      }
    },
    onFx: (roomCode, fx) => {
      if (io) {
        broadcastFx(io, roomCode, fx);
      }
    },
    onMatchEnd: async (_roomCode, state, matchStartedAt) => {
      await persistMatchResult({
        supabaseAdmin,
        state,
        startedAt: matchStartedAt,
      });
    },
  });

  if (options.startCleanupTimer !== false) {
    roomManager.startCleanupTimer();
  }

  app.get('/health', async (_request, reply) => {
    return reply.status(200).send({
      status: 'ok',
      uptime: Math.floor((Date.now() - startedAt) / 1000),
      roomsCount: roomManager.getRoomCount(),
    });
  });

  io = new SocketIOServer(app.server, {
    cors: {
      origin: env.corsOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  }) as GameIoServer;

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const user = await authenticateSocketToken(token, {
        env,
        supabaseAdmin,
      });
      socket.data.userId = user.userId;
      socket.data.profile = user.profile;
      next();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Authentication failed';
      next(new Error(message));
    }
  });

  registerSocketHandlers(io, {
    roomManager,
    env,
    supabaseAdmin,
  });

  let closed = false;

  const start = async (port: number = env.port): Promise<number> => {
    await app.listen({ port, host: '0.0.0.0' });
    const address = app.server.address();
    if (typeof address === 'object' && address !== null) {
      return address.port;
    }
    return port;
  };

  const close = async (): Promise<void> => {
    if (closed) {
      return;
    }
    closed = true;
    roomManager.dispose();
    await io.close();
    await app.close();
  };

  return {
    app,
    io,
    roomManager,
    env,
    start,
    close,
  };
}

function isMainEntrypoint(): boolean {
  if (!process.argv[1]) {
    return false;
  }
  try {
    const argvHref = pathToFileURL(realpathSync(process.argv[1])).href;
    return import.meta.url === argvHref;
  } catch {
    return false;
  }
}

if (isMainEntrypoint() && process.env.NODE_ENV !== 'test') {
  const env = loadEnv();
  assertProductionEnv(env);
  const server = createGameServer({ env });

  const shutdown = async (signal: string) => {
    console.info(`[game-server] Received ${signal}, shutting down...`);
    await server.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  server
    .start(env.port)
    .then((boundPort) => {
      console.info(
        `[game-server] Listening on 0.0.0.0:${boundPort} (env=${env.nodeEnv})`,
      );
    })
    .catch((err) => {
      console.error('[game-server] Failed to start:', err);
      process.exit(1);
    });
}
