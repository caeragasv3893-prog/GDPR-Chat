"use strict";

const $ = (id) => document.getElementById(id);
const ui = Object.fromEntries([
  "status-dot", "connection-status", "reconnect", "members", "privacy-members",
  "messages", "empty", "preview", "message-count", "scroll-area", "draft", "send",
  "composer", "feedback", "search", "search-panel", "search-toggle", "search-close",
  "privacy", "privacy-toggle", "privacy-close", "emoji-toggle", "emoji-picker",
  "reply-preview", "reply-author", "reply-text", "reply-close", "nav-chat",
  "nav-settings", "chat-view", "settings-view", "channel", "font"
].map((id) => [id, $(id)]));

let token = null;
let generation = 0;
let pollTimer = null;
let sending = false;
let connecting = false;
let reply = null;
let reactionTarget = null;
let blockedCount = 0;
let pickerAnchor = null;
let commandIndex = 0;
const panelAnimations = new WeakMap();
const reduceMotion = () => document.documentElement.dataset.reduceMotion === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches;
const messages = [];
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
  $("overview-status").textContent = text.replace("...", "");
  ui["status-dot"].classList.toggle("online", online);
  ui.reconnect.hidden = online || connecting;
  updateSend();
}
function members(count) {
  ui.members.textContent = count + (count === 1 ? " participante" : " participantes");
  ui["privacy-members"].textContent = count;
  $("sidebar-members").textContent = count;
  $("overview-members").textContent = count;
}
function feedback(text = "") {
  ui.feedback.hidden = !text;
  ui.feedback.textContent = text;
}
function updateSend() {
  const bytes = new TextEncoder().encode(ui.draft.value.trim()).length;
  ui.send.disabled = !token || sending || !bytes || bytes > 4096;
  $("draft-count").textContent = bytes + " / 4096 B";
  $("draft-count").classList.toggle("over-limit", bytes > 4096);
  ui.send.classList.toggle("sending", sending);
  ui.send.setAttribute("aria-busy", String(sending));
  ui.draft.style.height = "auto";
  ui.draft.style.height = Math.min(160, Math.max(61, ui.draft.scrollHeight)) + "px";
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

function filterMessages() {
  const search = ui.search.value.trim().toLocaleLowerCase("pt-PT");
  let visible = 0;
  for (const msg of messages) {
    msg.node.hidden = !(msg.author + " " + msg.text).toLocaleLowerCase("pt-PT").includes(search);
    if (!msg.node.hidden) visible++;
  }
  ui.empty.hidden = visible !== 0;
  $("day-divider").hidden = visible === 0;
  $("search-count").textContent = search ? visible + " resultado" + (visible === 1 ? "" : "s") : "";
  ui.empty.querySelector(".empty-art").hidden = Boolean(search);
  $("session-overview").hidden = Boolean(search);
  ui.empty.querySelector(".eyebrow").hidden = Boolean(search);
  $("empty-share").hidden = Boolean(search);
  ui.empty.querySelector("h3").replaceChildren(...(search ? [document.createTextNode("Nenhuma mensagem encontrada")] : [document.createTextNode("Começa uma conversa"), element("span", "display-period", ".")]));
  ui.empty.querySelector("p").textContent = search ? "Experimenta outro termo." : "Envia uma mensagem para começar.";
}

function addMessage(text, own = false, quote = null) {
  const scroll = ui["scroll-area"];
  const follow = own || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 110;
  const author = own ? "Tu" : "Chat";
  const article = element("article", own ? "message own" : "message");
  const avatar = element("span", own ? "avatar self" : "avatar", own ? "EU" : "CG");
  const body = element("div", "message-body");
  const meta = element("div", "message-meta");
  meta.append(element("strong", "", author), element("time", "", new Date().toLocaleTimeString("pt-PT", {hour:"2-digit", minute:"2-digit"})));
  body.append(meta);
  if (quote) body.append(element("div", "message-quote", quote.author + ": " + quote.text));
  body.append(element("p", "message-text", text));
  const msg = { text, author, node: article, body, reactions: new Map() };
  const actions = element("div", "message-actions");
  actions.append(action("reply", "Responder (pré-visualização local)", () => {
    reply = { author, text };
    ui["reply-author"].textContent = "A responder a " + author;
    ui["reply-text"].textContent = text;
    ui["reply-preview"].hidden = false;
    ui.draft.focus();
  }), action("smile", "Reação local", () => toggleEmoji(msg, actions.lastElementChild)));
  article.append(avatar, body, actions);
  ui.messages.append(article);
  messages.push(msg);
  // Limite local de histórico para sessões longas.
  if (messages.length > 1000) messages.shift().node.remove();
  ui.preview.textContent = text;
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

function closeReply() {
  reply = null;
  ui["reply-preview"].hidden = true;
}
async function send(event) {
  event.preventDefault();
  if (!token || sending) return;
  const original = ui.draft.value;
  const text = original.trim().replace(/[\r\n\t]+/g, " ");
  if (!text) return;
  const session = token;
  const quote = reply;
  sending = true;
  updateSend();
  feedback();
  try {
    await request("send", {token:session, text});
    addMessage(text, true, quote);
    if (ui.draft.value === original) ui.draft.value = "";
    if (reply === quote) closeReply();
    closeEmoji();
  } catch (error) {
    feedback(error.message || "Não foi possível enviar.");
    if (error.status === 422) $("blocked-count").textContent = ++blockedCount;
    if (error.status === 401 && session === token) disconnected();
  } finally {
    sending = false;
    updateSend();
  }
}

function animatePanel(panel, visible, kind = "fade") {
  panelAnimations.get(panel)?.cancel();
  if (reduceMotion() || !panel.animate) { panel.hidden = !visible; return; }
  if (!visible && panel.hidden) return;
  panel.hidden = false;
  const start = kind === "side" ? {opacity:0, transform:"translateX(18px)", clipPath:"inset(0 0 0 15%)"} :
    kind === "popover" ? {opacity:0, transform:"translateY(4px) scale(.9)", clipPath:"inset(15% 10% round 14px)"} : {opacity:0, transform:"translateY(-3px)"};
  const end = {opacity:1, transform:"none", clipPath:"inset(0 round 0px)"};
  const anim = panel.animate(visible ? [start,end] : [end,start], {
    duration: visible ? 300 : 180, easing:"cubic-bezier(.22,1,.36,1)", fill:"none"
  });
  panelAnimations.set(panel, anim);
  anim.onfinish = () => { if (panelAnimations.get(panel) === anim) { panel.hidden = !visible; panelAnimations.delete(panel); } };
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
  animatePanel(ui["emoji-picker"], false, "popover");
  ui["emoji-toggle"].setAttribute("aria-expanded", "false");
  reactionTarget = null;
  pickerAnchor = null;
}
function toggleEmoji(target = null, anchor = ui["emoji-toggle"]) {
  if (pickerAnchor && target === reactionTarget) { closeEmoji(); return; }
  reactionTarget = target;
  pickerAnchor = anchor;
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
function panelOpen(button) { return button.getAttribute("aria-expanded") === "true"; }
function showPanel(panel, button, visible) {
  button.setAttribute("aria-expanded", String(visible));
  animatePanel(panel, visible, panel === ui.privacy ? "side" : "fade");
  if (panel === ui.privacy) syncNavigation();
}
function syncNavigation() {
  const settings = !ui["settings-view"].hidden;
  const privacy = !settings && panelOpen(ui["privacy-toggle"]);
  const states = [[ui["nav-chat"], !settings && !privacy], [$("nav-privacy"), privacy], [ui["nav-settings"], settings]];
  for (const [button, active] of states) {
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  ui.channel.classList.toggle("active", !settings && !privacy);
  $("side-privacy").classList.toggle("active", privacy);
  $("side-settings").classList.toggle("active", settings);
  $("breadcrumb").textContent = settings ? "Definições" : privacy ? "Privacidade" : "Mensagens";
}
function showSettings(show) {
  closeEmoji();
  ui["chat-view"].hidden = show;
  ui["settings-view"].hidden = !show;
  syncNavigation();
  closeNav();
}
function openChat() {
  showSettings(false);
  showPanel(ui.privacy, ui["privacy-toggle"], false);
}
function openPrivacy() {
  showSettings(false);
  showPanel(ui.privacy, ui["privacy-toggle"], true);
}
function setLatency(value) {
  const text = value === null ? "—" : value + " ms";
  $("sidebar-latency").textContent = text;
  $("overview-latency").textContent = text;
  $("privacy-latency").textContent = text;
  $("bottom-latency").textContent = "HTTP " + text;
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
function theme(value) {
  const chosen = value === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = chosen;
  document.querySelectorAll("[data-theme-choice]").forEach((button) => {
    const selected = button.dataset.themeChoice === chosen;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  $("theme-toggle").replaceChildren(icon(chosen === "dark" ? "sun" : "moon"));
  document.querySelector('meta[name="theme-color"]').content = chosen === "dark" ? "#141414" : "#f7f7f5";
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
ui.draft.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!ui.send.disabled) ui.composer.requestSubmit();
  }
});
ui.reconnect.addEventListener("click", connect);
ui["emoji-toggle"].addEventListener("click", () => toggleEmoji());
ui["reply-close"].addEventListener("click", closeReply);
ui.search.addEventListener("input", filterMessages);
ui["search-toggle"].addEventListener("click", () => {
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
ui["privacy-toggle"].addEventListener("click", () => showPanel(ui.privacy, ui["privacy-toggle"], !panelOpen(ui["privacy-toggle"])));
ui["privacy-close"].addEventListener("click", () => showPanel(ui.privacy, ui["privacy-toggle"], false));
ui["nav-chat"].addEventListener("click", openChat);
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

function closeNav() {
  $("navigation").classList.remove("open");
  $("mobile-nav").setAttribute("aria-expanded", "false");
  $("nav-scrim").hidden = true;
}
$("mobile-nav").addEventListener("click", () => {
  const open = !$("navigation").classList.contains("open");
  $("navigation").classList.toggle("open", open);
  $("mobile-nav").setAttribute("aria-expanded", String(open));
  $("nav-scrim").hidden = !open;
});
$("nav-scrim").addEventListener("click", closeNav);
$("nav-privacy").addEventListener("click", openPrivacy);
$("side-privacy").addEventListener("click", openPrivacy);
$("side-settings").addEventListener("click", () => showSettings(true));
$("theme-toggle").addEventListener("click", () => theme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
function setMotion(value) {
  document.documentElement.dataset.reduceMotion = String(value);
  $("reduce-motion").checked = value;
  savePreference("gdpr-chat-reduce-motion", String(value));
}
$("reduce-motion").addEventListener("change", () => setMotion($("reduce-motion").checked));
setMotion(preference("gdpr-chat-reduce-motion", "false") === "true");
ui["scroll-area"].addEventListener("scroll", () => { updateJump(); if (pickerAnchor && reactionTarget) closeEmoji(); }, {passive:true});
$("jump-bottom").addEventListener("click", () => ui["scroll-area"].scrollTo({top:ui["scroll-area"].scrollHeight,behavior:reduceMotion()?"auto":"smooth"}));
window.addEventListener("resize", () => { positionEmoji(); updateJump(); if(innerWidth>780) closeNav(); });
document.addEventListener("pointerdown", (event) => {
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
  closeNav();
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
$("empty-share").addEventListener("click", openShare);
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
for (const dialog of [$("share-dialog"), $("command-dialog")]) {
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
}
const commandButtons = [...document.querySelectorAll("[data-command]")];
function visibleCommands() { return commandButtons.filter(button => !button.hidden); }
function selectCommand(index) {
  const buttons = visibleCommands();
  commandIndex = buttons.length ? (index + buttons.length) % buttons.length : 0;
  commandButtons.forEach(button => button.classList.toggle("active", button === buttons[commandIndex]));
}
function filterCommands() {
  const term = $("command-search").value.toLocaleLowerCase("pt-PT").trim();
  commandButtons.forEach(button => { button.hidden = !button.textContent.toLocaleLowerCase("pt-PT").includes(term); });
  $("command-empty").hidden = visibleCommands().length !== 0;
  selectCommand(0);
}
function openCommands() {
  const dialog = $("command-dialog");
  if ($("share-dialog").open) return;
  if (dialog.open) { dialog.close(); return; }
  $("command-search").value = "";
  filterCommands();
  dialog.showModal();
  morphDialog(dialog, $("command-open"));
  $("command-search").focus();
}
function runCommand(action) {
  $("command-dialog").close();
  switch(action) {
    case "chat": openChat(); break;
    case "search": showSettings(false); showPanel(ui["search-panel"], ui["search-toggle"], true); ui.search.focus(); break;
    case "privacy": openPrivacy(); break;
    case "settings": showSettings(true); break;
    case "share": openShare(); break;
    case "theme": $("theme-toggle").click(); break;
  }
}
$("command-open").addEventListener("click", openCommands);
$("command-search").addEventListener("input", filterCommands);
commandButtons.forEach(button => button.addEventListener("click", () => runCommand(button.dataset.command)));
$("command-search").addEventListener("keydown", event => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault(); selectCommand(commandIndex + (event.key === "ArrowDown" ? 1 : -1));
  } else if (event.key === "Enter") {
    event.preventDefault(); visibleCommands()[commandIndex]?.click();
  }
});
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); openCommands(); }
  if (event.key === "Escape" && !$("command-dialog").open && !$("share-dialog").open) {
    if (pickerAnchor) closeEmoji();
    else if (panelOpen(ui["search-toggle"])) ui["search-close"].click();
    else if (panelOpen(ui["privacy-toggle"])) showPanel(ui.privacy, ui["privacy-toggle"], false);
    else closeNav();
  }
});
theme(preference("gdpr-chat-theme", "light"));
const savedFont = preference("gdpr-chat-font", "DM Sans");
font(savedFont === "Segoe UI" && !preference("gdpr-chat-font-v11", "") ? "DM Sans" : savedFont);
savePreference("gdpr-chat-font-v11", "true");
connect();
