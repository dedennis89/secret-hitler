# Secret Hitler (telefoon- & tafeleditie)

Volledige browser-versie van *Secret Hitler* voor 5–10 spelers op eigen telefoons (Android & iOS), met een optionele centrale tafelweergave (`/board`) voor een tablet, laptop of tv.

## Belangrijkste functies
- **Server-side spellogica:** rollen, trekstapel en lopende stemmen blijven op de server (`backend/src/projection.js` filtert per speler).
- **QR-code lobby & zitvolgorde:** kamercode delen via QR of link; host kan tafelvolgorde instellen via `▲/▼` of drag-and-drop.
- **Admin-override (ingeklapt):** afwijken van standaard rolverdeling en Hitler-kennis, inclusief balanswaarschuwingen.
- **Geheimhouding:** `Geheime rol`, `Partijkaart`, inspecties en `Beleid spieken` werken met *press-and-hold*.
- **Sessieherstel:** automatisch herverbinden via `localStorage` (`sessionToken`), plus eenmalige herkoppel-codes vanuit de host.
- **Tafelweergave:** via `/?room=CODE&view=board` of `/board/CODE` (incl. optionele geluidssignalen en schermvullend-modus).
- **Visuele eind-recap:** na `GAME_OVER` overzicht van alle rollen, feitelijke statistieken en uitklapbare ronde-tijdlijn.
- **Thema-architectuur:** alle kleuren en Nederlandse teksten staan los in `themes/classic.json` zodat extra thema's later toegevoegd kunnen worden.

## Tests draaien
```bash
npm test