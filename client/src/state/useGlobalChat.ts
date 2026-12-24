import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiUrl, SOCKET_URL } from '../config/api';
import type { Direction } from '../types/game';

export interface GlobalChatMessage {
  id: string;
  channel: 'global' | 'private';
  senderId: string;
  senderName: string;
  senderCode: string;
  targetUserId?: string | null;
  body: string;
  sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null;
  createdAt: string;
}

export interface VillageSpawnPoint {
  slotIndex: number;
  houseName: string;
  mapKey: string;
  regionName: string;
  x: number;
  y: number;
  facing: Direction;
}

export interface LiveWorldPlayer {
  socketId: string;
  userId: string;
  displayName: string;
  playerCode: string;
  outfitId: string;
  level: number;
  slotIndex: number;
  mapKey: string;
  x: number;
  y: number;
  facing: Direction;
  moving: boolean;
  running: boolean;
}

export interface WorldServerInfo {
  serverId: string;
  serverName: string;
  count: number;
  maxPlayers: number;
  slotIndex: number;
  assignedSpawn?: VillageSpawnPoint;
}

export function useGlobalChat(token: string | null, isOpen: boolean) {
  const [messages, setMessages] = useState<GlobalChatMessage[]>([]);
  const [dmMessages, setDmMessages] = useState<Record<string, GlobalChatMessage[]>>({});
  const [onlineCount, setOnlineCount] = useState(1);
  const [connected, setConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadDmCount, setUnreadDmCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [worldServerInfo, setWorldServerInfo] = useState<WorldServerInfo | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const remotePlayersRef = useRef<LiveWorldPlayer[]>([]);
  const onWorldJoinedCbRef = useRef<((info: WorldServerInfo) => void) | null>(null);
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      setUnreadDmCount(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!token) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      remotePlayersRef.current = [];
      setWorldServerInfo(null);
      setConnected(false);
      setMessages([]);
      setDmMessages({});
      return;
    }

    // Immediate REST load of all 7-day global messages so nothing is missed while socket handshakes!
    fetch(apiUrl('/api/chat/global'), { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { messages?: GlobalChatMessage[]; onlineCount?: number } | null) => {
        if (data?.messages) setMessages(data.messages);
        if (typeof data?.onlineCount === 'number') setOnlineCount(data.onlineCount);
      })
      .catch(() => {});

    const socket = io(SOCKET_URL, {
      path: '/socket.io',
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setErrorMsg(null);
    });

    socket.on('disconnect', () => {
      setConnected(false);
      remotePlayersRef.current = [];
    });

    socket.on('chat:history', (payload: { messages?: GlobalChatMessage[]; onlineCount?: number }) => {
      if (Array.isArray(payload?.messages)) setMessages(payload.messages);
      if (typeof payload?.onlineCount === 'number') setOnlineCount(payload.onlineCount);
    });

    socket.on('chat:online', (payload: { count?: number }) => {
      if (typeof payload?.count === 'number') setOnlineCount(payload.count);
    });

    socket.on('chat:message', (msg: GlobalChatMessage) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev.slice(-199), msg];
      });
      if (!isOpenRef.current) {
        setUnreadCount((c) => Math.min(99, c + 1));
      }
    });

    socket.on('dm:message', (msg: GlobalChatMessage) => {
      setDmMessages((prev) => {
        const next = { ...prev };
        for (const key of [msg.senderId, msg.targetUserId].filter((x): x is string => Boolean(x))) {
          const list = next[key] ?? [];
          if (!list.some((m) => m.id === msg.id)) {
            next[key] = [...list.slice(-119), msg];
          }
        }
        return next;
      });
      if (!isOpenRef.current) {
        setUnreadDmCount((c) => Math.min(99, c + 1));
      }
    });

    socket.on('chat:error', (payload: { error?: string }) => {
      if (payload?.error) {
        setErrorMsg(payload.error);
        window.setTimeout(() => setErrorMsg(null), 2600);
      }
    });

    // ==================== 12-PLAYER OPEN-WORLD LIVE SERVER EVENTS ====================
    socket.on('world:joined', (payload: WorldServerInfo & { players?: LiveWorldPlayer[] }) => {
      const info: WorldServerInfo = {
        serverId: payload.serverId,
        serverName: payload.serverName,
        count: payload.count,
        maxPlayers: payload.maxPlayers,
        slotIndex: payload.slotIndex,
        assignedSpawn: payload.assignedSpawn,
      };
      setWorldServerInfo(info);
      if (Array.isArray(payload.players)) {
        remotePlayersRef.current = payload.players;
      }
      if (onWorldJoinedCbRef.current) {
        const cb = onWorldJoinedCbRef.current;
        onWorldJoinedCbRef.current = null;
        cb(info);
      }
    });

    socket.on(
      'world:players',
      (payload: { serverId?: string; serverName?: string; count?: number; maxPlayers?: number; players?: LiveWorldPlayer[] }) => {
        if (Array.isArray(payload.players)) {
          remotePlayersRef.current = payload.players;
        }
        setWorldServerInfo((prev) => {
          if (!prev && !payload.serverId) return prev;
          return {
            serverId: payload.serverId ?? prev?.serverId ?? 'srv-1',
            serverName: payload.serverName ?? prev?.serverName ?? 'Server #1',
            count: typeof payload.count === 'number' ? payload.count : prev?.count ?? 1,
            maxPlayers: typeof payload.maxPlayers === 'number' ? payload.maxPlayers : prev?.maxPlayers ?? 12,
            slotIndex: prev?.slotIndex ?? 0,
            assignedSpawn: prev?.assignedSpawn,
          };
        });
      }
    );

    socket.on('world:player_moved', (moved: LiveWorldPlayer) => {
      if (!moved?.userId) return;
      const list = remotePlayersRef.current;
      const idx = list.findIndex((p) => p.userId === moved.userId);
      if (idx >= 0) {
        list[idx] = moved;
      } else {
        list.push(moved);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      remotePlayersRef.current = [];
    };
  }, [token]);

  const joinWorld = useCallback(
    (
      payload: {
        mapKey?: string;
        x?: number;
        y?: number;
        facing?: Direction;
        outfitId?: string;
        level?: number;
        displayName?: string;
        starterChosen?: boolean;
      },
      onJoined?: (info: WorldServerInfo) => void
    ) => {
      if (onJoined) onWorldJoinedCbRef.current = onJoined;
      const sock = socketRef.current;
      if (sock?.connected) {
        sock.emit('world:join', payload);
      } else if (sock) {
        sock.once('connect', () => sock.emit('world:join', payload));
      }
    },
    []
  );

  const emitWorldMove = useCallback(
    (payload: {
      mapKey: string;
      x: number;
      y: number;
      facing: Direction;
      moving: boolean;
      running: boolean;
      outfitId: string;
      level: number;
      displayName: string;
    }) => {
      if (socketRef.current?.connected) {
        socketRef.current.emit('world:move', payload);
      }
    },
    []
  );

  const leaveWorld = useCallback(() => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('world:leave');
    }
    remotePlayersRef.current = [];
    setWorldServerInfo(null);
  }, []);

  const sendMessage = useCallback(
    async (
      body: string,
      sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null
    ) => {
      const text = body.trim().slice(0, 240);
      if (!text) return;
      if (socketRef.current?.connected) {
        socketRef.current.emit('chat:send', { body: text, sharedLocation: sharedLocation ?? null });
        return;
      }
      if (token) {
        try {
          const res = await fetch(apiUrl('/api/chat/global'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ body: text, sharedLocation: sharedLocation ?? null }),
          });
          if (res.ok) {
            const data = (await res.json()) as { message?: GlobalChatMessage };
            if (data.message) {
              setMessages((prev) => (prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!]));
            }
          }
        } catch {
          setErrorMsg('Cannot reach chat server.');
        }
      }
    },
    [token]
  );

  const loadDirectThread = useCallback(
    async (partnerId: string) => {
      if (!token || !partnerId) return;
      try {
        const res = await fetch(apiUrl(`/api/chat/dm/${encodeURIComponent(partnerId)}`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { messages?: GlobalChatMessage[] };
          if (Array.isArray(data.messages)) {
            setDmMessages((prev) => ({ ...prev, [partnerId]: data.messages! }));
          }
        }
      } catch {
        // Ignore transient network errors
      }
    },
    [token]
  );

  const sendDirectMessage = useCallback(
    async (
      targetUserId: string,
      body: string,
      sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null
    ) => {
      const text = body.trim().slice(0, 240);
      if (!text || !targetUserId) return;
      if (socketRef.current?.connected) {
        socketRef.current.emit('dm:send', { targetUserId, body: text, sharedLocation: sharedLocation ?? null });
        return;
      }
      if (token) {
        try {
          const res = await fetch(apiUrl(`/api/chat/dm/${encodeURIComponent(targetUserId)}`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ body: text, sharedLocation: sharedLocation ?? null }),
          });
          if (res.ok) {
            const data = (await res.json()) as { message?: GlobalChatMessage };
            if (data.message) {
              setDmMessages((prev) => {
                const list = prev[targetUserId] ?? [];
                return list.some((m) => m.id === data.message!.id)
                  ? prev
                  : { ...prev, [targetUserId]: [...list, data.message!] };
              });
            }
          }
        } catch {
          setErrorMsg('Cannot send direct message.');
        }
      }
    },
    [token]
  );

  return {
    messages,
    dmMessages,
    onlineCount,
    connected,
    unreadCount: unreadCount + unreadDmCount,
    errorMsg,
    worldServerInfo,
    remotePlayersRef,
    joinWorld,
    emitWorldMove,
    leaveWorld,
    sendMessage,
    loadDirectThread,
    sendDirectMessage,
  };
}
