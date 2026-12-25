import { ModelPicker } from 'modeldispatcher-react-ui';
import 'modeldispatcher-react-ui/styles.css';
import { useState } from 'react';
import { useLocale } from '../context';
import { loadAiChat, loadAiConfig, saveAiChat, saveAiConfig, type AiConfig } from '../platform/ai';

/** Where the person enters the keys of their own AI models. Every change is saved on this device at once. */
export function AiSettings({ onChange }: { onChange?: (config: AiConfig) => void }) {
  const { t, locale } = useLocale();
  const [config, setConfig] = useState(loadAiConfig);
  const [chat, setChat] = useState(loadAiChat);
  return (
    <div className="stack">
      <p className="muted small">{t.aiKeysNote}</p>
      <ModelPicker
        locale={locale}
        config={config}
        onConfigChange={(next) => {
          setConfig(next);
          saveAiConfig(next);
          onChange?.(loadAiConfig());
        }}
        externalChatFavorite={chat}
        onExternalChatFavoriteChange={(next) => {
          setChat(next);
          saveAiChat(next);
        }}
      />
    </div>
  );
}
