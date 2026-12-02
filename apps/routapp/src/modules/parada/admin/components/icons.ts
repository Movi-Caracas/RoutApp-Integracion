export const svgIcon = (inner: string, color = '#0073FF') =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`)}`;

export const ICONS = {
  food: svgIcon('<path d="M3 2v7a3 3 0 0 0 6 0V2M6 2v20M18 2v7a3 3 0 0 0 6 0V2M21 2v20"/>', '#fbbf24'),
  mall: svgIcon('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>', '#c084fc'),
  event: svgIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', '#fb7185'),
  totem: svgIcon('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h6M9 15h2"/>', '#3b9eff'),
  tip: svgIcon('<path d="M12 9v4M12 17h.01"/><path d="M12 3 2 21h20L12 3Z"/>', '#fbbf24'),
  users: svgIcon('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>', '#0073FF')
};
