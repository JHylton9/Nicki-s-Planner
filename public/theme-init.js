// Runs before first paint so the page never flashes the wrong theme. A file, not inline, for the security policy.
try {
  if (localStorage.getItem('planner.theme') === 'dark') document.documentElement.dataset.theme = 'dark';
} catch {}
