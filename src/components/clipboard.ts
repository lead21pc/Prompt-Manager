import { UiError } from '../settings';

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    /* Clipboard permission can be denied; use the selection path. */
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  try {
    if (!document.execCommand('copy'))
      throw new UiError([
        'Không sao chép được; hãy chọn và chép thủ công.',
        'Could not copy; select the text and copy it yourself.',
      ]);
  } finally {
    area.remove();
  }
}
