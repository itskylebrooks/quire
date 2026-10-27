'use client';

import { useEffect, useState } from 'react';

/** Where typing happens: on a phone, the keyboard is up while one of these has focus. */
const FIELD =
  'input:not([type=checkbox],[type=radio],[type=range],[type=file],[type=button],[type=submit]),textarea,select,[contenteditable="true"]';

/** Whether a text field has focus (a comment, a search, a setting, the editor). */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const onIn = (event: FocusEvent) =>
      setTyping(event.target instanceof Element && event.target.matches(FIELD));
    // Leaving one field for another keeps it so; leaving for anything else ends it.
    const onOut = (event: FocusEvent) =>
      setTyping(event.relatedTarget instanceof Element && event.relatedTarget.matches(FIELD));
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);
  return typing;
}
