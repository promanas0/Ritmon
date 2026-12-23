import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiUrl, SOCKET_URL } from '../config/api';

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

export function useGlobalChat(token: string | null, isOpen: boolean) {
  const [messages, setMessages] = useState<GlobalChatMessage[]>([]);
  const [dmMessages, setDmMessages] = useState<Record<string, GlobalChatMessage[]>>({});
  const [onlineCount, setOnlineCount] = useState(1);
  const [connected, setConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadDmCount, setUnreadDmCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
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
        // Index under BOTH senderId and targetUserId so whichever partner thread is open updates immediately!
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

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token]);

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
    sendMessage,
    loadDirectThread,
    sendDirectMessage,
  };
}
