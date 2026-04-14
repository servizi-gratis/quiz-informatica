# Simulatore Quiz Concorso

Sito statico pronto per GitHub Pages con:

- supporto diretto al formato JSON `numero / materia / domanda / A B C / risposta_corretta / fonte`
- modalità allenamento
- modalità simulazione concorso con timer e penalità
- sessione locale persistente anche dopo la chiusura del browser
- storico locale di domande viste, corrette, errate e blank
- filtri per tutte le domande, solo sbagliate, mai viste o mai corrette
- pagine statiche SEO per ciascuna materia

## Struttura

- `index.html` home e configuratore principale
- `materie/*.html` pagine dedicate per ciascuna materia
- `about.html` guida al progetto
- `data/questions.json` banca dati
- `assets/js/app.js` logica del simulatore
- `assets/css/styles.css` grafica
- `.github/workflows/deploy-pages.yml` deploy GitHub Pages

## Prima di pubblicare

Sostituisci il placeholder:

`https://servizi-gratis.github.io/quiz-informatica`

con il tuo vero URL GitHub Pages nei file HTML, in `robots.txt` e in `sitemap.xml`.

## Deploy

1. carica il progetto in un repository GitHub
2. abilita GitHub Pages
3. usa il workflow già incluso oppure pubblica dalla branch configurata
4. verifica che il file `data/questions.json` sia presente online

## Persistenza locale

Il sito usa `localStorage`, quindi i progressi restano sul browser e sul dispositivo corrente.
