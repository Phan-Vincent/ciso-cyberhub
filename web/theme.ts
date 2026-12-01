// Runs before first paint. CyberHub is dark only: blue on a cool near-black, whatever the system setting.
document.documentElement.dataset.theme = 'dark';
document.documentElement.dataset.themeSource = 'fixed';
document.documentElement.classList.add('js');
try { localStorage.removeItem('cyberhub:theme'); } catch { /* ignore */ }
// Clickjacking guard for hosts that cannot send frame-ancestors: never render inside someone else's frame.
if (window.top !== window.self) {
  document.documentElement.style.setProperty('display', 'none', 'important');
  try { window.top!.location.href = window.self.location.href; } catch { /* cross-origin frame: stay hidden */ }
}
