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
