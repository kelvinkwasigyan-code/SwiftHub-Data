"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = [
  "Track my order",
  "Current prices",
  "Delivery speed",
  "How to use Wallet",
  "Contact support",
];

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatSafeHtml(text: string): string {
  let safe = escapeHtml(text || "");
  safe = safe.replace(
    /(https:\/\/wa\.me\/[0-9]+)/g,
    '<a href="$1" target="_blank" rel="noreferrer">$1</a>'
  );
  safe = safe.replace(/\n/g, "<br>");
  return safe;
}

export function SwiftCareWidget() {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const msgsRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [mobileVp, setMobileVp] = useState<{ top: number; height: number } | null>(null);

  const hiddenRoute =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/shd-ops-portal") ||
    pathname.startsWith("/simonisswiftadmin");

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!open) {
      document.body.style.overflow = "";
      return;
    }

    document.body.style.overflow = "hidden";
    const updateViewport = () => {
      if (window.innerWidth > 640) {
        setMobileVp(null);
        return;
      }
      const vv = window.visualViewport;
      const vpH = vv ? vv.height : window.innerHeight;
      const vpTop = vv ? vv.offsetTop : 0;
      const h = Math.max(240, Math.round(vpH - 16));
      setMobileVp({ top: Math.round(vpTop + 8), height: h });
      if (msgsRef.current) {
        msgsRef.current.scrollTop = msgsRef.current.scrollHeight;
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", updateViewport);
    vv?.addEventListener("scroll", updateViewport);
    window.addEventListener("resize", updateViewport);

    return () => {
      document.body.style.overflow = "";
      vv?.removeEventListener("resize", updateViewport);
      vv?.removeEventListener("scroll", updateViewport);
      window.removeEventListener("resize", updateViewport);
    };
  }, [open]);

  useEffect(() => {
    if (msgsRef.current) {
      msgsRef.current.scrollTop = msgsRef.current.scrollHeight;
    }
  }, [messages, open]);

  if (hiddenRoute) return null;

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || sending) return;

    const nextHistory: ChatMessage[] = [
      ...messages,
      { role: "user", content: clean },
    ];
    setMessages([...nextHistory, { role: "assistant", content: "" }]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextHistory.slice(-12) }),
      });

      let fullReply = "";
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          fullReply += decoder.decode(chunk.value, { stream: true });
          const snapshot = fullReply;
          setMessages([...nextHistory, { role: "assistant", content: snapshot }]);
        }
      } else {
        fullReply = await res.text();
        setMessages([...nextHistory, { role: "assistant", content: fullReply }]);
      }

      if (!fullReply.trim()) {
        setMessages([
          ...nextHistory,
          {
            role: "assistant",
            content: "Please WhatsApp us at 0246309543 for immediate support.",
          },
        ]);
      }
    } catch {
      setMessages([
        ...nextHistory,
        {
          role: "assistant",
          content:
            "Connection error. Please WhatsApp 0246309543 for instant help.",
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div id="shd-chat-root">
      {open && (
        <div
          id="shd-chat-panel"
          className="open"
          role="dialog"
          aria-label="SwiftCare Support Chat"
          style={
            mobileVp
              ? {
                  top: `${mobileVp.top}px`,
                  bottom: "auto",
                  height: `${mobileVp.height}px`,
                  maxHeight: `${mobileVp.height}px`,
                }
              : undefined
          }
        >
          <div className="shd-chat-head">
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <div className="shd-chat-avatar" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 8V4H8" />
                  <rect width="16" height="12" x="4" y="8" rx="2" />
                  <path d="M2 14h2" />
                  <path d="M20 14h2" />
                  <path d="M15 13v2" />
                  <path d="M9 13v2" />
                </svg>
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: "0.94rem" }}>
                  SwiftCare · Ask Bot
                </div>
                <div style={{ fontSize: "0.74rem", color: "#cbd5e1" }}>
                  {sending ? "Typing..." : "Order tracking & 24/7 support"}
                </div>
              </div>
            </div>
            <button
              type="button"
              id="shd-chat-close"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </div>

          <div id="shd-chat-msgs" ref={msgsRef}>
            <div className="shd-msg shd-msg-bot">
              Hi! I&apos;m <strong>SwiftCare</strong>. Ask me to track an order,
              check live prices, or help with your Wallet.
            </div>

            {messages.length === 0 && (
              <div className="shd-chips">
                {SUGGESTIONS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    className="shd-chip"
                    onClick={() => sendMessage(label)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {messages.map((m, idx) =>
              m.role === "user" ? (
                <div key={idx} className="shd-msg shd-msg-user">
                  {m.content}
                </div>
              ) : (
                <div key={idx} className="shd-msg shd-msg-bot">
                  {m.content ? (
                    <span
                      dangerouslySetInnerHTML={{ __html: formatSafeHtml(m.content) }}
                    />
                  ) : (
                    <div className="shd-typing">
                      <span />
                      <span />
                      <span />
                    </div>
                  )}
                </div>
              )
            )}
          </div>

          <form
            id="shd-chat-form"
            className="shd-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
          >
            <input
              ref={inputRef}
              id="shd-chat-input"
              type="text"
              placeholder="Ask about orders, prices, wallet..."
              maxLength={1000}
              autoComplete="off"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onFocus={() => {
                const sync = () => {
                  if (window.innerWidth > 640) return;
                  const vv = window.visualViewport;
                  const vpH = vv ? vv.height : window.innerHeight;
                  const vpTop = vv ? vv.offsetTop : 0;
                  setMobileVp({
                    top: Math.round(vpTop + 8),
                    height: Math.max(220, Math.round(vpH - 16)),
                  });
                  if (msgsRef.current) {
                    msgsRef.current.scrollTop = msgsRef.current.scrollHeight;
                  }
                };
                requestAnimationFrame(sync);
                setTimeout(sync, 150);
                setTimeout(sync, 350);
              }}
            />
            <button id="shd-chat-send" type="submit" disabled={sending}>
              Send
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        id="shd-chat-launcher"
        aria-label="Ask SwiftCare Support"
        onClick={() => setOpen((v) => !v)}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 8V4H8" />
          <rect width="16" height="12" x="4" y="8" rx="2" />
          <path d="M2 14h2" />
          <path d="M20 14h2" />
          <path d="M15 13v2" />
          <path d="M9 13v2" />
        </svg>
      </button>
    </div>
  );
}

