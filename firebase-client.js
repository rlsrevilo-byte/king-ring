(function () {
  const config = window.KR_FIREBASE_CONFIG;
  const configured = config && config.apiKey && config.authDomain && config.projectId && config.appId;
  let app = null;
  let auth = null;
  let db = null;
  let functions = null;
  let currentUser = null;

  function unavailable() {
    throw new Error("O Firebase ainda não foi configurado. Siga o guia no README.");
  }

  function callable(name, data) {
    if (!functions) return Promise.reject(new Error("Firebase ainda não configurado."));
    return functions.httpsCallable(name)(data).then((result) => result.data);
  }

  if (configured && window.firebase) {
    app = firebase.initializeApp(config);
    auth = firebase.auth();
    db = firebase.firestore();
    functions = firebase.functions();

    auth.onAuthStateChanged(async (user) => {
      currentUser = user;
      document.dispatchEvent(new CustomEvent("kr-auth", { detail: user }));
    });
    auth.getRedirectResult().catch((error) => {
      console.error("Falha ao concluir login Google", error);
    });
  }

  window.krFirebase = {
    configured: Boolean(app),
    currentUser: () => currentUser,
    database: () => db,
    openOnline: async () => {
      if (!auth || !db) return unavailable();
      let user = auth.currentUser;
      if (!user) {
        user = await new Promise((resolve) => {
          const unsubscribe = auth.onAuthStateChanged((nextUser) => {
            unsubscribe();
            resolve(nextUser);
          });
        });
      }
      if (!user) user = (await auth.signInAnonymously()).user;
      return { uid: user.uid, database: db };
    },
    signIn: async () => {
      if (!auth) return unavailable();
      const provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      if (window.matchMedia("(pointer: coarse)").matches) await auth.signInWithRedirect(provider);
      else await auth.signInWithPopup(provider);
    },
    signOut: async () => {
      if (!auth) return unavailable();
      await auth.signOut();
    },
    getGameConfig: () => callable("getGameConfig"),
    loadPlayer: () => callable("loadPlayer"),
    savePlayerProfile: (player) => callable("savePlayerProfile", {
      nick: String(player.nick || "").slice(0, 16),
      team: Array.isArray(player.team) ? player.team.slice(0, 6) : [],
      sk: player.sk && typeof player.sk === "object" ? player.sk : {}
    }),
    spin: () => callable("spinCharacter"),
    train: (id) => callable("trainCharacter", { id }),
    buyCharacter: (id) => callable("buyCharacter", { id }),
    completeMatch: () => callable("completeMatch"),
    adminOverview: () => callable("adminOverview"),
    saveAdminConfig: (config) => callable("adminSaveGameConfig", config)
  };
})();
