import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiUrl, SOCKET_URL } from '../config/api';
import type { Direction } from '../types/game';

export interface GlobalChatMessage {
  id: string;
  channel: 'global' | 'private' | 'server';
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
  team?: 'A' | 'B' | null;
  activeTeam?: { speciesId: string; level: number }[];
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

export type LiveNotification =
  | {
      id: string;
      kind: 'friend_request';
      requestId: string;
      fromUserId: string;
      fromName: string;
      fromCode: string;
      level: number;
    }
  | {
      id: string;
      kind: 'map_invite';
      inviteId: string;
      fromUserId: string;
      fromName: string;
      fromCode: string;
      serverId: string;
      serverName: string;
      mapKey: string;
      areaName: string;
      x: number;
      y: number;
    }
  | {
      id: string;
      kind: 'pvp_challenge';
      challengeId: string;
      fromUserId: string;
      fromName: string;
      fromCode: string;
      level: number;
      mapKey: string;
      enemies: { speciesId: string; level: number }[];
    }
  | {
      id: string;
      kind: 'info';
      text: string;
    };

export interface PvpMonSnapshot {
  uid: string;
  speciesId: string;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  atkStage: number;
  defStage: number;
  moveIds: string[];
  isUpgraded: boolean;
}

export interface PvpActionInput {
  type: 'move' | 'switch' | 'item' | 'run';
  moveId?: string;
  switchIndex?: number;
  itemId?: string;
  itemName?: string;
  healAmount?: number;
}

export interface PvpTurnEvent {
  kind: 'move' | 'switch' | 'heal' | 'faint' | 'end';
  actorUserId: string;
  targetUserId?: string;
  moveId?: string;
  moveName?: string;
  damage?: number;
  superEff?: boolean;
  missed?: boolean;
  statText?: string;
  healAmount?: number;
  newHp?: number;
  newActiveIndex?: number;
  text: string;
}

export interface PvpRoomRules {
  useMainLevel: boolean;
  hpMode: 'default' | '100' | '200' | '500' | 'double';
  maxRitmons: 1 | 2 | 3 | 6;
  allowItems: boolean;
}

export interface PvpPerspectiveView {
  duelId: string;
  mode: 'arena' | 'overworld';
  mapKey: string;
  turn: number;
  status: 'active' | 'ended';
  winnerUserId: string | null;
  youUserId: string;
  opponentUserId: string;
  opponentName: string;
  youTeam: PvpMonSnapshot[];
  youActiveIdx: number;
  opponentTeam: PvpMonSnapshot[];
  opponentActiveIdx: number;
  waitingForOpponent: boolean;
  opponentLockedIn: boolean;
  rules?: PvpRoomRules;
}

export type IncomingPvpStart = PvpPerspectiveView;

export interface HeadChatBubble {
  id: string;
  text: string;
  channel: 'global' | 'server';
  expiresAt: number;
}

export interface RoomRoundUpdatePayload {
  room: {
    code: string;
    status: 'lobby' | 'in_progress' | 'completed';
    arenaMapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p';
    currentRound: number;
    teamAScore: number;
    teamBScore: number;
    eliminatedUserIds?: string[];
    winnerTeam: 'A' | 'B' | 'DRAW' | null;
    winnerUserId: string | null;
    settings: { roomName: string; mode: '1v1' | '2v2' | '4v4' | '20p'; totalRounds: number };
    leaderboard: {
      rank: number;
      userId: string;
      displayName: string;
      playerCode: string;
      team: 'A' | 'B';
      wins: number;
      losses: number;
      points: number;
    }[];
    spawnsByUserId: Record<string, { x: number; y: number; facing: Direction }>;
  };
  roundAdvanced: boolean;
  matchCompleted: boolean;
  roundWinnerName: string;
  roundWinnerTeam: 'A' | 'B';
}

export function useGlobalChat(
  token: string | null,
  isOpen: boolean,
  onPvpStart?: (payload: IncomingPvpStart) => void,
  myProfile?: { userId: string; displayName: string; playerCode: string },
  onRoomRoundUpdate?: (payload: RoomRoundUpdatePayload) => void,
  onAdminSaveSync?: (save: Record<string, unknown>, notice?: string) => void,
  onAdminKicked?: (reason: string) => void
) {
  const [messages, setMessages] = useState<GlobalChatMessage[]>([]);
  const [serverMessages, setServerMessages] = useState<GlobalChatMessage[]>([]);
  const [dmMessages, setDmMessages] = useState<Record<string, GlobalChatMessage[]>>({});
  const [onlineCount, setOnlineCount] = useState(1);
  const [connected, setConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadDmCount, setUnreadDmCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [worldServerInfo, setWorldServerInfo] = useState<WorldServerInfo | null>(null);
  const [notifications, setNotifications] = useState<LiveNotification[]>([]);
  const [pvpLiveState, setPvpLiveState] = useState<PvpPerspectiveView | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const remotePlayersRef = useRef<LiveWorldPlayer[]>([]);
  const chatBubblesRef = useRef<Record<string, HeadChatBubble>>({});
  const onWorldJoinedCbRef = useRef<((info: WorldServerInfo) => void) | null>(null);
  const onPvpStartRef = useRef(onPvpStart);
  onPvpStartRef.current = onPvpStart;
  const onRoomRoundUpdateRef = useRef(onRoomRoundUpdate);
  onRoomRoundUpdateRef.current = onRoomRoundUpdate;
  const onAdminSaveSyncRef = useRef(onAdminSaveSync);
  onAdminSaveSyncRef.current = onAdminSaveSync;
  const onAdminKickedRef = useRef(onAdminKicked);
  onAdminKickedRef.current = onAdminKicked;
  const onPvpTurnResolvedRef = useRef<((payload: { state: PvpPerspectiveView; events: PvpTurnEvent[] }) => void) | null>(null);
  const myProfileRef = useRef(myProfile);
  myProfileRef.current = myProfile;
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const pushNotification = useCallback((n: LiveNotification) => {
    setNotifications((prev) => [...prev.filter((x) => x.id !== n.id).slice(-5), n]);
    if (n.kind === 'info') {
      window.setTimeout(() => {
        setNotifications((prev) => prev.filter((x) => x.id !== n.id));
      }, 4200);
    }
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((x) => x.id !== id));
  }, []);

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
      setServerMessages([]);
      setDmMessages({});
      setNotifications([]);
      return;
    }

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
      if (msg.senderId && msg.body) {
        chatBubblesRef.current[msg.senderId] = {
          id: msg.id,
          text: msg.body.slice(0, 72),
          channel: 'global',
          expiresAt: Date.now() + 6000,
        };
      }
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        // Replace matching optimistic message sent within the last 6s so there are ZERO duplicates!
        const optIdx = prev.findIndex(
          (m) =>
            m.id.startsWith('opt_') &&
            m.senderId === msg.senderId &&
            m.body === msg.body &&
            Math.abs(Date.now() - new Date(m.createdAt).getTime()) < 6000
        );
        if (optIdx >= 0) {
          const copy = [...prev];
          copy[optIdx] = msg;
          return copy;
        }
        return [...prev.slice(-199), msg];
      });
      if (!isOpenRef.current && msg.senderId !== myProfileRef.current?.userId) {
        setUnreadCount((c) => Math.min(99, c + 1));
      }
    });

    socket.on('server_chat:message', (msg: GlobalChatMessage) => {
      const normalized = { ...msg, channel: 'server' as const };
      if (msg.senderId && msg.body) {
        chatBubblesRef.current[msg.senderId] = {
          id: msg.id,
          text: msg.body.slice(0, 72),
          channel: 'server',
          expiresAt: Date.now() + 6000,
        };
      }
      setServerMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const optIdx = prev.findIndex(
          (m) =>
            m.id.startsWith('opt_') &&
            m.senderId === msg.senderId &&
            m.body === msg.body &&
            Math.abs(Date.now() - new Date(m.createdAt).getTime()) < 6000
        );
        if (optIdx >= 0) {
          const copy = [...prev];
          copy[optIdx] = normalized;
          return copy;
        }
        return [...prev.slice(-79), normalized];
      });
      if (!isOpenRef.current && msg.senderId !== myProfileRef.current?.userId) {
        setUnreadCount((c) => Math.min(99, c + 1));
      }
    });

    socket.on('dm:message', (msg: GlobalChatMessage) => {
      setDmMessages((prev) => {
        const next = { ...prev };
        for (const key of [msg.senderId, msg.targetUserId].filter((x): x is string => Boolean(x))) {
          const list = next[key] ?? [];
          if (list.some((m) => m.id === msg.id)) continue;
          const optIdx = list.findIndex(
            (m) =>
              m.id.startsWith('opt_') &&
              m.senderId === msg.senderId &&
              m.body === msg.body &&
              Math.abs(Date.now() - new Date(m.createdAt).getTime()) < 6000
          );
          if (optIdx >= 0) {
            const copy = [...list];
            copy[optIdx] = msg;
            next[key] = copy;
          } else {
            next[key] = [...list.slice(-119), msg];
          }
        }
        return next;
      });
      if (!isOpenRef.current && msg.senderId !== myProfileRef.current?.userId) {
        setUnreadDmCount((c) => Math.min(99, c + 1));
      }
    });

    socket.on('chat:error', (payload: { error?: string }) => {
      if (payload?.error) {
        setErrorMsg(payload.error);
        window.setTimeout(() => setErrorMsg(null), 2600);
      }
    });

    // ==================== LIVE NOTIFICATIONS & PVP ====================
    socket.on(
      'notify:friend_request',
      (p: { requestId: string; fromUserId: string; fromName: string; fromCode: string; level: number }) => {
        pushNotification({
          id: `fr_${p.requestId}`,
          kind: 'friend_request',
          ...p,
        });
      }
    );

    socket.on('notify:friend_accepted', (p: { fromName: string }) => {
      pushNotification({
        id: `fa_${Date.now()}`,
        kind: 'info',
        text: `👥 ${p.fromName} accepted your Friend Request!`,
      });
    });

    socket.on(
      'notify:map_invite',
      (p: {
        inviteId: string;
        fromUserId: string;
        fromName: string;
        fromCode: string;
        serverId: string;
        serverName: string;
        mapKey: string;
        areaName: string;
        x: number;
        y: number;
      }) => {
        pushNotification({
          id: `inv_${p.inviteId}`,
          kind: 'map_invite',
          ...p,
        });
      }
    );

    socket.on(
      'notify:pvp_challenge',
      (p: {
        challengeId: string;
        fromUserId: string;
        fromName: string;
        fromCode: string;
        level: number;
        mapKey: string;
        enemies: { speciesId: string; level: number }[];
      }) => {
        pushNotification({
          id: `pvp_${p.challengeId}`,
          kind: 'pvp_challenge',
          ...p,
        });
      }
    );

    socket.on('notify:info', (p: { text?: string }) => {
      if (p?.text) pushNotification({ id: `info_${Date.now()}`, kind: 'info', text: p.text });
    });

    socket.on('pvp:start', (payload: IncomingPvpStart) => {
      setPvpLiveState(payload);
      onPvpStartRef.current?.(payload);
    });

    socket.on('pvp:state', (view: PvpPerspectiveView) => {
      setPvpLiveState(view);
    });

    socket.on('pvp:turn_resolved', (payload: { state: PvpPerspectiveView; events: PvpTurnEvent[] }) => {
      setPvpLiveState(payload.state);
      onPvpTurnResolvedRef.current?.(payload);
    });

    socket.on('room:round_update', (payload: RoomRoundUpdatePayload) => {
      onRoomRoundUpdateRef.current?.(payload);
    });

    socket.on('chat:deleted', (payload: { channel?: 'global' | 'server'; id?: string }) => {
      if (!payload?.id) return;
      if (payload.channel === 'server') {
        setServerMessages((prev) => prev.filter((m) => m.id !== payload.id));
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== payload.id));
      }
      for (const [uid, b] of Object.entries(chatBubblesRef.current)) {
        if (b.id === payload.id) delete chatBubblesRef.current[uid];
      }
    });

    socket.on('admin:save_sync', (payload: { save?: Record<string, unknown>; notice?: string }) => {
      if (payload?.save) onAdminSaveSyncRef.current?.(payload.save, payload.notice);
    });

    socket.on('admin:kicked', (payload: { reason?: string }) => {
      onAdminKickedRef.current?.(payload?.reason || 'You have been banned by Admin.');
    });

    // ==================== 12-PLAYER OPEN-WORLD LIVE SERVER EVENTS ====================
    socket.on(
      'world:joined',
      (payload: WorldServerInfo & { players?: LiveWorldPlayer[]; serverChatHistory?: GlobalChatMessage[] }) => {
        const info: WorldServerInfo = {
          serverId: payload.serverId,
          serverName: payload.serverName,
          count: payload.count,
          maxPlayers: payload.maxPlayers,
          slotIndex: payload.slotIndex,
          assignedSpawn: payload.assignedSpawn,
        };
        setWorldServerInfo(info);
        if (Array.isArray(payload.players)) remotePlayersRef.current = payload.players;
        if (Array.isArray(payload.serverChatHistory)) {
          setServerMessages(payload.serverChatHistory.map((m) => ({ ...m, channel: 'server' as const })));
        }
        if (onWorldJoinedCbRef.current) {
          const cb = onWorldJoinedCbRef.current;
          onWorldJoinedCbRef.current = null;
          cb(info);
        }
      }
    );

    socket.on(
      'world:players',
      (payload: { serverId?: string; serverName?: string; count?: number; maxPlayers?: number; players?: LiveWorldPlayer[] }) => {
        if (Array.isArray(payload.players)) remotePlayersRef.current = payload.players;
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
      if (idx >= 0) list[idx] = moved;
      else list.push(moved);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      remotePlayersRef.current = [];
    };
  }, [pushNotification, token]);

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
        preferredServerId?: string;
        arenaRoomCode?: string;
        team?: 'A' | 'B' | null;
        activeTeam?: { speciesId: string; level: number }[];
      },
      onJoined?: (info: WorldServerInfo) => void
    ) => {
      if (onJoined) onWorldJoinedCbRef.current = onJoined;
      const sock = socketRef.current;
      if (sock?.connected) sock.emit('world:join', payload);
      else if (sock) sock.once('connect', () => sock.emit('world:join', payload));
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
      team?: 'A' | 'B' | null;
      activeTeam?: { speciesId: string; level: number }[];
    }) => {
      if (socketRef.current?.connected) socketRef.current.emit('world:move', payload);
    },
    []
  );

  const leaveWorld = useCallback(() => {
    if (socketRef.current?.connected) socketRef.current.emit('world:leave');
    remotePlayersRef.current = [];
    setWorldServerInfo(null);
    setServerMessages([]);
  }, []);

  const sendMessage = useCallback(
    async (
      body: string,
      sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null
    ) => {
      const text = body.trim().slice(0, 240);
      if (!text) return;

      // 0ms instant optimistic display in Global Chat!
      const me = myProfileRef.current;
      if (me?.userId) {
        const optMsg: GlobalChatMessage = {
          id: `opt_g_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          channel: 'global',
          senderId: me.userId,
          senderName: me.displayName,
          senderCode: me.playerCode,
          body: text,
          sharedLocation: sharedLocation ?? null,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev.slice(-199), optMsg]);
        chatBubblesRef.current[me.userId] = {
          id: optMsg.id,
          text: text.slice(0, 72),
          channel: 'global',
          expiresAt: Date.now() + 6000,
        };
      }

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
              setMessages((prev) => {
                const optIdx = prev.findIndex((m) => m.id.startsWith('opt_') && m.body === data.message!.body);
                if (optIdx >= 0) {
                  const copy = [...prev];
                  copy[optIdx] = data.message!;
                  return copy;
                }
                return prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!];
              });
            }
          }
        } catch {
          setErrorMsg('Cannot reach chat server.');
        }
      }
    },
    [token]
  );

  const sendServerMessage = useCallback(
    (body: string, sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null) => {
      const text = body.trim().slice(0, 240);
      if (!text) return;
      const me = myProfileRef.current;
      if (me?.userId) {
        const optMsg: GlobalChatMessage = {
          id: `opt_s_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          channel: 'server',
          senderId: me.userId,
          senderName: me.displayName,
          senderCode: me.playerCode,
          body: text,
          sharedLocation: sharedLocation ?? null,
          createdAt: new Date().toISOString(),
        };
        setServerMessages((prev) => [...prev.slice(-79), optMsg]);
        chatBubblesRef.current[me.userId] = {
          id: optMsg.id,
          text: text.slice(0, 72),
          channel: 'server',
          expiresAt: Date.now() + 6000,
        };
      }
      if (socketRef.current?.connected) {
        socketRef.current.emit('server_chat:send', { body: text, sharedLocation: sharedLocation ?? null });
      }
    },
    []
  );

  const sendWorldInvite = useCallback(
    (payload: { targetUserId: string; mapKey: string; areaName: string; x: number; y: number }) => {
      if (socketRef.current?.connected) {
        socketRef.current.emit('world:invite', payload);
      }
    },
    []
  );

  const sendPvpChallenge = useCallback(
    (payload: {
      targetUserId: string;
      mode: 'overworld' | 'arena';
      mapKey: string;
      roomCode?: string;
      enemies: { speciesId: string; level: number }[];
    }) => {
      if (socketRef.current?.connected) {
        socketRef.current.emit('pvp:challenge', payload);
      }
    },
    []
  );

  const respondPvpChallenge = useCallback(
    (payload: {
      challengerId: string;
      challengerName: string;
      challengerEnemies: { speciesId: string; level: number }[];
      myEnemies: { speciesId: string; level: number }[];
      mapKey: string;
      accept: boolean;
    }) => {
      if (socketRef.current?.connected) {
        socketRef.current.emit('pvp:respond', payload);
      }
    },
    []
  );

  const sendPvpAction = useCallback((duelId: string, action: PvpActionInput) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('pvp:action', { duelId, action });
    }
  }, []);

  const registerPvpTurnListener = useCallback(
    (cb: ((payload: { state: PvpPerspectiveView; events: PvpTurnEvent[] }) => void) | null) => {
      onPvpTurnResolvedRef.current = cb;
    },
    []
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

      // 0ms instant optimistic display in Direct Chat!
      const me = myProfileRef.current;
      if (me?.userId) {
        const optMsg: GlobalChatMessage = {
          id: `opt_d_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          channel: 'private',
          senderId: me.userId,
          senderName: me.displayName,
          senderCode: me.playerCode,
          targetUserId,
          body: text,
          sharedLocation: sharedLocation ?? null,
          createdAt: new Date().toISOString(),
        };
        setDmMessages((prev) => ({
          ...prev,
          [targetUserId]: [...(prev[targetUserId] ?? []).slice(-119), optMsg],
        }));
      }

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

  const deleteChatMessage = useCallback(
    async (channel: 'global' | 'server', id: string) => {
      if (!token || !id) return;
      if (channel === 'server') setServerMessages((prev) => prev.filter((m) => m.id !== id));
      else setMessages((prev) => prev.filter((m) => m.id !== id));
      await fetch(apiUrl(`/api/admin/chat/${channel}/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    },
    [token]
  );

  return {
    messages,
    serverMessages,
    dmMessages,
    onlineCount,
    connected,
    unreadCount,
    unreadDmCount,
    errorMsg,
    worldServerInfo,
    remotePlayersRef,
    chatBubblesRef,
    notifications,
    pushNotification,
    dismissNotification,
    joinWorld,
    emitWorldMove,
    leaveWorld,
    sendMessage,
    sendServerMessage,
    deleteChatMessage,
    sendWorldInvite,
    sendPvpChallenge,
    respondPvpChallenge,
    sendPvpAction,
    registerPvpTurnListener,
    pvpLiveState,
    loadDirectThread,
    sendDirectMessage,
  };
}
