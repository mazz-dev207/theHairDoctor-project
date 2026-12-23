# The HairDoctor

Aplicație de programări pentru un singur frizer. Interfața React și Vite folosește un API REST Express și Node.js. Datele sunt persistate în SQLite sau PostgreSQL, iar regulile pentru calendar folosesc fusul orar Europe/Bucharest.

## Rulare locală

Ai nevoie de Node.js 22.13 sau mai nou.

```bash
npm ci --include=dev
cp .env.example .env.local
```

La prima configurare, completează `ADMIN_PASSWORD` și `JWT_SECRET` în `.env.local`. Secretul JWT trebuie să aibă minimum 32 de octeți. Poți genera o valoare locală cu `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. API-ul recunoaște și numele anterioare `HAIRDOCTOR_ADMIN_PASSWORD` și `HAIRDOCTOR_JWT_SECRET`.

```bash
npm run dev
```

Aplicația este disponibilă la `http://localhost:3000`. Panoul se deschide la `/admin` și folosește parola sau PIN-ul configurat. Tokenul de administrare este păstrat în `sessionStorage`.

`npm run dev` pornește și API-ul local. Pentru a verifica buildul de producție, rulează `npm run build` și apoi `npm run preview`. Poți porni doar API-ul cu `npm run api`. Dacă setezi `HAIRDOCTOR_DIST_DIR=dist`, același server livrează și interfața compilată.

## Baza de date

Cu `DATABASE_URL` gol, aplicația folosește SQLite și creează baza `server/data/hairdoctor.sqlite`. Poți schimba calea prin `HAIRDOCTOR_DB_PATH`. Pentru PostgreSQL, creează baza de date și setează `DATABASE_URL` la adresa de conexiune. La pornire, API-ul aplică schema potrivită și încarcă cele patru servicii active.

Actualizarea catalogului păstrează linkurile, prețurile și duratele programărilor existente. Serviciile vechi sunt retrase din lista pentru programări noi. Programările încep la oră fixă, inclusiv pentru serviciul Tuns de 45 de minute. Tabelele de blocare separă zilele întregi de orele individuale. Indexul parțial garantează un singur slot confirmat pentru fiecare pereche dată–oră, păstrând și programările anulate în istoric.

## Fotografii proprii

Salvează fotografiile în `public/images/`, cu numele de mai jos. Exportă-le în format WebP dacă fișierele originale sunt JPG sau PNG.

| Fișier | Unde apare |
|---|---|
| `hero.webp` | Fotografia mare din prima secțiune a site-ului |
| `gallery-1.webp`, `gallery-2.webp`, … | Fotografii din „Stiluri recente”, în ordinea numerelor |

Pentru galerie, fotografiile pătrate se potrivesc cel mai bine. Poți continua cu `gallery-5.webp`, `gallery-6.webp` și așa mai departe. Verifică rezultatul local cu `npm run dev`. Pentru site-ul găzduit, adaugă fotografiile în Git și publică o versiune nouă. Buildul generează automat variante WebP din care browserul alege dimensiunea potrivită.

Pentru un audit Lighthouse, rulează `npm run build` și `npm run preview`, apoi testează pagina publică la `http://localhost:3000`. Modul `dev` încarcă instrumentele Vite și versiunile de dezvoltare ale librăriilor.

## Frontend găzduit separat

Setează `VITE_API_URL` la adresa backendului înainte de build. Adresa poate include sufixul `/api`. Cu variabila goală, Vite redirecționează cererile relative `/api` către API-ul local, implicit pe portul 3001.

Pentru un frontend pe Vercel, setează pe backend `CORS_ORIGIN` la originea HTTPS exactă a frontendului. Configurează găzduirea frontendului să servească `admin-shell.html` pe `/admin` și `/admin/*`, iar `index.html` pe celelalte rute ale aplicației, inclusiv `/programare/:token`. Setează `VITE_BARBER_PHONE` la numărul internațional al salonului.

## Instalare pe telefon sau desktop (PWA)

Deschide site-ul prin HTTPS sau pe `localhost` și apasă „Instalează aplicația”. Pe unele telefoane butonul din panou apare ca „Instalează”.

| Cine instalează | Pagina de instalare | La pornire |
|---|---|---|
| Client | `/`, sub butoanele de rezervare și galerie | `/#booking`, direct la programări |
| Frizer | `/admin`, în bara de sus | `/admin`, cu verificarea sesiunii |

Pe Android sau desktop, aplicația folosește dialogul de instalare atunci când browserul îl oferă. În celelalte cazuri butonul afișează instrucțiuni. Pe iPhone și iPad deschide pagina în Safari și alege **Partajați → Adăugați la ecranul principal**. Browserul și sistemul de operare decid dacă ambele aplicații pot fi instalate pe același dispozitiv.

Vite generează pictogramele din `images/icon.webp`. Pe Netlify, comanda de build, directorul `dist` și regulile de rescriere sunt definite în `netlify.toml`: `/admin` primește `admin-shell.html`, iar celelalte rute primesc `index.html`. Nu genera un fișier `_redirects` la build, deoarece Netlify îl aplică înaintea regulilor din `netlify.toml`. Nu sunt necesare variabile noi în Render sau modificări în Neon.

Pentru verificarea modului offline, folosește `npm run build` urmat de `npm run preview`. După prima vizită online, service worker-ul păstrează în cache doar pagina generică de reconectare. Calendarul și rezervările au nevoie de internet. Linkul privat al fiecărei programări trebuie păstrat separat. Instalarea nu activează notificări push.

## Contract REST

| Operațiune | Rută |
|---|---|
| Servicii active | `GET /api/services` |
| Disponibilitatea unei zile sau a unei luni | `GET /api/availability?date=YYYY-MM-DD` sau `GET /api/availability?month=YYYY-MM` |
| Rezervare, consultare și anulare de către client | `POST /api/bookings`, `GET /api/bookings/:token`, `POST /api/bookings/:token/cancel` |
| Autentificare și verificarea sesiunii | `POST /api/admin/login`, `GET /api/admin/session` |
| Agenda zilnică și indicatorii de activitate | `GET /api/admin/agenda?date=YYYY-MM-DD` |
| Adăugare și editare din agendă | `POST /api/admin/bookings`, `PATCH /api/admin/bookings/:id` |
| Blocarea unei zile sau a mai multor zile | `POST /api/admin/block-day`, `POST /api/admin/block-days-bulk` |
| Blocarea unor ore | `POST /api/admin/block-slots` |
| Reactivarea unei zile sau a unei ore | `DELETE /api/admin/blocked-days/:date`, `DELETE /api/admin/blocked-slots` |
| Actualizarea mesajului sau a confirmării de contact | `PATCH /api/admin/bookings/:id/notification` |

Cererile de administrare folosesc antetul `Authorization: Bearer <JWT>`. Autentificarea primește `{ "password": "..." }` și returnează `{ "token": "..." }`. Cererea de rezervare primește `serviceId`, `date`, `time`, `clientName`, `clientPhone` și, opțional, `notes`.

Blocarea rapidă a unei zile primește `{ date, reason, confirmedClientIds }`. Blocarea orelor primește și `times`. Dacă mai există clienți de contactat, răspunsul `409 CONTACT_REQUIRED` include lista curentă în `affectedBookings`. Pentru reluare, transmite ID-urile programărilor ai căror clienți au fost contactați. Pentru reactivarea unei ore, trimite `{ date, time }` în corpul cererii `DELETE`. Actualizarea notificării primește `notified` și/sau `notification_message`.

Linkul clientului permite anularea cu strict mai mult de două ore înainte. La exact două ore sau mai puțin, API-ul returnează `403 Forbidden` cu mesajul `Scrie-i frizerului`. Rutele folosite de versiunile anterioare ale frontendului rămân disponibile pentru aceeași operațiune.

## Teste automate

```bash
npm ci --include=dev
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest rulează testele unitare din `tests/unit` și testele HTTP din `tests/api`. Pentru verificarea suplimentară pe PostgreSQL, setează `HAIRDOCTOR_TEST_DATABASE_URL` la adresa unei baze dedicate testelor, cu drept de creare a schemelor. Fiecare caz PostgreSQL folosește o schemă temporară. SQLite rulează implicit.

Playwright compilează interfața pentru test și rulează scenariile pe Chromium desktop și pe profilul mobil Pixel 7. Fiecare test de browser are propriul server local, o bază SQLite în memorie și un ceas controlat. Raportul HTML se deschide cu `npx playwright show-report`.

GitHub Actions pornește PostgreSQL 16 și rulează Vitest, buildul Vite și Playwright la fiecare `push` și `pull_request`. Raportul Playwright este disponibil ca artefact dacă un test de browser eșuează.
