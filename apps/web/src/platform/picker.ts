/**
 * With the `drive.file` scope the app cannot open a file someone else created
 * until the user explicitly picks it. The Google Picker, pre-targeted at the
 * invited file, is that one explicit grant.
 */
/** The slice of the Google Picker API this app uses. */
interface PickerView {
  setFileIds(ids: string): PickerView;
  setMode(mode: string): PickerView;
}
interface PickerBuilder {
  addView(view: PickerView): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setAppId(appId: string): PickerBuilder;
  setCallback(cb: (data: { action: string }) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void };
}
interface PickerApi {
  DocsView: new () => PickerView;
  DocsViewMode: { LIST: string };
  PickerBuilder: new () => PickerBuilder;
  Action: { PICKED: string; CANCEL: string };
}

declare global {
  interface Window {
    gapi?: { load(name: string, cb: () => void): void };
  }
}

/** Drive's Picker reports a failure with this action, which its typings do not always list. */
const PICKER_ERROR_ACTION = 'error';

function pickerApi(): PickerApi {
  const api = (window as { google?: { picker?: PickerApi } }).google?.picker;
  if (!api) throw new Error('Could not load Google Picker');
  return api;
}

let loading: Promise<void> | null = null;
function loadPicker(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://apis.google.com/js/api.js';
    s.onload = () => (window.gapi ? window.gapi.load('picker', resolve) : reject(new Error('Could not load Google Picker')));
    s.onerror = () => {
      loading = null;
      reject(new Error('Could not load Google Picker'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const pickerConfig = {
  apiKey: import.meta.env.VITE_GOOGLE_API_KEY || '',
  appId: import.meta.env.VITE_GOOGLE_APP_ID || '',
};

export function pickerAvailable(): boolean {
  return !!pickerConfig.apiKey && !!pickerConfig.appId;
}

/** Resolves true once the user has picked the file, false if they cancelled. */
export async function grantFileAccess(fileId: string, token: string): Promise<boolean> {
  await loadPicker();
  const picker = pickerApi();
  return new Promise<boolean>((resolve, reject) => {
    const view = new picker.DocsView().setFileIds(fileId).setMode(picker.DocsViewMode.LIST);
    new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(pickerConfig.apiKey)
      .setAppId(pickerConfig.appId)
      .setCallback((data: { action: string }) => {
        if (data.action === picker.Action.PICKED) resolve(true);
        else if (data.action === picker.Action.CANCEL) resolve(false);
        // Otherwise the Join button would wait forever.
        else if (data.action === PICKER_ERROR_ACTION) reject(new Error('Google Picker could not open the file'));
      })
      .build()
      .setVisible(true);
  });
}
