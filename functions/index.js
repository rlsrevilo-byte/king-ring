const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { HttpsError, onCall } = require("firebase-functions/v2/https");

initializeApp();
const db = getFirestore();
const ADMIN_EMAIL = "rlsrevilo@gmail.com";
const DEFAULT_CHARACTERS = {
  boxer: { n: "Boxer", shopName: "Boxer", hp: 120, atk: 14, spd: 70, rng: 30, def: 0, pr: 300, w: 40, rarity: "Comum", r: "Comum", d: "Agressivo, sempre de cara fechada. Irmão da Tsurina.", price: 300, shop: false, gacha: true, color: "#c0392b", skill: "base", cooldown: 0 },
  jank: { n: "Jank Tank", shopName: "Jank Tank", hp: 200, atk: 9, spd: 50, rng: 30, def: 0, pr: 300, w: 39.5, rarity: "Comum", r: "Comum", d: "Confiante e cheio de pose. Aguenta muita pancada.", price: 300, shop: false, gacha: true, color: "#6b7280", skill: "base", cooldown: 0 },
  tsu: { n: "Tsurina", shopName: "Tsurina", hp: 90, atk: 8, spd: 60, rng: 120, def: 0, pr: 700, w: 15, rarity: "Incomum", r: "Incomum", d: "Estudante com ataque em área. Nunca acerta o Boxer, aliado ou rival.", price: 700, shop: false, gacha: true, color: "#f4f4f8", skill: "area", cooldown: 0 },
  funcho: { n: "Funcho", shopName: "Funcho", hp: 110, atk: 5, spd: 55, rng: 30, def: 0, pr: 1200, w: 4.5, rarity: "Raro", r: "Raro", d: "Suporte que cura.", price: 1200, shop: false, gacha: true, color: "#3f8f4a", skill: "heal", cooldown: 1.6 },
  garry: { n: "Garry", shopName: "Garry", hp: 260, atk: 20, spd: 75, rng: 30, def: 0, pr: 0, w: 1, rarity: "Lendário", r: "Lendário", d: "Meio monstro.", price: 5000, shop: false, gacha: true, color: "#5b6a9a", skill: "transform", cooldown: 0 }
};
const DEFAULT_CONFIG = {
  characters: DEFAULT_CHARACTERS,
  scenarios: [],
  settings: { selectedScenario: "", gachaPrice: 100 },
  updatedAt: null
};

function requireAuth(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Entre com sua conta Google.");
  return request.auth.uid;
}

function requireAdmin(request) {
  const uid = requireAuth(request);
  const email = String(request.auth.token.email || "").toLowerCase();
  if (request.auth.token.email_verified !== true || email !== ADMIN_EMAIL) {
    throw new HttpsError("permission-denied", "Acesso reservado ao administrador.");
  }
  return uid;
}

function readConfig(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpsError("invalid-argument", "Configuração inválida.");
  }
  const characters = data.characters;
  const scenarios = data.scenarios;
  const settings = data.settings;
  if (!characters || typeof characters !== "object" || Array.isArray(characters)
    || Object.keys(characters).length < 1 || Object.keys(characters).length > 100) {
    throw new HttpsError("invalid-argument", "A lista de personagens deve ter entre 1 e 100 entradas.");
  }
  const ids = new Set();
  for (const [id, c] of Object.entries(characters)) {
    if (!/^[a-z0-9_-]{2,32}$/.test(id) || !c || typeof c !== "object") {
      throw new HttpsError("invalid-argument", "Identificador de personagem inválido.");
    }
    if (typeof c.n !== "string" || c.n.trim().length < 1 || c.n.length > 32
      || typeof c.d !== "string" || c.d.length > 240
      || !Number.isFinite(c.hp) || c.hp < 1 || c.hp > 100000
      || !Number.isFinite(c.atk) || c.atk < 0 || c.atk > 10000
      || !Number.isFinite(c.spd) || c.spd < 0 || c.spd > 1000
      || !Number.isFinite(c.rng) || c.rng < 0 || c.rng > 2000
      || !Number.isFinite(c.def) || c.def < 0 || c.def > 10000
      || !Number.isFinite(c.cooldown) || c.cooldown < 0 || c.cooldown > 120
      || !Number.isFinite(c.w) || c.w < 0 || c.w > 100000
      || !Number.isFinite(c.price) || c.price < 0 || c.price > 100000000
      || typeof c.shop !== "boolean" || typeof c.gacha !== "boolean"
      || typeof c.color !== "string" || !/^#[0-9a-f]{6}$/i.test(c.color)
      || typeof c.rarity !== "string" || c.rarity.trim().length < 1 || c.rarity.length > 24
      || typeof c.shopName !== "string" || c.shopName.trim().length < 1 || c.shopName.length > 32
      || !["base", "area", "heal", "transform"].includes(c.skill)) {
      throw new HttpsError("invalid-argument", `Dados inválidos para ${id}.`);
    }
    if (c.gacha && c.w > 0) ids.add(id);
  }
  if (!ids.size) throw new HttpsError("invalid-argument", "Ative ao menos um personagem no sorteio.");
  if (!Array.isArray(scenarios) || scenarios.length > 15) {
    throw new HttpsError("invalid-argument", "Lista de cenários inválida.");
  }
  const scenarioIds = new Set();
  for (const scenario of scenarios) {
    if (!scenario || typeof scenario.id !== "string" || !/^[a-z0-9_-]{1,32}$/.test(scenario.id)
      || scenarioIds.has(scenario.id) || typeof scenario.name !== "string"
      || scenario.name.trim().length < 1 || scenario.name.length > 40
      || !Number.isInteger(scenario.width) || scenario.width < 8 || scenario.width > 64
      || !Number.isInteger(scenario.height) || scenario.height < 8 || scenario.height > 64
      || !Array.isArray(scenario.pixels) || scenario.pixels.length !== scenario.width * scenario.height
      || scenario.pixels.some((pixel) => pixel !== null && (typeof pixel !== "string" || !/^#[0-9a-f]{6}$/i.test(pixel)))) {
      throw new HttpsError("invalid-argument", "Um cenário está inválido ou excede o limite.");
    }
    scenarioIds.add(scenario.id);
  }
  if (!settings || typeof settings !== "object"
    || !Number.isFinite(settings.gachaPrice) || settings.gachaPrice < 0 || settings.gachaPrice > 1000000
    || typeof settings.selectedScenario !== "string"
    || (settings.selectedScenario && !scenarioIds.has(settings.selectedScenario))) {
    throw new HttpsError("invalid-argument", "Configurações gerais inválidas.");
  }
  return { characters, scenarios, settings, updatedAt: Date.now() };
}

function defaultPlayer(characters = DEFAULT_CHARACTERS) {
  const first = Object.keys(characters);
  const starter = first.slice(0, 2);
  const own = Object.fromEntries(starter.map((id) => [id, 1]));
  const lv = Object.fromEntries(starter.map((id) => [id, 1]));
  return {
    m: 500,
    own,
    lv,
    team: starter,
    sk: {},
    k: 0,
    nick: ""
  };
}

exports.getGameConfig = onCall(async () => {
  const snapshot = await db.doc("game/public").get();
  return snapshot.exists ? snapshot.data() : DEFAULT_CONFIG;
});

exports.loadPlayer = onCall(async (request) => {
  const uid = requireAuth(request);
  const ref = db.doc(`players/${uid}`);
  const [snapshot, configSnapshot] = await Promise.all([ref.get(), db.doc("game/public").get()]);
  const config = configSnapshot.exists ? configSnapshot.data() : DEFAULT_CONFIG;
  const characters = config.characters || DEFAULT_CHARACTERS;
  if (!snapshot.exists) {
    const player = defaultPlayer(characters);
    await ref.create(player);
    return player;
  }
  const player = snapshot.data();
  const ids = new Set(Object.keys(characters));
  player.own = Object.fromEntries(Object.entries(player.own || {}).filter(([id]) => ids.has(id)));
  player.lv = Object.fromEntries(Object.entries(player.lv || {}).filter(([id]) => ids.has(id)));
  player.team = (player.team || []).filter((id) => ids.has(id) && player.own[id]).slice(0, 6);
  if (!player.team.length) {
    const owned = Object.keys(player.own);
    if (!owned.length && ids.size) {
      const starter = [...ids].slice(0, 2);
      starter.forEach((id) => { player.own[id] = 1; player.lv[id] = 1; });
      player.team = starter;
    } else {
      player.team = owned.slice(0, 2);
    }
  }
  player.sk = Object.fromEntries(Object.entries(player.sk || {}).filter(([id]) => ids.has(id) && player.own[id]));
  await ref.set(player);
  return player;
});

exports.savePlayerProfile = onCall(async (request) => {
  const uid = requireAuth(request);
  const { nick, team, sk } = request.data || {};
  if (typeof nick !== "string" || nick.length > 16 || !Array.isArray(team)
    || team.length < 1 || team.length > 6 || new Set(team).size !== team.length
    || !sk || typeof sk !== "object" || Array.isArray(sk)) {
    throw new HttpsError("invalid-argument", "Perfil inválido.");
  }
  const playerRef = db.doc(`players/${uid}`);
  const playerSnapshot = await playerRef.get();
  if (!playerSnapshot.exists) throw new HttpsError("failed-precondition", "Perfil ainda não inicializado.");
  const player = playerSnapshot.data();
  const configSnapshot = await db.doc("game/public").get();
  const config = configSnapshot.exists ? configSnapshot.data() : DEFAULT_CONFIG;
  const ids = new Set(Object.keys(config.characters || DEFAULT_CHARACTERS));
  if (team.some((id) => !ids.has(id) || !player.own[id])) {
    throw new HttpsError("invalid-argument", "A equipe contém personagem não desbloqueado.");
  }
  const allowedSkins = new Set(["base", "bronze", "gold", "diamond", "plat"]);
  if (Object.entries(sk).some(([id, skin]) => !ids.has(id) || !player.own[id]
    || !allowedSkins.has(skin)
    || (skin === "gold" && (Number(player.k) || 0) < 25)
    || (skin === "diamond" && (Number(player.k) || 0) < 75)
    || (skin === "plat" && (Number(player.k) || 0) < 150))) {
    throw new HttpsError("invalid-argument", "A lista de skins contém dados inválidos.");
  }
  await playerRef.update({ nick, team, sk });
  await db.doc(`leaderboard/${uid}`).set({
    name: nick || String(request.auth.token.name || "Jogador").slice(0, 16),
    k: Number(player.k) || 0
  });
  return { ok: true };
});

exports.spinCharacter = onCall(async (request) => {
  const uid = requireAuth(request);
  const playerRef = db.doc(`players/${uid}`);
  const configRef = db.doc("game/public");
  return db.runTransaction(async (tx) => {
    const [playerSnapshot, configSnapshot] = await Promise.all([tx.get(playerRef), tx.get(configRef)]);
    if (!playerSnapshot.exists) throw new HttpsError("failed-precondition", "Perfil não inicializado.");
    const player = playerSnapshot.data();
    const config = configSnapshot.exists ? configSnapshot.data() : DEFAULT_CONFIG;
    const price = config.settings?.gachaPrice ?? 100;
    if (player.m < price) throw new HttpsError("failed-precondition", "Dinheiro insuficiente.");
    const pool = Object.entries(config.characters || DEFAULT_CHARACTERS)
      .filter(([, character]) => character.gacha && character.w > 0);
    const total = pool.reduce((sum, [, character]) => sum + character.w, 0);
    let roll = Math.random() * total;
    let id = pool[pool.length - 1][0];
    for (const [candidate, character] of pool) {
      roll -= character.w;
      if (roll < 0) {
        id = candidate;
        break;
      }
    }
    const duplicate = Boolean(player.own[id]);
    player.m = player.m - price + (duplicate ? 50 : 0);
    if (!duplicate) {
      player.own[id] = 1;
      player.lv[id] = 1;
    }
    tx.set(playerRef, player);
    return { player, id, duplicate };
  });
});

exports.trainCharacter = onCall(async (request) => {
  const uid = requireAuth(request);
  const id = request.data && request.data.id;
  if (typeof id !== "string") throw new HttpsError("invalid-argument", "Personagem inválido.");
  const playerRef = db.doc(`players/${uid}`);
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(playerRef);
    if (!snapshot.exists) throw new HttpsError("failed-precondition", "Perfil não inicializado.");
    const player = snapshot.data();
    const level = Number(player.lv[id]) || 1;
    const price = 100 * level;
    if (!player.own[id]) throw new HttpsError("permission-denied", "Personagem ainda não desbloqueado.");
    if (level >= 10) throw new HttpsError("failed-precondition", "Nível máximo atingido.");
    if (player.m < price) throw new HttpsError("failed-precondition", "Dinheiro insuficiente.");
    player.m -= price;
    player.lv[id] = level + 1;
    tx.set(playerRef, player);
    return player;
  });
});

exports.completeMatch = onCall(async (request) => {
  const uid = requireAuth(request);
  const playerRef = db.doc(`players/${uid}`);
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(playerRef);
    if (!snapshot.exists) throw new HttpsError("failed-precondition", "Perfil não inicializado.");
    const player = snapshot.data();
    const now = Date.now();
    if (now - (Number(player.lastMatchAt) || 0) < 30000) {
      throw new HttpsError("resource-exhausted", "Aguarde antes de receber a recompensa da próxima partida.");
    }
    player.m = (Number(player.m) || 0) + 10;
    player.lastMatchAt = now;
    tx.set(playerRef, player);
    tx.set(db.doc(`leaderboard/${uid}`), {
      name: player.nick || String(request.auth.token.name || "Jogador").slice(0, 16),
      k: Number(player.k) || 0
    });
    return player;
  });
});

exports.buyCharacter = onCall(async (request) => {
  const uid = requireAuth(request);
  const id = request.data && request.data.id;
  if (typeof id !== "string") throw new HttpsError("invalid-argument", "Personagem inválido.");
  const playerRef = db.doc(`players/${uid}`);
  const configRef = db.doc("game/public");
  return db.runTransaction(async (tx) => {
    const [playerSnapshot, configSnapshot] = await Promise.all([tx.get(playerRef), tx.get(configRef)]);
    if (!playerSnapshot.exists) throw new HttpsError("failed-precondition", "Perfil não inicializado.");
    const player = playerSnapshot.data();
    const config = configSnapshot.exists ? configSnapshot.data() : DEFAULT_CONFIG;
    const character = config.characters && config.characters[id];
    if (!character || character.shop !== true) {
      throw new HttpsError("failed-precondition", "Esse personagem não está disponível na loja.");
    }
    if (player.own[id]) throw new HttpsError("already-exists", "Você já possui esse personagem.");
    if (player.m < character.price) throw new HttpsError("failed-precondition", "Dinheiro insuficiente.");
    player.m -= character.price;
    player.own[id] = 1;
    player.lv[id] = 1;
    tx.set(playerRef, player);
    return player;
  });
});

exports.adminOverview = onCall(async (request) => {
  requireAdmin(request);
  const [players, config] = await Promise.all([
    db.collection("players").count().get(),
    db.doc("game/public").get()
  ]);
  const data = config.exists ? config.data() : DEFAULT_CONFIG;
  return {
    players: players.data().count,
    characters: Object.keys(data.characters || {}).length,
    scenarios: (data.scenarios || []).length,
    updatedAt: data.updatedAt || null
  };
});

exports.adminSaveGameConfig = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const config = readConfig(request.data);
  await db.doc("game/public").set({ ...config, updatedBy: adminUid });
  return { ok: true, updatedAt: config.updatedAt };
});
