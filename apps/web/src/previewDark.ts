/** Preview only: `?dark` shows the dark colours whatever the system asks for. */
if (location.search.includes('dark')) {
  document.documentElement.style.colorScheme = 'dark';
  const force = () => {
    for (const sheet of document.styleSheets) {
      for (const rule of sheet.cssRules) {
        if (rule instanceof CSSMediaRule && /prefers-color-scheme:\s*dark/.test(rule.media.mediaText)) rule.media.mediaText = 'all';
      }
    }
  };
  setInterval(force, 300);
}
