"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const QUICK_ACTIONS = [
  {
    prompt: "Track my order",
    title: "Track Order",
    desc: "Live delivery status",
    tone: "blue",
  },
  {
    prompt: "Current prices",
    title: "Live Prices",
    desc: "MTN, Telecel & AT",
    tone: "amber",
  },
  {
    prompt: "Delivery speed",
    title: "Delivery Speed",
    desc: "ETA & network health",
    tone: "emerald",
  },
  {
    prompt: "How to use Wallet",
    title: "Customer Wallet",
    desc: "Top up & instant pay",
    tone: "violet",
  },
] as const;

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
            <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: 0 }}>
              <div className="shd-chat-avatar" aria-hidden="true">
                <svg
                  width="19"
                  height="19"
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
                <span className="shd-online-dot" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontWeight: 800, fontSize: "0.96rem", letterSpacing: "-0.01em" }}>
                    SwiftCare
                  </span>
                  <span className="shd-ai-badge">AI Bot</span>
                </div>
                <div style={{ fontSize: "0.73rem", color: "#cbd5e1", marginTop: "1px" }}>
                  {sending ? "Typing a reply..." : "Online • 24/7 instant support"}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
              {messages.length > 0 && (
                <button
                  type="button"
                  className="shd-head-icon-btn"
                  aria-label="New conversation"
                  title="New conversation"
                  onClick={() => setMessages([])}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                id="shd-chat-close"
                aria-label="Close chat"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>
          </div>

          <div id="shd-chat-msgs" ref={msgsRef}>
            {messages.length === 0 ? (
              <div className="shd-welcome-wrap">
                <div className="shd-welcome-card">
                  <div className="shd-welcome-eyebrow">Swift Hub Support</div>
                  <h3 className="shd-welcome-title">How can we help you today?</h3>
                  <p className="shd-welcome-sub">
                    Ask anything about data bundles, order status, WAEC checkers, TV renewals, or your wallet.
                  </p>
                </div>

                <div className="shd-action-grid">
                  {QUICK_ACTIONS.map((item) => (
                    <button
                      key={item.prompt}
                      type="button"
                      className={`shd-action-card shd-tone-${item.tone}`}
                      onClick={() => sendMessage(item.prompt)}
                    >
                      <span className="shd-action-title">{item.title}</span>
                      <span className="shd-action-desc">{item.desc}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="shd-support-banner"
                  onClick={() => sendMessage("Contact support")}
                >
                  <div style={{ minWidth: 0, textAlign: "left" }}>
                    <div className="shd-support-title">Talk to Human Support</div>
                    <div className="shd-support-sub">WhatsApp &amp; Call • 0246309543</div>
                  </div>
                  <span className="shd-support-arrow" aria-hidden="true">→</span>
                </button>
              </div>
            ) : (
              <>
                <div className="shd-msg-group">
                  <div className="shd-msg-label">SwiftCare</div>
                  <div className="shd-msg shd-msg-bot">
                    Hi! I&apos;m <strong>SwiftCare</strong>. Ask me to track an order,
                    check live prices, or help with your Wallet.
                  </div>
                </div>

                {messages.map((m, idx) =>
                  m.role === "user" ? (
                    <div key={idx} className="shd-msg shd-msg-user">
                      {m.content}
                    </div>
                  ) : (
                    <div key={idx} className="shd-msg-group">
                      <div className="shd-msg-label">SwiftCare</div>
                      <div className="shd-msg shd-msg-bot">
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
                    </div>
                  )
                )}
              </>
            )}
          </div>

          <div className="shd-composer-wrap">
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
              <button
                id="shd-chat-send"
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
              >
                <span>Send</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </button>
            </form>
          </div>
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

