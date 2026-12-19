(function () {
  const ADMIN_EMAIL = "rlsrevilo@gmail.com";
  const RARITIES = ["Comum", "Incomum", "Raro", "Lendário", "Mítico"];
  const TOOLS = ["Lápis", "Borracha", "Preencher"];
  const PALETTE = ["#111827", "#ffffff", "#e63946", "#f5cd30", "#2ecc71", "#3498db", "#9b59b6", "#e67e22", "#7d293e", "#284879", "#6b7280", "#f4f4f8"];
  let section = "overview";
  let selectedCharacter = "";
  let currentScenario = null;
  let color = PALETTE[0];
  let tool = "Lápis";
  let zoom = 10;
  let history = [];
  let historyIndex = -1;
  let painting = false;
  let strokeStart = null;

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const esc = (value) => String(value).replace(/[&<>"']/g, (char) => "&#" + char.charCodeAt(0) + ";");
  const slug = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
  const fallbackColor = { boxer: "#c0392b", jank: "#6b7280", tsu: "#f4f4f8", funcho: "#3f8f4a", garry: "#5b6a9a" };

  function isAdmin() {
    const user = window.krFirebase && window.krFirebase.currentUser();
    return Boolean(user && user.emailVerified && String(user.email).toLowerCase() === ADMIN_EMAIL);
  }

  function normalizeConfig() {
    const source = window.KR_GAME_CONFIG || {};
    const characters = source.characters || C;
    const normalized = {};
    Object.entries(characters).forEach(([id, character]) => {
      normalized[id] = {
        ...character,
        shopName: character.shopName || character.n,
        rarity: character.rarity || character.r || "Comum",
        r: character.rarity || character.r || "Comum",
        def: Number(character.def) || 0,
        cooldown: Number(character.cooldown) || 1,
        color: character.color || fallbackColor[id] || "#7b61a8",
        skill: character.skill || (id === "tsu" ? "area" : id === "funcho" ? "heal" : id === "garry" ? "transform" : "base"),
        price: Number(character.price ?? character.pr) || 300,
        shop: Boolean(character.shop),
        gacha: character.gacha !== false,
        w: Number(character.w) || 0
      };
    });
    const scenarios = Array.isArray(source.scenarios) ? clone(source.scenarios) : [];
    return {
      characters: normalized,
      scenarios,
      settings: { gachaPrice: 100, selectedScenario: "", ...(source.settings || {}) },
      updatedAt: source.updatedAt || null
    };
  }

  function setConfig(next) {
    window.KR_GAME_CONFIG = next;
    C = next.characters;
    ids = Object.keys(C);
  }

  async function saveConfig(next, message) {
    if (!isAdmin()) return toast("Acesso reservado ao administrador");
    try {
      const result = await window.krFirebase.saveAdminConfig(next);
      next.updatedAt = result.updatedAt;
      setConfig(next);
      toast(message || "Alterações salvas e aplicadas");
      render();
      return true;
    } catch (error) {
      console.error("Falha ao salvar configurações administrativas", error);
      toast(error.message || "Não foi possível salvar. Verifique a configuração Firebase.");
      return false;
    }
  }

  function selectSection(next) {
    section = next;
    renderAdmin();
  }

  function renderAdmin() {
    if (!isAdmin()) return toast("Acesso reservado ao administrador");
    const config = normalizeConfig();
    const tabs = [
      ["overview", "Visão geral"], ["scenarios", "Cenários"], ["characters", "Personagens"],
      ["create", "Criar personagem"], ["shop", "Loja"], ["odds", "Raridades e chances"], ["settings", "Configurações"]
    ];
    const content = {
      overview: overviewPanel(),
      scenarios: scenarioPanel(config),
      characters: characterPanel(config, false),
      create: characterPanel(config, true),
      shop: shopPanel(config),
      odds: oddsPanel(config),
      settings: settingsPanel(config)
    }[section] || overviewPanel();
    $("#v").innerHTML = `<section class="adm"><h2>Painel de administração</h2><p class="mut">Configurações globais; alterações são validadas e salvas no servidor.</p><div class="adm-tabs">${tabs.map(([id, title]) => `<button class="${section === id ? "" : "alt"}" onclick="KR_ADMIN.select('${id}')">${title}</button>`).join("")}</div>${content}</section>`;
    if (section === "scenarios") drawCanvas();
    if (section === "overview") loadOverview();
  }

  function overviewPanel() {
    const config = normalizeConfig();
    const date = config.updatedAt ? new Date(config.updatedAt).toLocaleString("pt-BR") : "Ainda não publicado";
    return `<div class="adm-grid"><div class="adm-panel"><small>Personagens</small><div class="adm-stat">${Object.keys(config.characters).length}</div></div><div class="adm-panel"><small>Cenários</small><div class="adm-stat">${config.scenarios.length}</div></div><div class="adm-panel"><small>Contas de jogadores</small><div class="adm-stat" id="admPlayers">Carregando…</div></div></div><div class="adm-panel"><b>Última atualização</b><p id="admUpdated">${esc(date)}</p><p class="mut">Os dados são salvos no Firestore; regras e funções recusam alterações de contas que não sejam administradoras.</p></div>`;
  }

  async function loadOverview() {
    try {
      const result = await window.krFirebase.adminOverview();
      const players = $("#admPlayers");
      const updated = $("#admUpdated");
      if (players) players.textContent = result.players;
      if (updated && result.updatedAt) updated.textContent = new Date(result.updatedAt).toLocaleString("pt-BR");
    } catch (error) {
      console.error("Falha ao carregar visão geral", error);
      const players = $("#admPlayers");
      if (players) players.textContent = "Indisponível";
    }
  }

  function freshScenario(name) {
    return { id: slug(name) || "cenario-novo", name: String(name || "Cenário novo").slice(0, 40), width: 32, height: 32, pixels: Array(1024).fill(null) };
  }

  function scenarioPanel(config) {
    if (!currentScenario) currentScenario = config.scenarios[0] ? clone(config.scenarios[0]) : freshScenario("Cenário novo");
    if (!history.length) { history = [currentScenario.pixels.slice()]; historyIndex = 0; }
    const options = config.scenarios.map((scenario) => `<option value="${esc(scenario.id)}" ${currentScenario.id === scenario.id ? "selected" : ""}>${esc(scenario.name)}</option>`).join("");
    return `<div class="adm-panel"><div class="adm-row"><label>Cenário salvo <select id="scenarioSelect" onchange="KR_ADMIN.loadScenario(this.value)"><option value="">Novo cenário</option>${options}</select></label><button class="alt" onclick="KR_ADMIN.newScenario()">Novo</button><button class="adm-danger" onclick="KR_ADMIN.deleteScenario()">Excluir</button></div><div class="adm-grid"><label>Nome<input id="scenarioName" maxlength="40" value="${esc(currentScenario.name)}"></label><label>Ferramenta<select id="pixelTool" onchange="KR_ADMIN.setTool(this.value)">${TOOLS.map((value) => `<option ${tool === value ? "selected" : ""}>${value}</option>`).join("")}</select></label></div><p>Paleta</p><div class="swatches">${PALETTE.map((value) => `<button class="swatch" aria-label="${value}" style="background:${value}" onclick="KR_ADMIN.setColor('${value}')"></button>`).join("")}<input id="customColor" type="color" value="${color}" aria-label="Cor personalizada" onchange="KR_ADMIN.setColor(this.value)"></div><div class="adm-row"><button class="alt" onclick="KR_ADMIN.undo()">Desfazer</button><button class="alt" onclick="KR_ADMIN.redo()">Refazer</button><button class="alt" onclick="KR_ADMIN.zoom(-2)">− Zoom</button><button class="alt" onclick="KR_ADMIN.zoom(2)">+ Zoom</button><button class="adm-danger" onclick="KR_ADMIN.clearScenario()">Apagar cenário</button><button onclick="KR_ADMIN.saveScenario()">Salvar cenário</button></div><div class="pixel-wrap"><canvas id="pixelCanvas" class="pixel-canvas" width="32" height="32" aria-label="Editor de cenário em pixel art"></canvas></div><p class="mut">Clique ou arraste para desenhar. O balde preenche áreas contíguas; os cenários salvos podem ser selecionados em Configurações.</p></div>`;
  }

  function drawCanvas() {
    const canvas = $("#pixelCanvas");
    if (!canvas || !currentScenario) return;
    canvas.style.width = `${32 * zoom}px`;
    canvas.style.height = `${32 * zoom}px`;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, 32, 32);
    currentScenario.pixels.forEach((value, index) => {
      const x = index % 32, y = Math.floor(index / 32);
      context.fillStyle = value || "#202338";
      context.fillRect(x, y, 1, 1);
    });
    context.strokeStyle = "rgba(255,255,255,.13)";
    context.lineWidth = .04;
    for (let line = 0; line <= 32; line++) {
      context.beginPath(); context.moveTo(line, 0); context.lineTo(line, 32); context.stroke();
      context.beginPath(); context.moveTo(0, line); context.lineTo(32, line); context.stroke();
    }
    canvas.onpointerdown = (event) => {
      event.preventDefault();
      if (tool === "Preencher") {
        fillAt(event);
        return;
      }
      painting = true;
      canvas.setPointerCapture(event.pointerId);
      strokeStart = currentScenario.pixels.slice();
      paintAt(event);
    };
    canvas.onpointermove = (event) => { if (painting) paintAt(event); };
    canvas.onpointerup = () => finishStroke();
    canvas.onpointercancel = () => finishStroke();
  }

  function paintAt(event) {
    const canvas = $("#pixelCanvas"), rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(31, Math.floor((event.clientX - rect.left) / rect.width * 32)));
    const y = Math.max(0, Math.min(31, Math.floor((event.clientY - rect.top) / rect.height * 32)));
    const next = tool === "Borracha" ? null : color;
    currentScenario.pixels[y * 32 + x] = next;
    const context = canvas.getContext("2d");
    context.fillStyle = next || "#202338";
    context.fillRect(x, y, 1, 1);
  }

  function finishStroke() {
    if (!painting) return;
    painting = false;
    if (strokeStart && strokeStart.some((pixel, index) => pixel !== currentScenario.pixels[index])) {
      history = history.slice(0, historyIndex + 1);
      history.push(currentScenario.pixels.slice());
      historyIndex = history.length - 1;
    }
    strokeStart = null;
  }

  function fillArea(x, y) {
    const start = y * 32 + x, target = currentScenario.pixels[start];
    if (target === color) return;
    const next = currentScenario.pixels.slice(), queue = [start];
    while (queue.length) {
      const index = queue.pop();
      if (next[index] !== target) continue;
      next[index] = color;
      const px = index % 32, py = Math.floor(index / 32);
      if (px > 0) queue.push(index - 1);
      if (px < 31) queue.push(index + 1);
      if (py > 0) queue.push(index - 32);
      if (py < 31) queue.push(index + 32);
    }
    history = history.slice(0, historyIndex + 1);
    history.push(next);
    historyIndex = history.length - 1;
    currentScenario.pixels = next;
    drawCanvas();
  }

  function fillAt(event) {
    const canvas = $("#pixelCanvas"), rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(31, Math.floor((event.clientX - rect.left) / rect.width * 32)));
    const y = Math.max(0, Math.min(31, Math.floor((event.clientY - rect.top) / rect.height * 32)));
    fillArea(x, y);
  }

  function formField(label, key, value, type, min, max) {
    const inputType = type || "text";
    const extra = inputType === "number" ? ` min="${min ?? 0}" max="${max ?? 100000}" step="any"` : "";
    return `<label>${label}<input data-field="${key}" type="${inputType}" value="${esc(value ?? "")}"${extra}></label>`;
  }

  function characterPanel(config, isNew) {
    const keys = Object.keys(config.characters);
    if (!selectedCharacter || !config.characters[selectedCharacter]) selectedCharacter = keys[0] || "";
    const character = isNew ? {
      n: "", shopName: "", d: "", rarity: "Comum", hp: 100, atk: 10, spd: 60, rng: 30,
      def: 0, cooldown: 1, skill: "base", w: 1, gacha: true, shop: false, price: 300, color: "#7b61a8"
    } : config.characters[selectedCharacter];
    const selector = isNew ? `<label>ID do personagem<input id="characterId" maxlength="32" placeholder="exemplo: ninja"></label>` : `<label>Editar personagem<select id="characterSelect" onchange="KR_ADMIN.selectCharacter(this.value)">${keys.map((id) => `<option value="${esc(id)}" ${selectedCharacter === id ? "selected" : ""}>${esc(config.characters[id].n)} (${esc(id)})</option>`).join("")}</select></label>`;
    return `<div class="adm-panel">${selector}<div class="adm-grid">${formField("Nome", "n", character.n)}${formField("Nome na loja", "shopName", character.shopName || character.n)}${formField("Descrição", "d", character.d)}${formField("Raridade", "rarity", character.rarity || character.r)}${formField("Vida (HP)", "hp", character.hp, "number", 1, 100000)}${formField("Dano", "atk", character.atk, "number", 0, 10000)}${formField("Velocidade", "spd", character.spd, "number", 0, 1000)}${formField("Alcance", "rng", character.rng, "number", 0, 2000)}${formField("Defesa", "def", character.def, "number", 0, 10000)}${formField("Recarga (segundos)", "cooldown", character.cooldown, "number", 0, 120)}${formField("Chance (peso)", "w", character.w, "number", 0, 100000)}${formField("Preço na loja", "price", character.price, "number", 0, 100000000)}<label>Aparência (cor)<input data-field="color" type="color" value="${esc(character.color || "#7b61a8")}"></label><label>Habilidade<select data-field="skill">${["base", "area", "heal", "transform"].map((skill) => `<option value="${skill}" ${character.skill === skill ? "selected" : ""}>${skill}</option>`).join("")}</select></label><label class="adm-check"><input data-field="gacha" type="checkbox" ${character.gacha !== false ? "checked" : ""}>Disponível no sorteio</label><label class="adm-check"><input data-field="shop" type="checkbox" ${character.shop ? "checked" : ""}>Disponível na loja</label></div><div class="adm-row"><button onclick="KR_ADMIN.saveCharacter(${isNew})">${isNew ? "Criar personagem" : "Salvar personagem"}</button>${!isNew ? '<button class="adm-danger" onclick="KR_ADMIN.deleteCharacter()">Excluir personagem</button>' : ""}</div></div>`;
  }

  function shopPanel(config) {
    const rows = Object.entries(config.characters).map(([id, character]) => `<tr><td>${esc(character.shopName || character.n)}</td><td><label class="adm-check"><input type="checkbox" ${character.shop ? "checked" : ""} onchange="KR_ADMIN.setShop('${esc(id)}',this.checked)">Na loja</label></td><td><input type="number" min="0" max="100000000" value="${Number(character.price) || 0}" onchange="KR_ADMIN.setPrice('${esc(id)}',this.value)"></td></tr>`).join("");
    return `<div class="adm-panel"><h3>Disponibilidade e preços</h3><div style="overflow:auto"><table class="adm-table"><thead><tr><th>Personagem</th><th>Disponível</th><th>Preço</th></tr></thead><tbody>${rows}</tbody></table></div><button onclick="KR_ADMIN.save()">Salvar loja</button></div>`;
  }

  function oddsPanel(config) {
    const rows = Object.entries(config.characters).map(([id, character]) => `<tr><td>${esc(character.n)}</td><td><label class="adm-check"><input type="checkbox" ${character.gacha !== false ? "checked" : ""} onchange="KR_ADMIN.setGacha('${esc(id)}',this.checked)">No sorteio</label></td><td><input type="number" min="0" max="100000" step="any" value="${Number(character.w) || 0}" onchange="KR_ADMIN.setWeight('${esc(id)}',this.value)"></td><td>${character.gacha && character.w > 0 ? ((character.w / Object.values(config.characters).filter((c) => c.gacha && c.w > 0).reduce((sum, c) => sum + c.w, 0)) * 100).toFixed(2) + "%" : "—"}</td></tr>`).join("");
    return `<div class="adm-panel"><h3>Pesos do sorteio</h3><p class="mut">A chance efetiva é o peso dividido pela soma dos pesos ativos; sorteios de contas Google são executados no servidor.</p><div style="overflow:auto"><table class="adm-table"><thead><tr><th>Personagem</th><th>Ativo</th><th>Peso</th><th>Chance</th></tr></thead><tbody>${rows}</tbody></table></div><button onclick="KR_ADMIN.save()">Salvar chances</button></div>`;
  }

  function settingsPanel(config) {
    const maps = config.scenarios.map((scenario) => `<option value="${esc(scenario.id)}" ${scenario.id === config.settings.selectedScenario ? "selected" : ""}>${esc(scenario.name)}</option>`).join("");
    return `<div class="adm-panel"><h3>Configurações do jogo</h3><div class="adm-grid">${formField("Preço de cada giro", "gachaPrice", config.settings.gachaPrice, "number", 0, 1000000)}<label>Cenário da arena<select id="selectedScenario"><option value="">Arena padrão</option>${maps}</select></label></div><button onclick="KR_ADMIN.saveSettings()">Salvar configurações</button></div>`;
  }

  function readCharacterForm() {
    const character = {};
    document.querySelectorAll("[data-field]").forEach((input) => {
      const key = input.dataset.field;
      character[key] = input.type === "checkbox" ? input.checked : input.type === "number" ? Number(input.value) : input.value.trim();
    });
    character.r = character.rarity;
    character.pr = character.price;
    return character;
  }

  async function saveCharacter(isNew) {
    const config = normalizeConfig();
    const character = readCharacterForm();
    const id = isNew ? slug($("#characterId").value || character.n) : selectedCharacter;
    if (!id || id.length < 2) return toast("O ID precisa ter ao menos 2 caracteres");
    if (isNew && config.characters[id]) return toast("Esse ID já existe");
    if (!character.n || !character.shopName) return toast("Preencha os nomes do personagem");
    config.characters[id] = character;
    selectedCharacter = id;
    const ok = await saveConfig(config, "Personagem salvo e aplicado");
    if (ok) { section = "characters"; renderAdmin(); }
  }

  async function deleteCharacter() {
    if (!selectedCharacter || !confirm(`Excluir ${normalizeConfig().characters[selectedCharacter].n}? Esta ação não pode ser desfeita.`)) return;
    const config = normalizeConfig();
    delete config.characters[selectedCharacter];
    selectedCharacter = Object.keys(config.characters)[0] || "";
    await saveConfig(config, "Personagem excluído");
  }

  async function saveScenario() {
    const config = normalizeConfig();
    const name = ($("#scenarioName").value || currentScenario.name).trim();
    if (!name) return toast("Dê um nome ao cenário");
    currentScenario.name = name;
    currentScenario.id = currentScenario.id || slug(name);
    if (!currentScenario.id) currentScenario.id = `mapa-${Date.now()}`;
    const at = config.scenarios.findIndex((scenario) => scenario.id === currentScenario.id);
    if (at >= 0) config.scenarios[at] = clone(currentScenario);
    else config.scenarios.push(clone(currentScenario));
    if (!config.settings.selectedScenario) config.settings.selectedScenario = currentScenario.id;
    if (await saveConfig(config, "Cenário salvo e disponível na arena")) renderAdmin();
  }

  function loadScenario(id) {
    const scenario = normalizeConfig().scenarios.find((item) => item.id === id);
    currentScenario = scenario ? clone(scenario) : freshScenario("Cenário novo");
    history = [currentScenario.pixels.slice()];
    historyIndex = 0;
    renderAdmin();
  }

  function newScenario() {
    currentScenario = freshScenario(`Cenário ${Date.now().toString().slice(-4)}`);
    history = [currentScenario.pixels.slice()];
    historyIndex = 0;
    renderAdmin();
  }

  async function deleteScenario() {
    const config = normalizeConfig();
    if (!config.scenarios.some((scenario) => scenario.id === currentScenario.id)) return toast("Esse cenário ainda não foi salvo");
    if (!confirm(`Excluir o cenário "${currentScenario.name}"?`)) return;
    config.scenarios = config.scenarios.filter((scenario) => scenario.id !== currentScenario.id);
    if (config.settings.selectedScenario === currentScenario.id) config.settings.selectedScenario = "";
    currentScenario = freshScenario("Cenário novo");
    if (await saveConfig(config, "Cenário excluído")) renderAdmin();
  }

  async function clearScenario() {
    if (!confirm("Apagar todos os pixels deste cenário?")) return;
    history = history.slice(0, historyIndex + 1);
    history.push(Array(1024).fill(null));
    historyIndex = history.length - 1;
    currentScenario.pixels = history[historyIndex].slice();
    drawCanvas();
  }

  function undo() {
    if (historyIndex <= 0) return;
    historyIndex--;
    currentScenario.pixels = history[historyIndex].slice();
    drawCanvas();
  }

  function redo() {
    if (historyIndex >= history.length - 1) return;
    historyIndex++;
    currentScenario.pixels = history[historyIndex].slice();
    drawCanvas();
  }

  function setColor(value) { color = value; }
  function setTool(value) { tool = value; }
  function setZoom(delta) { zoom = Math.max(4, Math.min(24, zoom + delta)); drawCanvas(); }

  async function saveSettings() {
    const config = normalizeConfig();
    config.settings.gachaPrice = Number(document.querySelector('[data-field="gachaPrice"]').value);
    config.settings.selectedScenario = $("#selectedScenario").value;
    await saveConfig(config);
  }

  async function save() { await saveConfig(normalizeConfig()); }
  async function setShop(id, value) { const config = normalizeConfig(); config.characters[id].shop = Boolean(value); await saveConfig(config); }
  async function setPrice(id, value) { const config = normalizeConfig(); config.characters[id].price = Number(value); await saveConfig(config); }
  async function setGacha(id, value) { const config = normalizeConfig(); config.characters[id].gacha = Boolean(value); await saveConfig(config); }
  async function setWeight(id, value) { const config = normalizeConfig(); config.characters[id].w = Number(value); await saveConfig(config); }

  function authChanged(event) {
    const user = event.detail;
    const allowed = Boolean(user && user.emailVerified && String(user.email).toLowerCase() === ADMIN_EMAIL);
    if (allowed && !T.admin) T.admin = ["ADM", renderAdmin];
    if (!allowed && T.admin) delete T.admin;
    const currentTab = document.querySelector("#n-admin");
    if (currentTab && !allowed && tab === "admin") tab = "col";
    render();
  }

  if (isAdmin()) T.admin = ["ADM", renderAdmin];
  window.KR_ADMIN = {
    isAdmin,
    select: selectSection,
    selectCharacter(id) { selectedCharacter = id; renderAdmin(); },
    saveCharacter,
    deleteCharacter,
    saveScenario,
    loadScenario,
    newScenario,
    deleteScenario,
    clearScenario,
    undo,
    redo,
    setColor,
    setTool,
    zoom: setZoom,
    saveSettings,
    save,
    setShop,
    setPrice,
    setGacha,
    setWeight,
    fill: fillAt
  };
  document.addEventListener("kr-auth", authChanged);
  authChanged({ detail: window.krFirebase && window.krFirebase.currentUser() });
})();
