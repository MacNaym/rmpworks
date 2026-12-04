# B12.3 — Audit di preflight in sola lettura (04/12/2026)

## Esito effettivo
- **14/14 controlli statici PASS** sui file reali recuperati dal branch `feature/b12-3-private-origin-hardening-20261204` via GitHub connector. I controlli equivalgono alle verifiche strutturali del preflight B12.2, più il controllo della nuova difesa contro porte HTTPS non standard e della copertura del test.
- Verificati: `tsconfig.json` noEmit/TS import, `.dev.vars*` ignorato, presenza dei gate di autorizzazione e dei metodi POST sulle tre route, override dispatcher dopo autenticazione, gate di intake, blocco GET sulla conferma, binding richiesti, blocco delle porte non standard e relativo test negativo.
- **ATTENZIONE**: non sono stati eseguiti i test Node, `npm ci`, `tsc --noEmit`, `npm run build` o il bundle Cloudflare Pages Functions. Non attribuire 14/14 alle unit test né dichiarare la PR pronta per il merge.
- GitHub restituisce zero status check per il commit corrente; non equivale a test passati.
- Un tentativo di `git ls-remote` nel container di audit ha fallito per DNS verso github.com, quindi nessun checkout locale completo è stato creato.

## Stato runtime Supabase — verifica 04/12/2026
- Risoluzione non ambigua del target `rmpworks` sull'account `okstyleshirts` tramite Supabase Multi.
- `verify_access(target=rmpworks)` **OK via PAT di progetto**, ma stato backend **PAUSED** (`raw_status=INACTIVE`). Questo spiega i precedenti errori delle query read-only.
- Dashboard Supabase Multi segnala gli stati non disponibili per tutti i progetti nella scansione rapida; il risultato specifico `verify_access` per rmpworks è la prova più precisa in questa sessione.
- Nessun `execute_sql`, riavvio progetto, ripristino backup, scrittura dati o manipolazione dei segreti eseguiti.
- La migrazione B11 del 24/11 è una registrazione storica verificata nella issue #71: **non riapplicarla**. RLS e schema attuali NON verificati di nuovo perché il database è in pausa.

## Prossimo gate tecnico
1. Ottenere autorizzazione esplicita a riattivare il progetto Supabase e verificarne l'impatto su eventuali costi/risorse, se richiesto. Verificare che sia lo stesso progetto prima di azioni.
2. Quando è ACTIVE: fare query esclusivamente read-only su B11 RLS, privilegi, RPC e righe; documentare il risultato.
3. Testare branch B12.3 in checkout reale: `node scripts/check-b12-2-private-pages.mjs`, suite Node, `npm ci`, `npx tsc --noEmit`, `npm run build` e bundling Pages Functions.
4. Nessuna attivazione delle route o del gate creator pubblico (#28) prima di collaudo e autorizzazione.

**Release switches e Stripe live:** invariati. **ShopShield:** gestione manuale del proprietario.
