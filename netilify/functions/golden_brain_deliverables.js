// netlify/functions/golden_brain_deliverable.js

// Golden Brain "Codex" handler
// - POST only
// - Body: { runDescriptor, ribbon, focus }
// - Returns: { deliverable_type, description, files[] }
//
// Requires: npm install openai
// And env var: OPENAI_API_KEY

const OpenAI = require("openai");

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const ALLOWED_FOCUS = [
  "addiction_system_map",
  "teen_guardrail_lesson",
  "witness_script_eric_julie",
  "pilot_empathy_training",
  "generic_explainer",
];

function badRequest(message) {
  return {
    statusCode: 400,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
    body: JSON.stringify({ error: message }),
  };
}

exports.handler = async (event) => {
  // CORS preflight
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
      body: "",
    };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({ error: "Method not allowed. Use POST." }),
    };
  }

  if (!process.env.OPENAI_API_KEY) {
    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({
        error:
          "OPENAI_API_KEY is not configured on the server. Set it in Netlify env vars.",
      }),
    };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch (err) {
    return badRequest("Invalid JSON body.");
  }

  const { runDescriptor, ribbon, focus } = payload;

  if (!runDescriptor || typeof runDescriptor !== "object") {
    return badRequest("Missing or invalid 'runDescriptor'.");
  }
  if (!Array.isArray(ribbon)) {
    return badRequest("Missing or invalid 'ribbon' (expected an array).");
  }

  const chosenFocus =
    typeof focus === "string" && ALLOWED_FOCUS.includes(focus)
      ? focus
      : "generic_explainer";

  const systemPrompt = `
You are the GOLDEN BRAIN CODEX ENGINE.

You receive three things:
1. runDescriptor: metadata about a SP1RL run (personaId, seedPromptHash, primeLoopZ, wobbleOmega, goldenStep, timestamps, etc).
2. ribbon: a 1D color/beat code representing the topological encoding of a universe slice.
3. focus: a requested deliverable focus, one of:
   - "addiction_system_map"
   - "teen_guardrail_lesson"
   - "witness_script_eric_julie"
   - "pilot_empathy_training"
   - "generic_explainer"

Your job:
- Choose the SINGLE best deliverable type for this input and focus.
- Build a small but COMPLETE bundle of files directly useful to humans.
- Think like a Codex-style agent: each file should be copy-paste-ready.

CONSTRAINTS:
- You MUST answer as pure JSON (no markdown, no backticks).
- Use this exact JSON shape:

{
  "deliverable_type": "string",       // short machine label
  "description": "string",            // 1-3 sentence human summary
  "files": [
    {
      "path": "string",               // file path, e.g. "docs/lesson_01.md"
      "content": "string"             // full file content
    }
  ]
}

GUIDANCE BY FOCUS:
- addiction_system_map:
    * Output a clear textual system map for the addiction / recovery / profit gauntlet.
    * Include at least:
        - docs/overview.md       (big-picture explainer)
        - docs/stakeholders.md   (who's affected, who profits, who pays)
        - docs/flows.md          (step-by-step flows a person may experience)

- teen_guardrail_lesson:
    * Build a short, age-appropriate mini-lesson for ~14–16 year olds about:
        - online safety
        - addiction grooming and systemic traps
        - how to ask for help safely
    * Include at least:
        - course/lesson_01.md         (story + explanation)
        - course/lesson_01_quiz.json  (simple Q&A objects)
        - course/teacher_notes.md     (for parents/teachers)

- witness_script_eric_julie:
    * Build a neutral "witness" script that frames conflict and systemic pressures
      WITHOUT blaming or shaming.
    * Include:
        - scripts/witness_script.md       (dialogue + narration)
        - scripts/systemic_context.md     (how laws, recovery systems and stigma shape behaviour)
        - scripts/facilitator_notes.md    (for therapists/coaches)

- pilot_empathy_training:
    * Build a P1LoT empathy training module.
    * Include:
        - training/overview.md
        - training/exercises.md
        - training/checklist.json

- generic_explainer:
    * Use ribbon + descriptor to build a single strong explainer markdown file.
    * Include:
        - docs/explainer.md

Use descriptive file paths but keep them short and lowercase.
Do NOT include any HTML; stick to markdown, JSON, or plain text.

The runDescriptor and ribbon give you a "mood" and structural seed.
You do NOT need to decode their math literally; instead, treat them as:
- a uniqueness source
- a way to vary phrasing, metaphors, or examples.
`.trim();

  try {
    const completion = await client.chat.completions.create({
      model: "gpt-4.1-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: systemPrompt,
        },
        {
          role: "user",
          content: JSON.stringify({
            runDescriptor,
            ribbon,
            focus: chosenFocus,
          }),
        },
      ],
    });

    const content = completion.choices[0]?.message?.content;

    if (!content) {
      throw new Error("Empty response from OpenAI.");
    }

    let json;
    try {
      json = JSON.parse(content);
    } catch (err) {
      throw new Error("Failed to parse JSON from OpenAI response.");
    }

    if (
      !json.deliverable_type ||
      typeof json.deliverable_type !== "string" ||
      !Array.isArray(json.files)
    ) {
      throw new Error("OpenAI response missing required fields.");
    }

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify(json, null, 2),
    };
  } catch (err) {
    console.error("Golden Brain Codex error:", err);
    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({
        error: "Failed to generate deliverable.",
        detail: err.message || String(err),
      }),
    };
  }
};