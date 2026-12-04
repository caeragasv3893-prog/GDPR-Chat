"use strict";

const $ = (id) => document.getElementById(id);
const ui = Object.fromEntries([
  "status-dot", "connection-status", "reconnect", "privacy-members",
  "messages", "empty", "message-count", "scroll-area", "draft", "send",
  "composer", "feedback", "search", "search-panel", "search-toggle", "search-close",
  "privacy", "privacy-toggle", "privacy-close", "emoji-toggle", "emoji-picker",
  "reply-preview", "reply-author", "reply-text", "reply-close",
  "nav-settings", "chat-view", "settings-view", "channel", "font"
].map((id) => [id, $(id)]));

let token = null;
let generation = 0;
let pollTimer = null;
let sending = false;
let connecting = false;
let settingsOpen = false;
const pageAnimations = new Map();
let reply = null;
let reactionTarget = null;
let blockedCount = 0;
let pickerAnchor = null;
const panelAnimations = new WeakMap();
const reduceMotion = () => document.documentElement.dataset.reduceMotion === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches;
const messages = [];
let sensitiveDraft = [];
let menuTarget = null;
let menuInvoker = null;
let soundEnabled = false;
let audioContext = null;
let feedbackTimer = null;
// Pré-validação local. O servidor continua a ser a autoridade final.
// Correspondem aos padrões usados no detection.py original (incluindo Unicode).
const privacyPatterns = [
  { type: "E-mail", replacement: "[e-mail ocultado]", pattern: /[\p{L}\p{N}_.-]+@[\p{L}\p{N}_.-]+\.[\p{L}\p{N}_]+/gu },
  { type: "Telefone", replacement: "[telefone ocultado]", pattern: /(?<![\p{Nd}+])(?<!\p{Nd}[.\-])(?:\(?(?:\+|00)\s*[1-9](?:[\s().\-]*\p{Nd}){7,14}\)?|(?!\(?\p{Nd}{1,3}(?:\.\p{Nd}{1,3}){3}(?!\p{Nd}))\(?(?:351[\s().\-]*[23789](?:[\s().\-]*\p{Nd}){8}|\p{Nd}(?:[\s().\-]*\p{Nd}){9,10}|[23789](?:[\s().\-]*\p{Nd}){8})\)?)(?!\p{Nd}|[.\-]\p{Nd})/gu },
  { type: "Endereço IP", replacement: "[IP ocultado]", pattern: /(?<![\p{L}\p{N}_])(?:\p{Nd}{1,3}\.){3}\p{Nd}{1,3}(?![\p{L}\p{N}_])/gu }
];
function normalizeMessage(text) {
  return text.trim().replace(/[\r\n\t]+/g, " ");
}
function findSensitive(text) {
  const found = [];
  for (const rule of privacyPatterns) {
    for (const match of text.matchAll(rule.pattern)) {
      found.push({ start: match.index, end: match.index + match[0].length, type: rule.type, replacement: rule.replacement });
    }
  }
  return found.sort((a,b) => a.start-b.start || b.end-a.end);
}
function redactSensitive(text) {
  const spans = [];
  for (const match of findSensitive(text)) {
    const last = spans[spans.length-1];
    if (last && match.start < last.end) {
      last.end = Math.max(last.end, match.end);
      if (last.replacement !== match.replacement) last.replacement = "[dados ocultados]";
    } else spans.push({...match});
  }
  let result = "", cursor = 0;
  for (const span of spans) {
    result += text.slice(cursor, span.start) + span.replacement;
    cursor = span.end;
  }
  return result + text.slice(cursor);
}


const emojis = ["😀", "😂", "😊", "🤔", "😎", "😭", "👍", "👎", "❤️", "🔥", "🎉", "👏", "🙏", "✅", "👀", "🚀", "✨", "💯"];

async function request(route, body = {}, keepalive = false) {
  const res = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    keepalive
  });
  const result = await res.json();
  if (!res.ok) {
    const error = new Error(result.error || "Erro de ligação.");
    error.status = res.status;
    throw error;
  }
  return result;
}

function status(text, online = false) {
  ui["connection-status"].textContent = text;
  ui["status-dot"].classList.toggle("online", online);
  ui.reconnect.hidden = online || connecting;
  filterMessages();
  updateSend();
}
function members(count) {
  ui["privacy-members"].textContent = count;
}
function feedback(text = "") {
  clearTimeout(feedbackTimer);
  ui.feedback.hidden = !text;
  ui.feedback.textContent = text;
}
function blockedMotion() {
  if (reduceMotion() || !ui.composer.animate) return;
  ui.composer.animate([{transform:"translateX(0)"},{transform:"translateX(-4px)"},{transform:"translateX(4px)"},{transform:"translateX(-2px)"},{transform:"translateX(0)"}],{duration:280,easing:"ease-out"});
}
function temporaryFeedback(text) {
  feedback(text);
  feedbackTimer = setTimeout(() => feedback(), 2400);
}
let redactionConfirmation = null;
let redactionTimer = null;
function clearRedactionConfirmation() {
  clearTimeout(redactionTimer);
  redactionTimer = null;
  redactionConfirmation = null;
}
function confirmRedaction(text) {
  clearRedactionConfirmation();
  redactionConfirmation = text;
  redactionTimer = setTimeout(() => {
    clearRedactionConfirmation();
    updateSend();
  }, 2100);
}
function updatePrivacy(text) {
  const previous = sensitiveDraft.length > 0;
  sensitiveDraft = findSensitive(text);
  const detected = sensitiveDraft.length > 0;
  const panel = $("draft-privacy");
  if (detected || (redactionConfirmation !== null && redactionConfirmation !== text)) clearRedactionConfirmation();
  const confirmed = !detected && redactionConfirmation !== null;
  const wasConfirmed = panel.classList.contains("is-confirmed");
  const wasHidden = panel.hidden;
  const kinds = [...new Set(sensitiveDraft.map(item => item.type))];
  const title = confirmed ? "Dados ocultados" : "Dados pessoais detetados";
  const detail = confirmed ? "Os valores detetados foram substituídos." : detected ? kinds.join(" · ") + " — oculta antes de enviar." : "";
  // Keep the last visual state during exit, avoiding a warning/white flash.
  if (!detected && !confirmed) {
    ui.composer.classList.remove("has-sensitive","redaction-confirmed");
    ui.draft.setAttribute("aria-invalid","false");
    ui.draft.removeAttribute("aria-describedby");
    if (!wasHidden && !panel.classList.contains("privacy-exiting")) {
      panel.classList.add("privacy-exiting");
      animatePanel(panel, false, "fade");
    }
    return false;
  }
  if ($("draft-privacy-title").textContent !== title) $("draft-privacy-title").textContent = title;
  if ($("draft-privacy-types").textContent !== detail) $("draft-privacy-types").textContent = detail;
  panel.classList.toggle("is-confirmed", confirmed);
  $("redact-draft").hidden = !detected;
  ui.composer.classList.toggle("has-sensitive", detected);
  ui.composer.classList.toggle("redaction-confirmed", confirmed);
  ui.draft.setAttribute("aria-invalid", String(detected));
  if (detected || confirmed) ui.draft.setAttribute("aria-describedby", "draft-privacy-title draft-privacy-types");
  else ui.draft.removeAttribute("aria-describedby");
  if (wasHidden || panel.classList.contains("privacy-exiting")) animatePanel(panel, true, "fade");
  else if (wasConfirmed !== confirmed && confirmed && !reduceMotion()) {
    panel.querySelector(".draft-privacy-icon").animate([{transform:"scale(.9)"},{transform:"scale(1.06)",offset:.55},{transform:"scale(1)"}],{duration:340,easing:"cubic-bezier(.22,1,.36,1)"});
  }
  panel.classList.remove("privacy-exiting");
  panel.hidden = false;
  if (detected && !previous) playSound("blocked");
  return detected;
}
function updateSend() {
  const text = normalizeMessage(ui.draft.value);
  const bytes = new TextEncoder().encode(text).length;
  const detected = updatePrivacy(text);
  ui.send.disabled = !token || sending || !bytes || bytes > 4096 || detected;
  ui.send.title = detected ? "Oculta os dados pessoais antes de enviar" : "Enviar mensagem";
  $("draft-count").textContent = bytes + " / 4096 B";
  $("draft-count").classList.toggle("over-limit", bytes > 4096);
  $("draft-count").hidden = bytes < 3600;
  ui.send.classList.toggle("sending", sending);
  ui.send.setAttribute("aria-busy", String(sending));
  ui.draft.style.height = "auto";
  ui.draft.style.height = Math.min(160, Math.max(42, ui.draft.scrollHeight)) + "px";
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function action(name, label, fn) {
  const button = element("button", "icon-button");
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.append(icon(name));
  button.addEventListener("click", fn);
  return button;
}

async function copyMessage(text, button) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const field = element("textarea", "sr-only");
      field.value = text;
      document.body.append(field);
      field.select();
      let copied;
      try { copied = document.execCommand("copy"); } finally { field.remove(); }
      if (!copied) throw new Error("copy unavailable");
    }
    if (!button) { temporaryFeedback("Mensagem copiada."); return; }
    button.replaceChildren(icon("check"));
    button.title = "Copiado";
    button.setAttribute("aria-label", "Mensagem copiada");
    clearTimeout(button.copyTimer);
    button.copyTimer = setTimeout(() => {
      button.replaceChildren(icon("copy"));
      button.title = "Copiar mensagem";
      button.setAttribute("aria-label", "Copiar mensagem");
    }, 1100);
  } catch {
    feedback("Não foi possível copiar. Seleciona o texto e usa Ctrl+C.");
  }
}

function filterMessages() {
  const search = ui.search.value.trim().toLocaleLowerCase("pt-PT");
  let visible = 0;
  for (const msg of messages) {
    msg.node.hidden = !(msg.author + " " + msg.text).toLocaleLowerCase("pt-PT").includes(search);
    if (!msg.node.hidden) visible++;
  }
  const loading = connecting && messages.length === 0;
  $("connection-skeleton").hidden = !loading;
  ui["scroll-area"].setAttribute("aria-busy", String(loading));
  ui.empty.hidden = loading || visible !== 0;
  $("day-divider").hidden = visible === 0;
  $("search-count").textContent = search ? visible + " resultado" + (visible === 1 ? "" : "s") : "";
  ui.empty.querySelector("h3").textContent = search ? "Nenhuma mensagem encontrada" : "Começa uma conversa.";
  ui.empty.querySelector("p").textContent = search ? "Experimenta outro termo." : "Envia a primeira mensagem.";
}

function addMessage(text, own = false, quote = null) {
  const scroll = ui["scroll-area"];
  const follow = own || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 110;
  const author = own ? "Tu" : "Chat";
  const article = element("article", own ? "message own" : "message");
  article.tabIndex = 0;
  article.setAttribute("aria-label", author + " — mensagem");
  const avatar = element("span", own ? "avatar self" : "avatar", own ? "EU" : "CG");
  const body = element("div", "message-body");
  const meta = element("div", "message-meta");
  meta.append(element("strong", "", author), element("time", "", new Date().toLocaleTimeString("pt-PT", {hour:"2-digit", minute:"2-digit"})));
  body.append(meta);
  if (quote) body.append(element("div", "message-quote", quote.author + ": " + quote.text));
  body.append(element("p", "message-text", text));
  const msg = { text, author, node: article, body, reactions: new Map() };
  const actions = element("div", "message-actions");
  actions.append(action("reply", "Responder (pré-visualização local)", () => startReply(msg)),
    action("smile", "Reação local", () => toggleEmoji(msg, actions.children[1])),
    action("more", "Mais ações", () => {
      const button = actions.lastElementChild, rect = button.getBoundingClientRect();
      openMessageMenu(msg, rect.right - 190, rect.bottom + 5, button);
    }));
  actions.lastElementChild.setAttribute("aria-haspopup", "menu");
  article.addEventListener("contextmenu", event => {
    if (getSelection()?.toString()) return;
    event.preventDefault();
    openMessageMenu(msg, event.clientX, event.clientY, article);
  });
  article.addEventListener("keydown", event => {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      const rect = article.getBoundingClientRect();
      openMessageMenu(msg, rect.right-200, rect.top+20, article);
    }
  });
  article.append(avatar, body, actions);
  ui.messages.append(article);
  messages.push(msg);
  // Limite local de histórico para sessões longas.
  if (messages.length > 1000) messages.shift().node.remove();
  ui["message-count"].textContent = messages.length;
  filterMessages();
  if (follow) scroll.scrollTop = scroll.scrollHeight;
  updateJump();
}

function disconnected() {
  const old = token;
  token = null;
  clearTimeout(pollTimer);
  if (old) request("disconnect", { token: old }, true).catch(() => {});
  members(0);
  setLatency(null);
  status("Desligado");
}
async function poll(current) {
  if (current !== generation || !token) return;
  try {
    const start = performance.now();
    const data = await request("poll", { token });
    if (current !== generation || !token) return;
    members(data.members);
    setLatency(Math.round(performance.now() - start));
    for (const text of data.messages) addMessage(text);
    if (data.messages.length) playSound("received");
    pollTimer = setTimeout(() => poll(current), 500);
  } catch {
    if (current === generation) disconnected();
  }
}
async function connect() {
  if (token || connecting) return;
  const current = ++generation;
  connecting = true;
  status("A ligar...");
  feedback();
  try {
    const data = await request("connect");
    if (current !== generation) {
      request("disconnect", {token:data.token}, true).catch(() => {});
      return;
    }
    token = data.token;
    connecting = false;
    members(data.members);
    status("Ligado");
    poll(current);
  } catch {
    if (current === generation) {
      connecting = false;
      disconnected();
    }
  }
}

function startReply(msg) {
  reply = { author: msg.author, text: msg.text };
  ui["reply-author"].textContent = "A responder a " + msg.author;
  ui["reply-text"].textContent = msg.text;
  animatePanel(ui["reply-preview"], true, "fade");
  ui.draft.focus();
}
function closeReply() {
  reply = null;
  animatePanel(ui["reply-preview"], false, "fade");
}
async function send(event) {
  event.preventDefault();
  if (!token || sending) return;
  const original = ui.draft.value;
  const text = normalizeMessage(original);
  if (!text) return;
  if (findSensitive(text).length) { updateSend(); blockedMotion(); return; }
  if (new TextEncoder().encode(text).length > 4096) { feedback("A mensagem ultrapassa 4096 bytes."); return; }
  const session = token;
  const quote = reply;
  sending = true;
  updateSend();
  feedback();
  try {
    await request("send", {token:session, text});
    addMessage(text, true, quote);
    playSound("sent");
    if (ui.draft.value === original) ui.draft.value = "";
    if (reply === quote) closeReply();
    closeEmoji();
  } catch (error) {
    feedback(error.message || "Não foi possível enviar.");
    if (error.status === 422) {
      $("blocked-count").textContent = ++blockedCount;
      blockedMotion();
      playSound("blocked");
    }
    if (error.status === 401 && session === token) disconnected();
  } finally {
    sending = false;
    updateSend();
  }
}

function animatePanel(panel, visible, kind = "fade") {
  const running = panelAnimations.get(panel);
  const wasHidden = panel.hidden;
  let current = null;
  if (running && !wasHidden) {
    const computed = getComputedStyle(panel);
    current = {opacity:computed.opacity,transform:computed.transform,clipPath:computed.clipPath};
  }
  running?.cancel();
  panelAnimations.delete(panel);
  if (reduceMotion() || !panel.animate) { panel.hidden = !visible; return; }
  if (!visible && wasHidden) return;
  panel.hidden = false;
  const start = kind === "side"
    ? {opacity:0,transform:"translateX(12px) scale(.98)",clipPath:"inset(0 0 0 8% round 9px)"}
    : kind === "popover"
      ? {opacity:0,transform:"translateY(3px) scale(.86)",clipPath:"inset(16% 12% round 16px)"}
      : {opacity:0,transform:"translateY(-4px)",clipPath:"inset(0 0 12% 0 round 5px)"};
  const end = {opacity:1,transform:"none",clipPath:"inset(0 round 8px)"};
  const anim = panel.animate([current || (visible ? start : end),visible ? end : start], {
    duration:visible ? 260 : 145,easing:visible ? "cubic-bezier(.16,1,.3,1)" : "cubic-bezier(.4,0,.8,1)",fill:"both"
  });
  panelAnimations.set(panel,anim);
  anim.onfinish = () => {
    if (panelAnimations.get(panel) !== anim) return;
    panel.hidden = !visible;
    panelAnimations.delete(panel);
    anim.cancel();
  };
}
function positionEmoji() {
  const panel = ui["emoji-picker"];
  if (!pickerAnchor || panel.hidden) return;
  const rect = pickerAnchor.getBoundingClientRect();
  const width = panel.offsetWidth, height = panel.offsetHeight;
  const above = rect.top >= height + 10;
  panel.style.left = Math.max(8, Math.min(rect.left, innerWidth - width - 8)) + "px";
  panel.style.top = Math.max(8, Math.min(above ? rect.top - height - 7 : rect.bottom + 7, innerHeight - height - 8)) + "px";
  panel.style.setProperty("--picker-origin", above ? "bottom left" : "top left");
}
function closeEmoji() {
  ui["emoji-picker"].inert = true;
  animatePanel(ui["emoji-picker"], false, "popover");
  ui["emoji-toggle"].setAttribute("aria-expanded", "false");
  reactionTarget = null;
  pickerAnchor = null;
}
function toggleEmoji(target = null, anchor = ui["emoji-toggle"]) {
  if (pickerAnchor && target === reactionTarget) { closeEmoji(); return; }
  reactionTarget = target;
  pickerAnchor = anchor;
  ui["emoji-picker"].inert = false;
  animatePanel(ui["emoji-picker"], true, "popover");
  positionEmoji();
  ui["emoji-toggle"].setAttribute("aria-expanded", String(!target));
}
for (const emoji of emojis) {
  const button = element("button", "", emoji);
  button.type = "button";
  button.addEventListener("click", () => {
    const target = reactionTarget;
    if (target) {
      if (target.reactions.has(emoji)) {
        target.reactions.get(emoji).remove();
        target.reactions.delete(emoji);
      } else {
        const reaction = element("button", "reaction", emoji + " 1");
        reaction.type = "button";
        reaction.title = "Remover reação local";
        reaction.addEventListener("click", () => {
          reaction.remove();
          target.reactions.delete(emoji);
        });
        target.body.append(reaction);
        target.reactions.set(emoji, reaction);
      }
    } else {
      const field = ui.draft;
      field.setRangeText(emoji, field.selectionStart, field.selectionEnd, "end");
      field.focus();
      updateSend();
    }
    closeEmoji();
  });
  ui["emoji-picker"].append(button);
}
// O menu contextual é independente da mensagem: não altera o protocolo de chat.
const contextMenu = $("message-menu");
function closeMessageMenu(restore = false) {
  if (!menuTarget) return;
  const invoker = menuInvoker;
  menuTarget = null;
  menuInvoker = null;
  contextMenu.inert = true;
  if (restore && invoker?.isConnected) invoker.focus();
  animatePanel(contextMenu, false, "popover");
}
function openMessageMenu(msg, x, y, invoker) {
  closeEmoji();
  menuTarget = msg;
  menuInvoker = invoker;
  contextMenu.inert = false;
  animatePanel(contextMenu, true, "popover");
  const w = contextMenu.offsetWidth, h = contextMenu.offsetHeight;
  contextMenu.style.left = Math.max(8, Math.min(x, innerWidth-w-8)) + "px";
  contextMenu.style.top = Math.max(8, Math.min(y, innerHeight-h-8)) + "px";
  contextMenu.querySelector("button").focus({preventScroll:true});
}
contextMenu.addEventListener("click", event => {
  const button = event.target.closest("[data-message-action]");
  if (!button || !menuTarget) return;
  const msg = menuTarget;
  closeMessageMenu(true);
  if (button.dataset.messageAction === "reply") startReply(msg);
  if (button.dataset.messageAction === "react") toggleEmoji(msg, msg.node.querySelector(".message-actions").children[1]);
  if (button.dataset.messageAction === "copy") copyMessage(msg.text, null);
});
contextMenu.addEventListener("keydown", event => {
  const buttons = [...contextMenu.querySelectorAll("button")];
  const index = buttons.indexOf(document.activeElement);
  if (["ArrowDown","ArrowUp","Home","End"].includes(event.key)) {
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length-1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length)%buttons.length;
    buttons[next].focus({preventScroll:true});
  }
  if (event.key === "Tab") closeMessageMenu(true);
});
function panelOpen(button) { return button.getAttribute("aria-expanded") === "true"; }
function showPanel(panel, button, visible) {
  button.setAttribute("aria-expanded", String(visible));
  animatePanel(panel, visible, panel === ui.privacy ? "side" : "fade");
  if (panel === ui.privacy || panel === ui["search-panel"]) syncNavigation();
}
function syncNavigation() {
  const settings = settingsOpen;
  const privacy = !settings && panelOpen(ui["privacy-toggle"]);
  const search = !settings && !privacy && panelOpen(ui["search-toggle"]);
  const states = [[ui.channel, !settings && !privacy && !search], [ui["search-toggle"], search], [ui["privacy-toggle"], privacy], [ui["nav-settings"], settings]];
  for (const [button, selected] of states) {
    button.classList.toggle("active", selected);
    if (button === ui.channel) {
      if (selected) button.setAttribute("aria-current","page");
      else button.removeAttribute("aria-current");
    } else if (button === ui["nav-settings"]) button.setAttribute("aria-pressed", String(selected));
  }
}
// The logical page changes synchronously. The outgoing page is inert while
// it animates out, so menus and focus cannot interact with an inactive view.
function switchPage(show) {
  const incoming = show ? ui["settings-view"] : ui["chat-view"];
  const outgoing = show ? ui["chat-view"] : ui["settings-view"];
  const direction = show ? 1 : -1;
  const motion = !reduceMotion() && typeof incoming.animate === "function";
  const snapshots = new Map();
  for (const page of [incoming,outgoing]) {
    const running = pageAnimations.get(page);
    if (motion && running && !page.hidden) {
      const current = getComputedStyle(page);
      snapshots.set(page,{opacity:current.opacity,transform:current.transform});
    }
    if (running) { running.onfinish = null; running.cancel(); }
    pageAnimations.delete(page);
    page.classList.remove("page-incoming","page-outgoing");
  }
  if (outgoing.contains(document.activeElement)) {
    (show ? ui["nav-settings"] : ui.channel).focus({preventScroll:true});
  }
  incoming.hidden = false;
  incoming.inert = false;
  incoming.removeAttribute("aria-hidden");
  outgoing.inert = true;
  outgoing.setAttribute("aria-hidden","true");
  if (!motion) {
    outgoing.hidden = true;
    return;
  }
  const outgoingWasHidden = outgoing.hidden;
  incoming.classList.add("page-incoming");
  outgoing.classList.add("page-outgoing");
  const enter = incoming.animate([
    snapshots.get(incoming) || {opacity:0,transform:"translateY("+(direction*9)+"px) scale(.993)"},
    {opacity:1,transform:"none"}
  ],{duration:320,easing:"cubic-bezier(.22,1,.36,1)",fill:"both"});
  pageAnimations.set(incoming,enter);
  enter.onfinish = () => {
    if (pageAnimations.get(incoming) !== enter) return;
    pageAnimations.delete(incoming);
    incoming.classList.remove("page-incoming");
    enter.cancel();
  };
  if (!outgoingWasHidden) {
    const leave = outgoing.animate([
      snapshots.get(outgoing) || {opacity:1,transform:"none"},
      {opacity:0,transform:"translateY("+(-direction*7)+"px) scale(.995)"}
    ],{duration:230,easing:"cubic-bezier(.4,0,.3,1)",fill:"both"});
    pageAnimations.set(outgoing,leave);
    leave.onfinish = () => {
      if (pageAnimations.get(outgoing) !== leave) return;
      pageAnimations.delete(outgoing);
      outgoing.hidden = true;
      outgoing.classList.remove("page-outgoing");
      leave.cancel();
    };
  } else outgoing.classList.remove("page-outgoing");
}
function showSettings(show) {
  if (settingsOpen === show) return;
  closeMessageMenu();
  closeEmoji();
  settingsOpen = show;
  if (show) {
    showPanel(ui.privacy, ui["privacy-toggle"], false);
    showPanel(ui["search-panel"], ui["search-toggle"], false);
    ui.search.value = "";
    filterMessages();
  }
  switchPage(show);
  syncNavigation();
}
function openChat() {
  showSettings(false);
  showPanel(ui.privacy, ui["privacy-toggle"], false);
  showPanel(ui["search-panel"], ui["search-toggle"], false);
  ui.search.value = "";
  filterMessages();
}
function setLatency(value) {
  const text = value === null ? "—" : value + " ms";
  $("privacy-latency").textContent = text;
}
function updateJump() {
  const area = ui["scroll-area"];
  $("jump-bottom").hidden = area.scrollHeight - area.scrollTop - area.clientHeight < 120;
}
function preference(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}
function savePreference(key, value) {
  try { localStorage.setItem(key, value); } catch { /* browser storage unavailable */ }
}
function setDensity(value) {
  const chosen = value === "compact" ? "compact" : "comfortable";
  document.documentElement.dataset.density = chosen;
  document.querySelectorAll("[data-density]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.density === chosen)));
  savePreference("gdpr-chat-density", chosen);
}
function setAccent(value) {
  const chosen = ["neutral","blue","sage","amber"].includes(value) ? value : "neutral";
  document.documentElement.dataset.accent = chosen;
  document.querySelectorAll("[data-accent]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.accent === chosen)));
  savePreference("gdpr-chat-accent", chosen);
}
function ensureAudio() {
  if (!soundEnabled) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audioContext ||= new Audio();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
  } catch { /* Audio not available. */ }
}
function playSound(kind) {
  if (!soundEnabled || !audioContext || audioContext.state !== "running") return;
  try {
    const ctx = audioContext, start = ctx.currentTime;
    const tones = kind === "blocked" ? [280,220] : kind === "received" ? [440,540] : [480,660];
    tones.forEach((frequency,i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain(), t = start + i*.065;
      osc.type = "sine"; osc.frequency.value = frequency;
      gain.gain.setValueAtTime(.0001,t);
      gain.gain.exponentialRampToValueAtTime(.025,t+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,t+.09);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(t); osc.stop(t+.1);
    });
  } catch { /* No effect on chat if audio fails. */ }
}
function setSound(value) {
  soundEnabled = value;
  $("sound-toggle").checked = value;
  savePreference("gdpr-chat-sound", String(value));
  if (value) ensureAudio();
}
function theme(value) {
  const chosen = value === "light" ? "light" : "dark";
  const root = document.documentElement;
  if (root.dataset.theme !== chosen && !reduceMotion()) {
    root.classList.add("theme-switching");
    clearTimeout(theme.transitionTimer);
    theme.transitionTimer = setTimeout(() => root.classList.remove("theme-switching"), 320);
  }
  root.dataset.theme = chosen;
  document.querySelectorAll("[data-theme-choice]").forEach((button) => {
    const selected = button.dataset.themeChoice === chosen;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelector('meta[name="theme-color"]').content = chosen === "dark" ? "#111110" : "#eae8e2";
  savePreference("gdpr-chat-theme", chosen);
}
function font(value) {
  const allowed = Array.from(ui.font.options, option => option.value);
  const chosen = allowed.includes(value) ? value : "DM Sans";
  ui.font.value = chosen;
  document.documentElement.style.setProperty("--font", '"' + chosen + '"');
  savePreference("gdpr-chat-font", chosen);
}

ui.composer.addEventListener("submit", send);
ui.draft.addEventListener("input", updateSend);
$("redact-draft").addEventListener("click", () => {
  const original = normalizeMessage(ui.draft.value);
  const clean = redactSensitive(original);
  if (clean === original) return;
  ui.draft.value = clean;
  ui.draft.focus();
  ui.draft.setSelectionRange(clean.length, clean.length);
  if (!findSensitive(clean).length) confirmRedaction(clean);
  updateSend();
  if (!reduceMotion() && ui.draft.animate) {
    ui.draft.animate([{transform:"translateY(1px)"},{transform:"none"}],{duration:220,easing:"cubic-bezier(.22,1,.36,1)"});
  }
  playSound("sent");
});
ui.draft.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (sensitiveDraft.length) { blockedMotion(); playSound("blocked"); }
    else if (!ui.send.disabled) ui.composer.requestSubmit();
  }
});
ui.reconnect.addEventListener("click", connect);
ui["emoji-toggle"].addEventListener("click", () => toggleEmoji());
ui["reply-close"].addEventListener("click", closeReply);
ui.search.addEventListener("input", filterMessages);
ui["search-toggle"].addEventListener("click", () => {
  if (settingsOpen) showSettings(false);
  const open = !panelOpen(ui["search-toggle"]);
  showPanel(ui["search-panel"], ui["search-toggle"], open);
  if (open) ui.search.focus();
  else { ui.search.value = ""; filterMessages(); }
});
ui["search-close"].addEventListener("click", () => {
  showPanel(ui["search-panel"], ui["search-toggle"], false);
  ui.search.value = "";
  filterMessages();
});
ui["privacy-toggle"].addEventListener("click", () => {
  if (settingsOpen) showSettings(false);
  showPanel(ui.privacy, ui["privacy-toggle"], !panelOpen(ui["privacy-toggle"]));
});
ui["privacy-close"].addEventListener("click", () => showPanel(ui.privacy, ui["privacy-toggle"], false));
ui.channel.addEventListener("click", openChat);
ui["nav-settings"].addEventListener("click", () => showSettings(true));
ui.font.addEventListener("change", () => font(ui.font.value));
document.querySelectorAll("[data-theme-choice]").forEach(button => button.addEventListener("click", () => theme(button.dataset.themeChoice)));
// Global navigation and keyboard shortcuts are handled below.
window.addEventListener("pagehide", () => {
  generation++;
  connecting = false;
  clearTimeout(pollTimer);
  const old = token;
  token = null;
  if (old) request("disconnect", {token:old}, true).catch(() => {});
});
window.addEventListener("pageshow", (event) => { if (event.persisted) connect(); });

function setMotion(value) {
  document.documentElement.dataset.reduceMotion = String(value);
  $("reduce-motion").checked = value;
  savePreference("gdpr-chat-reduce-motion", String(value));
}
$("reduce-motion").addEventListener("change", () => setMotion($("reduce-motion").checked));
setMotion(preference("gdpr-chat-reduce-motion", "false") === "true");
document.querySelectorAll("[data-density]").forEach(button => button.addEventListener("click", () => setDensity(button.dataset.density)));
document.querySelectorAll("[data-accent]").forEach(button => button.addEventListener("click", () => setAccent(button.dataset.accent)));
$("sound-toggle").addEventListener("change", () => { setSound($("sound-toggle").checked); });
setDensity(preference("gdpr-chat-density", "comfortable"));
setAccent(preference("gdpr-chat-accent", "neutral"));
setSound(preference("gdpr-chat-sound", "false") === "true");
document.addEventListener("pointerdown", ensureAudio);
document.addEventListener("keydown", ensureAudio);
ui["scroll-area"].addEventListener("scroll", () => { updateJump(); if (pickerAnchor && reactionTarget) closeEmoji(); closeMessageMenu(); }, {passive:true});
$("jump-bottom").addEventListener("click", () => ui["scroll-area"].scrollTo({top:ui["scroll-area"].scrollHeight,behavior:reduceMotion()?"auto":"smooth"}));
window.addEventListener("resize", () => { positionEmoji(); updateJump(); closeMessageMenu(); });
document.addEventListener("pointerdown", (event) => {
  if (menuTarget && !contextMenu.contains(event.target) && !menuInvoker?.contains(event.target)) closeMessageMenu();
  if (pickerAnchor && !ui["emoji-picker"].contains(event.target) && !pickerAnchor.contains(event.target)) closeEmoji();
});

function morphDialog(dialog, source) {
  if (reduceMotion() || !dialog.animate) return;
  const from = source.getBoundingClientRect(), to = dialog.getBoundingClientRect();
  const dx = from.left + from.width / 2 - to.left - to.width / 2;
  const dy = from.top + from.height / 2 - to.top - to.height / 2;
  dialog.animate([
    {opacity:.25, transform:"translate("+dx*.2+"px,"+dy*.2+"px) scale(.88)", clipPath:"inset(12% 9% round 14px)"},
    {opacity:1, transform:"translate(0,0) scale(1)", clipPath:"inset(0 round 7px)"}
  ], {duration:360, easing:"cubic-bezier(.22,1,.36,1)"});
}
function openShare() {
  closeMessageMenu();
  closeEmoji();
  const dialog = $("share-dialog");
  $("share-address").value = location.origin;
  const isLocalhost = ["localhost","127.0.0.1","[::1]"].includes(location.hostname);
  $("share-help").textContent = isLocalhost
    ? "Este endereço só funciona neste computador. Usa ipconfig no servidor e substitui localhost pelo endereço IPv4 da rede local."
    : "Este endereço funciona para dispositivos que consigam aceder ao servidor na mesma rede.";
  $("copy-feedback").textContent = "";
  dialog.showModal();
  morphDialog(dialog, $("share-open"));
  $("share-address").focus();
  $("share-address").select();
}
$("share-open").addEventListener("click", openShare);
$("copy-address").addEventListener("click", async () => {
  const input = $("share-address");
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(input.value);
    else {
      input.focus(); input.select();
      if (!document.execCommand("copy")) throw new Error("copy unavailable");
    }
    $("copy-feedback").textContent = "Endereço copiado.";
  } catch {
    input.focus(); input.select();
    $("copy-feedback").textContent = "Selecionado. Usa Ctrl+C para copiar.";
  }
});
document.querySelectorAll("[data-close-dialog]").forEach(button => button.addEventListener("click", () => $(button.dataset.closeDialog).close()));
for (const dialog of [$("share-dialog")]) {
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
}
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !$("share-dialog").open) {
    event.preventDefault();
    showSettings(false);
    showPanel(ui["search-panel"], ui["search-toggle"], true);
    ui.search.focus();
  }
  if (event.key === "Escape" && !$("share-dialog").open) {
    if (menuTarget) closeMessageMenu(true);
    else if (pickerAnchor) closeEmoji();
    else if (panelOpen(ui["search-toggle"])) ui["search-close"].click();
    else if (panelOpen(ui["privacy-toggle"])) showPanel(ui.privacy, ui["privacy-toggle"], false);
  }
});

/* Anti-DevTools: a basic deterrent, not a security boundary.
   Preserve text selection, the message context menu and normal shortcuts. */
function isInspectionShortcut(event) {
  const key = event.key.toLowerCase();
  return key === "f12"
    || ((event.ctrlKey || event.metaKey) && event.shiftKey && ["i","j","c"].includes(key))
    || (event.metaKey && event.altKey && ["i","j","c"].includes(key))
    || ((event.ctrlKey || event.metaKey) && !event.shiftKey && key === "u");
}
// A viewport-size heuristic can suggest docked developer tools, but
// browser sidebars and zoom can also change the measured dimensions.
function possibleDockedTools(outerWidth, innerWidth, outerHeight, innerHeight) {
  return outerWidth - innerWidth > 200 || outerHeight - innerHeight > 240;
}
function setupInspectionDeterrent() {
  let pausedForAttempt = false;
  let docked = false;
  let resizeTimer = null;
  window.addEventListener("keydown", event => {
    if (!isInspectionShortcut(event)) return;
    if (event.cancelable) event.preventDefault();
    if (!pausedForAttempt && !event.repeat) {
      pausedForAttempt = true;
      debugger;
    }
  }, {capture:true});
  function checkViewport() {
    if (!matchMedia("(pointer:fine)").matches) return;
    const suspected = possibleDockedTools(window.outerWidth, window.innerWidth, window.outerHeight, window.innerHeight);
    const opened = suspected && !docked;
    docked = suspected;
    if (opened) {
      // Only pause on a new suspected opening; resuming remains possible.
      debugger;
    }
  }
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(checkViewport, 180);
  }, {passive:true});
  // Also cover a page loaded while docked tools are already open.
  setTimeout(checkViewport, 300);
}
setupInspectionDeterrent();

theme(preference("gdpr-chat-theme", "light"));
const savedFont = preference("gdpr-chat-font", "DM Sans");
font(savedFont === "Segoe UI" && !preference("gdpr-chat-font-v11", "") ? "DM Sans" : savedFont);
savePreference("gdpr-chat-font-v11", "true");
connect();
