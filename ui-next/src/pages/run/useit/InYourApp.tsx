// Use it › In your app (frame 05b; plan mU, task B5b; D-05): the run's calls as the host
// writes them, a form a tab (command line, Python, TypeScript, curl, MCP), with what the
// form needs, the inputs that are files you give, the structured result each call
// answers (ADR 0054), and a button (or ⌘C) that copies the code shown. The code is the
// host's text, put in as text.
import { useEffect, useState } from "preact/hooks";
import type { Client } from "../../../api/client";
import { UseIt } from "../../../components/UseIt";
import { COPY } from "../../../copy/glossary";
import { copied, fetchCalls, FORMS, shownOf, type Calls, type FormName } from "./calls";

export interface InYourAppProps {
  client: Client;
  run: string;
  onSide: (side: "whizbang" | "app") => void;
}

export function InYourApp({ client, run, onSide }: InYourAppProps) {
  const [calls, setCalls] = useState<Calls | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [form, setForm] = useState<FormName>("cli");
  const [said, setSaid] = useState<string | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setCalls(null);
    setProblem(null);
    fetchCalls(client, run).then(
      (answer) => live && setCalls(answer),
      (error: unknown) => live && setProblem(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      live = false;
    };
  }, [client, run]);
  const shown = calls ? shownOf(calls, form) : null;
  const copy = () => {
    if (!shown?.said) return;
    copied(shown.code).then((done) => setSaid(done ? COPY.useIt.copied : COPY.useIt.notCopied));
  };
  // ⌘C (Ctrl+C elsewhere) copies the code shown, unless the person selected text to copy.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "c") return;
      if ((globalThis.getSelection?.()?.toString() ?? "") !== "") return;
      event.preventDefault();
      copy();
    };
    globalThis.addEventListener("keydown", key);
    return () => globalThis.removeEventListener("keydown", key);
  });
  return (
    <UseIt
      side="app"
      onSide={onSide}
      language={form}
      languages={FORMS.map((one) => ({ id: one, label: COPY.useIt.forms[one] }))}
      onLanguage={(id) => {
        setForm(id as FormName);
        setSaid(undefined);
      }}
      reach={shown?.reach}
      code={shown ? shown.code : (problem ?? COPY.useIt.loading)}
      needs={shown?.needs}
      shape={COPY.useIt.shape}
      shapeTitle={COPY.useIt.shapeTitle}
      copiedWords={said}
      onCopy={copy}
    />
  );
}
