/** Hand the browser a file to save. Works in the Android web view too. */
export function saveFile(content: string, name: string, type: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  // Attached to the page: some browsers ignore the file name of a detached link.
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoked later, not at once: the download may not have started when click() returns.
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Open the file the way the device opens that kind of file, instead of saving it: on a phone, in its calendar app. */
export function openFile(content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  window.location.assign(url);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
