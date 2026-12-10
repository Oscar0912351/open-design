async function loadPublicStats() {
  try {
    const response = await fetch('/api/public-stats');
    if (!response.ok) return;
    const stats = await response.json();
    document.querySelectorAll('[data-stat]').forEach((element) => {
      const key = element.getAttribute('data-stat');
      if (stats[key] !== undefined && stats[key] !== null) element.textContent = stats[key];
    });
  } catch {
    // Static fallback numbers remain visible.
  }
}

loadPublicStats();
