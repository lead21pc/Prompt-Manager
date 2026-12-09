interface Window {
  promptManagerDesktop?: { chooseWorkspace(): Promise<string | null> };
}
