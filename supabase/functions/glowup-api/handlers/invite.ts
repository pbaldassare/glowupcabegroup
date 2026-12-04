// Solo amministratori. La scheda azienda viene creata senza chiamare questa azione.
import {
  adminClient, adminUrl, appUrl, emailTemplate, getCaller, HttpError, json, mailConfigured, readJson,
  requireAdmin, sendEmail, type Profile,
} from "../../_shared/glowup.ts";

type Body = { kind: "cliente" | "team"; email: string; full_name?: string; company_id?: string; team_role?: string };
type Database = ReturnType<typeof adminClient>;

async function createAccount(db: Database, email: string, appMetadata: Record<string, string>, name?: string) {
  const { data, error } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    app_metadata: { app: "glowup", ...appMetadata },
    user_metadata: { app: "glowup", full_name: name || null },
  });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) {
      throw new HttpError(409, "Questa mail ha già un account. Se è un visitatore, usa la conversione in cliente.");
    }
    throw error;
  }
  return data.user;
}

async function passwordLink(db: Database, email: string, redirectTo: string) {
  const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } });
  if (error) throw error;
  return data.properties.action_link;
}

async function sendClientInvite(db: Database, caller: Profile, body: Body, email: string) {
  if (!body.company_id) throw new HttpError(400, "Manca l'azienda");
  const redirect = appUrl("/imposta-password");
  if (!/^https?:\/\//i.test(redirect)) throw new HttpError(503, "Indirizzo dell'app non configurato");

  const { data: company, error: companyError } = await db.from("companies")
    .select("id, status, contact_name").eq("id", body.company_id).maybeSingle();
  if (companyError) throw companyError;
  if (!company) throw new HttpError(404, "Azienda non trovata");
  if (company.status !== "attivo") throw new HttpError(409, "L'azienda non è attiva");

  const { data: existing, error: profileError } = await db.from("profiles").select("id, active")
    .eq("company_id", company.id).eq("kind", "cliente").maybeSingle();
  if (profileError) throw profileError;

  let account;
  if (existing) {
    if (!existing.active) throw new HttpError(409, "L'account del cliente è disattivato");
    const { data, error } = await db.auth.admin.getUserById(existing.id);
    if (error) throw error;
    account = data.user;
    if (account.last_sign_in_at) throw new HttpError(409, "Il cliente ha già effettuato l'accesso");
    if (account.email?.toLowerCase() !== email) {
      throw new HttpError(409, "Usa l'indirizzo associato all'account di questo cliente");
    }
  } else {
    account = await createAccount(db, email, {
      kind: "cliente", company_id: company.id, glowup_invited_by: caller.id,
    }, company.contact_name);
  }

  // Una nuova richiesta non deve invalidare il link mentre è in corso un altro invio.
  const attempt = new Date();
  const expiredBefore = new Date(attempt.getTime() - 120_000).toISOString();
  const { data: claim, error: claimError } = await db.from("profiles")
    .update({ client_invite_attempt_at: attempt.toISOString() }).eq("id", account.id)
    .or(`client_invite_attempt_at.is.null,client_invite_attempt_at.lt.${expiredBefore}`)
    .select("id").maybeSingle();
  if (claimError) throw claimError;
  if (!claim) throw new HttpError(409, "Invio appena richiesto. Attendi due minuti prima di riprovare.");

  let actionLink: string | undefined;
  let outcome = "invite_failed";
  try {
    actionLink = await passwordLink(db, email, redirect);
    if (await sendEmail(email, "Benvenuto in Gl0w-up", emailTemplate(
      company.contact_name ? `Ciao ${company.contact_name}!` : "Benvenuto!",
      "Ti abbiamo creato l'accesso all'app Gl0w-up. Imposta la tua password per approvare lavori, scriverci e consultare appuntamenti e documenti.",
      "Imposta la password",
      actionLink,
    ), AbortSignal.timeout(12_000))) {
      outcome = "invite_sent";
    } else {
      outcome = mailConfigured() ? "invite_failed" : "invite_link";
    }
  } catch {
    // Si può consegnare a mano un link già generato anche se il servizio mail non risponde.
  }

  const { error: recordError } = await db.rpc("record_client_invite", {
    account_id: account.id, actor: caller.id, attempt_at: attempt.toISOString(), outcome, recipient: email,
  });
  if (recordError) console.error("Impossibile registrare l'esito dell'invito", recordError.code);

  if (outcome === "invite_sent") return json({ user_id: account.id, email_sent: true });
  if (!actionLink) throw new HttpError(502, "Impossibile generare il link di invito. Riprova tra due minuti.");
  return json({ user_id: account.id, email_sent: false, invite_link: actionLink });
}

export async function handler(req: Request): Promise<Response> {
  const db = adminClient();
  const caller = await getCaller(req, db);
  requireAdmin(caller);
  const body = await readJson<Body>(req);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Mail non valida");
  if (body.kind === "cliente") return sendClientInvite(db, caller, body, email);
  if (body.kind !== "team") throw new HttpError(400, "Tipo non valido");

  const role = body.team_role ?? "operativo";
  if (!["amministratore", "operativo", "commerciale"].includes(role)) throw new HttpError(400, "Ruolo non valido");
  const account = await createAccount(db, email, {
    kind: "team", team_role: role, glowup_invited_by: caller.id,
  }, body.full_name);
  const actionLink = await passwordLink(db, email, adminUrl("/imposta-password"));
  const sent = await sendEmail(email, "Benvenuto in Gl0w-up", emailTemplate(
    body.full_name ? `Ciao ${body.full_name}!` : "Benvenuto!",
    "Ti abbiamo creato l'accesso al pannello di Gl0w-up. Imposta la tua password per iniziare.",
    "Imposta la password",
    actionLink,
  ));
  return json({
    user_id: account.id,
    email_sent: sent,
    invite_link: sent ? undefined : actionLink,
    note: mailConfigured() ? undefined : "RESEND_API_KEY non impostata: mail non inviata",
  }, 201);
}
