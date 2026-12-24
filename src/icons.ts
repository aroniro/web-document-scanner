const icon = (path: string) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

export const icons = {
  prev: icon('<path d="M15 5l-7 7 7 7"/>'),
  next: icon('<path d="M9 5l7 7-7 7"/>'),
  crop: icon('<path d="M6 2v16h16M2 6h16v16"/>'),
  rotate: icon('<path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5"/>'),
  filter: icon('<circle cx="12" cy="12" r="8"/><path d="M12 4v16M12 8h6M12 12h8M12 16h6"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
};
