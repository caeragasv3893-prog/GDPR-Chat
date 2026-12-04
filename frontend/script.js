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
  ui["status-dot"].classList.toggle("online", online);
  ui.reconnect.hidden = online || connecting;
  updateSend();
}
function members(count) {
  ui.members.textContent = count + (count === 1 ? " participante" : " participantes");
  ui["privacy-members"].textContent = count;
}
function feedback(text = "") {
  ui.feedback.hidden = !text;
  ui.feedback.textContent = text;
}
function updateSend() {
  ui.send.disabled = !token || sending || !ui.draft.value.trim();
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
  ui.empty.querySelector("h3").textContent = search ? "Nenhuma mensagem encontrada" : "O início da conversa";
  ui.empty.querySelector("p").textContent = search ? "Experimenta outro termo." : "Envia uma mensagem para começar.";
}

function addMessage(text, own = false, quote = null) {
  const scroll = ui["scroll-area"];
  const follow = own || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 110;
  const author = own ? "Tu" : "Chat";
  const article = element("article", "message");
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
  }), action("smile", "Reação local", () => toggleEmoji(msg)));
  article.append(avatar, body, actions);
  ui.messages.append(article);
  messages.push(msg);
  // Limite local de histórico para sessões longas.
  if (messages.length > 1000) messages.shift().node.remove();
  ui.preview.textContent = text;
  ui["message-count"].textContent = messages.length;
  filterMessages();
  if (follow) scroll.scrollTop = scroll.scrollHeight;
}

function disconnected() {
  const old = token;
  token = null;
  clearTimeout(pollTimer);
  if (old) request("disconnect", { token: old }, true).catch(() => {});
  members(0);
  status("Desligado");
}
async function poll(current) {
  if (current !== generation || !token) return;
  try {
    const data = await request("poll", { token });
    if (current !== generation || !token) return;
    members(data.members);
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
    if (error.status === 401 && session === token) disconnected();
  } finally {
    sending = false;
    updateSend();
  }
}

function closeEmoji() {
  ui["emoji-picker"].hidden = true;
  ui["emoji-toggle"].setAttribute("aria-expanded", "false");
  reactionTarget = null;
}
function toggleEmoji(target = null) {
  if (!ui["emoji-picker"].hidden && target === reactionTarget) {
    closeEmoji();
    return;
  }
  reactionTarget = target;
  ui["emoji-picker"].hidden = false;
  ui["emoji-toggle"].setAttribute("aria-expanded", "true");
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
function showPanel(panel, button, visible) {
  panel.hidden = !visible;
  button.setAttribute("aria-expanded", String(visible));
}
function showSettings(show) {
  ui["chat-view"].hidden = show;
  ui["settings-view"].hidden = !show;
  document.querySelector(".workspace").classList.toggle("settings-open", show);
  for (const [button, active] of [[ui["nav-chat"], !show], [ui["nav-settings"], show]]) {
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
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
  savePreference("gdpr-chat-theme", chosen);
}
function font(value) {
  const allowed = Array.from(ui.font.options, option => option.value);
  const chosen = allowed.includes(value) ? value : "Segoe UI";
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
  const open = ui["search-panel"].hidden;
  showPanel(ui["search-panel"], ui["search-toggle"], open);
  if (open) ui.search.focus();
  else { ui.search.value = ""; filterMessages(); }
});
ui["search-close"].addEventListener("click", () => {
  showPanel(ui["search-panel"], ui["search-toggle"], false);
  ui.search.value = "";
  filterMessages();
});
ui["privacy-toggle"].addEventListener("click", () => showPanel(ui.privacy, ui["privacy-toggle"], ui.privacy.hidden));
ui["privacy-close"].addEventListener("click", () => showPanel(ui.privacy, ui["privacy-toggle"], false));
ui["nav-chat"].addEventListener("click", () => showSettings(false));
ui.channel.addEventListener("click", () => showSettings(false));
ui["nav-settings"].addEventListener("click", () => showSettings(true));
ui.font.addEventListener("change", () => font(ui.font.value));
document.querySelectorAll("[data-theme-choice]").forEach(button => button.addEventListener("click", () => theme(button.dataset.themeChoice)));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") { closeEmoji(); showPanel(ui.privacy, ui["privacy-toggle"], false); }
});
window.addEventListener("pagehide", () => {
  generation++;
  connecting = false;
  clearTimeout(pollTimer);
  const old = token;
  token = null;
  if (old) request("disconnect", {token:old}, true).catch(() => {});
});
window.addEventListener("pageshow", (event) => { if (event.persisted) connect(); });

theme(preference("gdpr-chat-theme", "dark"));
font(preference("gdpr-chat-font", "Segoe UI"));
connect();
