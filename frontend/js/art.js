/**
 * Centrale collectie originele Art-Deco / Weimar Noir SVG-illustraties.
 * Alle kleuren volgen zoveel mogelijk currentColor of --noir-* tokens zodat
 * toekomstige thema's direct meeprofiteren.
 */

let emblemSeq = 0;

export function artEmblemMain(className = 'art-emblem') {
  emblemSeq += 1;
  const gradId = `shBrass_${emblemSeq}`;
  return `
    <svg class="${className}" viewBox="0 0 120 72" aria-hidden="true">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f2d692" />
          <stop offset="55%" stop-color="#c8a055" />
          <stop offset="100%" stop-color="#7a5a24" />
        </linearGradient>
      </defs>
      <!-- Art-Deco stralenkrans -->
      <g stroke="url(#${gradId})" stroke-width="1.6" opacity="0.72" stroke-linecap="round">
        <line x1="60" y1="36" x2="60" y2="4" />
        <line x1="60" y1="36" x2="36" y2="9" />
        <line x1="60" y1="36" x2="84" y2="9" />
        <line x1="60" y1="36" x2="18" y2="21" />
        <line x1="60" y1="36" x2="102" y2="21" />
        <line x1="60" y1="36" x2="10" y2="38" />
        <line x1="60" y1="36" x2="110" y2="38" />
      </g>
      <!-- Boog & geometrische vleugels -->
      <path d="M16 56 L42 42 L60 52 L78 42 L104 56 L60 66 Z" fill="#231812" stroke="url(#${gradId})" stroke-width="2" />
      <!-- Centraal wapenschild -->
      <path d="M60 12 L80 22 L76 46 L60 56 L44 46 L40 22 Z" fill="#18120e" stroke="url(#${gradId})" stroke-width="2.4" />
      <!-- Stijlzuilen -->
      <rect x="50" y="27" width="4" height="17" fill="url(#${gradId})" rx="1" />
      <rect x="58" y="24" width="4" height="21" fill="url(#${gradId})" rx="1" />
      <rect x="66" y="27" width="4" height="17" fill="url(#${gradId})" rx="1" />
      <!-- Top-diamant -->
      <polygon points="60,16 64,20 60,24 56,20" fill="#f2d692" />
      <!-- Horizontale bies -->
      <line x1="6" y1="62" x2="42" y2="62" stroke="url(#${gradId})" stroke-width="1.5" />
      <line x1="78" y1="62" x2="114" y2="62" stroke="url(#${gradId})" stroke-width="1.5" />
    </svg>
  `;
}

export function artWaxSeal(variant = 'wax', className = 'art-wax-seal') {
  const palette =
    variant === 'team-a'
      ? { outer: '#255365', inner: '#143340', mark: '#f2e6ce' }
      : variant === 'gold'
        ? { outer: '#a88135', inner: '#6e5019', mark: '#fff4d6' }
        : { outer: '#8f1d19', inner: '#540f0c', mark: '#e6c67e' };

  const innerSymbol =
    variant === 'team-a'
      ? '<path d="M32 18.5 L42 25.5 L39 39.5 L32 45.5 L25 39.5 L22 25.5 Z" fill="none" stroke="' +
        palette.mark +
        '" stroke-width="2.4"/><line x1="32" y1="22.5" x2="32" y2="41.5" stroke="' +
        palette.mark +
        '" stroke-width="2"/>'
      : variant === 'gold'
        ? '<polygon points="32,18 35.2,27.6 45.3,27.7 37.1,33.7 40.2,43.3 32,37.4 23.8,43.3 26.9,33.7 18.7,27.7 28.8,27.6" fill="' +
          palette.mark +
          '"/>'
        : '<rect x="25" y="30" width="14" height="12" rx="2" fill="none" stroke="' +
          palette.mark +
          '" stroke-width="2.4"/><path d="M28 30 v-4 a4 4 0 0 1 8 0 v4" fill="none" stroke="' +
          palette.mark +
          '" stroke-width="2.4"/>';

  return `
    <svg class="${className}" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M55.7 25.7 Q65.5 32 55.7 38.3 Q61 48.8 49.3 49.3 Q48.8 61 38.3 55.7 Q32 65.5 25.7 55.7 Q15.2 61 14.7 49.3 Q3 48.8 8.3 38.3 Q-1.5 32 8.3 25.7 Q3 15.2 14.7 14.7 Q15.2 3 25.7 8.3 Q32 -1.5 38.3 8.3 Q48.8 3 49.3 14.7 Q61 15.2 55.7 25.7 Z"
        fill="${palette.outer}" stroke="#e6c67e" stroke-width="1.8" stroke-linejoin="round" />
      <circle cx="32" cy="32" r="19" fill="${palette.inner}" stroke="#c8a055" stroke-width="1.4" />
      ${innerSymbol}
    </svg>
  `;
}

export function artPolicyEmblem(teamKey, className = 'art-policy-emblem') {
  if (teamKey === 'TEAM_A') {
    // Liberaal: symmetrisch vredesschild & olijftak-vleugels (geen nazisymboliek)
    return `
      <svg class="${className}" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.55" />
        <path d="M12 36 C16 24, 24 20, 32 18 C40 20, 48 24, 52 36" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
        <path d="M32 15 L44 22 L41 40 L32 48 L23 40 L20 22 Z" fill="rgba(255,255,255,0.14)" stroke="currentColor" stroke-width="2.2" />
        <polygon points="32,23 36,30 43,31 38,36 39,43 32,39 25,43 26,36 21,31 28,30" fill="currentColor" />
      </svg>
    `;
  }
  // Fascist: scherp geometrisch bastion-schild (puur Art-Deco, vrij van historische symbolen)
  return `
    <svg class="${className}" viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="32,6 54,18 48,46 32,58 16,46 10,18" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.55" />
      <polygon points="32,12 48,22 44,44 32,52 20,44 16,22" fill="rgba(0,0,0,0.22)" stroke="currentColor" stroke-width="2.2" />
      <path d="M23 36 L32 21 L41 36 L35 36 L32 30 L29 36 Z" fill="currentColor" />
      <rect x="26" y="39" width="12" height="4" fill="currentColor" rx="1" />
    </svg>
  `;
}

export function artPowerIcon(powerKey, className = 'power-svg') {
  if (powerKey === 'INVESTIGATE') {
    return `
      <svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="12" height="16" rx="1.5" opacity="0.7" />
        <circle cx="14.5" cy="13.5" r="4.5" fill="rgba(0,0,0,0.18)" />
        <line x1="17.8" y1="16.8" x2="21.5" y2="20.5" />
      </svg>
    `;
  }
  if (powerKey === 'PEEK') {
    return `
      <svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12 3 22 12 12 21 2 12" opacity="0.55" />
        <path d="M4.5 12s3-4.5 7.5-4.5S19.5 12 19.5 12s-3 4.5-7.5 4.5S4.5 12 4.5 12z" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      </svg>
    `;
  }
  if (powerKey === 'SPECIAL_ELECTION') {
    return `
      <svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12 2.5 14.8 8.3 21.2 9.2 16.6 13.7 17.7 20 12 17 6.3 20 7.4 13.7 2.8 9.2 9.2 8.3 12 2.5" />
      </svg>
    `;
  }
  if (powerKey === 'EXECUTION') {
    return `
      <svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="7" />
        <circle cx="12" cy="12" r="2" fill="currentColor" />
        <line x1="12" y1="2" x2="12" y2="6.5" />
        <line x1="12" y1="17.5" x2="12" y2="22" />
        <line x1="2" y1="12" x2="6.5" y2="12" />
        <line x1="17.5" y1="12" x2="22" y2="12" />
      </svg>
    `;
  }
  return '';
}

export function artTokenIcon(kind, className = 'token-svg') {
  if (kind === 'president') {
    return '<svg class="' + className + '" viewBox="0 0 20 20" aria-hidden="true"><polygon points="10,2 12.4,7 18,7.6 13.9,11.4 15,17 10,14.2 5,17 6.1,11.4 2,7.6 7.6,7" fill="currentColor"/></svg>';
  }
  if (kind === 'chancellor') {
    return '<svg class="' + className + '" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3h10l2 2v12H4z" fill="none" stroke="currentColor" stroke-width="1.8"/><line x1="7" y1="8" x2="13" y2="8" stroke="currentColor" stroke-width="1.5"/><line x1="7" y1="11.5" x2="13" y2="11.5" stroke="currentColor" stroke-width="1.5"/></svg>';
  }
  if (kind === 'dead') {
    return '<svg class="' + className + '" viewBox="0 0 20 20" aria-hidden="true"><line x1="4" y1="4" x2="16" y2="16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><line x1="16" y1="4" x2="4" y2="16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  }
  return '';
}