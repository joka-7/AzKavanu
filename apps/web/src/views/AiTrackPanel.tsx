import { MAX_TRACK_REQUEST_LENGTH, parseTrackProposal, toISODate, trackProposalPrompt, TrackProposalError, type TrackProposal } from '@kavanu/core';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../context';
import { describeError } from '../errors';
import { aiChats, askAi, isAiReady, loadAiChat, loadAiConfig } from '../platform/ai';
import { AiSettings } from './AiSettings';
import { Icon } from './Icon';

type Way = 'here' | 'chat';

interface AiTrackPanelProps {
  /** A track to review; nothing is saved here. */
  onProposal: (proposal: TrackProposal) => void;
}

/** Turns a few words about a wish to study into a proposed track: with the person's own key, or by hand through a chat app. */
export function AiTrackPanel({ onProposal }: AiTrackPanelProps) {
  const { t, locale } = useLocale();
  const [ready, setReady] = useState(() => isAiReady(loadAiConfig()));
  /** Decided once: the settings must not fold away while a key is being typed. */
  const [startedReady] = useState(ready);
  const [way, setWay] = useState<Way>(ready ? 'here' : 'chat');
  const [request, setRequest] = useState('');
  const [reply, setReply] = useState('');
  const [copied, setCopied] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => running.current?.abort(), []);

  const asked = request.trim() !== '';
  const prompt = trackProposalPrompt(request, { today: toISODate(new Date()), locale });

  const fail = (err: unknown) => setError(err instanceof TrackProposalError ? t.aiBadReply : describeError(err, t));

  const create = async () => {
    if (busy || !asked) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError(null);
    try {
      const answer = await askAi(prompt, controller.signal);
      if (!controller.signal.aborted) onProposal(parseTrackProposal(answer));
    } catch (err) {
      if (!controller.signal.aborted) fail(err);
    } finally {
      if (running.current === controller) setBusy(false);
    }
  };

  const copy = () => {
    // Started in the tap itself, so the browser still counts it as the person's own action when the chat opens.
    void (navigator.clipboard?.writeText(prompt) ?? Promise.reject(new Error('No clipboard'))).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  const applyReply = () => {
    setError(null);
    try {
      onProposal(parseTrackProposal(reply));
    } catch (err) {
      fail(err);
    }
  };

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (way === 'here') void create();
        else applyReply();
      }}
    >
      <label className="field">
        <span>{t.aiRequest}</span>
        <textarea
          rows={3}
          maxLength={MAX_TRACK_REQUEST_LENGTH}
          value={request}
          placeholder={t.aiRequestHint}
          onChange={(e) => {
            setRequest(e.target.value);
            setCopied(null);
          }}
        />
      </label>

      <div className="segmented wide" role="group" aria-label={t.aiWay}>
        {(['here', 'chat'] as const).map((w) => (
          <button
            type="button"
            key={w}
            aria-pressed={way === w}
            disabled={busy}
            onClick={() => {
              setWay(w);
              setError(null);
            }}
          >
            {w === 'here' ? t.aiHere : t.aiChat}
          </button>
        ))}
      </div>

      {way === 'here' ? (
        <>
          <p className="muted small">{t.aiHereNote}</p>
          <div className="actions">
            <button type="submit" className="btn primary" disabled={busy || !asked || !ready}>
              {busy ? t.aiWorking : t.aiCreate}
            </button>
            {busy && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  running.current?.abort();
                  running.current = null;
                  setBusy(false);
                }}
              >
                <Icon name="close" />
                {t.cancel}
              </button>
            )}
          </div>
          {!ready && <p className="muted small">{t.aiKeyFirst}</p>}
          <details className="form-more" open={!startedReady}>
            <summary>{t.aiKeys}</summary>
            <AiSettings onChange={(config) => setReady(isAiReady(config))} />
          </details>
        </>
      ) : (
        <>
          <p className="muted small">{t.aiChatNote}</p>
          <h3>{t.aiChatOpen}</h3>
          <div className="actions">
            {asked ? (
              aiChats(loadAiChat()).map((chat) => (
                // The request goes through the clipboard: in the address it would stay in the browser's history.
                <a key={chat.id} className="btn" href={chat.homeUrl} target="_blank" rel="noopener noreferrer" onClick={copy}>
                  {chat.name}
                </a>
              ))
            ) : (
              <p className="muted small">{t.aiWriteFirst}</p>
            )}
          </div>
          <p role="status" className="small">
            {copied === true && t.aiCopied}
            {copied === false && t.aiCopyFailed}
          </p>
          {copied === false && <textarea readOnly rows={5} dir="ltr" aria-label={t.aiPrompt} value={prompt} onFocus={(e) => e.target.select()} />}
          <label className="field">
            <span>{t.aiPaste}</span>
            <textarea rows={4} dir="auto" value={reply} onChange={(e) => setReply(e.target.value)} />
          </label>
          <div className="actions">
            <button type="submit" className="btn primary" disabled={!reply.trim()}>
              {t.aiShowTrack}
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
