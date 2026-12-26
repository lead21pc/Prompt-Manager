interface Window {
  promptManagerDesktop?: { chooseWorkspace(): Promise<string | null>; setLanguage?(lang: 'vi' | 'en'): Promise<void> };
}
