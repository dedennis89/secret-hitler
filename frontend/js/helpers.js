const SESSION_KEY = 'sh_session_v1';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.roomCode && parsed.sessionToken) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Opslag geblokkeerd (bijv. strikte privémodus): app blijft werken zonder herstel.
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Negeren.
  }
}

export function getPlayerName(state, playerId) {
  if (!playerId || !state?.players) return 'Onbekend';
  return state.players.find((p) => p.id === playerId)?.name ?? 'Onbekend';
}

export function teamName(theme, teamKey) {
  return theme?.teams?.[teamKey]?.name ?? (teamKey === 'TEAM_A' ? 'Liberaal' : 'Fascist');
}

export function teamPlural(theme, teamKey) {
  return theme?.teams?.[teamKey]?.plural ?? (teamKey === 'TEAM_A' ? 'Liberalen' : 'Fascisten');
}

export function policyLabel(theme, teamKey) {
  return theme?.teams?.[teamKey]?.policyLabel ?? (teamKey === 'TEAM_A' ? 'Liberale wet' : 'Fascistische wet');
}

export function policyPlural(theme, teamKey) {
  return theme?.teams?.[teamKey]?.policyPlural ?? (teamKey === 'TEAM_A' ? 'liberale wetten' : 'fascistische wetten');
}

export function policyShort(theme, teamKey) {
  return theme?.teams?.[teamKey]?.policyShort ?? (teamKey === 'TEAM_A' ? 'L' : 'F');
}

export function teamCountLabel(theme, teamKey, count) {
  return `${count} ${count === 1 ? teamName(theme, teamKey) : teamPlural(theme, teamKey)}`;
}

export function roleName(theme, roleKey) {
  return theme?.roles?.[roleKey]?.name ?? roleKey;
}

export function powerShort(theme, powerKey) {
  if (!powerKey) return '';
  return theme?.powers?.[powerKey]?.short ?? powerKey;
}

export function powerTitle(theme, powerKey) {
  if (!powerKey) return '';
  return theme?.powers?.[powerKey]?.title ?? powerKey;
}

export function applyThemePalette(theme) {
  if (!theme?.palette) return;
  const root = document.documentElement.style;
  const map = {
    paper: '--c-paper',
    paperDark: '--c-paper-dark',
    surface: '--c-surface',
    ink: '--c-ink',
    muted: '--c-muted',
    gold: '--c-gold',
    teamA: '--c-team-a',
    teamADark: '--c-team-a-dark',
    teamB: '--c-team-b',
    teamBDark: '--c-team-b-dark',
    danger: '--c-danger',
    success: '--c-success',
  };
  for (const [key, cssVar] of Object.entries(map)) {
    if (theme.palette[key]) root.setProperty(cssVar, theme.palette[key]);
  }
  if (theme.fonts?.display) {
    root.setProperty('--font-display', `'${theme.fonts.display}', 'Arial Narrow', sans-serif`);
  }
  if (theme.fonts?.body) {
    root.setProperty('--font-body', `'${theme.fonts.body}', system-ui, -apple-system, sans-serif`);
  }
}

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Val terug op textarea-methode.
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

let activeWakeLock = null;

export async function requestWakeLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    if (activeWakeLock && !activeWakeLock.released) return;
    activeWakeLock = await navigator.wakeLock.request('screen');
    activeWakeLock.addEventListener('release', () => {
      activeWakeLock = null;
    });
  } catch {
    // Niet ondersteund of geweigerd (bijv. energiebesparing).
  }
}

export async function releaseWakeLock() {
  if (activeWakeLock) {
    try {
      await activeWakeLock.release();
    } catch {
      // Negeren.
    }
    activeWakeLock = null;
  }
}