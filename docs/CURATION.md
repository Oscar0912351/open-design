# Open Design · plan for kuratering og agentsøgning

## Fase 4 · curated-v10

Ni nye fremhævede komponenter fra fem MIT-projekter bringer standardudvalget op på 2.699, heraf 192 fremhævede. 753 poster har kode eller installationshenvisning på tværs af hele kataloget. De ni tilføjelser har alle kildeudsnit og licenstekst. Følg repository-linket for øvrige afhængigheder. Filtrér på kode og søg efter følgende eksempler.

- [cmdk](https://github.com/dip/cmdk/tree/dd2250ed608443e8f32bafc5fa2d1d07a3746aa3/website/components/cmdk) · Tre publicerede demoer kørt lokalt med tastatur. Søg efter “command palette” og “component picker”.
- [Liveline](https://benji.org/liveline) · “Interactive line chart” viser markørens historiske værdi og den aktuelle værdi samtidig. Tallene er demoindhold.
- [Sonner](https://sonner.emilkowal.ski/) · “Toast stack” viser udvidelse ved hover. Hent src/state.ts separat ved svargrænsen for kode.
- [tablecn](https://tablecn.com/) · “Table sort dropdown” og “table filter dropdown” viser flere samtidige sorteringsregler og filter med antal.
- [shadcn/ui](https://ui.shadcn.com/blocks/sidebar) · “Workspace switcher” og “calendar sidebar” viser åbne menuer ved siden af navigationen.

De tre cmdk-eksempler, Liveline og Sonner har hver seks billeder i tidsrækkefølge. Optagelserne viser interaktion, ikke præcis varighed. Kilder og revisionslinks findes i web/public/credits.txt.

## Fase 4 · curated-v9

Efter gennemgang af 49 sider er 16 nye udsnit fra 14 godkendte sider fremhævet. De har hver en observation, et kildehenvisende side-id og et præcist udsnit i originalen. 2.690 referencer er synlige som standard, heraf 183 fremhævede. Tre Raycast-kandidater er kun i det lokale arkiv.

Restaurantmenuen fra sweetgreen løfter begge søgeveje til 94/100 første træffere efter metadatakriterierne. Ingen gentagne kilder i første gruppe. Det er fortsat en regressionstest på kendte opgaver.

## Søgekvalitet i curated-v8

Kør `npm run --silent bench:relevance` for alle 100 opgaver. Rapporten viser første træffer, de tre første resultater, tomme svar, gentagne kilder og opgaver uden kandidater. For designforslag tæller den første reference fra hver retning. Kriterierne i `scripts/relevance-cases.ts` læser katalogets metadata uafhængigt af søgealgoritmen. De kan både overse gode billeder og godkende upræcise match.

| Første resultat opfylder kriterierne | Bibliotek | Agentforslag |
| --- | ---: | ---: |
| Før ændringer på alle 100 | 38 | 25 |
| Første 80 efter justering | 66 | 66 |
| De sidste 20 før justering | 10 | 7 |
| De sidste 20 ved første validering | 11 | 11 |
| Alle 100 efter yderligere søgejusteringer | 84 | 84 |
| Alle 100 efter visuel kontrol og rettelser i ni referencer | 93 | 93 |

Hele sættet er nu brugt under udvikling. Brug nye opgaver til næste blinde måling. CI kører via `npm test` og kræver mindst 93 første træffere, mindst 80 % relevante blandt de returnerede topresultater og ingen gentagne kilder i målingen.

Prioritér mobilindstillinger, kreditkort på mobil og udgiftsfordeling som cirkeldiagram i næste indsamling. Undersøg også restaurantmenuer, monokrome bureauer, retroporteføljer og økologisk hudpleje. Alle syv mangler match i metadata. Gennemgå først eksisterende billeder, før der indsamles mere.

## 1. Ryd op uden datatab

Bevar stabile ID'er, originale filer, licenser og kildehenvisninger. Prioritér redaktionelle valg ved lige relevans. Hold eksperimenter og alternative optagelser tilgængelige ved aktivt tilvalg. Fjern fejloptagelser og uafklarede sider fra alle opslag, inklusive kontekst og lighed. Giv et brugbart udsnit eget liv, hvis dets helside udgår.

## 2. Find den rigtige funktion

Del søgning mellem bibliotek og MCP. Test især dashboard, login, fakturatabel og tomme tilstande. En stil må ikke alene opfylde et funktionsønske. Respektér type, tema, enhed og fravalg i alle viste eksempler. Vis hvilke ord der mangler, og lad en god reference stå alene, når den ingen egnede naboer har.

## 3. Udvid med konkrete skærmbilleder

Prioritér tabeller, transaktioner, analyse, formularer og mobil. Start med præcise udsnit af eksisterende godkendte kilder. Kontrollér hvert udsnit visuelt, og skriv én konkret observation om et designvalg. Registrér nye eksterne kilder separat til lokal gennemgang. En kandidat skal have original, ophav, kontekst og eksplicit tilladelse til modeldeling før optagelse.

## 4. Mål løbende

Kør de samme 20 briefs og 20 søgninger ved ændringer. Kontrollér alle viste naboer, også dem uden for billedarket. Følg op på tomme resultater som huller i samlingen. Kontrollér web på mobil og desktop og kør typecheck, lint, test og build. Den afsluttende prøve med en ekstern billedagent følger [protokollen](../tests/vision/protocol.md).

## Fjerde runde i curated-v7

Alle 3.717 opslag i det tidligere standardudvalg blev screenet i miniature. For lange sider dækkede billederne kun toppen. 30 kandidater blev sammenlignet i større format, 15 udvalgte sekvenser blev læst som billedark, og enkelte helsider og komponenter blev undersøgt nærmere. Gennemgangen dokumenterer hverken afspilningskvalitet eller alle sektioner på alle sider.

Prioritér et læsbart hierarki, en konkret interaktion eller en komposition, der kan overføres til andre opgaver. Flyt gentagne skabeloner, løsrevne effekter, dekorative 3D-studier og svært aflæselige demonstrationer til Experimental. Hold fejloptagelser helt ude. Tjek tilknyttede detaljer før ændring af en helside.

| Udvalg | Før | Nu |
|---|---:|---:|
| Standard | 3.717 | 2.674 |
| Heraf fremhævede | 132 | 167 |
| Hero i standard | 609 | 382 |
| 3D i standard | 204 | 47 |
| Teksteffekter i standard | 163 | 50 |
| Eksperimenter | 58 | 1.099 |
| Alternativer | 7 | 7 |
| Udelukket fra opslag | 42 | 46 |

1.041 opslag skiftede til aktivt tilvalg. Af de 744 licenserede kodeeksempler ligger 450 i standardudvalget og 294 i Experimental. Mistral og ALIGNE havde gentagne cookiebannere. Både helsider og topudsnit afventer genoptagelse. Ingen originaler er slettet.

33 eksisterende opslag fik konkrete observationer, blandt andet om læsbarhed i taltabeller, mødetider på tværs af tidszoner og fordeling af en regning. To [nye afslutninger fra Linear og Stripe](http://127.0.0.1:18975/#library?q=call%20to%20action) viser henholdsvis to centrerede handlinger og en bred salgsinvitation ved siden af to korte hjælpetekster.

20 faste søgninger gav resultater. De 20 briefs gav 17 stærke match efter katalogets regler, ét delvist og to tomme. Ingen forkerte typer blandt 16 naboer eller forkerte temaer blandt syv med eksplicit tema. De ti ekstra stikprøver er nu dækket af tests. Fire har ingen dækkende reference og giver tomt svar. Det gælder nulstilling af adgangskode, afvist adgang, restaurantreservation og mobil ordresporing. Udvid med uafhængige briefs, før resultaterne bruges til at vurdere generel præcision. Den eksterne billedtest udestår.

## Tredje runde i curated-v6

[Se udvalget](http://127.0.0.1:18975/#library?view=featured). Af 3.824 registrerede opslag ligger 3.717 i standardvisningen, heraf 132 fremhævede. 58 eksperimenter og syv alternative optagelser kræver tilvalg. 39 optagelser venter på at blive taget om, og tre venter på kontrol. De 42 er lukket for opslag og kontekst.

Gennemgangen omfattede 36 helsider i miniature, 271 forhåndsvisninger af især inputfelter og agentværktøjer samt et særskilt udvalg af finansopslag. Grupperne overlapper. Kun udvalgte sektioner og billedsekvenser er gennemgået i detaljer. Af de 139 rettede opslag har 49 skiftet kategori og 18 skiftet enhed. 16 yderligere optagelser er taget ud til genoptagelse. Det gælder blandt andet Origins gentagne cookiebanner, Dialogs gentagne menu og ToDowls forskudte opgavetavle. Ti brugbare udsnit fra berørte sider kan stå alene. Originalerne er bevaret.

### Ti nye udsnit fra kilder godkendt til inspiration

| Opgave | Hvad agenten kan studere |
|---|---|
| [Betaling](http://127.0.0.1:18975/#library?q=betalingsformular) | Stripes valg mellem betalingsmetoder og Wises beløbsfelter med kurs og gebyr |
| [Konti](http://127.0.0.1:18975/#library?q=accounts) | Stripes valutakolonner og Mercurys saldi |
| [Rettigheder](http://127.0.0.1:18975/#library?q=rettigheder) og [udbetalinger](http://127.0.0.1:18975/#library?q=payouts) | Slashs rolletabel og Modern Treasurys sammenstilling af indbetalinger og udbetalinger |
| [Arbejdsflader](http://127.0.0.1:18975/#library?q=arbejdsomr%C3%A5de) | Linears sagsvisning med agentpanel og Milanotes frie projekttavle |
| [Indbakke](http://127.0.0.1:18975/#library?q=supportindbakke) og [salgsproces](http://127.0.0.1:18975/#library?q=salgsproces) | Ferndesks samtale med kundedata ved siden af og Attios salgsfaser |

En søgning på ”payment form” gik fra 11 resultater med blandt andet loginfelter til to relevante betalingsformularer. ”Project management” gik fra 73 resultater til to projektskærme. Et tomt MCP-svar kan nu indeholde et separat, afprøvet kald til `explore_elements` i `relatedSearch.input`. Kategorien skifter, mens tema, enhed, udvalg og fravalg følger med.

De faste 20 briefs gav fortsat 17 stærke match efter katalogets regler, ét delvist match og to tomme svar. En lys checkout-helside får nu et forslag om at udforske en betalingsformular. Et mobilt rejsedashboard med kalender mangler fortsat. Det delvise finansdashboard mangler transaktioner. Alle 20 søgninger gav resultater. Ingen af de 17 naboer havde forkert kategori, og alle otte med eksplicit tema matchede. Det er en kontrol af kataloget og MCP. Den eksterne billedprøve udestår.

### Fire nye kandidater i det lokale arkiv

Se [arkivet](http://127.0.0.1:18975/#archive) med 55 udsnit og 41 kildebilleder. Disse fire afventer tilladelse til modeldeling.

- [Midday · Transactions](https://midday.ai/transactions/) — sammenhold rækkevalg, månedsfilter, kategorifarver og status.
- [Midday · Invoicing](https://midday.ai/invoicing/) — sammenlign ubetalte og forfaldne beløb med den åbne faktura.
- [Midday · Inbox](https://midday.ai/inbox/) — følg valget fra bilagslisten til dokumentet ved siden af.
- [Stripe · Checkout-demo](https://checkout.stripe.dev/) — studér valuta, rabat og total til venstre for levering og kortbetaling.

## Anden runde i curated-v5

[Se de 105 udvalgte referencer lokalt](http://127.0.0.1:18975/#library?view=featured). Standardvisningen har 3.742 opslag. 40 eksperimenter og seks alternativer kræver aktivt tilvalg. 23 genoptagelser og tre uafklarede opslag er holdt ude af både bibliotek og MCP.

Jeg har rettet 145 eksisterende opslag, heraf 65 enheder og 46 kategorier. Tallene overlapper. Enheden beskriver den viste brugerflade. På udvalgte telefonbilleder følger temaet selve skærmen, så den lyse baggrund rundt om telefonen ikke afgør temaet. Seks nye udsnit fra godkendte sider viser Steeps analyseværktøj, Mollies prognose, Zeros søgeresultater, Papermarks aktivitetslog, Runeys fakturaeditor og Fruitfuls indkomstfordeling. Hvert udsnit har et kildeopslag og et markeret område i originalen.

| Lokal kontrol | v4 | v5 |
|---|---:|---:|
| [Mobilbank](http://127.0.0.1:18975/#library?q=mobilbank) | 0 | 8 |
| [Fakturatabel](http://127.0.0.1:18975/#library?q=fakturatabel) | 0 | 2 |
| [Søgeresultater](http://127.0.0.1:18975/#library?q=s%C3%B8geresultater) | 0 | 4 |
| Tomme søgninger | 3 af 20 | 0 af 20 |
| Stærke match efter katalogets regler | 11 af 20 | 17 af 20 |
| Briefs uden forslag | 4 af 20 | 2 af 20 |
| Forkert type blandt relaterede eksempler | 0 af 38 | 0 af 17 |
| Forkert eksplicit tema blandt relaterede eksempler | 0 af 29 | 0 af 8 |

Kør `npm run --silent bench:curation` fra projektroden for at se alle resultater, valgte ID'er og manglende ord. Styrken måler ord og egenskaber i kataloget. Et delvist match for et lyst finansdashboard mangler stadig transaktioner. Hele lyse websteder med checkout og mobile dashboards med rejsekalender mangler helt. Et mobilkøb eller en enkelt datovælger opfylder kun dele af de ønsker.

MCP-testene bekræfter, at billeddata bytter plads, når testkataloget skifter. Den eksterne blindprøve af modellens billedforståelse afventer stadig en selvstændig klient.

## Første runde i curated-v4

Første runde gav 65 udvalgte referencer. Af de eksisterende optagelser er 22 sat til genoptagelse og 3 til kontrol. De 28 eksperimenter omfatter også fire tilknyttede topudsnit. Fem alternativer kan findes separat. Bibliotekets standardvisning indeholder 3.750 opslag. Udvalget bygger på den første visuelle gennemgang af 890 forhåndsvisninger.

| Kontrol i det lokale katalog | Før | Efter |
|---|---:|---:|
| Relaterede eksempler med forkert type | 83 af 158 | 0 af 38 |
| Relaterede eksempler med forkert eksplicit tema | 28 af 93 | 0 af 29 |
| Søgninger med gentagne kilder i første resultatgruppe | 5 af 20 | 0 af 20 |
| Antal resultater for ”clean dashboard” | 730 | 14 |

De strammere filtre giver færre sammenligninger. Fire af de 20 briefs gav ingen forslag. Næste prioritet er mobilbank, fakturatabeller, søgeresultater og lyse produktflader. [Testene](../tests/catalog/curation.test.ts) gentager forespørgslerne lokalt. En ekstern agent er endnu ikke afprøvet.

## Kø til nye kilder

17 kandidater ligger i [det lokale arkiv](http://127.0.0.1:18975/#archive) med kilde og udsnit. Linear Mobile afventer en mere læsbar optagelse. Ingen af kandidaterne er delt med agenter.

- Første runde · [Mercury · Transactions](https://demo.mercury.com/transactions) — Gemte visninger, filtre på samme linje, tre summer og en transaktionstabel. Sammenlign normalvisning med en valgt række.
- Første runde · [Plausible · Live demo](https://plausible.io/plausible.io) — En række nøgletal styrer én stor graf. To små tabeller under grafen forklarer trafikken. Sammenlign også ved mobilbredde.
- Første runde · [Attio · Table views](https://attio.com/help/reference/managing-your-data/views/create-and-manage-table-views) — Brug den faktiske tabel i guiden. Se forskellen mellem kolonner med status, navn og dato, og undersøg rækkens handlinger.
- Første runde · [Things · Today](https://culturedcode.com/things/features/) — Sammenlign samme dagsliste på telefon og computer. Læg mærke til, hvad der sker med sidepanelet og oprettelsesknappen.
- Første runde · [Monarch · Tracking](https://www.monarch.com/features/tracking) — Konti i grupper med højrestillede beløb og en samlet kurve. Vælg selve telefonskærmen fra produktsektionen.
- Første runde · [FRAMA · Chairs](https://framacph.com/collections/chairs) — Produktets placering, lille prislinje og åben kategoriliste giver plads til en stor tekst midt i sortimentet.
- Anden runde · [Mercury · Dashboard](https://demo.mercury.com/dashboard) — Én række af handlinger over saldo og graf. Knyt til transaktionslisten som ét sammenhængende forløb.
- Anden runde · [Plain · Insights](https://plain.com/changelog/build-custom-dashboards-in-insights) — En kort indledning står ved siden af graferne. Skeln mellem filtre for hele rapporten og valg for én graf.
- Anden runde · [Linear · Display options](https://linear.app/docs/display-options) — Studér den åbne menu til visning, sortering, gruppering og synlige felter. Bevar gruppernes rækkefølge.
- Anden runde · [Stripe · Checkout](https://stripe.com/checkout) — Sammenlign ordresammendrag og betalingsfelter på computer og telefon. Afgræns til formularen uden kampagnebaggrund.
- Anden runde · [Framer · Pricing](https://www.framer.com/pricing) — Rolig mørk sammenligning med samme prislinje og vandrette skel. Undersøg også vælgeren for forbrug.
- Anden runde · [Craft · Pricing](https://www.craft.do/pricing) — Privatplaner hører sammen, teamplanen står for sig. Brug grupperingen og placeringen af periodevalg.
- Anden runde · [Tremor · Charts](https://www.tremor.so/) — Sammenlign direkte etiketter, enheder og farver på serie- og søjlediagrammer. Brug som komponentstudie.
- Anden runde · [Pentagram · Work](https://www.pentagram.com/work) — Små og store værker deler grundlinjer. Projekttekst er knyttet til sit billede uden en ekstra kortflade.
- Anden runde · [Are.na · How it works](https://www.are.na/) — En kort indledning med bogstavliste og et produktudsnit efter et stort ophold. Velegnet til tekstbårne tjenester.
- Anden runde · [Plain · Changelog](https://plain.com/changelog) — Dato i en smal venstre kolonne, titel og resumé på fælles akse. Brug til historik og udgivelsesnoter.
- Anden runde · [Linear · Mobile](https://linear.app/mobile) — Undersøg indbakke og komprimeret læsning længere nede på siden. Hold iscenesatte telefonfotos ude af UI-udvalget.
- Anden runde · [Cosmos · Search](https://www.cosmos.so/) — Se hvordan tekstsøgning og farvevalg kan dele ét felt. Brug filtrene og den lignende søgning som inspiration til selve Open Design.
