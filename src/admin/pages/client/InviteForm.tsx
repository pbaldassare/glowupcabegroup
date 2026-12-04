import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorText } from "@/components/common";
import { api } from "@/lib/supabase";
import { Field } from "./Section";

type Props = {
  companyId: string;
  defaultEmail: string;
  existingAccount: boolean;
  onDone: (message: string) => void;
};

export function InviteForm({ companyId, defaultEmail, existingAccount, onDone }: Props) {
  const [email, setEmail] = useState(defaultEmail);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ email_sent: boolean; invite_link?: string }>("invite", {
        kind: "cliente", company_id: companyId, email: email.trim(),
      });
      if (result.email_sent) onDone(`Email di invito inviata a ${email.trim()}.`);
      else if (result.invite_link) setLink(result.invite_link);
      else setError("Non siamo riusciti a inviare l’invito.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invito non riuscito");
    } finally {
      setBusy(false);
    }
  }

  if (link) {
    return (
      <div className="space-y-3">
        <h2 className="text-2xl">Email non inviata</h2>
        <p className="text-sm text-violetto">Puoi inoltrare questo link personale al cliente per fargli impostare la password.</p>
        <Field label="Link personale"><Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} /></Field>
        <Button onClick={() => onDone("Link di invito generato. Email non inviata.")} className="w-full">Chiudi</Button>
      </div>
    );
  }

  return (
    <form onSubmit={invite} className="space-y-4">
      <h2 className="text-2xl">Invia email di invito</h2>
      <p className="text-sm text-violetto">Il cliente riceverà un link personale per impostare la password.</p>
      <Field label="Email di accesso"><Input type="email" required readOnly={existingAccount} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" variant="accent" className="w-full" disabled={busy}>{busy ? "Invio…" : "Invia email"}</Button>
    </form>
  );
}
