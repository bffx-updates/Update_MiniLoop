import { ESPLoader, Transport } from "./esptool-bundle.js";
import { cena } from "./desenhos.js";

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const svg = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = { check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3), arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'), warn: svg('<path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4M12 17v.01"/>') };

// O MiniLoop ligado e o modo de gravação do chip têm o MESMO VID/PID (303A:1001).
// O módulo USB Host da BFMiDi em modo de gravação também: por isso, antes de
// gravar, a memória da placa é conferida (conferir()).
const FILTRO = [{ usbVendorId: 0x303a, usbProductId: 0x1001 }];
const TABELA = 0x8000, NVS = 0x9000, OTADATA = 0xe000, APP = [0x10000, 0x1f0000];
const PAGINA = "http://192.168.4.1";

const S = { porta: null, original: null, loader: null, transp: null, placa: null, man: null, imagens: null, ocupado: false, gravando: false, tocou: false };

// ── registro ──
const linhas = [];
function log(msg) {
  const l = `[${new Date().toLocaleTimeString("pt-BR", { hour12: false })}] ${msg}`;
  linhas.push(l); console.log(msg);
  const d = document.createElement("div"); d.textContent = l; $("log").appendChild(d); $("log").scrollTop = $("log").scrollHeight;
}
$("logCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(linhas.join("\n")); log("Registro copiado."); } catch { log("O navegador não deixou copiar."); } });

// ── tela ──
const PASSOS = ["Conectar", "Autorizar", "Conferir", "Gravar", "Pronto"];
$("rail").innerHTML = PASSOS.map((p) => `<div class="st"><span class="ic"><i class="bd">${IC.check}</i></span><span class="tx"><b>${p}</b><span class="s"></span></span></div>`).join("");
const SELO = { idle: ["Aguardando o MiniLoop", ""], busy: ["Trabalhando…", "is-busy"], ready: ["MiniLoop conectado", "is-ok"], flash: ["Gravando…", "is-busy"], done: ["Atualizado", "is-ok"], error: ["Algo deu errado", "is-err"] };
let quadro = "";
function tela({ passo, modo, titulo, desc = "", extra = "", legenda = "", arte = "", botoes = [] }) {
  root.dataset.mode = modo;
  $("pillText").textContent = SELO[modo][0]; $("pillState").className = "pill " + SELO[modo][1];
  document.querySelectorAll(".rail .st").forEach((el, i) => {
    el.classList.toggle("is-active", i === passo); el.classList.toggle("is-done", i < passo);
    if (i === passo) el.setAttribute("aria-current", "step"); else el.removeAttribute("aria-current");
    el.querySelector(".s").textContent = i < passo ? "feito" : i === passo ? "agora" : "a seguir";
  });
  $("eyebrow").textContent = `Passo ${passo + 1} de ${PASSOS.length}`;
  $("title").innerHTML = titulo; $("desc").innerHTML = desc; $("extra").innerHTML = extra; $("caption").textContent = legenda;
  if (arte && arte !== quadro) { quadro = arte; $("frame").innerHTML = ARTE[arte](); }
  const a = $("actions"); a.innerHTML = "";
  if (botoes.length) {
    const m = document.createElement("div"); m.className = "actions-main"; a.appendChild(m);
    for (const b of botoes) {
      const e = document.createElement(b.href ? "a" : "button");
      if (b.href) { e.href = b.href; e.setAttribute("download", b.nome || ""); } else { e.type = "button"; e.addEventListener("click", b.faz); }
      e.className = "btn" + (b.fraco ? " is-ghost" : ""); e.textContent = b.t; m.appendChild(e);
    }
  }
}
const ARTE = {
  ligar: () => cena("plug", "c", { move: "in" }),
  porta: () => cena("pc", "a", { ping: true }),
  ler: () => cena("scan", "c", { ping: true, data: true }),
  gravar: () => cena("flash", "c", { data: true }),
  parado: () => cena("idle", "c"),
};
const passosHtml = (l) => `<ol class="how is-plain">${l.map(([t, s]) => `<li><div class="how-b"><strong>${t}</strong>${s ? `<span>${s}</span>` : ""}</div></li>`).join("")}</ol>`;
const baixar = () => ({ t: "Baixar o arquivo", fraco: true, href: S.man ? S.man.fw.s3.file : "bin/firmware.bin", nome: `MiniLoop_${S.man ? S.man.version : ""}.bin` });
const novidades = () => {
  const r = S.man && S.man.notes; if (!r || !r.length) return "";
  return `<details class="steps" open><summary>O que há na ${esc(S.man.version)}</summary><ul class="tasks">${r.map((n) => `<li class="nota">${esc(n)}</li>`).join("")}</ul></details>`;
};

function telaConectar(aviso) {
  S.placa = null;
  if (!navigator.serial) return tela({
    passo: 0, modo: "idle", arte: "ligar", titulo: "Abra no Chrome ou no Edge",
    desc: "Este navegador não acessa a porta USB. Use o Chrome ou o Edge, num computador.",
    extra: `<div class="todo"><h2>Sem computador?</h2>${passosHtml([["Baixe o arquivo da versão nova"], ["Entre no Wi-Fi do MiniLoop", "De fábrica, BFX_MiniLoop, sem senha."], [`Abra ${PAGINA.slice(7)}`, "Em Sistema, escolha o arquivo e atualize."]])}</div>`,
    botoes: [baixar()],
  });
  tela({
    passo: 0, modo: "idle", arte: "ligar", titulo: "Conecte o MiniLoop", legenda: "Porta USB-C do MiniLoop",
    extra: (aviso ? `<div class="warnbox">${aviso}</div>` : "") + passosHtml([
      ["Deixe só o MiniLoop no computador", "Tire o cabo USB da BFMiDi, para não confundir as portas."],
      ["Ligue o cabo na porta USB-C", "Ele precisa passar dados: cabo só de carga não serve."],
      ["Clique em Procurar o MiniLoop", "Na janela do navegador, escolha BFX MiniLoop e clique em Conectar."],
    ]) + `<p class="note">Leva cerca de um minuto. Seus presets e ajustes ficam como estão.</p>`,
    botoes: [{ t: "Procurar o MiniLoop", faz: procurar }, baixar()],
  });
}

function telaAutorizar(aviso) {
  tela({
    passo: 1, modo: "busy", arte: "porta", titulo: "Autorize mais uma vez",
    desc: "O MiniLoop entrou em modo de gravação e aparece com outro nome.",
    extra: (aviso ? `<div class="warnbox">${aviso}</div>` : "") + passosHtml([["Clique em Escolher a porta"], ["Selecione USB JTAG/serial debug unit", "É a mesma placa, agora em modo de gravação."], ["Clique em Conectar"]]),
    botoes: [{ t: "Escolher a porta", faz: autorizar }, { t: "Cancelar", fraco: true, faz: () => telaConectar("Para o MiniLoop voltar ao normal, tire o cabo e ligue de novo.") }],
  });
}

const trabalhando = (passo, titulo, desc, arte) => tela({ passo, modo: "busy", titulo, desc, arte });

function telaPronto() {
  const p = S.placa, nova = S.man.version;
  const num = (v) => v.split(".").reduce((a, n) => a * 1000 + Number(n), 0);
  const igual = p.versao === nova, frente = !!p.versao && num(p.versao) > num(nova);
  if (p.tipo === "outra") return tela({
    passo: 2, modo: "ready", arte: "parado", titulo: "Esta placa não tem o MiniLoop",
    desc: "Ela tem outro programa. Se for uma placa nova para montar um MiniLoop, pode instalar.",
    extra: `<div class="warnbox">Instalar apaga tudo o que está nesta placa. Se ela é de outro aparelho, cancele.</div><p class="ids"><span>ESP32-S3, 4 MB</span><span>${esc(p.mac)}</span></p>`,
    botoes: [{ t: "Apagar e instalar", faz: gravar }, { t: "Cancelar", fraco: true, faz: cancelar }],
  });
  const linha = p.tipo === "nova" ? ["Placa nova", "sem programa", "is-new", "Vai receber o MiniLoop completo"]
    : [p.versao ? "Instalada" : "Programa incompleto", p.versao || "—", igual ? "is-ok" : "is-new", igual ? "Já está na versão mais nova" : frente ? "Mais nova que a publicada" : p.versao ? "Há versão nova" : "Uma gravação anterior não terminou"];
  tela({
    passo: 2, modo: "ready", arte: "parado", titulo: p.tipo === "nova" ? "Placa nova encontrada" : igual || frente ? "Já está atualizado" : "Pronto para atualizar",
    extra: `<div class="prows"><div class="prow"><div class="prow-a"><b>${linha[0]}</b><span class="prow-v"><b class="${/^\d/.test(linha[1]) ? "" : "is-word"}">${esc(linha[1])}</b>${igual ? "" : `<span class="prow-arrow">${IC.arrow}</span><b class="is-to">${esc(nova)}</b>`}</span></div>
      <div class="prow-b"><span class="badge ${linha[2]}">${linha[3]}</span></div></div></div>
      ${p.tipo === "nova" ? "" : `<p class="note">Seus presets e ajustes ficam como estão.</p>`}${novidades()}`,
    botoes: [{ t: p.tipo === "nova" ? "Instalar" : igual ? "Gravar de novo" : frente ? "Voltar para a " + nova : "Atualizar", faz: gravar }, { t: "Sair sem gravar", fraco: true, faz: cancelar }],
  });
}

function telaFim(voltou) {
  const nome = "BFX MiniLoop " + S.placa.mac.replace(/:/g, "").slice(-4).toUpperCase();
  tela({
    passo: 4, modo: "done", arte: "parado", titulo: "MiniLoop pronto", desc: `Agora ele está na versão ${esc(S.man.version)}.`,
    extra: (voltou ? "" : `<div class="warnbox">Se a luz do MiniLoop não acender em alguns segundos, tire o cabo e ligue de novo.</div>`) +
      `<div class="todo"><h2>Para usar pelo Bluetooth</h2>${passosHtml([["Na BFMiDi, escolha Bluetooth › Função › PEDAL", "É preciso ter o USB Host."], ["Ela conecta sozinha", `O nome de fábrica deste MiniLoop é ${esc(nome)}.`]])}</div>`,
    botoes: [{ t: "Atualizar outro MiniLoop", faz: () => telaConectar() }],
  });
}

function telaErro(err) {
  const bruto = String((err && err.message) || err), b = bruto.toLowerCase();
  let titulo = S.tocou ? "A gravação parou no meio" : "Não deu para continuar", desc, passos;
  const religar = [["Tire o cabo do MiniLoop"], ["Espere 3 segundos e ligue de novo"], ["Clique em Tentar de novo"]];
  if (err && err.recusada) { titulo = "Esta placa não é um MiniLoop"; desc = `<b>${esc(bruto)}</b> Nada foi gravado nela.`; passos = [["Tire o cabo dessa placa e ligue de novo", "Ela volta ao normal."], ["Deixe só o MiniLoop no computador"], ["Clique em Tentar de novo"]]; }
  else if (/failed to open|in use|already open|access denied|networkerror|invalidstate/.test(b)) { desc = "<b>A porta USB está em uso por outro programa.</b>"; passos = [["Feche outras abas e programas que usem o MiniLoop"], ...religar]; }
  else if (/baixar|fetch|http|conferência/.test(b)) { desc = "<b>O arquivo não baixou inteiro.</b> Nada foi gravado."; passos = [["Confira a internet"], ...religar]; }
  else if (/lost|disconnected|desconect|closed/.test(b)) { desc = "<b>O cabo saiu no meio do caminho.</b>"; passos = religar; }
  else { desc = "<b>O MiniLoop não respondeu em modo de gravação.</b>"; passos = [["Tire o cabo do MiniLoop"], ["Segure o botão BOOT da placa e ligue o cabo", "Solte o botão depois de ligar."], ["Clique em Tentar de novo"]]; }
  if (S.tocou) desc += " Não é defeito: basta gravar de novo." + (S.placa && S.placa.tipo === "mini" ? " Seus presets continuam guardados." : "");
  tela({ passo: S.passoErro ?? 2, modo: "error", arte: "ligar", titulo, desc, extra: `<div class="todo"><h2>O que fazer</h2>${passosHtml(passos)}</div><p class="tech">Mensagem técnica: <code>${esc(bruto)}</code></p>`,
    botoes: [{ t: "Tentar de novo", faz: () => telaConectar() }] });
}

// ── arquivos ──
async function carregarManifesto() {
  const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error("não consegui baixar a lista da versão (HTTP " + r.status + ")");
  S.man = await r.json(); $("pubVer").textContent = "v" + S.man.version;
}
async function baixarImagens() {
  if (S.imagens) return S.imagens;
  if (!S.man) await carregarManifesto();
  const out = {};
  await Promise.all(S.man.fw.s3.flash.map(async (f) => {
    const r = await fetch(f.file + "?v=" + f.sha256.slice(0, 12)).catch(() => null);
    if (!r || !r.ok) throw new Error("não consegui baixar " + f.file);
    const buf = await r.arrayBuffer();
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((x) => x.toString(16).padStart(2, "0")).join("");
    if (buf.byteLength !== f.size || h !== f.sha256) throw new Error("a conferência de " + f.file + " falhou");
    out[f.file.split("/").pop()] = { address: f.address, bytes: new Uint8Array(buf) };
  }));
  log("Arquivos baixados e conferidos.");
  return (S.imagens = out);
}
const texto = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return s; };

// ── porta ──
const info = (p) => { try { return p.getInfo() || {}; } catch { return {}; } };
const serve = (p) => info(p).usbVendorId === 0x303a && info(p).usbProductId === 0x1001;
async function pedirPorta() {
  try { return await navigator.serial.requestPort({ filters: FILTRO }); }
  catch (e) { if (e.name === "NotFoundError") return null; throw e; }
}
// Põe o MiniLoop em modo de gravação: abrir e fechar a 1200 bps. true = a placa
// saiu da USB (estava rodando o programa); false = já estava em modo de gravação.
async function modoGravacao(p) {
  let saiu = false;
  const ouvir = (e) => { if (!e.target || e.target === p || e.target === navigator.serial) saiu = true; };
  p.addEventListener?.("disconnect", ouvir);
  let falha = null;
  try {
    // O MiniLoop pode reiniciar já durante a abertura, e aí o open() falha: só é
    // erro de verdade se a placa continuar na USB.
    try { await p.open({ baudRate: 1200 }); } catch (e) { falha = e; log("abrir a 1200: " + e.message); }
    if (!falha) {
      try { await p.setSignals({ dataTerminalReady: true }); await sleep(100); await p.setSignals({ dataTerminalReady: false }); await sleep(100); } catch (e) { log("sinais: " + e.message); }
      try { await p.close(); } catch (e) { log("fechar: " + e.message); }
    }
    for (let i = 0; i < 12 && !saiu && p.connected !== false; i++) await sleep(250);
    if (falha && !saiu && p.connected !== false) throw falha;
  } finally { p.removeEventListener?.("disconnect", ouvir); }
  return saiu || p.connected === false;
}
async function portaNova(ms) {
  const fim = Date.now() + ms;
  do {
    const p = (await navigator.serial.getPorts()).find((x) => serve(x) && x !== S.original && x.connected === true);
    if (p) return p;
    await sleep(250);
  } while (Date.now() < fim);
  return null;
}

// ── os passos ──
async function rodada(passo, fn) {
  if (S.ocupado) return;
  S.ocupado = true; S.passoErro = passo;
  try { await fn(); }
  catch (e) { log("ERRO: " + (e.stack || e.message || e)); await soltar(); S.gravando = false; telaErro(e); }
  finally { S.ocupado = false; }
}
const procurar = () => rodada(0, async () => {
  const p = await pedirPorta(); if (!p) return;
  S.original = p; S.tocou = false; S.porta = null;
  trabalhando(1, "Preparando o MiniLoop", "Colocando em modo de gravação…", "ler");
  baixarImagens().catch(() => {});   // adianta; a falha aparece quando for usar
  if (await modoGravacao(p)) {
    log("O MiniLoop reiniciou em modo de gravação.");
    const n = await portaNova(3000);
    if (!n) return telaAutorizar();
    S.porta = n;
  } else { log("A placa já estava em modo de gravação, ou não é um MiniLoop."); S.porta = p; }
  await conferir();
});
const autorizar = () => rodada(1, async () => {
  const p = await pedirPorta(); if (!p) return;
  if (p === S.original && p.connected === false) return telaAutorizar("Essa é a porta antiga. Escolha USB JTAG/serial debug unit.");
  S.porta = p; await conferir();
});
const cancelar = () => rodada(2, async () => {
  let ok = false;
  trabalhando(2, "Saindo", "Reiniciando a placa…", "parado");
  try { ok = await reiniciar(S.loader); } catch (e) { log("reinício: " + e.message); }
  await soltar(); telaConectar(ok ? "Nada foi gravado." : "Nada foi gravado. Tire o cabo e ligue de novo para a placa voltar ao normal.");
});

async function soltar() {
  const t = S.transp; S.transp = S.loader = null;
  if (!t) return;
  // Se a placa já saiu da USB, o disconnect() pode esperar para sempre.
  await Promise.race([(async () => { try { await t.disconnect(); } catch { } })(), sleep(1500)]);
  try { t.reader && t.reader.releaseLock(); } catch { }
}
async function conectarChip() {
  let ultimo;
  for (const modo of ["no_reset", "default_reset", "no_reset"]) {
    try {
      await soltar(); await sleep(700);
      S.transp = ajustarLeitura(new Transport(S.porta, false));
      S.loader = new ESPLoader({ transport: S.transp, baudrate: 115200, romBaudrate: 115200, terminal: { clean() { }, writeLine: log, write: log } });
      await S.loader.main(modo);
      return S.loader;
    } catch (e) { ultimo = e; log(`Conexão (${modo}) falhou: ${e.message}`); }
  }
  throw ultimo;
}
async function ler(end, tam) {
  const d = await S.loader.readFlash(end, tam);
  // o chip ainda manda o MD5 (16 bytes) do que leu; sem tirar da fila, ele se
  // misturaria à resposta do próximo comando
  try { await S.transp.read(300).next(); } catch { }
  return d;
}
const recusar = (m) => { const e = new Error(m); e.recusada = true; return e; };

// Que placa é esta? Só depois disto a gravação é oferecida.
async function conferir() {
  S.passoErro = 2;
  trabalhando(2, "Conferindo a placa", "Lendo a memória, sem gravar nada…", "ler");
  const l = await conectarChip(), chip = String(l.chip && l.chip.CHIP_NAME || "");
  if (!chip.includes("ESP32-S3")) throw recusar(`O chip dela é ${chip || "desconhecido"}, e o do MiniLoop é ESP32-S3.`);
  const kb = await l.getFlashSize();
  if (kb === 16384) throw recusar("É a controladora BFMiDi, com memória de 16 MB.");
  if (kb !== 4096) throw recusar(`A memória dela não é de 4 MB (${kb ? kb / 1024 + " MB" : "não informada"}).`);
  const mac = String(await l.chip.readMac(l));
  const img = await baixarImagens(), tabela = await ler(TABELA, 0xc00), app = await ler(APP[0], 0x2000);
  const projeto = texto(app.subarray(0x50, 0x70)).replace(/\0.*$/s, "");
  if (/BFMIDI/i.test(projeto)) throw recusar("É o módulo USB Host da BFMiDi.");
  const vazio = (d) => d.every((x) => x === 0xff);
  const mesma = img["partitions.bin"].bytes.every((x, i) => x === tabela[i]);
  const placa = { mac, tipo: "outra", versao: "" };
  if (mesma) {
    // Qual dos dois espaços está em uso (a atualização pela página do MiniLoop alterna).
    const ota = await ler(OTADATA, 0x2000), v = new DataView(ota.buffer, ota.byteOffset);
    const seq = [0, 0x1000].map((o) => v.getUint32(o, true)).filter((n) => n && n !== 0xffffffff);
    const ativo = seq.length ? (Math.max(...seq) - 1) % 2 : 0;
    const marca = (d) => (/\{"fw":"(\d+\.\d+\.\d+)"/.exec(texto(d)) || [])[1] || "";
    placa.versao = marca(ativo ? await ler(APP[1], 0x2000) : app);
    // Sem a marca, mas com os ajustes do MiniLoop: gravação que não terminou.
    if (placa.versao || texto(await ler(NVS, 0x5000)).includes("miniloop")) placa.tipo = "mini";
    log(`Espaço em uso: ${ativo}.`);
  } else if (vazio(tabela) && vazio(app)) placa.tipo = "nova";
  S.placa = placa;
  log(`Placa: ${placa.tipo}, versão ${placa.versao || "—"}, ${mac}, programa "${projeto}".`);
  telaPronto();
}

const gravar = () => rodada(3, async () => {
  const img = await baixarImagens(), l = S.loader, completa = S.placa.tipo !== "mini";
  // Numa atualização só o programa e, por ÚLTIMO, a escolha do espaço: se o cabo sair
  // antes, um MiniLoop que usava o outro espaço ainda liga com a versão de antes.
  const nomes = completa ? ["firmware.bin", "partitions.bin", "boot_app0.bin", "bootloader.bin"] : ["firmware.bin", "boot_app0.bin"];
  const arq = nomes.map((n) => ({ data: texto(img[n].bytes), address: img[n].address }));
  const total = arq.reduce((a, f) => a + f.data.length, 0);
  tela({
    passo: 3, modo: "flash", arte: "gravar", titulo: completa ? "Instalando o MiniLoop" : "Atualizando o MiniLoop",
    extra: `<div class="prog"><div class="prog-n"><span id="progN">0</span><sup>%</sup></div>
      <div class="prog-bar" role="progressbar" aria-label="Andamento da gravação" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><p class="prog-s" id="progL"></p></div>
      <div class="hold">${IC.warn}<span>Não solte o cabo e não feche esta aba.</span></div>`,
  });
  const barra = document.querySelector(".prog-bar");
  const anda = (n, t) => { $("progN").textContent = n; barra.setAttribute("aria-valuenow", n); barra.firstElementChild.style.width = n + "%"; $("progL").textContent = t; };
  S.gravando = S.tocou = true;
  if (completa) { anda(0, "Apagando a placa…"); await l.eraseFlash(); }
  anda(0, "Gravando o programa…");
  await l.writeFlash({
    fileArray: arq, eraseAll: false, compress: true, flashSize: "keep", flashMode: "keep", flashFreq: "keep",
    reportProgress: (i, feito, de) => {
      let n = 0; for (let k = 0; k < i; k++) n += arq[k].data.length;
      anda(Math.min(99, Math.floor((n + (de ? feito / de : 0) * arq[i].data.length) / total * 100)), "Gravando o programa…");
    },
    calculateMD5Hash: typeof CryptoJS !== "undefined" ? (d) => CryptoJS.MD5(CryptoJS.enc.Latin1.parse(d)).toString() : undefined,
  });
  log(typeof CryptoJS !== "undefined" ? "Gravado e conferido." : "Gravado (sem a conferência MD5: a biblioteca não carregou).");
  anda(100, "Reiniciando o MiniLoop…");
  let ok = false;
  try { ok = await reiniciar(l); } catch (e) { log("reinício: " + e.message); }
  await soltar(); S.gravando = S.tocou = false;
  for (let i = 0; ok && i < 24 && S.original.connected === false; i++) await sleep(250);
  telaFim(ok);
});
window.addEventListener("beforeunload", (e) => { if (S.gravando) { e.preventDefault(); e.returnValue = ""; } });

// ── do atualizador da BFMiDi v17, já validado em bancada ──
// Limpa o "volte ao modo de gravação" e reinicia pelo watchdog; alimentar o
// watchdog é obrigatório. true = o chip parou de responder, ou seja, reiniciou.
async function reiniciar(l) {
  const OPT = 0x6000812c, CFG0 = 0x60008098, CFG1 = 0x6000809c, FEED = 0x600080ac, WP = 0x600080b0, KEY = 0x50d83aa1;
  let feitas = 0;
  try {
    for (const w of [[OPT, 0, 1], [WP, KEY], [CFG1, 2000], [CFG0, 0xd0000102], [FEED, 0x80000000]]) { await l.writeReg(...w); feitas++; }
  } catch (e) { if (!feitas) throw e; return true; }
  for (let a = 0; a < 3; a++) {
    await sleep(500);
    try { await l.readReg(OPT, 700); } catch { log("O chip reiniciou."); return true; }
    try { await l.writeReg(WP, KEY); await l.writeReg(FEED, 0x80000000); } catch { }
  }
  log("O chip não reiniciou sozinho."); return false;
}
// O readLoop original perde bytes quando o tempo de leitura acaba no meio.
function ajustarLeitura(t) {
  t.readLoop = async function* (timeout) {
    if (!this.reader) return;
    try {
      for (;;) {
        if (!this._l || this._de !== this.reader) { this._l = this.reader.read(); this._de = this.reader; }
        let tm = null;
        const fim = new Promise((_, no) => { tm = setTimeout(() => no(new Error("Read timeout exceeded")), timeout); });
        let r;
        try { r = await Promise.race([this._l, fim]); } finally { clearTimeout(tm); }
        this._l = null;
        if (!r || r.done || !r.value) break;
        yield r.value;
      }
    } catch { } finally { this.buffer = new Uint8Array(0); }
  };
  for (const k of ["setDTR", "setRTS"]) { const f = t[k]; t[k] = async (v) => { try { return await f.call(t, v); } catch (e) { log("sinal: " + e.message); } }; }
  return t;
}

telaConectar();
carregarManifesto().then(() => { if (root.dataset.mode === "idle") telaConectar(); }).catch((e) => { log(e.message); $("pubVer").textContent = "—"; });
