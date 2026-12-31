(function () {
  if (typeof window === "undefined" || document.getElementById("shd-chat-root")) return;
  if (window.location.pathname.startsWith("/admin") || window.location.pathname.startsWith("/shd-ops-portal")) {
    return;
  }

  var style = document.createElement("style");
  style.textContent = [
    "#shd-chat-root{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:85;font-family:inherit;}",
    "#shd-chat-launcher{width:56px;height:56px;border-radius:999px;border:2px solid #eab308;background:#0f172a;color:#ffcc00;display:grid;place-items:center;cursor:pointer;box-shadow:0 10px 26px rgba(15,23,42,0.28);transition:transform .18s ease,opacity .18s ease;}",
    "#shd-chat-launcher:hover{transform:translateY(-2px);}",
    "#shd-chat-launcher:focus-visible,#shd-chat-close:focus-visible,#shd-chat-send:focus-visible,.shd-chip:focus-visible,#shd-chat-input:focus-visible{outline:2px solid #2563eb;outline-offset:2px;}",
    "#shd-chat-panel{position:fixed;right:16px;bottom:calc(82px + env(safe-area-inset-bottom,0px));width:min(380px,calc(100vw - 24px));max-height:92svh;height:540px;border-radius:18px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;box-shadow:0 24px 48px -12px rgba(15,23,42,0.3);display:none;flex-direction:column;overflow:hidden;transform:translateY(14px);opacity:0;transition:transform .22s cubic-bezier(.22,1,.36,1),opacity .22s ease;}",
    "#shd-chat-panel.open{display:flex;transform:translateY(0);opacity:1;}",
    "@media(max-width:640px){#shd-chat-panel{right:8px;left:8px;width:auto;bottom:calc(8px + env(safe-area-inset-bottom,0px));height:82svh;max-height:92svh;}}",
    "html[data-theme='dark'] #shd-chat-panel{background:#111827;color:#f8fafc;border-color:#1e293b;}",
    ".shd-chat-head{background:linear-gradient(135deg,#0b1120 0%,#172554 100%);color:#ffffff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-shrink:0;}",
    ".shd-chat-avatar{width:34px;height:34px;border-radius:999px;background:#ffcc00;color:#0b1120;display:grid;place-items:center;font-weight:800;flex-shrink:0;}",
    "#shd-chat-close{width:32px;height:32px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.1);color:#fff;cursor:pointer;display:grid;place-items:center;font-size:16px;flex-shrink:0;}",
    "#shd-chat-msgs{flex:1;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:14px;display:flex;flex-direction:column;gap:10px;min-width:0;}",
    ".shd-msg{max-width:86%;padding:10px 12px;border-radius:14px;font-size:0.86rem;line-height:1.45;word-wrap:break-word;overflow-wrap:break-word;}",
    ".shd-msg-user{align-self:flex-end;background:#0f172a;color:#ffffff;border-bottom-right-radius:4px;}",
    "html[data-theme='dark'] .shd-msg-user{background:#ffcc00;color:#0b1120;}",
    ".shd-msg-bot{align-self:flex-start;background:#f1f5f9;color:#0f172a;border:1px solid #e2e8f0;border-bottom-left-radius:4px;}",
    "html[data-theme='dark'] .shd-msg-bot{background:#1e293b;color:#f8fafc;border-color:#334155;}",
    ".shd-msg-bot a{color:#2563eb;text-decoration:underline;font-weight:600;}",
    "html[data-theme='dark'] .shd-msg-bot a{color:#93c5fd;}",
    ".shd-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;}",
    ".shd-chip{border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;border-radius:999px;padding:6px 11px;font-size:0.76rem;font-weight:600;cursor:pointer;white-space:nowrap;}",
    "html[data-theme='dark'] .shd-chip{background:#0f172a;color:#f8fafc;border-color:#334155;}",
    ".shd-typing{display:inline-flex;gap:4px;align-items:center;padding:4px 2px;}",
    ".shd-typing span{width:6px;height:6px;border-radius:999px;background:#64748b;animation:shdDot 1s infinite ease-in-out;}",
    ".shd-typing span:nth-child(2){animation-delay:.15s;}",
    ".shd-typing span:nth-child(3){animation-delay:.3s;}",
    "@keyframes shdDot{0%,80%,100%{opacity:.3;transform:translateY(0);}40%{opacity:1;transform:translateY(-3px);}}",
    ".shd-chat-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e2e8f0;background:#ffffff;flex-shrink:0;}",
    "html[data-theme='dark'] .shd-chat-form{background:#0f172a;border-top-color:#1e293b;}",
    "#shd-chat-input{flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:10px;padding:9px 11px;font-size:0.86rem;background:#f8fafc;color:#0f172a;}",
    "html[data-theme='dark'] #shd-chat-input{background:#1e293b;color:#f8fafc;border-color:#334155;}",
    "#shd-chat-send{border:none;border-radius:10px;background:#ffcc00;color:#0f172a;font-weight:700;font-size:0.84rem;padding:0 14px;cursor:pointer;white-space:nowrap;}",
    "#shd-chat-send:disabled{opacity:.6;cursor:not-allowed;}"
  ].join("\n");
  document.head.appendChild(style);

  var root = document.createElement("div");
  root.id = "shd-chat-root";
  root.innerHTML = [
    '<div id="shd-chat-panel" role="dialog" aria-label="Ask Bot Support Chat">',
    '  <div class="shd-chat-head">',
    '    <div style="display:flex;align-items:center;gap:10px;min-width:0;">',
    '      <div class="shd-chat-avatar" aria-hidden="true">',
    '        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>',
    "      </div>",
    '      <div style="min-width:0;">',
    '        <div style="font-weight:800;font-size:0.94rem;">SwiftCare · Ask Bot</div>',
    '        <div id="shd-chat-status" style="font-size:0.74rem;color:#cbd5e1;">Order tracking &amp; 24/7 support</div>',
    "      </div>",
    "    </div>",
    '    <button type="button" id="shd-chat-close" aria-label="Close chat">&times;</button>',
    "  </div>",
    '  <div id="shd-chat-msgs"></div>',
    '  <form id="shd-chat-form" class="shd-chat-form">',
    '    <input id="shd-chat-input" type="text" placeholder="Ask about orders, prices, wallet..." maxlength="1000" autocomplete="off" />',
    '    <button id="shd-chat-send" type="submit">Send</button>',
    "  </form>",
    "</div>",
    '<button type="button" id="shd-chat-launcher" aria-label="Ask Bot Support">',
    '  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    "</button>"
  ].join("");
  document.body.appendChild(root);

  var panel = document.getElementById("shd-chat-panel");
  var launcher = document.getElementById("shd-chat-launcher");
  var closeBtn = document.getElementById("shd-chat-close");
  var msgsEl = document.getElementById("shd-chat-msgs");
  var form = document.getElementById("shd-chat-form");
  var input = document.getElementById("shd-chat-input");
  var sendBtn = document.getElementById("shd-chat-send");
  var statusEl = document.getElementById("shd-chat-status");

  var history = [];
  var isSending = false;

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSafeText(text) {
    var safe = escapeHtml(text || "");
    safe = safe.replace(
      /(https:\/\/wa\.me\/[0-9]+)/g,
      '<a href="$1" target="_blank" rel="noreferrer">$1</a>'
    );
    safe = safe.replace(/\n/g, "<br>");
    return safe;
  }

  function renderWelcome() {
    if (msgsEl.children.length > 0) return;
    var welcome = document.createElement("div");
    welcome.className = "shd-msg shd-msg-bot";
    welcome.innerHTML =
      "Hi! I'm <strong>SwiftCare</strong>. Ask me to track an order, check live prices, or help with your Wallet.";
    msgsEl.appendChild(welcome);

    var chipsWrap = document.createElement("div");
    chipsWrap.className = "shd-chips";
    var suggestions = [
      "Track my order",
      "Current prices",
      "Delivery speed",
      "How to use Wallet",
      "Contact support"
    ];
    suggestions.forEach(function (label) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "shd-chip";
      btn.textContent = label;
      btn.addEventListener("click", function () {
        sendMessage(label);
      });
      chipsWrap.appendChild(btn);
    });
    msgsEl.appendChild(chipsWrap);
  }

  function openChat() {
    renderWelcome();
    panel.classList.add("open");
    document.body.style.overflow = "hidden";
    setTimeout(function () {
      input.focus();
    }, 60);
  }

  function closeChat() {
    panel.classList.remove("open");
    document.body.style.overflow = "";
  }

  launcher.addEventListener("click", function () {
    if (panel.classList.contains("open")) closeChat();
    else openChat();
  });
  closeBtn.addEventListener("click", closeChat);

  async function sendMessage(text) {
    var clean = (text || "").trim();
    if (!clean || isSending) return;
    isSending = true;
    sendBtn.disabled = true;
    input.value = "";
    statusEl.textContent = "Typing...";

    var userBubble = document.createElement("div");
    userBubble.className = "shd-msg shd-msg-user";
    userBubble.textContent = clean;
    msgsEl.appendChild(userBubble);

    var botBubble = document.createElement("div");
    botBubble.className = "shd-msg shd-msg-bot";
    botBubble.innerHTML = '<div class="shd-typing"><span></span><span></span><span></span></div>';
    msgsEl.appendChild(botBubble);
    msgsEl.scrollTop = msgsEl.scrollHeight;

    history.push({ role: "user", content: clean });

    try {
      var res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-12) })
      });

      var fullReply = "";
      if (res.body && res.body.getReader) {
        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        while (true) {
          var chunk = await reader.read();
          if (chunk.done) break;
          fullReply += decoder.decode(chunk.value, { stream: true });
          botBubble.innerHTML = formatSafeText(fullReply);
          msgsEl.scrollTop = msgsEl.scrollHeight;
        }
      } else {
        fullReply = await res.text();
        botBubble.innerHTML = formatSafeText(fullReply);
      }

      if (!fullReply.trim()) {
        fullReply = "Please WhatsApp us at 0246309543 for immediate support.";
        botBubble.innerHTML = formatSafeText(fullReply);
      }
      history.push({ role: "assistant", content: fullReply });
    } catch {
      botBubble.innerHTML = formatSafeText(
        "Connection error. Please WhatsApp 0246309543 for instant help."
      );
    } finally {
      isSending = false;
      sendBtn.disabled = false;
      statusEl.textContent = "Order tracking & 24/7 support";
      msgsEl.scrollTop = msgsEl.scrollHeight;
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    sendMessage(input.value);
  });
})();

