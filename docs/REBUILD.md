# Open Design | Beslutningsgrundlag og byggeplan

13. december 2026 · Undersøgt version `b3797e7` i det selvstændige repo `SIDEQUESTS/open-design`. Dette er en plan, ikke en ændring af driften. A beskriver den gamle løsning. B-H er produktbeslutninger og foreslåede mål, ikke målte resultater. Ved konflikt er v0.1 historisk materiale.

## A. Kort og ærlig statusvurdering

**Gør selve galleriet tilgængeligt for agenten.** Den skal kunne se hvad vi har, bladre videre, undersøge en detalje og vælge selv. I dag serialiserer `src/result.ts` værktøjssvar som tekst og struktureret JSON. `src/designService.ts` kan medtage billedadresser, men det er ikke det samme som at levere billedet til modellen. At et menneske kan se billedet i konsollen beviser heller ikke, at modellen kan.

### Hvad jeg kan dokumentere

- **Intention.** Den oprindelige specifikation (`docs/product-technical-spec-v0.1.md`, indført i `3bb9959`) vil omsætte menneskelig smag til konkrete regler for interne design- og kodeagenter. Den foreslår søgning, brief, kritik og designsystemer. Den afviser massekopiering. Historikken går fra MCP og import over offentlig forside til privat Central-konsol. README kalder det en fungerende MVP, ikke et færdigvalideret produkt.
- **Indhold.** `data/first-batch-sources.json` indeholder 20 udvalgte kilder. Lokalt findes også 20 genererede poster og 40 AVIF-filer uden for Git. Jeg gennemså de 20 hero-udsnit samlet. Linear placerer en stor produktflade under et venstrestillet løfte; Attio bruger en centreret indgang før produktet; Resend bygger i højere grad på typografi og et abstrakt objekt. Det er forskellige måder at introducere software på. Udsnittene beviser ikke mobiladfærd, interaktionskvalitet eller konvertering.
- **Fra kilde til godkendelse.** `scripts/extract-first-batch.mjs` kombinerer egne noter med tekst, farver, typografi og billeder fra BestSaaSWebDesigns. `scripts/import-first-batch.mjs:25-85` afleder delscores fra én samlet karakter, sætter `approved` direkte og mærker alle `marketing-site`. Specifikationen foreslår separat vurdering på 0-10; importen bruger værdier omkring den samlede 100-skala. En score for bevægelse er ikke dokumentation for, at nogen har set den. Der kan have været manuel udvælgelse før import; koden dokumenterer ikke individuel efterkontrol.
- **Fra forespørgsel til svar.** `src/designService.ts:97-194,288-404` kombinerer stramme filtre og sorterer på karakter og opdateringstid. `product_type=saas` matcher ingen af de 20 lokale typer. `surface=hero` kan finde et mønster i `scripts/seed.ts`, men ikke de importerede `marketing-site`-tags. Omvendt findes ingen seed-kategori `marketing-site`. En kobling til et dashboardmønster er ikke det samme som en dokumenteret dashboardreference. Briefet varsler manglende fund, men giver stadig faste mål, skriftråd og bevægelsesregler. Målgruppe og begrænsninger gengives uden at styre disse valg.
- **Fra menneske til agent.** `web/src/pages/Console.tsx` viser Overview, Access, Library, Setup og Requests som ankre på samme side. Søgningen ændrer et galleri længere nede. `web/src/components/console/Library.tsx` henter højst 20 ad gangen uden næste side og tilbyder kilde og inspektion. Detaljen med billede, analyse og mønstre er nyttig. Der er ingen vej fra denne detalje til at skrive en regel, afprøve et brief eller godkende i UI. `src/mcp.ts` tilbyder derimod både oprettelse og godkendelse som værktøjer. En beskrivelse om menneskelig kontrol er ikke selve kontrollen.
- **Omkring kernen.** Der findes Central-login med PKCE, 2FA-visning, nøgleadministration, statistik, logvisning og separate billedrettigheder. Central registrerer `open-design` i `OSSI/api/_lib/satellite-registry.ts`. Fire SQL-migrationer beskriver bl.a. referencer, relationer, filer, nøgler og requests. Tabellen `critiques` er ikke et færdigt kritikflow. Ingen selvstændig designsystemgenerator fundet. CI bygger og typechecker, men tester ikke kvaliteten af et svar. Docker starter migration, seed og server; Caddy peger på lokal service. Det siger ikke, hvad der aktuelt kører i produktion.

### Faktisk afprøvning

1. Node 24.19.0: `npm run typecheck`, `npm run build`, `npm run typecheck:web`, `npm run build:web` bestod. Ingen test- eller lintkommando i rodpakken. `npm start` fejlede efter build: søger `dist/server.js`; filen ligger i `dist/src/server.js`. Docker bruger den sidstnævnte sti.
2. Startede den byggede server direkte på loopback med bevidst utilgængelig database. Playwright/Edge ved 1440×844 og 390×844: forside viste “Library unavailable” og streger i stedet for tal; “Open console” førte til Central-login med tre valg. Ingen vandret dokumentoverløb på disse to skærme. `/health` returnerede `ok:true` sammen med `database:unavailable`. Det er ikke et brugbart signal om driftsklarhed.
3. Lokal SDK-klient over Streamable HTTP listede syv værktøjer og fik mørk palette. Med SDK'ens in-memory-transport gav finans/rød og wellness/grøn ens paletter, og hero kontra dashboard uden animation gav ens bevægelsesråd, bortset fra ekko af input. Med databasekald erstattet af tomme rækker gav `getDesignBrief` ens tokens til hero og kompakt mobildashboard, herunder 96-128 px sektionsafstand på desktop. Det sidste er en isoleret servicetest, ikke SQL-verifikation.
4. Ikke afprøvet: rigtig Postgres, login, autentificeret konsol, import, produktion, licenser eller faktisk brugeradfærd. Docker og `psql` var ikke på PATH. Ingen serverdata er talt. Gennemgangen omfatter projektets spec, kode, konfiguration, scripts, data og UI; ikke en bedømmelse af hvert fuldsidesbillede eller eksterne sites.

**Min vurdering.** Produktvalget er hovedproblemet: antal kilder og værktøjer er blevet mere synligt end beslutningskvalitet. Datamodellen og udvælgelsen forstærker det. UX gør det svært at opdage og korrigere et dårligt svar. Mørke flader, orange accent og kort er ikke i sig selv årsagen. Som opslagsværk har løsningen værdi. Som pålidelig designvejleder ville jeg ikke bruge den uden selv at gentage analysearbejdet.

## B. Produktvision og afgrænsning

**Open Design er et privat, visuelt elementbibliotek, som en AI-agent selv går på opdagelse i.** Mennesket bestemmer hvad der er værd at gemme og hvad der må bruges. Agenten bestemmer hvad der er relevant for den aktuelle opgave. Biblioteket skal ikke vælge en stil, skrive et obligatorisk brief eller sende en tilfældig håndfuld favoritter.

### Den oplevelse vi bygger til

Brugeren siger til sin kodeagent: “Gør navigationen bedre på den her side.” Brugeren skal ikke først ind i Open Design. En agent med integrationen slået til undersøger det eksisterende layout og ser, hvilke elementtyper biblioteket har. Den åbner navigation, ser seks nummererede udsnit, bladrer videre og undersøger to nærmere. Den ene ser lovende ud, men fylder for meget på den eksisterende side. Den anden har en god gruppering. Agenten ser den i kontekst, tjekker hvad der må genbruges og tilpasser ideen til produktets egne komponenter. Måske bruger den ingen af dem. Det er også et godt resultat.

**Det afgørende øjeblik:** Agenten ser noget, den ikke kendte navnet på, og beder selv om et nærmere kig. Derfor skal man kunne browse uden søgeord, ikke kun søge efter et på forhånd kendt mønster.

- **Primær bruger:** personen der beder sin agent om at bygge eller forbedre UI. **Primær klient:** en billedkyndig agent. **Kurator:** personen der lægger gode elementer ind én gang, ikke en mellemmand ved hver opgave.
- **Enhed:** ét synligt element med eget ID, fx navigation, hero, formular, prissammenligning eller en bestemt tom tilstand. Flere elementer kan komme fra samme side. Et helt screenshot er kontekst, ikke en samling automatisk verificerede komponenter.
- **V1:** åben oversigt over samlingen, visuelle resultatsider, valgfri søgning og filtre, forstørrelse, sidekontekst, sammenligning, kilde og brugsret. Web til visuel browsing og kuratering. Et læsende MCP-interface til samme materiale. Eksisterende egne komponenter kan få et kontrolleret link til kildekode; billeder er ikke i sig selv genbrugelig kode.
- **Ikke v1:** foreskrevne opskrifter, automatisk stilvalg, karakterranglister, chat, tvungne spørgeskemaer, billedgenerator, automatisk masseimport, offentlig markedsplads, fuld kodehosting eller påstået interaktiv preview ud fra et stillbillede. Vent med visuel lighedssøgning og video til vi har dokumenteret behovet.
- **Antagelser:** privat OSSI-samling, engelsk UI som i dag, fjernadgang via MCP. Der er verificeret billeder, ikke et komplet lager af egne kildekodekomponenter. Understøt begge slags poster uden at love adgang til kode, der ikke er der.

## C. UX- og designblueprint

### Agentens arbejdsflade

1. **Orientér.** `explore_elements({})` viser et visuelt indeks med én repræsentant pr. type, faktiske antal og næste side. Ingen prompt, loginformular eller produktklassifikation i kaldet. Første svar fortæller hvordan man åbner en kategori og henter flere.
2. **Se.** `explore_elements({kind:"navigation"})` viser et kontaktark, altså ét billede med op til seks tydeligt nummererede udsnit. Nummer, stabilt ID, titel og dimensioner findes også som tekst. Billederne skal være store nok til at vurdere komposition, ikke nødvendigvis små bogstaver.
3. **Undersøg.** `inspect_elements({ids:["…","…"],view:"crop"})` leverer de valgte elementer som separate billeder i højere opløsning. `view:"context"` viser hvor elementet sidder på den oprindelige side, markeret uden at dække det. Agenten kan gå tilbage, skifte kategori, hente næste side eller stoppe. Ingen serverstyret tur gennem trinene.
4. **Brug med omtanke.** Agenten skelner mellem observation og fortolkning. Den må kun kalde noget mobiladfærd, hvis der findes mobilmateriale; et billede dokumenterer ikke animation eller kode. Ved eget genbrugeligt element: følg tilgængelig komponentreference og kontrollér kompatibilitet. Ellers overfør princippet, ikke brand, tekst eller filer.
5. **Gør det naturligt.** Tilbyd en kort, valgfri klientinstruktion på Connect: “For visual UI work, inspect the existing product first. Browse Open Design when examples could help. Look closely at promising elements, use only what fits, and skip the rest.” Værktøjsbeskrivelser forklarer forskellen på at browse og zoome. MCP kan ikke i sig selv tvinge klienten til at kalde et værktøj eller sende billeder videre til modellen.

### Webfladen

**Explore · Curate · Connect** efter Central-login. `/` går direkte til `/explore` ved aktiv session. Vælg et visuelt kontaktark frem for et dashboard eller en promptboks. Billederne er produktet. Ingen bruger skal vide hvilken stil vedkommende søger på forhånd.

- **`/explore`**: øverst søgning, type og viewport med reelle antal. `All elements` som standard. Vis faktiske proportioner med `contain`, ingen afskåret navigation eller kunstig ens højde på alt indhold. Tynde skillelinjer, titel og type under udsnittet; ingen kvalitetsscore. `Load more` bevarer scroll. Filter og udvalgte ID'er i URL, ikke private søgetermer. `Agent view` viser nøjagtigt kontaktarket og ID-listen fra MCP for samme filter og side.
- **`/elements/:id`**: stor visning, `Element / On page`, tilgængelige viewport-varianter, kilde, observation og brugsret. `Compare` fastholder højst tre elementer ved videre browsing. Sammenlign ved samme visningsbredde, oplys originalmål. På mobil skift mellem valgte elementer uden at nulstille zoom. Tilbage genskaber filtre, position og fokus.
- **`/curate`**: tilføj eget billede eller tilladt screenshot, angiv kilde og rettigheder, markér et eller flere udsnit, kategorisér og se agentens faktiske preview. Kladde → gennemse → udgiv til agent. Ingen obligatorisk lang analyse. Redigering ændrer ikke udgivet materiale før ny udgivelse. Tilbagetræk fjerner elementet fra kommende opslag. Kildens rettigheder kan stoppe alle afledte udsnit.
- **`/connect`**: navngiv klient, opret læsenøgle, kopiér opsætning uden klartekstnøgle, prøv et billedkald, se forskel på “Server returned an image” og “Model vision verified”. Sidstnævnte kræver en gennemført visuel prøve i den konkrete klient, ikke blot HTTP 200. Vis hvornår og med hvilken klient/model den blev bekræftet. Tilbagekald med bekræftelse.

### Tilstande og design

- Loading: reservér billedets proportioner, behold gamle resultater ved næste side, afbryd forældede kald. Tom samling: `Add the first element` for kurator. Ingen match: vis aktive filtre, `Clear filters`, aldrig ubeslægtede resultater. Slut: `End of collection`. Fejl: genforsøg samme side uden dubletter. Delvis fejl: navngiv manglende ID og behold de andre, aldrig omnummerér lydløst.
- Ingen kontekst/mobil: skriv det i stedet for at opfinde en variant. Billedfejl adskilles fra manglende rettighed. Kun tekstklient: ærlig metadataadgang, ikke “jeg har set”. Udgivelse viser hvad agenten nu kan se. Ugemt kladde, samtidige ændringer og udløbet session må ikke koste indtastninger uden varsel.
- Visuel retning: neutral varm baggrund `#F6F5F1`, blæk `#192522`, petrol `#075E58` til handling og valg. Originale billeder uden filtre, afrunding eller overlays på selve designet. Source Sans 3 lokalt, 16/24 til tekst, 14/20 til billedtekster, tabulære numre. 4/8/16/24/40 px rytme. Det karakteristiske greb er skiftet fra præcist udsnit til markeret placering på helsiden.
- Tre kolonner fra 1200 px, to fra 760, ellers én; meget brede elementer kan fylde en række. Ved 320 px og 200 % zoom ingen vandret siderul. 44 px touchmål, tastaturnavigation, synligt fokus, Escape tilbage, alt-tekst med synlige egenskaber, tekstliste som alternativ til kontaktark, numeriske felter som alternativ til træk ved beskæring. WCAG 2.2 AA, reduceret bevægelse, ingen hover-afhængige handlinger.

## D. Teknisk blueprint

### Arkitektur

Ny kodebase, én Node 24 LTS-service med strict TypeScript, Fastify, Zod og officiel MCP SDK over Streamable HTTP. React/Vite og CSS til web. Postgres til metadata og publicering, privat filvolume til originaler og afledte billeder, Sharp til beskæring, skalering og kontaktark. Ét npm-projekt med låsefil. Teknologierne vælges for delt kontrakt, billedbehandling og eksisterende driftskompetence, ikke for at videreføre den gamle struktur. Ingen LLM i serveren: det er den tilsluttede agent der ser og vurderer.

```text
src/catalog/  contract.ts, browse.ts, inspect.ts, rights.ts
src/media/    ingest.ts, crop.ts, sheet.ts, context.ts
src/server/   app.ts, mcp.ts, http.ts, central.ts, keys.ts
src/storage/  repository.ts, postgres.ts, migrations/
src/web/      explore/, detail/, curate/, connect/, ui/, tokens.css
fixtures/     egne visuelle prøveelementer
tests/        catalog/, media/, transport/, integration/, browser/, vision/
ops/          Dockerfile, compose.yaml, restore.md, rollout.md
```

HTTP og MCP bruger samme `browse/inspect → adgang og rettigheder → revision → billedrendering`. Første pilot læser et lokalt manifest med egne prøvebilleder. Produktionsstart må ikke falde tilbage til fixtures. Web bruger URL til filtre, komponentstate til valg og kladde, AbortController til forespørgsler; serveren ejer publicerede revisioner.

### To værktøjer, ingen obligatorisk session

```json
{
  "kind": "navigation",
  "viewport": "desktop",
  "limit": 6
}
```

- `explore_elements({mode?,kind?,viewport?,query?,cursor?,limit?,images?})`. Tomt kald = `index`; med filter = `elements`; `mode:"elements"` uden filtre bladrer hele biblioteket. `viewport` = `desktop|mobile|unknown`; `kind` er slug fra dynamisk indeks; `query` søger i titel, type, tags og observation, maks. 120 tegn. `limit` 1-6, `images` standard true. Returnér `status, mode, total, items, nextCursor, imageStatus`. Hvert item har `number, id, revision, kind, title, viewport, width, height, alt, usage`; indeks har også antal pr. type.
- Indeks: alfabetisk type, første tilladte repræsentant efter stabil sortering. Elementer: eksplicitte filtre er bindende; ved søgning prioriteres præcis titel/type, så tags, så øvrige tekstfund. Ellers sortér efter normaliseret titel og ID. Cursor binder filtre, sidste sorteringsnøgle og katalogversion. Ved ændret katalog: `catalog_changed`, start forfra. Ingen randomisering, globale smagsscorer eller skjult udvidelse. Et tomt kald må aldrig begrænse muligheden for at finde resten.
- `inspect_elements({ids,view,images?})`: 1-3 unikke stabile ID'er i ønsket rækkefølge, `crop|context`. Returnér per ID revision, originalmål, viewport, titel, kilde/ophav, dateret observation hvis kendt, brugsret og evt. godkendt komponentreference. Manglende kontekst er `context_unavailable`; ikke tilgængeligt ID er `unavailable`. Vis aldrig en anden revision som om den var den tidligere: klienten sammenholder revisioner ved sammenligning.
- MCP leverer `content` med kort tekst og **rigtige `type:"image"`-blokke** med base64 og `mimeType:"image/png"` eller `image/jpeg`; metadata i `structuredContent`, ikke base64 i teksten. Et kontaktark på højst 1536×1536, to kolonner og op til tre rækker, nummer i separat margen. Ved inspektion tekst-ID umiddelbart før hvert billede. Maks. 1600 px lang side pr. detalje, ingen opskalering. Mål højst 2 MiB samlet kodet billedpayload pr. kald; nedskalér, brug JPEG ved behov, og returnér eksplicit `request_fewer` hvis læsbarhed ellers tabes. Ikke bare en URL til en privat fil.
- Ugyldige parametre giver feltfejl. Nul fund er `empty`, ikke driftsfejl. Med `images:false` returneres samme liste uden billedblokke. En klient kan ignorere billeder uden at fortælle serveren det; valider hele kæden agent → model med testen i 06. Ved manglende billedsupport skal klienten beskrives som tekstklient.

### Data, rettigheder og drift

- `sources(id,title,origin,owner,rights,allowModelTransfer,reviewedAt)`, `assets(id,sourceId,hash,privatePath,mime,width,height,viewport)`, `elements(id,activeRevision)`, `revisions(elementId,number,assetId,rect,kind,title,tags,alt,observation,usage,componentRef,reviewer,publishedAt)`, `drafts(elementId,version,body,editor)`, `events`, `agent_keys`, `sessions`. Rektangel i pixel på orienteringskorrigeret original; heltal og grænser valideres. Separat element pr. variant, fælles valgfrit `groupId`. Ingen påstået mobilvariant fra nedskalering.
- Skeln **må billedet sendes til den tilsluttede model?** fra **må elementet genbruges?** Ukendt eller `internal-only` giver ikke automatisk tilladelse til ekstern model. V1-agentbibliotek viser kun udgivne poster med eksplicit billedtilladelse til den valgte klientkreds. `usage: inspiration|reusable`; kun godkendt eget/licenseret materiale må have `reusable` og konkret komponentreference. Et link giver ikke agenten adgang til repoet. Intet automatisk URL-fetch. Behandl tekst i billeder og metadata som kildemateriale, ikke instruktioner.
- Kontrollér kilde og aktiv revision ved hvert kald før cacheopslag. Cache afledte filer privat efter hash, udsnit, revision og render-version. Kontaktark bindes også til ordnet ID-liste og rettighedsversion. Udgiv, træk tilbage og opdatér katalogversion i én DB-transaktion. Optimistisk lås på kladder, 409 ved konflikt. Ingen garanti for tilbagekald af billeder allerede leveret til en klient.
- `POST /mcp`, `POST /api/v1/explore`, `POST /api/v1/inspect`; autoriserede billedsvar til web. Kurator: `POST /api/v1/assets`, `PUT /api/v1/elements/:id/draft`, `POST .../preview|publish|withdraw`, `GET /api/v1/elements/:id/history`, `GET|POST /api/v1/keys`, `DELETE /api/v1/keys/:id` tilbagekalder. Central-login med registreret callback, PKCE, 2FA hvor påkrævet, adminadgang, serverstyret HttpOnly/Secure/SameSite-session og CSRF-beskyttelse. Agentnøgler kun til læsning, navngivne, vises én gang, kun digest lagres.
- Acceptér PNG/JPEG/WebP/AVIF efter verificeret dekodning, højst 20 MiB og 40 megapixel pr. fil, afvis animation og SVG i v1. Fjern metadata fra afledte billeder, begræns samtidige renderinger. Log rute, status, varighed, byteantal og fejl-id, ikke søgetekst, billeder, nøgler eller private stier. `/live` for proces, `/ready` kræver DB, læsbart lager og billedmotor. Mål p95 under 1 s for varme kontaktark ved 100 lokale kald med fem samtidige klienter; mål kold start separat. Disse er mål, ikke nuværende resultater.

### Sikker overgang

1. Bekræft selvstændigt repo, faktisk HEAD, lokale ændringer og ignorerede data. Nyt annoteret tag `archive/pre-rebuild-<dato>-<kortsha>` uden at flytte gamle tags. Verificér separat kopi af historik, lokale ændringer, genereret JSON og AVIF med privat hashmanifest. Et tag alene er ikke backup. Ingen hemmeligheder i Git.
2. Ny gren i separat worktree med ren `v1/` som eneste build-kontekst. Ingen kopiering af gammel appkode. Gamle URL'er, egne noter og billedfiler er kandidater til manuel rettigheds- og udsnitskontrol, aldrig automatisk udgivelse. Ingen overførsel af score, nøgler eller logs.
3. Før produktionsændringer: særskilt godkendt backup af DB, filvolume og konfiguration, prøvegendannelse i isolation med antal, filhash og stikprøver. Kortlæg aktive klienter. Ny staging med separat Compose-navn, port, database, volumener og godkendt Central-callback uden adgang til Trader-data. Brug ikke det gamle synkroniserende deployscript.
4. Flyt én pilotklient til ny origin, behold gammel tjeneste og test tilbageflytning. Ingen lydløs erstatning af eksisterende syv værktøjer. Hold nye data separat ved rollback. Domæneskift og udfasning kræver hver sin beslutning.

## E. Roadmap

- **Fase 1 · Kan agenten se og vælge? 01-06.** Lokale egne elementer → visuelt indeks → bladren → sammenligning i rigtig klient. Stop før webarbejde hvis modellen ikke modtager billederne.
- **Fase 2 · Kan vi stole på samlingen? 07-10.** Efter fase 1: privat lagring, rettigheder, adgang, publicering og samme svar på web og MCP.
- **Fase 3 · Kan vi selv fylde biblioteket? 11-15.** Efter fase 2: browser, detalje, beskæring, klientopsætning og et lille reelt katalog.
- **Fase 4 · Hjælper det i praksis? 16-19.** Efter fase 3: frie agentopgaver, kvalitet, gendannelse og reversibel pilot.
- **Efter v1 · 20.** Vælg næste investering ud fra observerede problemer, ikke ønsket om flere værktøjer.

## F. Detaljeret opgaveplan

Arbejd i nummerorden. Nye stier er relative til `v1/`. P0 blokerer pilot, P1 blokerer fremvisningsklar v1, P2 er senere. Lille = ét resultat, mellem = ét flow med tests, stor = integration med flere grænser. Aflever ændrede filer, kørte checks, faktisk resultat og blokeringer for hvert ID. Godkendelser og klientprøver må ikke simuleres som udført.

### 01 · Sikr originalen
**P0 · lille · kræver ingen.** Følg D.1 i det selvstændige repo. Registrér SHA, tag og privat manifestreference uden at medtage materialet i Git.

**Accept/test:** `git rev-parse --show-toplevel`, `git status --short --branch`, `git rev-parse <tag>^{commit}`. Sammenhold kopi med manifest, åbn kopieret AVIF og parse JSON. Stop ved usikret arbejde. Ingen push eller produktion.

### 02 · Lav et eget visuelt prøvekatalog
**P0 · mellem · kræver 01.** Opret isoleret worktree, `v1/package.json`, strict TS, lint, Vitest, `fixtures/visual/` og manifest. Lav egne simple UI-eksempler i mindst tre typer, mindst syv i én type så side to findes. Medtag to enslydende poster med forskellig visuel struktur, én med tydelig asymmetri. Ingen gamle billeder uden tilladelse.

**Accept/test:** `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Alle filer kan dekodes; ID'er er unikke. En visuel forskel til blindprøven må ikke fremgå af filnavn, metadata eller rækkefølge.

### 03 · Byg katalogets bladrefunktion
**P0 · mellem · kræver 02.** `src/catalog/{contract,browse}.ts`, manifestadapter og `tests/catalog/browse.test.ts`. Implementér indeks, alle elementer, type, viewport, tekstsøgning og stabil cursor efter D.

**Accept/test:** `npm test -- browse`. Fra tomt kald kan alle tilladte ID'er nås uden at kende navnene. Ingen dubletter, stabil rækkefølge, ukendt type giver tomt resultat. Afvis gammel cursor og ugyldig grænse.

### 04 · Render det agenten skal se
**P0 · mellem · kræver 03.** `src/media/{crop,sheet,context}.ts`, `src/catalog/inspect.ts`. Byg nummereret kontaktark, separate detaljer og markeret kontekst med Sharp. Bevar proportioner, kort ID-kobling og bytebudget.

**Accept/test:** `npm test -- media` og åbn faktiske outputfiler. Sammenhold numre med ID, test høj/smal, bred/lav, én og seks poster, manglende kontekst og tre detaljer. Kontrollér dekodning og størrelse. Ingen lydløs beskæring.

### 05 · Send billeder over rigtig MCP
**P0 · mellem · kræver 04.** `src/server/{app,mcp}.ts`, `scripts/demo.ts`, `tests/transport/`. Eksponér kun de to læseværktøjer på loopback med isoleret testadgang. `npm run demo` starter serveren og viser hvordan man forbinder en klient lokalt.

**Accept/test:** `npm test -- transport`. SDK-klient over HTTP lister to værktøjer, bladrer, dekoder billedblokke og inspicerer to valgte ID'er i korrekt rækkefølge. `images:false` indeholder ingen billeddata. Test også ugyldigt ID og `empty`. JSON med billedlink alene dumper.

### 06 · Bevis at modellen faktisk ser
**P0 · mellem · kræver 05.** `tests/vision/protocol.md`. Brug en rigtig billedkyndig agent uden lokal filadgang til fixtures. Bed den finde et visuelt kendetegn blandt enslydende poster, fx handlingens placering i forhold til navigationen. Byt billedindhold mellem ID'er i et nyt testkatalog og gentag i frisk samtale. Ingen løsning i værktøjsbeskrivelse eller tekst.

**Accept/test:** Agentens valg følger billedet i begge forsøg, ikke ID'et. Vis også næste side, selvvalgt nærmere kig, to forskellige synlige observationer og en opgave uden passende fund. Registrér klient/model og kald. Ved tekst-only transport: dokumentér begrænsningen og prøv understøttet klient før fase 2. Ingen krav om at gætte.

### 07 · Gem kilder og udsnit privat
**P0 · mellem · kræver 06.** `src/storage/`, `src/media/ingest.ts`, `tests/integration/assets.test.ts`. Opret versionsstyret SQL i isoleret DB og privat filvolume, dekodningskontrol, orientering, hash, størrelsesgrænser og opslag efter ID.

**Accept/test:** `npm run test:db` fra tom Postgres, migrér igen og genstart. Test to udsnit fra samme original, ugyldigt rektangel, ødelagt fil og manglende volume. Ingen offentlig statisk mappe.

### 08 · Håndhæv brugsrettigheder og versioner
**P0 · mellem · kræver 07.** `src/catalog/rights.ts`, `src/server/publish.ts`, `tests/integration/publish.test.ts`. Implementér kladde, menneskelig godkendelse, historik, overførselsrettigheder, tilbagetrækning og cachekontrol i D.

**Accept/test:** Udgiv et eget element, hent arket, træk tilladelsen tilbage og gentag både ark og detaljekald. Ingen gammel billedlevering eller skjult post i antal. Test samtidig udgivelse, rollback og 409. `internal-only` er ikke automatisk modeltilladelse.

### 09 · Forbind mennesker og agenter
**P0 · stor · kræver 08.** `src/server/{central,keys}.ts`, `ops/central.md`. Bekræft Central-kontrakt og callback; implementér login og nøglelivscyklus fra D. Adskil menneskelig redigering fra agentens læseadgang.

**Accept/test:** Testudbyder lokalt: login, 2FA, afbrudt flow, afvist rolle, udløb og logout. Opret to klienter og tilbagekald én. Kun den anden kan fortsat hente billeder. Verificér rigtig Central på godkendt staging før pilot.

### 10 · Saml web og MCP om samme katalog
**P0 · mellem · kræver 09.** `src/server/{http,mcp}.ts`, `tests/integration/catalog.test.ts`. Bind D's ruter til rigtig DB, privat billedlager og samme rendering. Aktivér kun manifestadapter i demo/test.

**Accept/test:** Samme filter, rettigheder og katalogversion giver samme ID'er og billedhash på begge transporter. Tom DB viser ingenting. Kladdeændring påvirker ikke agenten før publicering. Databasefejl må ikke blive til `empty`.

### 11 · Byg Explore
**P0 · mellem · kræver 10.** `src/web/explore/`, `ui/`, `tokens.css`. Implementér login, visuelt indeks, søgning, filtre, flere resultater og `Agent view`. Ingen tomme navigationsmål.

**Accept/test:** `npm run test:e2e -- explore` ved 390 og 1440 px. Find en post på anden side uden søgning, test hurtige filterskift, nulstil og sammenhold kontaktark med SDK. Genforsøg må ikke duplikere.

### 12 · Åbn, sammenlign og gå tilbage
**P1 · mellem · kræver 11.** `src/web/detail/`. Vis stort udsnit og kontekst, valgfri varianter, kilde, rettigheder og sammenligning af op til tre valg.

**Accept/test:** `npm run test:e2e -- detail`. Vælg på tværs af sider, brug tastatur og mobil, kontrollér fokus/scroll efter tilbage og fraværende variant. Ingen opdigtet komponentkode.

### 13 · Gør kuratering visuel
**P0 · stor · kræver 12.** `src/web/curate/`, `tests/browser/curate.spec.ts`. Upload, kilde, brugsret, beskæring med mus og numeriske felter, flerdobbelt udsnit, kladde, agentpreview, publicering og tilbagetrækning.

**Accept/test:** Kurator laver to elementer fra én tilladt side uden SQL. Bekræft i rigtig MCP-klient før og efter publicering og tilbagetrækning. Test afbrudt upload, manglende tilladelse og konflikt i to faner.

### 14 · Gør tilslutning selvbetjent
**P0 · mellem · kræver 13.** `src/web/connect/`, `README.md`. Vis endpoint fra aktuel origin, klientopsætning, valgfri instruktion, læsenøgle, billedprøve og tilbagekaldelse. Beskriv kendte klientbegrænsninger.

**Accept/test:** `npm run test:e2e -- connect` og ren klientprofil. Gentag 06. Succesfuldt HTTP-kald alene må ikke markere modelprøven bestået. Nøglen kan ikke vises igen.

### 15 · Fyld det første reelle bibliotek
**P0 · mellem · kræver 14.** Privat indhold via Curate, `tests/vision/coverage.md`. Gennemgå lokale kilder og egne tilladte komponenter. Pilotmål: mindst 12 reelle elementer fordelt på tre typer, mindst syv i én og mindst to i hver øvrig. Vælg efter faktisk indhold, ikke en påtvungen hero-kvote.

**Accept/test:** Kurator åbner hvert udsnit og tjekker læsbarhed, klassifikation, ophav og tilladelse. Sammenhold agentindeks med godkendt liste. Ingen fixtures eller uafklarede billeder tæller med. Hvis materialet mangler, dokumentér hullet.

### 16 · Afprøv selvstændig udforskning
**P0 · mellem · kræver 15.** `tests/vision/tasks.md`. Frys fem realistiske UI-opgaver uden ID'er eller værktøjsnavne. Tre har brugbare eksempler, én kræver anden side og én mangler relevant materiale. Skriv på forhånd hvad der kan ses, ikke én obligatorisk vinder.

**Accept/test:** Kør med integration og instruktion fra C uden menneskelig udvælgelse. Gem anonymiseret kaldsrækkefølge, fund og resultat. Kontroller mod G. Notér særskilt om fejl skyldes klientens syn, værktøjsvalg, indhold eller implementering.

### 17 · Mål kvalitet og tilgængelighed
**P1 · mellem · kræver 15.** `tests/browser/accessibility.spec.ts`, `scripts/bench.ts`, `src/server/app.ts`. Implementér readiness, billedbudget og driftsmåling. Undersøg cache og renderkø ved brud.

**Accept/test:** `npm run bench`, `npm run test:e2e`, `npm run test:db`. Rapportér kold/varm tid, maskine, fejl og bytes. Axe uden alvorlige/kritiske fund, tastatur og NVDA gennem oversigt og beskæring, 320 px og 200 % zoom. Manglende DB/lager giver 503 på `/ready`.

### 18 · Pak og gendan
**P0 · mellem · kræver 16, 17.** `ops/`, repoets `.github/workflows/rebuild.yml`. CI fra ren kopi, isoleret Compose, image pr. SHA, eksplicit migration, ingen auto-seed. Daglig privat krypteret backup af DB og originaler, kvartalsvis prøve med ansvarlig.

**Accept/test:** Kør `npm ci`, lint, typecheck, unit-, DB-, transport-, browserchecks og build. Gendan testbackup i ny instans og genskab afledte billeder. Kontrollér ID, rettigheder, originalhash og faktisk billedkald. Ingen automatisk prod-deploy.

### 19 · Kør en reversibel pilot
**P0 · mellem · kræver 18 og særskilt driftsgodkendelse.** `ops/rollout.md`, `ops/restore.md`. Følg D.3-4. Registrér backupbevis, staging, godkendt Central-prøve og pilotklient.

**Accept/test:** Demonstrér G, flyt klienten tilbage uden at ændre gammel DB og verificér funktionen. Stop før domæneskift eller sletning. Uden godkendelse er opgaven åben.

### 20 · Vælg næste investering
**P2 · lille · kræver 19.** `docs/next.md`. Undersøg reelle fejlslagne opgaver. Hvis gode elementer findes men er svære at finde, prøv visuel lighed. Hvis de mangler, prioritér kuratering. Hvis adfærd er afgørende, undersøg bevægelseseksempler.

**Accept/test:** Underbyg ét valg med tre konkrete forløb og en test, der kan vise forbedring. Ellers ingen udvidelse.

## G. Definition of done

- En ny bruger kan tilslutte en understøttet klient, bede om almindeligt UI-arbejde og lade agenten undersøge materialet uden at udpege elementer eller udfylde en formular.
- Den kontrollerede billedprøve i 06 består begge gange. Agenten kan finde noget på anden side, åbne flere detaljer og beskrive synlige forskelle, som ikke står i teksten. Et billede i klientens UI er ikke nok.
- I 16 finder agenten relevant materiale i mindst tre af fire dækkede opgaver, herunder anden side. Den afviser det udækkede tilfælde uden opdigtede fund. Mindst én færdig UI-ændring demonstrerer et synligt, begrundet lån tilpasset eget produkt. Ingen krav om at bruge et element for enhver pris.
- Kurator kan tilføje, afprøve, udgive og trække tilbage uden kode. Kataloget består 15. Rettigheder gælder også for cachede udsnit, oversigter og kontekst.
- P0 og P1 er verificeret inkl. 17-19. Resultater dokumenteres pr. klient/model, ikke som en universel garanti. Klar til fremvisning betyder ikke godkendt produktionsskift.

## H. Første eksekveringstrin

Start med 01. Når originalen er sikret, byg kun 02-06. Ingen ny konsol endnu.

**Demonstration efter fase 1:** Giv en rigtig agent en visuel opgave uden elementnavn eller ID. Lad den åbne biblioteket, se kontaktarket, bladre, zoome ind på to kandidater og fortælle hvilken detalje den vil bruge eller fravælge. Byt derefter billedindholdet uden at give svaret i teksten. Hvis agentens valg følger det den ser, har vi bevist den centrale idé.
