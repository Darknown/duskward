// Crisp Inline SVG Stat Icons & Handcrafted Gothic Filigree for DUSKWARD.
// Zero external assets — unified 16x16 icon language across cards, HUD, shop & title.

const ICON_PATHS = Object.freeze({
  sword: {
    color: "#F2EAD8",
    body: `<path d="M12.8 2.2 13.8 3.2 8.2 8.8 10 10.6 8.8 11.8 7 10 4.4 12.6 3.4 11.6 6 9 4.2 7.2 5.4 6 7.2 7.8Z" fill="currentColor"/><path d="M2.5 13.5 4.8 11.2 4.8 13.5Z" fill="currentColor" opacity="0.8"/>`,
  },
  hourglass: {
    color: "#5EEAD4",
    body: `<path d="M4 2h8v1.4H11v1.4c0 1.2-.8 2.2-1.8 3.2 1 1 1.8 2 1.8 3.2v1.4h1V14H4v-1.4h1v-1.4c0-1.2.8-2.2 1.8-3.2C5.8 7 5 6 5 4.8V3.4H4V2Zm2.3 1.4v1.3c0 .7.6 1.4 1.7 2.2 1.1-.8 1.7-1.5 1.7-2.2V3.4H6.3Zm0 9.2h3.4v-1.3c0-.7-.6-1.4-1.7-2.2-1.1.8-1.7 1.5-1.7 2.2v1.3Z" fill="currentColor"/>`,
  },
  volley: {
    color: "#F5C451",
    body: `<path d="M2.5 4.2 6.8 8 2.5 11.8 3.7 13 9.2 8 3.7 3Z" fill="currentColor"/><path d="M7.5 4.2 11.8 8 7.5 11.8 8.7 13 14.2 8 8.7 3Z" fill="currentColor" opacity="0.85"/>`,
  },
  target: {
    color: "#7DD3FC",
    body: `<circle cx="8" cy="8" r="5.3" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="1.8" fill="currentColor"/><path d="M8 1v2.2M8 12.8V15M1 8h2.2M12.8 8H15" stroke="currentColor" stroke-width="1.3"/>`,
  },
  boot: {
    color: "#5EEAD4",
    body: `<path d="M4.5 3h3.2v4.8l3.8 1.6c.9.4 1.5 1.1 1.5 2v1.6H3.8V3h.7Zm-2.3 2.5h1.6v1.2H2.2V5.5Zm-.8 2.4h2.4v1.2H1.4V7.9Z" fill="currentColor"/>`,
  },
  star: {
    color: "#F5C451",
    body: `<path d="M8 1.4 9.7 6.3 14.6 8 9.7 9.7 8 14.6 6.3 9.7 1.4 8 6.3 6.3Z" fill="currentColor"/>`,
  },
  heart: {
    color: "#E03E4F",
    body: `<path d="M8 13.7 7 12.8C3.6 9.8 1.8 8.1 1.8 5.8 1.8 3.9 3.3 2.5 5.1 2.5c1.1 0 2.2.5 2.9 1.4.7-.9 1.8-1.4 2.9-1.4 1.8 0 3.3 1.4 3.3 3.3 0 2.3-1.8 4-5.2 7L8 13.7Z" fill="currentColor"/>`,
  },
  shield: {
    color: "#CBD5E1",
    body: `<path d="M8 1.4 13.7 3.6v3.9c0 3.5-2.3 6-5.7 7.2-3.4-1.2-5.7-3.7-5.7-7.2V3.6L8 1.4Z" fill="currentColor"/><path d="M8 2.8v10.4c2.4-1 4.1-3 4.1-5.6V4.5L8 2.8Z" fill="#090C12" fill-opacity="0.28"/>`,
  },
  dodge: {
    color: "#A78BFA",
    body: `<path d="M3 8 8.4 3l1.2 1.2L5.6 8l4 3.8L8.4 13 3 8Zm5 0 5.4-5 1.2 1.2L10.6 8l4 3.8-1.2 1.2L8 8Z" fill="currentColor"/>`,
  },
  soul: {
    color: "#F5C451",
    body: `<path d="M8 1.5 10.6 5.4 14.5 8 10.6 10.6 8 14.5 5.4 10.6 1.5 8 5.4 5.4Z" fill="currentColor"/>`,
  },
  crown: {
    color: "#F5C451",
    body: `<path d="M2 12.2 3.2 5l3 2.8L8 3.2l1.8 4.6 3-2.8L14 12.2H2Zm1.4 1.2h9.2v1.2H3.4v-1.2Z" fill="currentColor"/>`,
  },
  tag: {
    color: "#FF4D6D",
    body: `<path d="M8 1.8 14.2 8 8 14.2 1.8 8 8 1.8Zm0 2.1L3.9 8 8 12.1 12.1 8 8 3.9Z" fill="currentColor"/><circle cx="8" cy="8" r="1.9" fill="currentColor"/>`,
  },
  skull: {
    color: "#F2EAD8",
    body: `<path d="M8 2C4.7 2 2.5 4.2 2.5 7.2c0 1.8.9 3.3 2.3 4.2V13.5h6.4v-2.1c1.4-.9 2.3-2.4 2.3-4.2C13.5 4.2 11.3 2 8 2ZM5.7 8.4a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Zm4.6 0a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4ZM7 11.8v-1.2h2v1.2H7Z" fill="currentColor"/>`,
  },
  clock: {
    color: "#9AA7B8",
    body: `<circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.6V8l2.5 1.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>`,
  },
  flame: {
    color: "#E03E4F",
    body: `<path d="M8.5 1.8c.4 2.3-1.4 3.4-1.4 5.2 0 .9.6 1.5 1.3 1.5.9 0 1.5-.8 1.6-1.9 1.6 1.1 2.6 2.8 2.6 4.7 0 2.5-2 4.3-4.6 4.3s-4.6-1.8-4.6-4.3c0-2.8 2-4.8 3.5-6.9.7-.9 1.2-1.8 1.6-2.6Z" fill="currentColor"/>`,
  },
  shuffle: {
    color: "#F2EAD8",
    body: `<path d="M2.2 5h2.7l4.8 6h2.1V9.2L14.5 11.7 11.8 14.2v-1.8H8.9L4.1 6.4H2.2V5Zm9.6-3.2L14.5 4.3 11.8 6.8V5H9.7L8.4 6.6 7.5 5.4 8.9 3.6h2.9V1.8ZM2.2 11h1.9l1.4-1.8.9 1.2-1.5 2H2.2V11Z" fill="currentColor"/>`,
  },
  trash: {
    color: "#F2EAD8",
    body: `<path d="M6.2 2.1h3.6l.8 1.3h2.9v1.3H2.5V3.4h2.9l.8-1.3ZM3.9 5.5h8.2l-.7 8.4a1 1 0 0 1-1 .9H5.6a1 1 0 0 1-1-.9l-.7-8.4Zm2.2 1.6v5.4h1.1V7.1H6.1Zm2.7 0v5.4h1.1V7.1H8.8Z" fill="currentColor"/>`,
  },
});

export function statIcon(name, { size = 13, color = "", cls = "" } = {}) {
  const def = ICON_PATHS[name] || ICON_PATHS.star;
  const col = color || def.color;
  return `<svg class="stat-ico ${cls}" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" style="color:${col}">${def.body}</svg>`;
}

export function filigreeDivider(width = 180) {
  return `<svg class="gothic-filigree" width="${width}" height="12" viewBox="0 0 180 12" aria-hidden="true">
    <line x1="0" y1="6" x2="78" y2="6" stroke="currentColor" stroke-opacity="0.32" stroke-width="1"/>
    <line x1="102" y1="6" x2="180" y2="6" stroke="currentColor" stroke-opacity="0.32" stroke-width="1"/>
    <polygon points="90,1 96,6 90,11 84,6" fill="none" stroke="currentColor" stroke-opacity="0.72" stroke-width="1.1"/>
    <polygon points="90,4 92.2,6 90,8 87.8,6" fill="currentColor" fill-opacity="0.85"/>
  </svg>`;
}

export function titleEmblemSvg() {
  return `<svg class="title-emblem" width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
    <path d="M22 4 L25 11 L22 14 L19 11 Z" fill="#F5C451" opacity="0.9"/>
    <path d="M13 15 C9 20 9 29 16 34 C13 29 14 21 18 17 Z" fill="#F2EAD8" opacity="0.55"/>
    <path d="M31 15 C35 20 35 29 28 34 C31 29 30 21 26 17 Z" fill="#F2EAD8" opacity="0.55"/>
    <polygon points="22,14 28,22 22,33 16,22" fill="none" stroke="#F2EAD8" stroke-width="1.2" opacity="0.85"/>
    <polygon points="22,18 25,22 22,28 19,22" fill="#E03E4F"/>
    <circle cx="22" cy="22" r="1.6" fill="#FFF7D6"/>
    <line x1="22" y1="33" x2="22" y2="40" stroke="#F2EAD8" stroke-width="1.1" opacity="0.55"/>
  </svg>`;
}
