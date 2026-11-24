interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function enableOffline(installButton: HTMLButtonElement) {
  if (!import.meta.env.PROD || import.meta.env.MODE === 'e2e' || !('serviceWorker' in navigator)) return
  let offer: InstallPrompt | null = null
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    offer = event as InstallPrompt
    installButton.hidden = false
  })
  window.addEventListener('appinstalled', () => {
    offer = null
    installButton.hidden = true
  })
  installButton.addEventListener('click', async () => {
    if (!offer) return
    const current = offer
    offer = null
    installButton.hidden = true
    await current.prompt()
    await current.userChoice
  })
  void navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch((error: unknown) => {
    console.warn('Aether offline cache is unavailable', error)
  })
}
