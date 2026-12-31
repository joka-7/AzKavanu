import { ModelPicker } from 'modeldispatcher-react-ui';
import 'modeldispatcher-react-ui/styles.css';
import { useState } from 'react';
import { useLocale } from '../context';
import { aiChats, aiKeyCount, loadAiChat, loadAiConfig, saveAiChat, saveAiConfig, type AiChatId, type AiConfig } from '../platform/ai';

const GLOSSARY_URL = 'https://joka-7.github.io/ModelDispatcher/ai-glossary.html';

/** For whoever has no key, or finds getting one too much: which free chat the track screen offers first. */
function FreeChat({ hasKey, chat, onChoose }: { hasKey: boolean; chat: AiChatId | null; onChoose: (next: AiChatId | null) => void }) {
  const { t } = useLocale();
  return (
    <div className="free-chat">
      <h3>{hasKey ? t.aiFreeTitleKeyed : t.aiFreeTitle}</h3>
      <p>{t.aiFreeHow}</p>
      <div className="free-chats" role="group" aria-label={t.aiFreeChoose}>
        {aiChats(null).map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={chat === id} onClick={() => onChoose(id)}>
            {name}
          </button>
        ))}
        <button type="button" aria-pressed={chat === null} onClick={() => onChoose(null)}>
          {t.aiFreeAny}
        </button>
      </div>
    </div>
  );
}

/** What a key and a model are, folded beside the steps that ask for a key. */
function KeyExplained() {
  const { t } = useLocale();
  return (
    <details className="more key-explained">
      <summary>{t.aiExplain}</summary>
      <dl>
        {t.aiExplainAnswers.map(([question, answer]) => (
          <div key={question}>
            <dt>{question}</dt>
            <dd>{answer}</dd>
          </div>
        ))}
      </dl>
      <a href={GLOSSARY_URL} target="_blank" rel="noopener noreferrer">
        {t.aiExplainMore}
      </a>
    </details>
  );
}

/**
 * Where the person enters the keys of their own AI models. Every change is saved on this device at once.
 * `freeChat` adds the choice for people without a key; the track screen has that choice of its own.
 */
export function AiSettings({ onChange, freeChat = false }: { onChange?: (config: AiConfig) => void; freeChat?: boolean }) {
  const { t, locale } = useLocale();
  const [config, setConfig] = useState(loadAiConfig);
  const [chat, setChat] = useState(loadAiChat);
  const hasKey = aiKeyCount(config) > 0;
  // Open for the first key, so that what the picker says once it is added is seen.
  const [adding, setAdding] = useState(!hasKey);
  const chooseChat = (next: AiChatId | null) => {
    setChat(next);
    saveAiChat(next);
  };
  const free = freeChat && <FreeChat hasKey={hasKey} chat={chat} onChoose={chooseChat} />;
  return (
    <div className={hasKey && !adding ? 'stack ai-keys key-form-hidden' : 'stack ai-keys'}>
      {!hasKey && free}
      {hasKey ? (
        <button type="button" className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          {t.aiAddKey}
        </button>
      ) : (
        freeChat && <h3>{t.aiWithKey}</h3>
      )}
      {(!hasKey || adding) && (
        <>
          <p className="muted small">{t.aiKeysNote}</p>
          <KeyExplained />
        </>
      )}
      <ModelPicker
        locale={locale}
        config={config}
        onConfigChange={(next) => {
          setConfig(next);
          saveAiConfig(next);
          onChange?.(loadAiConfig());
        }}
        externalChatFavorite={chat}
        onExternalChatFavoriteChange={chooseChat}
      />
      {hasKey && free}
    </div>
  );
}
