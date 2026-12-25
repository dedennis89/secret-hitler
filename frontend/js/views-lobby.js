import { escapeHtml, teamPlural } from './helpers.js';

export function renderHomeView({ serverConfig, theme, ui, connStatus }) {
  const prefillRoom = escapeHtml(ui.prefillRoom || '');
  const pinRequired = Boolean(serverConfig?.pinRequired);
  const connLabel =
    connStatus === 'online'
      ? 'Verbonden'
      : connStatus === 'reconnecting'
        ? 'Opnieuw verbinden…'
        : 'Offline';

  return `
    <main class="screen">
      <header class="brand-header">
        <div class="row-between tiny muted">
          <span class="row">
            <span class="conn-dot conn-${connStatus}"></span>
            <span>${connLabel}</span>
          </span>
          <span>Telefoon- &amp; tafeleditie</span>
        </div>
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
        <section class="card card-gold">
          <h2>Deelnemen aan kamer ${prefillRoom}</h2>
          <p class="small muted">Je opende een uitnodigingslink. Vul je naam in om direct mee te doen.</p>
          <form id="form-join" class="stack">
            <input type="hidden" name="roomCode" value="${prefillRoom}" />
            <label class="field">
              Jouw naam
              <input type="text" name="playerName" maxlength="24" autocomplete="nickname" required placeholder="Bijv. Dennis" />
            </label>
            <button type="submit" class="btn btn-primary btn-full">Deelnemen</button>
          </form>
        </section>
      `
          : ''
      }

      ${
        !prefillRoom
          ? `
        <section class="card">
          <h2>Deelnemen met kamercode</h2>
          <form id="form-join" class="stack">
            <label class="field">
              Kamercode (5 tekens)
              <input type="text" name="roomCode" class="room-input" maxlength="5" autocomplete="off" required placeholder="ABCDE" />
            </label>
            <label class="field">
              Jouw naam
              <input type="text" name="playerName" maxlength="24" autocomplete="nickname" required placeholder="Bijv. Dennis" />
            </label>
            <button type="submit" class="btn btn-primary btn-full">Deelnemen</button>
          </form>
        </section>
      `
          : ''
      }

      <section class="card">
        <details class="collapsible" ${prefillRoom ? '' : 'open'}>
          <summary>Nieuwe kamer aanmaken (Host)</summary>
          <form id="form-create" class="stack" style="margin-top:0.65rem;">
            <label class="field">
              Jouw naam (Host)
              <input type="text" name="hostName" maxlength="24" autocomplete="nickname" required placeholder="Bijv. Dennis" />
            </label>
            ${
              pinRequired
                ? `
              <label class="field">
                Host-pincode
                <input type="password" name="pin" inputmode="numeric" autocomplete="off" required placeholder="Pincode" />
              </label>
            `
                : ''
            }
            <button type="submit" class="btn btn-team-a btn-full">Kamer aanmaken</button>
          </form>
        </details>
      </section>

      <section class="card">
        <details class="collapsible">
          <summary>Opnieuw koppelen / Tafelweergave</summary>
          <div class="stack" style="margin-top:0.65rem;">
            <form id="form-redeem" class="stack">
              <p class="small muted">Nieuwe telefoon halverwege het spel? Vraag de host om een eenmalige 6-tekens herkoppel-code.</p>
              <label class="field">
                Kamercode
                <input type="text" name="roomCode" class="room-input" maxlength="5" value="${prefillRoom}" autocomplete="off" required placeholder="ABCDE" />
              </label>
              <label class="field">
                Herkoppel-code
                <input type="text" name="reconnectCode" class="room-input" maxlength="6" autocomplete="off" required placeholder="XYZ123" />
              </label>
              <button type="submit" class="btn btn-ghost btn-full">Herkoppel mijn plek</button>
            </form>
            <hr style="border:0;border-top:1px solid var(--c-paper-dark);width:100%;" />
            <form id="form-board" class="stack">
              <p class="small muted">Alleen het overzicht op een tablet of laptop midden op tafel:</p>
              <label class="field">
                Kamercode
                <input type="text" name="roomCode" class="room-input" maxlength="5" value="${prefillRoom}" autocomplete="off" required placeholder="ABCDE" />
              </label>
              <button type="submit" class="btn btn-small btn-ghost btn-full">Open tafelweergave</button>
            </form>
          </div>
        </details>
      </section>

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
          <div class="row" style="min-width:0;">
            <span class="seat-num">${idx + 1}</span>
            <span class="conn-dot ${dotClass}" title="${p.connected ? 'Online' : 'Offline'}"></span>
            <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.name)}</strong>
            ${p.isHost ? '<span class="badge badge-gold">Host</span>' : ''}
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
        <span class="row tiny muted">
          <span class="conn-dot conn-${connStatus}"></span>
          <span>${connLabel}</span>
        </span>
        <button type="button" class="btn btn-small btn-ghost" data-action="leave-room">Verlaat kamer</button>
      </div>

      <section class="card card-gold qr-wrap">
        <div class="tiny muted" style="font-weight:700;text-transform:uppercase;">Kamercode</div>
        <div class="room-code-big">${escapeHtml(state.roomCode)}</div>
        <img class="qr-img" src="/api/rooms/${encodeURIComponent(state.roomCode)}/qr.svg" alt="QR-code om deel te nemen" />
        <div class="row row-wrap" style="justify-content:center;">
          <button type="button" class="btn btn-small btn-ghost" data-action="copy-url" data-url="${escapeHtml(joinUrl)}">Kopieer link</button>
          <a class="btn btn-small btn-ghost" href="${escapeHtml(boardUrl)}" target="_blank" rel="noopener">Open tafelweergave</a>
        </div>
      </section>

      <section class="card">
        <div class="row-between" style="margin-bottom:0.5rem;">
          <h2>Spelers (${count})</h2>
          ${isHost ? '<span class="tiny muted">Zitvolgorde = met de klok mee</span>' : ''}
        </div>
        <ul class="player-list" id="lobby-player-list">${playerRows}</ul>
        ${
          isHost
            ? '<p class="tiny muted" style="margin:0.5rem 0 0;">Zet spelers met ▲/▼ (of slepen op laptop) in dezelfde volgorde als rond de tafel.</p>'
            : '<p class="tiny muted" style="margin:0.5rem 0 0;">Wachten tot de host het spel start…</p>'
        }
      </section>

      <section class="card ${lobby?.hasOverride ? 'card-warn' : ''}">
        <div class="row-between">
          <h3>Opstelling &amp; advies</h3>
          ${
            lobby?.hasOverride
              ? '<span class="badge badge-gold">Aangepast</span>'
              : rec?.isOfficial
                ? '<span class="badge badge-a">Officieel</span>'
                : '<span class="badge badge-b">Buiten 5–10</span>'
          }
        </div>
        <p class="small" style="margin-top:0.25rem;">
          <strong>${count} spelers:</strong>
          ${eff?.liberalCount ?? 0} ${escapeHtml(teamPlural(theme, 'TEAM_A'))} ·
          ${eff?.fascistCount ?? 0} ${escapeHtml(teamPlural(theme, 'TEAM_B'))} ·
          1 ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')}
          <br />
          <span class="muted">
            ${
              eff?.leaderKnowsAllies
                ? `${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} kent de medefascist(en).`
                : `${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} kent de medefascisten niet.`
            }
            (bord: ${escapeHtml(eff?.boardType || '5-6')})
          </span>
        </p>
        ${knowRuleText ? `<div class="rule-banner info">${escapeHtml(knowRuleText)}</div>` : ''}
        ${warnings.map((w) => `<div class="rule-banner danger" style="margin-top:0.45rem;">${escapeHtml(w)}</div>`).join('')}

        ${
          isHost
            ? `
          <details id="admin-config-details" class="collapsible" style="margin-top:0.65rem;" ${ui.adminOpen ? 'open' : ''}>
            <summary>Geavanceerd / Admin (afwijken van regels)</summary>
            <form id="form-admin-config" class="stack" style="margin-top:0.65rem;">
              <p class="tiny muted">Gebruik dit alleen als je bewust wilt afwijken (bijv. een extra Fascist). De som met 1 ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} moet gelijk zijn aan ${count}.</p>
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
          ${count < 5 && !lobby?.hasOverride ? `Minimaal 5 spelers nodig (${count}/5)` : 'Start spel'}
        </button>
      `
          : ''
      }

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}