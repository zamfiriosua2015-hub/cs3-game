# Counter Strike 3 — Multiplayer (gratis, pe Vercel)

> ## 🎯 UPDATE — CT-ul de la Mid Doors (Dust 2) nu mai e țintă gratuită
> - Botul CT care ține mid-ul stă acum **în lateral, în spatele zidului**
>   de la Mid Doors, nu fix în fața T spawn-ului prin golul ușilor.
> - Face **peek** scurt la marginea ușilor (trage), apoi se retrage după
>   zid câteva secunde — ca în CS2. Nu mai avansează în deschis pe
>   linia de tragere și nu mai urmărește un inamic dispărut prin mid.
> - La fel și coechipierul CT care ține mid-ul când joci tu CT în 5v5.
> - **HE în smoke:** grenada HE explodată în/lângă un smoke face o
>   **gaură în smoke ~2,6 secunde** (vezi și tragi prin ea, boții la
>   fel), apoi smoke-ul se umple la loc. Sincronizat la prieten.

> ## 🔍 UPDATE QA — verificat tot cu mai multe conturi de test
> - Invitațiile dublate nu se mai creează; invitațiile pending expiră după 5 minute.
> - Radio-ul oaspetelui (Z + 1-6 / tap radar) ajunge acum la boții simulați
>   de host — ordinele Follow/Hold/Go A/Go B/Rush/Need backup funcționează
>   și pentru oaspete în 5v5, nu doar pentru host.
> - Dacă prietenul se deconectează, primești avertisment pe ecran
>   (și mesaj când se reconectează).
> - Evenimentele necunoscute sunt respinse de server; snapshot-ul hostului
>   are limită de mărime.
> - Test nou `test/e2e-match.mjs`: 4 conturi, meci simulat pe mai multe
>   runde (freeze, damage în trepte, headshot, respawn, plant/defuse,
>   takeover, assist, radio, deconectare).

> ## 🩹 UPDATE — damage desync reparat + freeze time
> - Un glonț = **un singur hit**: evenimentele au ID unic, duplicatele
>   (poll-uri suprapuse/reîncercări) sunt ignorate pe server ȘI pe client.
> - Loviturile primite se aplică **pe rând**, cu flash roșu, săgeată spre
>   cel care trage și HP care scade vizibil în trepte (ex. Glock:
>   100 → 74 → 48 → 22). Hitmarker-ul arată damage-ul (-26).
> - **Freeze time 10 secunde** la început de rundă: poți cumpăra (B),
>   dar nu te miști și nu tragi — nimeni nu mai ajunge instant în
>   spawn-ul celuilalt. Countdown-ul se vede sus pe ambele ecrane.
>   Cumpărarea durează **20s în total**: 10s freeze + încă 10s după ce
>   runda pornește (doar din spawn). Meniul de cumpărare **nu mai pune
>   jocul pe pauză** — runda, boții și prietenul merg mai departe cât
>   cumperi; tu doar stai pe loc cât e meniul deschis. Ceasul din
   meniul de cumpărare arată live freeze/buy rămas. Online, freeze-ul
   rundei 1 pornește abia când ambii jucători sunt în meci, ca să aibă
   amândoi cele 10 secunde întregi. **Jump-throw**: grenada aruncată în aer (slot 4, săritură + click/FIRE) zboară mult mai departe, ca în CS2, și se vede și la prieten. **F** inspect merge și direct din
   meniul de cumpărare (îl închide și arată arma).
> - Fișiere schimbate: `public/game.js`, `public/mp.js`, `public/mp.css`,
>   `public/index.html`, `lib/server.js`, `README.md`.

> ## 🎮 UPDATE — bot takeover + assist + cine mai e viu (offline = online)
> Jocul online a fost sincronizat cu ultima versiune offline:
> - **Bot takeover (5v5, și online):** mori → spectate pe un coechipier →
>   apeși **E** (pe telefon butonul galben **INTRĂ ÎN BOT**, **Q** / **›** = alt
>   coechipier) și joci în locul lui runda aia, cu arma/viața/banii lui.
>   Dacă mori și în el, apeși **E** iar și intri în următorul coechipier viu.
>   **Banii și arma rămân la bot** runda următoare, nu la tine. La **1v1 nu
>   există takeover** (nu sunt boți). Online, fiecare intră doar în boții
>   echipei lui, iar prietenul te vede mișcându-te în corpul botului.
> - **Assist:** 40+ damage sau flash pe un inamic + coechipierul îl omoară =
>   **Killer + Assister** în killfeed (pe ambele ecrane online), coloana **A**
>   în scoreboard (**Tab**) și **+$50** pentru assister.
> - **Bara de sus** arată cine mai e viu din **ambele echipe** (morții gri,
>   tu încercuit verde, botul în care ești aprins galben).
> - **HUD telefon** reparat din offline (HP vizibil, fără suprapuneri) +
>   repararea duelului din runda 2 rămâne valabilă.
>
> ### Fișiere de urcat pentru acest update (peste cele vechi, la rădăcina repo-ului)
> - `public/index.html`, `public/style.css`, `public/game.js`,
>   `public/mp.js`, `public/mp.css`, `lib/server.js`, `README.md`
> Apoi **Commit changes** — Vercel redeployează singur; reîncarcă cu **Ctrl+F5**
> pe laptop și închide/redeschide tab-ul pe telefon. Conturile/username-urile
> rămân; nu trebuie refăcut nimic în Vercel/Supabase.

> ## 🔧 UPDATE — reparat duelul din runda 2 + HUD telefon
> - **Bug reparat:** din runda 2, cel de pe laptop îl vedea pe cel de pe telefon
>   întins pe jos (mort) și nu putea trage în el. Acum prietenul **respawnează
>   viu, în picioare, cu 100 HP** la fiecare rundă, pe ambele ecrane, iar
>   loviturile vechi din runda trecută nu mai ajung în runda nouă.
> - **HUD telefon reparat:** bara de HP nu mai e ascunsă sub radar, iar scorul,
>   sloturile 1-5 și muniția nu se mai suprapun pe telefonul ținut orizontal.
>
> ### Fișiere de urcat pentru acest update (peste cele vechi, la rădăcina repo-ului)
> - `public/game.js`, `public/mp.js`, `public/mp.css`, `lib/server.js`, `README.md`
> Apoi **Commit changes** — Vercel redeployează singur; reîncarcă cu **Ctrl+F5**
> pe laptop și închide/redeschide tab-ul pe telefon.

> ## ⚠️ UPDATE IMPORTANT — jocul online ESTE acum jocul offline
> Versiunea veche online era un joc simplificat, diferit de cel offline. **Am reconstruit-o:**
> acum online joci **exact jocul offline** (aceleași hărți Dust 2 / Mirage, meniu, sloturi 1-5,
> Zeus, Butterfly Emerald, radio Z+1-6, fulare roșii/albastre, alegere Terorist/Counter,
> magazine T și CT, bunny hop, inspect F) **plus** conturi, invitații Accept/Decline și
> meci 1v1 / 5v5 cu prietenul (el apare în joc cu fularul opus; la 5v5 echipa ta de boți
> contra echipa lui de boți). Solo cu boți merge din același meniu cât aștepți prietenul.
>
> ### Cum actualizezi site-ul deja pus pe Vercel (cs3-game-henna.vercel.app)
> Nu trebuie să refaci proiectul. În repository-ul GitHub `cs3-game`:
> 1. Deschide folderul **`public`** din repository.
> 2. **Add file → Upload files** și urcă fișierele din `cs3-multiplayer-update.zip`
>    (folderul `public` din zip), peste cele vechi — GitHub le înlocuiește:
>    - `public/index.html` (înlocuit)
>    - `public/style.css` (înlocuit)
>    - `public/game.js` (înlocuit — jocul offline complet)
>    - `public/mp.js` (**nou** — login/invitații/sincronizare)
>    - `public/mp.css` (**nou**)
>    - `public/three.min.js` (**nou** — motorul 3D, același ca offline)
> 3. Apasă **Commit changes**. Vercel redeployează singur în ~1 minut.
> 4. Reîncarcă site-ul cu **Ctrl+F5** (ca să nu vezi varianta veche din cache).
>
> Backend-ul (`api/`, `lib/`, `supabase/`) **nu s-a schimbat** — conturile, username-urile
> și invitațiile rămân cum erau. Pașii Supabase/Google de mai jos rămân valabili.

Joc FPS multiplayer în browser: duel **1 vs 1** sau **5 vs 5** (echipa ta de boți contra
echipa prietenului), Dust 2 / Mirage, Terorist (fular roșu, plantezi C4) sau
Counter-Terorist (fular albastru, defuse kit), magazin cu prețuri CS2, Zeus, Butterfly
Emerald, bunny hop, radio Z+1-6, inspect F. Cont cu Google sau email+parolă, username
**unic și permanent**, invitații cu **Accept / Decline**.

Totul merge pe planuri **gratuite**: Vercel (site + API) + Supabase (conturi/invitații/meciuri).

---

## Pasul 1 — Cont Vercel (gratis)

1. Intră pe https://vercel.com/signup și alege **Continue with Google**.
2. Alege planul **Hobby** (gratuit). Nu trebuie card.

## Pasul 2 — Pune jocul online pe Vercel

Varianta simplă (GitHub):
1. Fă-ți cont gratuit pe https://github.com dacă nu ai.
2. Creează un repository nou (ex: `cs3-multiplayer`), public sau privat.
3. Urcă tot conținutul acestui folder în repository (butonul **Add file → Upload files**).
4. În Vercel: **Add New → Project → Import** repository-ul.
5. La **Project Name** scrie numele domeniului gratuit, ex: `cs3-game`
   → site-ul va fi `https://cs3-game.vercel.app` (dacă numele e luat, încearcă
   `playcs3`, `cs3-duel`, etc.). Framework Preset: **Other**. Nu schimba nimic altceva.
6. Apasă **Deploy**. După ~1 minut ai linkul jocului.

> Jocul merge imediat cu **email + parolă**, dar fără Pasul 3 conturile NU se salvează
> permanent (serverless-ul uită datele). Fă Pasul 3 înainte să inviți prietenul.

## Pasul 3 — Supabase gratuit (conturi + invitații + meciuri persistente)

1. Intră pe https://supabase.com → **Start your project** → login cu GitHub/Google.
2. **New project**: nume `cs3`, alege o parolă de bază de date (noteaz-o), regiune
   cea mai apropiată (ex: Frankfurt). Plan **Free**.
3. În proiect: meniul **SQL Editor → New query**, lipește tot conținutul fișierului
   `supabase/schema.sql` din acest folder și apasă **Run**.
4. Meniul **Settings → API**: copiază
   - **Project URL** (ex: `https://abcd.supabase.co`)
   - cheia **`service_role`** (secretă! nu o da nimănui, nu o pune în frontend)
5. În Vercel: proiectul tău → **Settings → Environment Variables**, adaugă:
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_SERVICE_KEY` = cheia service_role
6. **Deployments → ⋯ pe ultimul deploy → Redeploy**.

## Pasul 4 — Login cu Google (opțional, dar recomandat)

Fără acest pas, butonul Google e ascuns și merge login cu email + parolă.

1. Intră pe https://console.cloud.google.com → creează un proiect nou (ex: `cs3`).
2. **APIs & Services → OAuth consent screen**: tip **External**, nume aplicație
   `Counter Strike 3`, emailul tău la suport și developer contact. Salvează.
   (Dacă cere "Test users", adaugă emailurile tale și ale prietenului sau apasă
   **Publish app** ca să poată intra oricine.)
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized redirect URIs** → Add URI:
     `https://cs3-game.vercel.app/api/auth/google/callback`
     (înlocuiește `cs3-game` cu domeniul tău real de pe Vercel)
4. Copiază **Client ID** și **Client secret**.
5. În Vercel → **Settings → Environment Variables**, adaugă:
   - `GOOGLE_CLIENT_ID` = Client ID
   - `GOOGLE_CLIENT_SECRET` = Client secret
6. **Redeploy** din nou. Acum butonul „Continuă cu Google" apare pe prima pagină.

După primul login (Google sau email), fiecare își alege **username-ul unic**.
Dacă e luat, alege altul. Username-ul e **permanent**: același cont Gmail = același
username pe orice dispozitiv, nu se poate schimba.

## Pasul 5 — Cum joacă prietenul tău

1. Îi trimiți linkul, ex: `https://cs3-game.vercel.app`
2. El se loghează (Google sau email), își alege username-ul și ți-l spune.
3. Tu scrii username-ul lui în căsuța **DUEL 1 vs 1**, alegi hartă/dificultate/echipă
   și apeși **INVITĂ LA DUEL 1v1** sau **INVITĂ LA 5 vs 5**.
4. Lui îi apare popup cu **ACCEPT / DECLINE**. Dacă dă Accept, intrați amândoi în meci:
   tu ești echipa aleasă, el echipa opusă. La 5v5 fiecare are 4 boți în echipă.

## Controale

- **Laptop:** WASD mișcare, click pe joc = mouse blocat (pointer lock, întoarcere
  nelimitată, Esc deblochează), click stânga tragi (poți mișca ținta în timp ce tragi),
  click dreapta scope AWP/SSG/AUG/SG, **B** magazin (doar în spawn, primele 20s: 10s freeze + 10s în rundă; jocul nu se pune pe pauză cât cumperi),
  **1-5** sloturi (1 armă, 2 pistol, 3 cuțit/Zeus, 4 grenadă, 5 bombă/defuse),
  **4** de mai multe ori = schimbi grenada, **3 de două ori** = Zeus (charge 15s),
  **E** ținut = plantează/defuse, **F** inspect (~2,8s, nu se poate spama până nu se termină animația; trasul îl anulează), **Z apoi 1-6** radio
  (1 Follow me, 2 Go go go, 3 Hold, 4 Go A, 5 Go B, 6 Need backup),
  **Space** ținut cu cuțitul = bunny hop, **Tab** scoreboard (K/A/D/$), **R** reload.
  Mori în 5v5: **E** = intri în coechipierul bot (iar **E** pentru următorul
  dacă mori și în el), **Q** = alt coechipier la spectate.
  No-scope cu AWP/SSG: fără țintă, glonțul zboară în sus/random; kill-ul fără scope arată mare **NO SCOPE!** pe ambele ecrane. Săritura = spread mare.
  Bomba plantată explodează cu rază letală ~14m (damage până la 22m, ambele echipe);
  HP-ul se colorează verde/galben/roșu după ce ți-ar face explozia la distanța curentă.
  După ce runda e decisă mai joci 3 secunde (mișcare/tragi/omori), apoi reset + freeze.
  În cele 3 secunde se arată **★ MVP**-ul rundei (killuri/damage/assist/plant/defuse/clutch,
  din echipa câștigătoare; online îl calculează hostul și se vede la fel pe ambele ecrane,
  inclusiv dacă e prietenul sau un bot). Coloana MVP e în scoreboard (Tab), iar la final
  se arată Match MVP.
  Hărțile sunt mai mari, cu mai mult cover; smoke-ul e dens, opac, ~18s, sincronizat.
  Boții nu se mai blochează în crate-uri/pereți: dacă nu avansează ~1s, fac sidestep + hop
  și repath; dacă tot sunt blocați, ocolesc pe alt waypoint. Se și feresc unii de alții în uși.
- **Telefon:** ține-l întins (landscape), joystick stânga, tragi cu degetul pe ecran
  pentru țintă, butoane FIRE/SCOPE/JUMP/RELOAD/E/INSPECT/BUY, atinge **radarul**
  pentru comenzile radio, sloturile se ating sus în colț. Mori în 5v5:
  butonul galben **INTRĂ ÎN BOT** = joci în locul coechipierului.

## Rulare locală (test pe laptopul tău)

Ai nevoie de Node.js 18+ (https://nodejs.org). În folderul proiectului:

```
node dev-server.js
```

Deschide http://localhost:3000 — pentru test multiplayer local, deschide două
ferestre (una normală + una incognito), fă două conturi și invită-te.
Local, fără variabile Supabase, datele stau în memorie (se pierd la restart).

Test automat API: `npm test`

## Cum funcționează (tehnic, pe scurt)

- Frontend: **jocul offline complet** (`public/game.js` + `style.css`, three.js inclus local în `public/three.min.js`) + `public/mp.js` pentru conturi/invitații/sincronizare. Fără build step.
- API: o funcție serverless Vercel (`api/index.js` → `lib/server.js`), fără WebSocket:
  sincronizarea meciului se face prin **polling** (~5 ori/secundă): poziție, viață,
  lovituri, snapshot boți/rundă/bombă de la host (cel care invită simulează boții).
- Date: un rând JSON în Supabase (`cs3_state`), scris doar de server cu service key.
  Parolele sunt hash-uite (scrypt), sesiunea e cookie `httpOnly`.
- Limitări cinstite: hărțile/mecanica sunt exact cele din jocul offline (layout-uri
  inspirate din Dust 2/Mirage, nu copiile Valve). Polling-ul (~5/sec) adaugă un pic de lag
  față de offline: prietenul se mișcă ușor sacadat, loviturile ajung cu o mică întârziere.
  Hostul (cel care invită) simulează boții/bomba/runda; dacă hostul iese, meciul se oprește.
  Rândul JSON unic din Supabase e pentru meciuri între prieteni, nu mii de jucători.
