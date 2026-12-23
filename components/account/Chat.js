'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client.js';
import { msg } from '@/lib/i18n.js';
import { useLang } from '@/components/LangProvider.js';
import { LoadError } from './ui.js';

// The chat of one order (see server/api/chat.js for who may use it). It is closed until asked for, asks for news
// every few seconds while it is open and on screen, and stops asking when the tab is hidden.
const FAST = 5000, SLOW = 15000, QUIET_ROUNDS = 24;   // after two quiet minutes it asks less often
const LONG = 1000;

// First words for the moments that come up in every order. They land in the box, ready to be changed or sent.
const STARTERS = {
  customer: {
    boost: [msg('Voglio giocare adesso, puoi fermarti?'), msg('Ho finito, puoi riprendere'), msg('A che punto siamo?')],
    coaching: [msg('Quando possiamo fare la prima sessione?'), msg('Devo spostare la sessione'), msg('Ti mando un replay da guardare')],
  },
  booster: {
    boost: [msg('Inizio adesso'), msg('Per oggi ho finito, riprendo domani'), msg('Obiettivo raggiunto')],
    coaching: [msg('Quando sei libero per la sessione?'), msg('Mandami un replay prima della sessione'), msg('Sessione confermata')],
  },
};

const hour = (lang, iso) => new Date(iso).toLocaleTimeString(lang === 'it' ? 'it-IT' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
const dayOf = iso => new Date(iso).toDateString();

// Whether an order's chat is open, and how many messages wait in it. Opening it is reading it; the count from the
// server is trusted again once the list has been asked for after closing.
export function useChat(unread, refresh) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  const toggle = () => {
    if (open) refresh({ quiet: true }).then(() => setSeen(false)); else setSeen(true);
    setOpen(!open);
  };
  return { open, toggle, unread: seen ? 0 : unread || 0 };
}

export function ChatButton({ chat: { open, unread, toggle } }) {
  const { t } = useLang();
  return (
    <button type="button" className={'btn btn-sm chat-btn' + (unread ? ' has-new' : '')} aria-expanded={open} onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v11H10l-4.5 3.5v-3.5H4z" /></svg>
      {open ? t('Chiudi la chat') : t('Chat')}
      {unread ? <span className="chat-n">{unread}<span className="sr-only"> {t('messaggi da leggere')}</span></span> : null}
    </button>
  );
}

export function Chat({ orderId, kind, number }) {
  const { t, lang, when } = useLang();
  const [chat, setChat] = useState(null);              // { side, booster, can_write, messages }
  const [error, setError] = useState(null);
  const [mine, setMine] = useState([]);                // on their way to the server, or refused by it
  const [text, setText] = useState('');
  const [below, setBelow] = useState(false);           // something new arrived while reading further up
  const last = useRef(0), known = useRef(new Set()), box = useRef(null), input = useRef(null), stick = useRef(true), wakeUp = useRef(() => {});

  // a message can arrive twice (as the answer to sending it, and with the next round of news)
  const take = list => {
    const fresh = list.filter(m => !known.current.has(m.id));
    if (!fresh.length) return;
    fresh.forEach(m => { known.current.add(m.id); last.current = Math.max(last.current, Number(m.id)); });
    if (!stick.current && fresh.some(m => !m.mine)) setBelow(true);
    setChat(c => ({ ...c, messages: [...c.messages, ...fresh].sort((a, b) => a.id - b.id) }));
  };

  useEffect(() => {
    let live = true, timer = 0, asking = false, quiet = 0;
    const next = ms => { clearTimeout(timer); timer = setTimeout(ask, ms); };
    async function ask() {
      if (asking || document.hidden) return;
      asking = true;
      try {
        const d = await api(`/api/chat?order_id=${orderId}&after=${last.current}`);
        if (!live) return;
        quiet = d.messages.length ? 0 : quiet + 1;
        setError(null);
        setChat(c => c ? { ...c, side: d.side, booster: d.booster, can_write: d.can_write } : { ...d, messages: [] });
        take(d.messages);
      } catch (e) { if (live) setError(e); }
      finally { asking = false; }
      if (live) next(quiet > QUIET_ROUNDS ? SLOW : FAST);
    }
    wakeUp.current = () => { quiet = 0; ask(); };
    const seen = () => { if (document.hidden) clearTimeout(timer); else wakeUp.current(); };
    document.addEventListener('visibilitychange', seen);
    ask();
    return () => { live = false; clearTimeout(timer); document.removeEventListener('visibilitychange', seen); };
  }, [orderId]);

  // stay at the newest message, unless the reader has scrolled up
  const count = `${chat ? chat.messages.length : 0}+${mine.map(m => (m.failed ? 'x' : '-')).join('')}`;   // a refusal adds a line too
  useEffect(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [count]);
  const scrolled = () => {
    const el = box.current;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    if (stick.current) setBelow(false);
  };
  const toEnd = () => { stick.current = true; setBelow(false); box.current.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }); };

  // shown at once, then confirmed; if it fails it stays, with the reason and a way to try again
  async function deliver(item) {
    setMine(l => [...l.filter(m => m.key !== item.key), { ...item, failed: '' }]);
    try {
      const { message } = await api('/api/chat', { method: 'POST', body: { order_id: orderId, body: item.body } });
      setMine(l => l.filter(m => m.key !== item.key));
      take([message]);
      wakeUp.current();
    } catch (e) {
      setMine(l => l.map(m => (m.key === item.key ? { ...m, failed: e.message } : m)));
    }
  }
  function submit(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    stick.current = true;
    deliver({ key: `${Date.now()}-${Math.random()}`, body, at: new Date().toISOString() });
    input.current.focus();
  }
  const keys = e => {   // Enter sends with a keyboard; on a phone it starts a new line, as everywhere else
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) submit(e);
  };
  const edit = m => { setMine(l => l.filter(x => x.key !== m.key)); setText(m.body); input.current.focus(); };

  if (!chat) return <div className="chat">{error ? <LoadError error={error} onRetry={() => { setError(null); wakeUp.current(); }} /> : <p className="chat-note" role="status">{t('Caricamento…')}</p>}</div>;

  const coaching = kind === 'coaching';
  const rows = [...chat.messages, ...mine.map(m => ({ ...m, id: m.key, mine: true, pending: !m.failed }))];
  const starters = !text && !mine.length && STARTERS[chat.side] ? STARTERS[chat.side][coaching ? 'coaching' : 'boost'] : [];
  const roleOf = m => (m.from === 'admin' ? '' : m.from === 'customer' ? t('Cliente') : coaching ? t('Coach') : t('Booster'));

  return (
    <section className="chat" aria-label={t('Chat dell’ordine #{n}', { n: number })}>
      <div className="chat-log" ref={box} onScroll={scrolled} role="log" aria-live="polite" tabIndex={0}>
        {!rows.length && (
          <p className="chat-note">
            {chat.booster || chat.side !== 'customer' ? t('Ancora nessun messaggio.') : coaching ? t('Per ora ti risponde Aerial: il coach entra in chat quando viene assegnato.') : t('Per ora ti risponde Aerial: il booster entra in chat quando viene assegnato.')}
          </p>
        )}
        {rows.map((m, i) => {
          const before = rows[i - 1];
          const newDay = !before || dayOf(before.at) !== dayOf(m.at);
          const first = newDay || before.mine !== m.mine || before.from !== m.from;
          return (
            <div key={m.id} className={'msg-row' + (m.mine ? ' mine' : '') + (first ? ' first' : '') + (m.pending ? ' pending' : '') + (m.failed ? ' failed' : '')}>
              {newDay ? <p className="chat-day">{when(m.at).split(',')[0]}</p> : null}
              {first && !m.mine ? <p className="chat-who"><b>{m.name}</b> {roleOf(m)}</p> : null}
              <div className="bubble">{m.body}<time dateTime={m.at}>{m.pending ? t('invio…') : hour(lang, m.at)}</time></div>
              {m.failed ? (
                <p className="chat-fail" role="alert">{t.error(m.failed)}{' '}
                  <button type="button" className="linklike" onClick={() => deliver(m)}>{t('Riprova')}</button>{' '}
                  <button type="button" className="linklike" onClick={() => edit(m)}>{t('Modifica')}</button>
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      {below ? <button type="button" className="chat-new" onClick={toEnd}>{t('Nuovi messaggi')}</button> : null}
      {error ? <p className="chat-note" role="status">{t('Connessione persa, riprovo da solo…')}</p> : null}

      {chat.can_write ? (
        <form onSubmit={submit}>
          {starters.length ? <div className="chat-starters">{starters.map(s => <button key={s} type="button" onClick={() => { setText(t(s)); input.current.focus(); }}>{t(s)}</button>)}</div> : null}
          <div className="chat-write">
            <textarea ref={input} rows={1} value={text} maxLength={LONG} onChange={e => setText(e.target.value)} onKeyDown={keys} placeholder={t('Scrivi un messaggio')} aria-label={t('Scrivi un messaggio')} enterKeyHint="enter" />
            <button type="submit" className="chat-send" disabled={!text.trim()} aria-label={t('Invia')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg></button>
          </div>
          <p className="chat-tip">{text.length > LONG - 100 ? t('{n} caratteri rimasti', { n: LONG - text.length }) : t('Non scrivere mai password o codici in chat.')}</p>
        </form>
      ) : <p className="chat-note">{t('La chat di questo ordine è chiusa.')}</p>}
    </section>
  );
}
