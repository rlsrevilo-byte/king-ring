# King Ring

Jogo de recrutamento e batalha automática. O cliente continua sendo HTML/JavaScript; autenticação, sorteios, compras e configurações administrativas usam Firebase.

## Configuração obrigatória do Firebase

O repositório, sozinho, não contém um projeto Firebase. Para ativar login Google, salvamento remoto, funções e o painel ADM:

1. Crie um projeto no [Firebase Console](https://console.firebase.google.com/) e cadastre um app Web.
2. Em **Authentication → Sign-in method**, habilite Google e **Anônimo**. Em **Authorized domains**, inclua o domínio que hospedará o jogo.
3. Crie o banco Firestore em modo de produção.
4. Copie a configuração do app Web para `window.KR_FIREBASE_CONFIG` no início de `index.html` (`apiKey`, `authDomain`, `projectId` e `appId`). Esses valores identificam o app; nunca coloque chaves privadas ou credenciais de serviço no cliente.
5. Instale o Firebase CLI, selecione o projeto e publique:

   ```sh
   npm install --global firebase-tools
   firebase login
   firebase use --add
   cd functions && npm install && cd ..
   firebase deploy --only firestore:rules,functions,hosting
   ```

   O deploy de Cloud Functions pode exigir o plano Blaze e faturamento habilitado no projeto.

## Segurança e recursos

- O administrador autorizado é `rlsrevilo@gmail.com`. A autorização é conferida nas Cloud Functions e nas regras do Firestore; esconder a aba no navegador não é a proteção.
- Jogadores leem apenas o próprio perfil. Escritas de progresso passam por funções autenticadas; sorteios usam pesos do catálogo no servidor.
- O amistoso 1v1 usa presença e convites no Firestore; qualquer jogador online pode ser encontrado pelo apelido, sem diferenciar maiúsculas de minúsculas. Convidados recebem uma sessão anônima do Firebase; para ativar o recurso, habilite o provedor Anônimo e publique as regras do Firestore.
- Para impedir que uma partida simulada no navegador aumente o saldo ou as eliminações sem validação do servidor, contas Google recebem uma recompensa fixa de participação, limitada a uma por 30 segundos. Como o combate é calculado no navegador, eliminações de contas Google ainda não são contabilizadas no ranking.
- O documento público `game/public` guarda personagens, preços, chances, cenários e configurações. Somente a conta administradora pode alterá-lo.
- O painel ADM oferece editor de cenários pixel art (lápis, borracha, preenchimento, desfazer/refazer, zoom e gravação), edição/criação de personagens, raridades, sorteios, loja e configurações da arena.
- Configure o Firebase antes de usar login/ADM. Sem ele, o jogo permanece jogável como convidado e salva apenas no navegador.
- O progresso também é salvo automaticamente no navegador e a aba **Salvar** permite baixar/restaurar um backup JSON. Esse salvamento local funciona sem Firebase, mas não sincroniza entre aparelhos; guarde o backup para transferir o progresso.

**Repositório:** https://github.com/rlsrevilo-byte/king-ring
