import { useEffect, useRef, useState } from 'react';
import { apiRequest, safeStorage } from '../api';

function getSessionId() {
  const saved = safeStorage.getItem('shree_help_chat_session');
  if (saved) return saved;

  const id = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  safeStorage.setItem('shree_help_chat_session', id);
  return id;
}

const css = `
.cw-fab-stack{position:fixed;right:20px;bottom:20px;display:flex;align-items:center;gap:12px;z-index:9999}
.cw-ig-btn{width:50px;height:50px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,#f58529 0%,#dd2a7b 52%,#8134af 82%,#515bd4 100%);color:#fff;box-shadow:0 6px 20px rgba(221,42,123,.38);border:2px solid #fff;text-decoration:none;transition:transform .22s cubic-bezier(.34,1.56,.64,1),box-shadow .22s}
.cw-ig-btn:hover{transform:translateY(-3px) scale(1.06);box-shadow:0 10px 26px rgba(221,42,123,.48)}
.cw-ig-btn:active{transform:scale(.94)}
.cw-btn{width:58px;height:58px;padding:0;border-radius:50%;border:2px solid #ff5200;background:#fff;color:#fff;font-size:26px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25);overflow:hidden;flex-shrink:0;transition:transform .22s cubic-bezier(.34,1.56,.64,1),box-shadow .22s}
.cw-btn:hover{transform:translateY(-3px) scale(1.05);box-shadow:0 10px 26px rgba(255,82,0,.34)}
.cw-btn:active{transform:scale(.94)}
.cw-btn-open{border:0;background:#ff5200}
.cw-launcher-img{display:block;width:100%;height:100%;object-fit:cover}
@keyframes cwPanelIn{from{opacity:0;transform:translateY(14px) scale(.95)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes cwMsgIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
.cw-panel{position:fixed;right:20px;bottom:92px;width:min(380px,calc(100vw - 24px));height:min(520px,calc(100dvh - 122px));background:#fff;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden;z-index:10000;font-family:'Plus Jakarta Sans',system-ui,sans-serif;transform-origin:bottom right;animation:cwPanelIn .26s cubic-bezier(.22,1,.36,1) both}
.cw-head{background:#fff7ed;color:#311b12;padding:14px 16px;font-weight:700;display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:1px solid #fed7aa}
.cw-agent-brand{display:flex;align-items:center;gap:10px;min-width:0}
.cw-agent-avatar{width:38px;height:38px;flex:0 0 38px;border-radius:50%;object-fit:cover;background:#fff;border:1px solid #fed7aa}
.cw-head small{display:block;font-weight:500;color:#9a3412;font-size:11.5px}
.cw-x{background:none;border:0;color:#311b12;font-size:22px;line-height:1;padding:4px 6px;cursor:pointer;flex-shrink:0;transition:transform .18s}
.cw-x:hover{transform:rotate(90deg)}
.cw-body{flex:1;overflow-y:auto;padding:14px;background:#fffaf6;display:flex;flex-direction:column;gap:8px}
.cw-msg{max-width:85%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-break:break-word;animation:cwMsgIn .22s cubic-bezier(.22,1,.36,1) both}
.cw-bot{background:#fff;border:1px solid #eadfd2;align-self:flex-start;color:#2a1a1a}
.cw-bot-row{width:100%;display:flex;align-items:flex-end;gap:6px;align-self:flex-start}
.cw-msg-avatar{width:26px;height:26px;flex:0 0 26px;border-radius:50%;object-fit:cover;background:#fff;border:1px solid #eadfd2}
.cw-bot-row .cw-msg{max-width:calc(100% - 32px)}
.cw-me{background:#ff5200;color:#fff;align-self:flex-end}
.cw-contact-links{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.cw-contact-link{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:999px;font-size:12px;font-weight:700;text-decoration:none;border:1px solid #fed7aa;background:#fff7ed;color:#9a3412;transition:transform .15s,background .15s}
.cw-contact-link:hover{transform:translateY(-1px);background:#ffedd5}
.cw-contact-link.ig{border-color:#fbcfe8;background:#fdf2f8;color:#9d174d}
.cw-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
.cw-chip{border:1px solid #ff5200;background:#fff;color:#9a3412;border-radius:999px;padding:6px 12px;font-size:13px;font-weight:600;cursor:pointer;transition:transform .16s cubic-bezier(.34,1.56,.64,1),background .16s,color .16s}
.cw-chip:hover{background:#ff5200;color:#fff;transform:translateY(-1px)}
.cw-chip:active{transform:scale(.95)}
.cw-form{display:flex;gap:8px;padding:10px;border-top:1px solid #eadfd2;background:#fff}
.cw-in{flex:1;min-width:0;border:1px solid #d9cbb9;border-radius:10px;padding:10px;font-size:14px;outline:none;transition:border-color .18s,box-shadow .18s}
.cw-in:focus{border-color:#ff5200;box-shadow:0 0 0 3px rgba(255,82,0,.1)}
.cw-send{background:#ff5200;border:0;border-radius:10px;padding:0 16px;font-weight:700;color:#fff;cursor:pointer;flex-shrink:0;transition:transform .16s,background .16s}
.cw-send:hover:not(:disabled){background:#e64a00;transform:translateY(-1px)}
.cw-send:active:not(:disabled){transform:scale(.95)}
.cw-send:disabled{opacity:.55;cursor:default}
@media(min-width:761px) and (max-width:1024px){
  .cw-panel{right:16px;bottom:86px;width:min(360px,calc(100vw - 32px));height:min(480px,calc(100dvh - 110px))}
}
@media(max-width:760px){
  .cw-fab-stack{right:14px;bottom:calc(76px + env(safe-area-inset-bottom));gap:10px;transition:bottom .18s ease}
  .cw-fab-stack.has-cart-bar{bottom:calc(132px + env(safe-area-inset-bottom))}
  .cw-ig-btn{width:46px;height:46px}
  .cw-btn{width:54px;height:54px}
  .cw-panel{left:10px;right:10px;bottom:calc(74px + env(safe-area-inset-bottom));width:auto;height:min(490px,calc(100dvh - 96px - env(safe-area-inset-bottom)));border-radius:18px}
}
@media(max-width:420px){
  .cw-head{padding:11px 13px}
  .cw-body{padding:10px}
  .cw-chip{font-size:12px;padding:6px 10px}
  .cw-send{padding:0 12px}
}
`;

const initialQuickReplies = [
  'About my order',
  'Cancel an order',
  'Contact support'
];

function InstagramGlyph() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function ChatWidget({ open: controlledOpen, onOpenChange, storeInfo, hasCartBar = false }) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = typeof controlledOpen === 'boolean' ? controlledOpen : localOpen;
  const setOpen = onOpenChange || setLocalOpen;
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [chips, setChips] = useState(initialQuickReplies);
  const [messages, setMessages] = useState([
    {
      from: 'bot',
      text: 'Namaste! Welcome to Radha Swami Sweets. Ask me about your order, request an order cancellation, or view our direct support contact details.'
    }
  ]);
  const sessionId = useRef(null);
  if (!sessionId.current) sessionId.current = getSessionId();
  const endRef = useRef(null);
  const started = useRef(false);

  const phones =
    Array.isArray(storeInfo?.contactPhones) && storeInfo.contactPhones.length
      ? storeInfo.contactPhones
      : ['9755310549', '9630093056'];
  const instagramHandle = storeInfo?.instagramHandle || '@radhaswamisweetsrewa';
  const instagramUrl =
    storeInfo?.instagramUrl || 'https://www.instagram.com/radhaswamisweetsrewa/';

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  useEffect(() => {
    if (!open || started.current) return;
    started.current = true;
    apiRequest('/api/chat/start', {
      method: 'POST',
      body: JSON.stringify({ sessionId: sessionId.current })
    })
      .then((data) => {
        if (data.sessionId) {
          sessionId.current = data.sessionId;
          safeStorage.setItem('shree_help_chat_session', data.sessionId);
        }
        if (data.reply) setMessages([{ from: 'bot', text: data.reply }]);
        setChips(data.quickReplies || []);
      })
      .catch((err) => {
        started.current = false;
        setMessages((current) => [
          ...current,
          { from: 'bot', text: `I could not connect to support: ${err.message}. You can call us on +91 ${phones[0]} or +91 ${phones[1] || phones[0]}.` }
        ]);
      });
  }, [open, phones]);

  async function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    setMessages((current) => [...current, { from: 'me', text: message }]);
    setInput('');
    setChips([]);
    setBusy(true);
    try {
      const data = await apiRequest('/api/chat/message', {
        method: 'POST',
        body: JSON.stringify({ sessionId: sessionId.current, message })
      });
      if (data.sessionId) {
        sessionId.current = data.sessionId;
        safeStorage.setItem('shree_help_chat_session', data.sessionId);
      }
      setMessages((current) => [
        ...current,
        { from: 'bot', text: data.reply || 'Sorry, something went wrong.' }
      ]);
      setChips(data.quickReplies || []);
    } catch (err) {
      setMessages((current) => [
        ...current,
        { from: 'bot', text: `I could not reach support: ${err.message}. Please call us directly on +91 ${phones[0]}.` }
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <style>{css}</style>
      {open && (
        <div className="cw-panel" role="dialog" aria-label="Radha Swami Sweets help chat">
          <div className="cw-head">
            <div className="cw-agent-brand">
              <img className="cw-agent-avatar" src="/agent-avatar.jpg" alt="" />
              <div>
                {storeInfo?.shopName || 'Radha Swami Sweets'} Help
                <small>About Order • Order Cancel • Support Desk</small>
              </div>
            </div>
            <button
              type="button"
              className="cw-x"
              onClick={() => setOpen(false)}
              aria-label="Close help chat"
            >
              ×
            </button>
          </div>
          <div className="cw-body" aria-live="polite">
            {messages.map((message, index) => {
              if (message.from === 'me') {
                return (
                  <div key={`${index}-${message.from}`} className="cw-msg cw-me">
                    {message.text}
                  </div>
                );
              }
              const hasSupportContact =
                message.text.includes('9755310549') ||
                message.text.includes('9630093056') ||
                message.text.includes('@radhaswamisweetsrewa');
              return (
                <div key={`${index}-${message.from}`} className="cw-bot-row">
                  <img className="cw-msg-avatar" src="/agent-avatar.jpg" alt="" />
                  <div className="cw-msg cw-bot">
                    <div>{message.text}</div>
                    {hasSupportContact && (
                      <div className="cw-contact-links">
                        {phones.map((num) => (
                          <a key={num} className="cw-contact-link" href={`tel:+91${num}`}>
                            📞 {num}
                          </a>
                        ))}
                        <a
                          className="cw-contact-link ig"
                          href={instagramUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          📸 {instagramHandle}
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {chips.length > 0 && (
              <div className="cw-chips">
                {chips.map((chip) => (
                  <button
                    type="button"
                    key={chip}
                    className="cw-chip"
                    disabled={busy}
                    onClick={() => send(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
            {busy && (
              <div className="cw-bot-row">
                <img className="cw-msg-avatar" src="/agent-avatar.jpg" alt="" />
                <div className="cw-msg cw-bot">One moment…</div>
              </div>
            )}
            <div ref={endRef} />
          </div>
          <form
            className="cw-form"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <input
              className="cw-in"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about your order or support…"
              maxLength={1000}
              aria-label="Message to help agent"
            />
            <button className="cw-send" type="submit" disabled={busy || !input.trim()}>
              Send
            </button>
          </form>
        </div>
      )}
      <div className={`cw-fab-stack ${hasCartBar ? 'has-cart-bar' : ''}`}>
        <a
          href={instagramUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="cw-ig-btn"
          aria-label={`Follow Radha Swami Sweets on Instagram ${instagramHandle}`}
          title={`Instagram ${instagramHandle}`}
        >
          <InstagramGlyph />
        </a>
        <button
          type="button"
          className={`cw-btn ${open ? 'cw-btn-open' : ''}`}
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Close help chat' : 'Open help chat'}
          title="Radha Swami Sweets Help"
        >
          {open ? '×' : <img className="cw-launcher-img" src="/agent-avatar.jpg" alt="" />}
        </button>
      </div>
    </>
  );
}
