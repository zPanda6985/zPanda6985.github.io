// Supabase Edge Function: reads screenshots (timetable, course portal, exercise pages, exam lists)
// with Claude and returns structured data for the Uni-Planer to import.
//
// Needs the secret ANTHROPIC_API_KEY (Supabase dashboard -> Edge Functions -> Secrets).
// Optional secret IMPORT_ALLOWED_EMAILS: comma-separated list of accounts allowed to use it.
// JWT verification is on (default), so only signed-in users of the app can call it.
import Anthropic from "npm:@anthropic-ai/sdk";

const ORIGINS = ["https://zpanda6985.github.io", "http://localhost:5173"];
const MAX_IMAGES = 6;
const MAX_IMAGE_CHARS = 2_500_000; // base64 chars per image (~1.8 MB)

const KINDS = ["Vorlesung", "Übung", "Tutorium", "Seminar", "Praktikum", "Sonstiges"];
const EXAM_KINDS = ["Klausur", "Mündliche Prüfung", "Hausarbeit", "Referat", "Projektabgabe"];

const str = { type: "string" };
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["courses", "deadlines", "exams", "notes"],
  properties: {
    courses: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "short", "lecturer", "slots"],
        properties: {
          name: str,
          short: str,
          lecturer: str,
          slots: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["day", "start", "end", "kind", "room", "rhythm", "from", "to"],
              properties: {
                day: { type: "integer", enum: [1, 2, 3, 4, 5, 6, 7] },
                start: str,
                end: str,
                kind: { type: "string", enum: KINDS },
                room: str,
                rhythm: { type: "string", enum: ["weekly", "even", "odd"] },
                from: str,
                to: str,
              },
            },
          },
        },
      },
    },
    deadlines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "course", "due", "time", "is_exercise", "max_points"],
        properties: {
          title: str,
          course: str,
          due: str,
          time: str,
          is_exercise: { type: "boolean" },
          max_points: { type: "number" },
        },
      },
    },
    exams: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["course", "title", "kind", "date", "time", "room"],
        properties: {
          course: str,
          title: str,
          kind: { type: "string", enum: EXAM_KINDS },
          date: str,
          time: str,
          room: str,
        },
      },
    },
    notes: str,
  },
};

const SYSTEM = `Du liest Screenshots aus dem Uni-Alltag eines Studierenden in Deutschland (Stundenpläne aus Campus-Portalen wie HISinOne, LSF, TUMonline, Stud.IP, Moodle/ILIAS-Seiten, Übungsblatt-Übersichten, Prüfungslisten) und überträgst sie in strukturierte Daten.

Regeln:
- Übernimm nur, was auf den Bildern wirklich steht. Erfinde keine Termine, Räume oder Daten. Unbekanntes Feld: leerer String (bzw. 0 bei max_points).
- courses: jede Lehrveranstaltung einmal; ihre wöchentlichen Termine in slots. day: 1=Montag … 7=Sonntag. Zeiten als HH:MM (24h). kind: Vorlesung (VL, V), Übung (Ü, UE), Tutorium (Tut), Seminar (S, SE), Praktikum (P, Lab), sonst Sonstiges.
- rhythm: "even" wenn der Termin nur in geraden Kalenderwochen stattfindet (z. B. "gerade Woche", "14-tägig (gerade KW)", "G"), "odd" bei ungeraden Kalenderwochen ("ungerade Woche", "U"), sonst "weekly". Bei "14-tägig" ohne Angabe welcher Woche: Wenn Einzeltermine mit Datum sichtbar sind, leite die Parität der ISO-Kalenderwoche daraus ab; sonst "weekly" und in notes erwähnen.
- from/to: Datum YYYY-MM-DD, wenn ein Termin nur in einem Zeitraum gilt (z. B. Blockveranstaltung), sonst leer.
- Zeigt ein Bild einen Kalender mit konkreten Daten statt eines Wochenplans, fasse gleiche wöchentliche Wiederholungen zu einem slot zusammen.
- short: übliches Kürzel, falls sichtbar oder eindeutig ableitbar (z. B. "Analysis II" -> "ANA2"), sonst leer.
- deadlines: Abgaben, Übungsblätter, Hausaufgaben, Anmeldefristen. is_exercise=true bei Übungsblättern/Abgaben mit Punkten. due als YYYY-MM-DD; fehlt das Jahr, nimm das nächstliegende Datum ab heute. max_points: erreichbare Punkte, falls angegeben.
- exams: Klausuren und andere Prüfungsleistungen mit Datum.
- course bei deadlines/exams: Name der Veranstaltung genau wie in courses oder wie auf dem Bild.
- notes: kurz auf Deutsch, was unklar oder unleserlich war (leer, wenn alles klar war).`;

function cors(origin: string | null) {
  const allow = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json" },
  });
}

function emailFromJwt(auth: string | null): string {
  try {
    const token = (auth || "").replace(/^Bearer\s+/i, "");
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return String(payload.email || "").toLowerCase();
  } catch {
    return "";
  }
}

const client = new Anthropic(); // reads ANTHROPIC_API_KEY

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Nur POST" }, 405, origin);

  if (!Deno.env.get("ANTHROPIC_API_KEY")) {
    return json({ error: "Auf dem Server fehlt noch der Anthropic-API-Schlüssel (Secret ANTHROPIC_API_KEY)." }, 503, origin);
  }
  const allowed = (Deno.env.get("IMPORT_ALLOWED_EMAILS") || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  if (allowed.length && !allowed.includes(emailFromJwt(req.headers.get("Authorization")))) {
    return json({ error: "Dieses Konto darf den Import nicht nutzen." }, 403, origin);
  }

  let body: { images?: { media_type?: string; data?: string }[]; today?: string; courses?: string[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Ungültige Anfrage" }, 400, origin);
  }
  const images = (body.images || []).filter((i) => i && typeof i.data === "string" && i.data.length > 100);
  if (!images.length) return json({ error: "Keine Bilder erhalten" }, 400, origin);
  if (images.length > MAX_IMAGES) return json({ error: `Höchstens ${MAX_IMAGES} Bilder auf einmal` }, 400, origin);
  if (images.some((i) => i.data!.length > MAX_IMAGE_CHARS)) return json({ error: "Ein Bild ist zu groß" }, 413, origin);

  const today = /^\d{4}-\d\d-\d\d$/.test(body.today || "") ? body.today : new Date().toISOString().slice(0, 10);
  const known = (body.courses || []).filter((c) => typeof c === "string").slice(0, 60).map((c) => c.slice(0, 120));

  const content: Anthropic.Beta.BetaContentBlockParam[] = images.map((i) => ({
    type: "image",
    source: {
      type: "base64",
      media_type: (["image/jpeg", "image/png", "image/webp", "image/gif"].includes(i.media_type || "") ? i.media_type : "image/jpeg") as "image/jpeg",
      data: i.data!,
    },
  }));
  content.push({
    type: "text",
    text: `Heute ist ${today}.` +
      (known.length ? ` Bereits angelegte Fächer (Namen für course möglichst genau so übernehmen): ${known.join("; ")}.` : "") +
      " Lies alle Bilder aus.",
  });

  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      // deno-lint-ignore no-explicit-any
      fallbacks: "default" as any,
      system: SYSTEM,
      output_config: { format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content }],
    });

    if (response.stop_reason === "refusal") {
      return json({ error: "Die Bilder konnten nicht ausgewertet werden." }, 422, origin);
    }
    if (response.stop_reason === "max_tokens") {
      return json({ error: "Zu viele Inhalte auf einmal – bitte weniger Bilder pro Durchgang." }, 422, origin);
    }
    const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return json({ error: "Antwort nicht lesbar – bitte nochmal versuchen." }, 502, origin);
    }
    return json({ data, usage: { input: response.usage.input_tokens, output: response.usage.output_tokens } }, 200, origin);
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return json({ error: "Der Anthropic-API-Schlüssel ist ungültig." }, 502, origin);
    } else if (error instanceof Anthropic.RateLimitError) {
      return json({ error: "Gerade zu viele Anfragen – bitte gleich nochmal." }, 429, origin);
    } else if (error instanceof Anthropic.BadRequestError) {
      const msg = String(error.message || "");
      const credit = /credit|balance/i.test(msg);
      return json({ error: credit ? "Kein Guthaben mehr auf dem Anthropic-Konto." : "Anfrage abgelehnt: " + msg.slice(0, 200) }, 400, origin);
    } else if (error instanceof Anthropic.APIError) {
      return json({ error: `KI-Dienst nicht erreichbar (${error.status}). Bitte später nochmal.` }, 502, origin);
    }
    return json({ error: "Unerwarteter Fehler" }, 500, origin);
  }
});
