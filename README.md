# Secret Hitler (telefoon- & tafeleditie)

Volledige browser-versie van *Secret Hitler* voor 5–10 spelers op eigen telefoons (Android & iOS), met een optionele centrale tafelweergave (`/board`) voor een tablet, laptop of tv.

## Belangrijkste functies
- **Tafel-modus (`/doos`):** speel samen op één telefoon als digitale speldoos (offline klaar, optioneel met rollen uitdelen, dubbele bevestiging en 1-staps undo).
- **Spelregels & uitlegmodus (`/regels`):** stapsgewijze uitleg met visuele voorbeelden voor nieuwe spelers, plus spiekbriefje (`?`) tijdens het spelen.
- **Server-side spellogica:** rollen, trekstapel en lopende stemmen blijven op de server (`backend/src/projection.js` filtert per speler).
- **QR-code lobby & zitvolgorde:** kamercode delen via QR of link; host kan tafelvolgorde instellen via `▲/▼` of drag-and-drop.
- **Admin-override (ingeklapt):** afwijken van standaard rolverdeling en Hitler-kennis, inclusief balanswaarschuwingen.
- **Geheimhouding:** `Geheime rol`, `Partijkaart`, inspecties en `Beleid spieken` werken met *press-and-hold*.
- **Sessieherstel:** automatisch herverbinden via `localStorage` (`sessionToken`), plus eenmalige herkoppel-codes vanuit de host.
- **Tafelweergave & gesprekstimer:** via `/?room=CODE&view=board` of `/board/CODE` (`Kring` en `Lijst`, geluidssignalen, schermvullend-modus en gesynchroniseerde 1-minuut zandloper).
- **Visuele eind-recap:** na `GAME_OVER` overzicht van alle rollen, feitelijke statistieken en uitklapbare ronde-tijdlijn.
- **Thema-architectuur:** alle kleuren en Nederlandse teksten staan los in `themes/classic.json` zodat extra thema's later toegevoegd kunnen worden.

## Tests draaien
```bash
npm test
```
GitHub Actions draait deze tests automatisch via `.github/workflows/test.yml`.

## Deployen met Docker / Portainer
1. Maak in Portainer een stack aan gekoppeld aan deze repository (`docker-compose.yml`).
2. Stel bij **Environment variables** optioneel in (zet nooit echte pincodes in deze publieke repo):
   - `HOST_PORT`: externe poort (standaard `3080`, intern luistert de container op `3000`).
   - `HOST_PIN`: pincode voor het aanmaken van nieuwe kamers (**sterk aanbevolen** bij internettoegang).
   - `TRUST_PROXY`: `0` voor alleen lokaal netwerk, `1` achter Nginx Proxy Manager / Cloudflare.
   - `MAX_ROOMS`: max. aantal gelijktijdige kamers (standaard `10`).
3. Zet bij Nginx Proxy Manager **Websockets Support** aan voor de proxy host.

## Licentie
Gebaseerd op *Secret Hitler* (Goat, Wolf, & Cabbage LLC). Niet-commercieel voor privégebruik onder **CC BY-NC-SA 4.0** — zie `LICENSE`.