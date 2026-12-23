// Speech to text with the browser's own recogniser (1.24). Buildora never gets the sound, only the text.
// Not every browser has it: then supported is false and the page works without it.
import { useEffect, useRef, useState } from 'react';

const ERRORS = {
  'not-allowed': 'The microphone is blocked. Allow it for this website in your browser, then try again.',
  'service-not-allowed': 'Speech to text is turned off on this device. On an iPhone, turn on Dictation in the keyboard settings.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech to text needs the internet. Please type, or try again later.',
  'language-not-supported': 'This browser cannot write down Australian English.',
};

// All text of one recording. It is built again from the whole list each time and never added to,
// because phones repeat results: some send "pour", "pour the", "pour the slab" as three finished parts.
export function textOf(results) {
  const parts = [];
  for (const result of results) {
    const text = result[0].transcript.trim();
    if (!text) continue;
    const last = parts.at(-1);
    if (last && text.toLowerCase().startsWith(last.toLowerCase())) parts[parts.length - 1] = text;
    else parts.push(text);
  }
  return parts.join(' ');
}

// onText gets everything said since start(), again and again while the person speaks
export function useDictation(onText) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const active = useRef(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => () => active.current?.abort(), []); // leaving the page turns the microphone off

  function start() {
    if (active.current) return;
    setError(null);
    const r = new Recognition();
    r.lang = 'en-AU';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => active.current === r && onText(textOf(Array.from(e.results)));
    r.onerror = (e) => { if (!['no-speech', 'aborted'].includes(e.error)) setError(ERRORS[e.error] ?? 'Speech to text stopped. Please try again.'); };
    r.onend = () => {
      active.current = null;
      setListening(false);
    };
    active.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      active.current = null;
      setError('Speech to text could not start. Please try again.');
    }
  }
  return { supported: Boolean(Recognition), listening, error, start, stop: () => active.current?.stop() };
}
