import { artEmblemMain, artTokenIcon } from './art.js';
import { escapeHtml, teamCountLabel, teamPlural } from './helpers.js';

export function renderHomeView({ serverConfig, theme, ui, connStatus, boxSummary = null }) {
  const prefillRoom = escapeHtml(ui.prefillRoom || '');
  const pinRequired = Boolean(serverConfig?.pinRequired);
  const homeMode = ui.homeMode === 'multi' ? 'multi' : 'box';
  const connLabel =
    connStatus === 'online'
      ? 'Verbonden'
      : connStatus === 'reconnecting'
        ? 'Opnieuw verbinden…'
        : 'Offline';

  const hasSavedBox = Boolean(boxSummary?.hasGame);

  return `
    <main class="screen">
      <header class="brand-header">
        <div class="row-between tiny">
          <span class="row">
            ${
              homeMode === 'multi' || prefillRoom
                ? `<span class="conn-dot conn-${connStatus}" data-self-conn-dot></span><span data-self-conn-label>${connLabel}</span>`
                : '<span>1 telefoon · offline klaar</span>'
            }
          </span>
          <span style="letter-spacing:0.08em;text-transform:uppercase;">Telefoon &amp; Tafel</span>
        </div>
        ${artEmblemMain('hero-emblem')}
        <h1 class="brand-title">Secret Hitler</h1>
        <p class="brand-tagline">${escapeHtml(theme?.tagline || '')}</p>
      </header>

      ${
        ui.notice
          ? `<div class="rule-banner danger">${escapeHtml(ui.notice)}</div>`
          : ''
      }

      ${
        prefillRoom
          ? `
        <section class="card card-gold stack">
          <span class="dossier-tag">Uitnodiging · Kamer ${prefillRoom}</span>
          <h2>Deelnemen aan tafel</h2>
          <p class="small muted" style="margin:0;">Je opende een uitnodigingslink. Vul je naam in om direct aan te schuiven.</p>
          <form id="form-join" class="stack" autocomplete="off">
  <input type="hidden" name="roomCode" value="${prefillRoom}" />
  <label class="field">
    Jouw naam
    <input
      type="text"
      name="playerName"
      maxlength="24"
      autocomplete="off"
      data-lpignore="true"
      data-1p-ignore
      data-bwignore="true"
      data-form-type="other"
      required
      placeholder="..."
    />
  </label>
  <button type="submit" class="btn btn-primary btn-full">Aanschuiven</button>
</form>
        </section>
      `
          : `
        <div class="mode-switch" role="tablist" aria-label="Kies spelversie">
          <button
            type="button"
            role="tab"
            aria-selected="${homeMode === 'box' ? 'true' : 'false'}"
            class="mode-switch-btn ${homeMode === 'box' ? 'is-active' : ''}"
            data-action="set-home-mode"
            data-mode="box"
          >
            <span>Tafel-modus</span>
            <span class="mode-switch-sub">1 telefoon (standaard)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${homeMode === 'multi' ? 'true' : 'false'}"
            class="mode-switch-btn ${homeMode === 'multi' ? 'is-active' : ''}"
            data-action="set-home-mode"
            data-mode="multi"
          >
            <span>Eigen telefoons</span>
            <span class="mode-switch-sub">Uitgebreide versie</span>
          </button>
        </div>
      `
      }

      ${
        !prefillRoom && homeMode === 'box'
          ? `
        ${
          hasSavedBox
            ? `
          <section class="card card-gold box-resume-card stack">
            <div class="row-between">
              <span class="dossier-tag" style="margin:0;">${boxSummary.isGameOver ? 'Vorige pot afgelopen' : 'Lopende pot opgeslagen'}</span>
              <span class="badge badge-gold">Bord ${escapeHtml(boxSummary.boardType)}</span>
            </div>
            <h2 style="margin:0;">Hervat Tafel-modus</h2>
            <div class="box-resume-stats">
              <span class="badge badge-a">${boxSummary.enactedA}L / 5</span>
              <span class="badge badge-b">${boxSummary.enactedB}F / 6</span>
              <span class="badge badge-ink">Tracker ${boxSummary.electionTracker}/3</span>
              <span class="badge badge-muted">Trek: ${boxSummary.drawCount}</span>
            </div>
            <p class="tiny muted" style="margin:0;">
              Status: <strong>${escapeHtml(boxSummary.phaseLabel)}</strong>${boxSummary.useRoles ? ` · ${boxSummary.playerCount} rollen uitgedeeld` : ' · alleen kaarten &amp; bord'}.
            </p>
            <button type="button" class="btn btn-primary btn-full" data-action="open-box-mode">
              ${boxSummary.isGameOver ? 'Bekijk eindstand' : 'Hervat lopende pot'}
            </button>
            ${
              ui.confirmHomeNewBox
                ? `
              <div class="rule-banner danger stack" style="gap:0.45rem;">
                <strong class="small">Weet je zeker dat je de opgeslagen pot wilt wissen?</strong>
                <div class="btn-grid-2">
                  <button type="button" class="btn btn-small btn-ghost" data-action="box-home-new-cancel">Annuleer</button>
                  <button type="button" class="btn btn-small btn-danger" data-action="box-home-new-confirm">Ja, nieuw spel</button>
                </div>
              </div>
            `
                : `
              <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-home-new-ask">
                Nieuw spel starten
              </button>
            `
            }
          </section>
        `
            : `
          <section class="card card-gold stack">
            <span class="dossier-tag">Eenvoudige versie · Standaard</span>
            <h2 style="margin:0;">Tafel-modus (digitale speldoos)</h2>
            <p class="small muted" style="margin:0;">
              Speel samen op <strong>één telefoon</strong> als back-up voor het bordspel. Beheert stapels, bord en wetgeving met dubbele bevestiging voordat kaarten zichtbaar worden (optioneel inclusief rollen).
            </p>
            <button type="button" class="btn btn-primary btn-full" data-action="open-box-mode">Start Tafel-modus</button>
          </section>
        `
        }

        <section class="card home-rules-card stack" style="padding:0.9rem 1rem;">
          <div class="home-rules-row">
            <div style="min-width:0;flex:1;">
              <strong class="small" style="font-family:var(--font-crest);letter-spacing:0.04em;">Spelregels &amp; uitlegmodus</strong>
              <p class="tiny muted" style="margin:0.15rem 0 0;">Loop stap voor stap met visuele voorbeelden door het spel heen voor nieuwe spelers.</p>
            </div>
            <button type="button" class="btn btn-small btn-ghost home-rules-btn" data-action="open-rules">Open regels</button>
          </div>
        </section>

        <section class="card stack" style="padding:0.85rem 1rem;">
          <p class="small muted" style="margin:0;">
            Met iedereen op zijn eigen telefoon spelen (incl. geheim stemmen, <strong>live tafelbord</strong> en <strong>Extra Editie</strong>-recap)?
          </p>
          <button type="button" class="btn btn-small btn-ghost btn-full" data-action="set-home-mode" data-mode="multi">
            Open uitgebreide versie (eigen telefoons)
          </button>
        </section>
      `
          : `
        ${
          !prefillRoom
            ? `
          <section class="card card-gold stack">
            <span class="dossier-tag">Uitgebreid · Kamercode</span>
            <h2>Deelnemen met kamercode</h2>
            <form id="form-join" class="stack" autocomplete="off">
  <label class="field">
    Kamercode (5 tekens)
    <input
      type="text"
      name="roomCode"
      class="room-input"
      maxlength="5"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      data-lpignore="true"
      data-1p-ignore
      data-bwignore="true"
      data-form-type="other"
      required
      placeholder="ABCDE"
    />
  </label>
  <label class="field">
    Jouw naam
    <input
      type="text"
      name="playerName"
      maxlength="24"
      autocomplete="off"
      data-lpignore="true"
      data-1p-ignore
      data-bwignore="true"
      data-form-type="other"
      required
      placeholder="..."
    />
  </label>
  <button type="submit" class="btn btn-primary btn-full">Deelnemen</button>
</form>
          </section>
        `
            : ''
        }

        <section class="card">
          <details class="collapsible" ${prefillRoom ? '' : 'open'}>
            <summary>Nieuwe kamer openen (Host)</summary>
              <form id="form-create" class="stack" autocomplete="off" style="margin-top:0.75rem;">
  <label class="field">
    Jouw naam (Host)
    <input
      type="text"
      name="hostName"
      maxlength="24"
      autocomplete="off"
      data-lpignore="true"
      data-1p-ignore
      data-bwignore="true"
      data-form-type="other"
      required
      placeholder="..."
    />
  </label>
  ${
    pinRequired
      ? `
    <label class="field">
      Host-pincode
      <input
        type="text"
        name="pin"
        class="pin-mask"
        inputmode="numeric"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        data-lpignore="true"
        data-1p-ignore
        data-bwignore="true"
        data-form-type="other"
        required
        placeholder="Pincode"
      />
    </label>
  `
      : ''
  }
  <button type="submit" class="btn btn-team-a btn-full">Open nieuwe kamer</button>
</form>

          </details>
        </section>

        <section class="card">
          <details class="collapsible">
            <summary>Herkoppelen / Tafelweergave</summary>
            <div class="stack" style="margin-top:0.75rem;">
              <form id="form-redeem" class="stack" autocomplete="off">
  <p class="small muted" style="margin:0;">Nieuwe telefoon halverwege het spel? Vraag de host om een eenmalige 6-tekens herkoppel-code.</p>
  <label class="field">
    Kamercode
    <input
      type="text"
      name="roomCode"
      class="room-input"
      maxlength="5"
      value="${prefillRoom}"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      data-lpignore="true"
      data-1p-ignore
      data-bwignore="true"
      data-form-type="other"
      required
      placeholder="ABCDE"
    />
  </label>
  <label class="field">
    Herkoppel-code
    <input
      type="text"
      name="reconnectCode"
      class="room-input"
      maxlength="6"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      data-lpignore="true"
      data-1p-ignore
      data-bwignore="true"
      data-form-type="other"
      required
      placeholder="XYZ123"
    />
  </label>
  <button type="submit" class="btn btn-ghost btn-full">Herkoppel mijn plek</button>
</form>
              <div class="deco-divider">Of</div>
              <form id="form-board" class="stack" autocomplete="off">
  <p class="small muted" style="margin:0;">Centraal bord voor tablet, laptop of tv midden op tafel:</p>
  <label class="field">
    Kamercode
    <input
      type="text"
      name="roomCode"
      class="room-input"
      maxlength="5"
      value="${prefillRoom}"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      data-lpignore="true"
      data-1p-ignore
      data-bwignore="true"
      data-form-type="other"
      required
      placeholder="ABCDE"
    />
  </label>
  <button type="submit" class="btn btn-small btn-ghost btn-full">Open tafelweergave</button>
</form>
            </div>
          </details>
        </section>

        <section class="card home-rules-card stack" style="padding:0.85rem 1rem;">
          <div class="row-between" style="gap:0.6rem;flex-wrap:wrap;">
            <span class="small" style="font-weight:600;">Eerste keer spelen?</span>
            <button type="button" class="btn btn-small btn-ghost" data-action="open-rules">Open spelregels</button>
          </div>
        </section>
      `
      }

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}

export function renderLobbyView({ state, theme, ui, connStatus }) {
  const me = state.me;
  const isHost = Boolean(me?.isHost);
  const lobby = state.lobby;
  const rec = lobby?.recommendedConfig;
  const eff = lobby?.effectiveConfig;
  const warnings = lobby?.warnings || [];
  const count = state.players.length;
  const joinUrl = `${window.location.origin}/?room=${encodeURIComponent(state.roomCode)}`;
  const boardUrl = `${window.location.origin}/?room=${encodeURIComponent(state.roomCode)}&view=board`;

  const draft = ui.draftOverride ?? {
    liberalCount: eff?.liberalCount ?? rec?.liberalCount ?? 3,
    fascistCount: eff?.fascistCount ?? rec?.fascistCount ?? 1,
    leaderKnowsAllies: Boolean(eff?.leaderKnowsAllies ?? rec?.leaderKnowsAllies),
  };

  const libN = eff?.liberalCount ?? 0;
  const fasN = eff?.fascistCount ?? 0;
  const leaderN = 1;
  const totalRoleN = Math.max(1, libN + fasN + leaderN);
  const libPct = (libN / totalRoleN) * 100;
  const fasPct = (fasN / totalRoleN) * 100;
  const leaderPct = (leaderN / totalRoleN) * 100;

  const knowRuleText = rec?.leaderKnowsAllies
    ? theme?.contextualRules?.hitlerKnows || ''
    : theme?.contextualRules?.hitlerBlind || '';

  const canStart = isHost && (lobby?.hasOverride ? count >= 3 : count >= 5);

  const playerRows = state.players
    .map((p, idx) => {
      const dotClass = p.connected ? 'conn-online' : 'conn-offline';
      const isFirst = idx === 0;
      const isLast = idx === state.players.length - 1;
      return `
        <li class="player-item" ${isHost ? `draggable="true" data-player-id="${escapeHtml(p.id)}"` : ''}>
          <div class="row" style="min-width:0;flex-wrap:wrap;">
            ${isHost ? '<span class="drag-grip" aria-hidden="true">⋮⋮</span>' : ''}
            <span class="seat-num">${idx + 1}</span>
            <span class="conn-dot ${dotClass}" title="${p.connected ? 'Online' : 'Offline'}"></span>
            <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.name)}</strong>
            ${p.isHost ? `<span class="badge badge-gold">${artTokenIcon('president')} Host</span>` : ''}
            ${p.id === me?.id ? '<span class="badge badge-ink">Jij</span>' : ''}
          </div>
          ${
            isHost
              ? `
            <div class="row" style="gap:0.25rem;flex-shrink:0;">
              <button type="button" class="btn btn-icon btn-ghost" data-action="move-player" data-id="${escapeHtml(p.id)}" data-dir="-1" ${isFirst ? 'disabled' : ''} aria-label="Omhoog">▲</button>
              <button type="button" class="btn btn-icon btn-ghost" data-action="move-player" data-id="${escapeHtml(p.id)}" data-dir="1" ${isLast ? 'disabled' : ''} aria-label="Omlaag">▼</button>
              ${
                !p.isHost
                  ? `<button type="button" class="btn btn-icon btn-danger" data-action="kick-player" data-id="${escapeHtml(p.id)}" aria-label="Verwijder">×</button>`
                  : ''
              }
            </div>
          `
              : ''
          }
        </li>
      `;
    })
    .join('');

  const connLabel =
    connStatus === 'online'
      ? 'Verbonden'
      : connStatus === 'reconnecting'
        ? 'Opnieuw verbinden…'
        : 'Offline';

  return `
    <main class="screen">
      <div class="row-between">
        <span class="row tiny">
          <span class="conn-dot conn-${connStatus}" data-self-conn-dot></span>
          <span data-self-conn-label>${connLabel}</span>
        </span>
        <div class="row" style="gap:0.35rem;">
          <button type="button" class="btn btn-small btn-ghost box-icon-btn" data-action="open-cheatsheet" aria-label="Spiekbriefje spelregels">?</button>
          <button type="button" class="btn btn-small btn-ghost" data-action="leave-room">Verlaat kamer</button>
        </div>
      </div>

      <section class="card card-gold qr-wrap">
        ${artEmblemMain('qr-emblem-mini')}
        <div class="deco-divider" style="width:100%;">Zitting geopend</div>
        <div class="room-code-big">${escapeHtml(state.roomCode)}</div>
        <div class="qr-plate">
          <img class="qr-img" src="/api/rooms/${encodeURIComponent(state.roomCode)}/qr.svg" alt="QR-code om deel te nemen" />
          <span class="qr-caption">Scan met camera</span>
        </div>
        <div class="row row-wrap" style="justify-content:center;margin-top:0.2rem;">
          <button type="button" class="btn btn-small btn-ghost" data-action="copy-url" data-url="${escapeHtml(joinUrl)}">Kopieer link</button>
          <a class="btn btn-small btn-ghost" href="${escapeHtml(boardUrl)}" target="_blank" rel="noopener">Open tafelweergave</a>
        </div>
      </section>

      <section class="card stack">
        <div class="row-between">
          <h2 style="margin:0;">Spelers (${count})</h2>
          ${isHost ? '<span class="tiny muted">Met de klok mee</span>' : ''}
        </div>
        <ul class="player-list" id="lobby-player-list">${playerRows}</ul>
        ${
          isHost
            ? '<p class="tiny muted" style="margin:0;">Zet iedereen met ▲/▼ (of slepen op laptop) in dezelfde volgorde als rond de tafel.</p>'
            : '<p class="tiny muted" style="margin:0;">Wachten tot de host het spel start…</p>'
        }
      </section>

      <section class="card ${lobby?.hasOverride ? 'card-warn' : ''}">
        <div class="row-between" style="margin-bottom:0.25rem;">
          <h3 style="margin:0;">Opstelling &amp; advies</h3>
          ${
            lobby?.hasOverride
              ? '<span class="badge badge-gold">Aangepast</span>'
              : lobby?.needsMorePlayers
                ? `<span class="badge badge-muted">Wacht (${count}/5)</span>`
                : rec?.isOfficial
                  ? '<span class="badge badge-a">Officieel</span>'
                  : '<span class="badge badge-b">Buiten 5–10</span>'
          }
        </div>

        ${
          lobby?.needsMorePlayers
            ? `
          <div class="rule-banner info" style="margin-top:0.35rem;">
            <strong>Nog ${5 - count} ${5 - count === 1 ? 'speler' : 'spelers'} nodig</strong> voor een officieel spel (5–10 spelers). Zodra er genoeg spelers in de lobby zitten, verschijnt hier automatisch de rolverdeling.
          </div>
          <p class="tiny muted" style="margin:0.45rem 0 0;">
            Officieel bij 5 spelers: ${escapeHtml(teamCountLabel(theme, 'TEAM_A', 3))} · ${escapeHtml(teamCountLabel(theme, 'TEAM_B', 1))} · 1 ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} (bord 5-6).
          </p>
        `
            : `
          <div class="ratio-bar" aria-label="Teamverhouding">
            <div class="ratio-seg-a" style="width:${libPct}%"></div>
            <div class="ratio-seg-b" style="width:${fasPct}%"></div>
            <div class="ratio-seg-leader" style="width:${leaderPct}%"></div>
          </div>
          <div class="ratio-legend">
            <span><span class="ratio-dot" style="background:var(--noir-teal);"></span>${escapeHtml(teamCountLabel(theme, 'TEAM_A', libN))}</span>
            <span><span class="ratio-dot" style="background:var(--noir-crimson);"></span>${escapeHtml(teamCountLabel(theme, 'TEAM_B', fasN))}</span>
            <span><span class="ratio-dot" style="background:#1c140e;"></span>1 ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')}</span>
          </div>

          <p class="small muted" style="margin-bottom:0.45rem;">
            ${
              eff?.leaderKnowsAllies
                ? `${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} kent de medefascist(en).`
                : `${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} kent de medefascisten niet.`
            }
            · Bord: <strong>${escapeHtml(eff?.boardType || '5-6')}</strong>
          </p>

          ${knowRuleText ? `<div class="rule-banner info">${escapeHtml(knowRuleText)}</div>` : ''}
          ${warnings.map((w) => `<div class="rule-banner danger" style="margin-top:0.45rem;">${escapeHtml(w)}</div>`).join('')}
        `
        }

        ${
          isHost
            ? `
          <details id="admin-config-details" class="collapsible" style="margin-top:0.75rem;" ${ui.adminOpen ? 'open' : ''}>
            <summary>Geavanceerd / Admin (afwijken van regels)</summary>
            <form id="form-admin-config" class="stack" style="margin-top:0.65rem;">
              <p class="tiny muted" style="margin:0;">Gebruik dit alleen als je bewust wilt afwijken (bijv. een extra Fascist). De som met 1 ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} moet gelijk zijn aan ${count}.</p>
              <div class="btn-grid-2">
                <label class="field">
                  ${escapeHtml(teamPlural(theme, 'TEAM_A'))}
                  <input type="number" id="cfg-lib" min="1" max="${Math.max(1, count - 1)}" value="${draft.liberalCount}" />
                </label>
                <label class="field">
                  ${escapeHtml(teamPlural(theme, 'TEAM_B'))}
                  <input type="number" id="cfg-fas" min="0" max="${Math.max(0, count - 2)}" value="${draft.fascistCount}" />
                </label>
              </div>
              <label class="row small" style="font-weight:600;cursor:pointer;">
                <input type="checkbox" id="cfg-know" ${draft.leaderKnowsAllies ? 'checked' : ''} />
                <span>${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} kent de medefascisten</span>
              </label>
              <div class="btn-grid-2">
                <button type="submit" class="btn btn-small btn-primary">Pas toe</button>
                <button type="button" class="btn btn-small btn-ghost" data-action="reset-config">Officiële regels</button>
              </div>
            </form>
          </details>
        `
            : ''
        }
      </section>

      ${
        isHost
          ? `
        <button type="button" class="btn btn-primary btn-full" data-action="start-game" ${canStart ? '' : 'disabled'}>
          ${count < 5 && !lobby?.hasOverride ? `Minimaal 5 spelers nodig (${count}/5)` : 'Start zitting'}
        </button>
      `
          : ''
      }

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}