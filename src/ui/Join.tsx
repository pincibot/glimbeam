import { useState } from 'react';
import { privacyPage } from '../config.ts';
import { currentLang, useT } from '../i18n.ts';
import { goOnline } from '../services/cloud.ts';
import { get } from '../services/save.ts';
import { Btn } from './bits.tsx';

const NAME = /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,18}[\p{L}\p{N}]$/u;
/** The one place where a player agrees to go online. */
export function Join({ onDone }: { onDone?(): void }) {
  const t = useT(), [name, setName] = useState(get().name), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => {
    if (!NAME.test(name.trim())) { setMsg(t('join_bad')); return; }
    setBusy(true); setMsg(t('acc_wait'));
    const ok = await goOnline(name.trim());
    setBusy(false); setMsg(ok ? '' : t('e_offline')); if (ok) onDone?.();
  };
  return (
    <div className="col">
      <p>{t('join_sub')}</p>
      <label>{t('name')}<input id="join-name" value={name} maxLength={20} autoComplete="nickname" onChange={(e) => setName(e.target.value)} /></label>
      {msg && <p role="status">{msg}</p>}
      <Btn kind="main" id="join" disabled={busy} onClick={() => void send()}>{t('join_btn')}</Btn>
      {privacyPage && <a className="btn ghost" href={`./privacy.html#${currentLang()}`}>{t('privacy')}</a>}
    </div>
  );
}
