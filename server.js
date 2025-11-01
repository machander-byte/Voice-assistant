const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const fs = require("fs");
const path = require("path");
const OpenAI = require("openai");

dotenv.config();

const PORT = process.env.PORT || 3000;
const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const DATA_DIR = path.join(__dirname, "data");
const TICKET_STORE = path.join(DATA_DIR, "tickets.json");

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const hasApiKey = Boolean(process.env.OPENAI_API_KEY);
const openai = hasApiKey ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;

/**
 * Utility helpers
 */
function safeReadJson(filename, fallback) {
  try {
    const file = fs.readFileSync(path.join(DATA_DIR, filename), "utf8");
    return JSON.parse(file);
  } catch (error) {
    console.warn(`Unable to load ${filename}:`, error.message);
    return fallback;
  }
}

function persistJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

const orders = safeReadJson("orders.json", []);
const customers = safeReadJson("customers.json", []);
let tickets = safeReadJson("tickets.json", []);

const DEFAULT_RULEBOOK = [
  {
    intent: "greeting",
    phrases: ["hello", "hi", "hey", "good morning", "good afternoon", "good evening"],
    response:
      "Hi there! You're connected to Aurora, StellarWave's concierge. Share the order ID or email and I'll take it from here."
  },
  {
    intent: "capabilities",
    phrases: ["help", "what can you do", "who are you", "assist", "support"],
    response:
      "I can verify orders, arrange returns or replacements, recap StellarWave Plus perks, and log escalation tickets. Let me know what you need."
  },
  {
    intent: "order_status",
    phrases: ["where is my order", "order status", "track order", "delivery", "shipping update"],
    response:
      "Happy to check that for you. Share the StellarWave order ID (SW-####) or the email used at checkout and I'll pull the latest tracking milestone."
  },
  {
    intent: "late_delivery",
    phrases: ["late", "delayed", "hasn't arrived", "not delivered", "missing package"],
    response:
      "Thanks for hanging in there. Orders that miss their promised window qualify for free expedited shipping on a replacement. Let me grab the order ID so I can escalate or upgrade the shipment."
  },
  {
    intent: "return_policy",
    phrases: ["return", "exchange", "refund", "send it back"],
    response:
      "We offer a 30-day return on unopened gear. Once I confirm the order ID or email, I can email a prepaid label and outline what to include in the box."
  },
  {
    intent: "membership",
    phrases: ["stellarwave plus", "membership", "loyalty", "plus benefits"],
    response:
      "StellarWave Plus members receive free 2-day shipping, extended warranties, and priority access to product drops. I can confirm your tier once I have the email on the account."
  },
  {
    intent: "tech_support",
    phrases: ["warranty", "device issue", "broken", "not working"],
    response:
      "I'm sorry the accessory is acting up. Let me check the order so I can walk through quick fixes or arrange a warranty replacement."
  },
  {
    intent: "ticket_escalation",
    phrases: ["manager", "ticket", "escalate", "follow up"],
    response:
      "I can open a support ticket with a clear summary so a CX lead reaches out within one business day. Could you share the best email and a short recap?"
  },
  {
    intent: "gratitude",
    phrases: ["thanks", "thank you", "appreciate", "great"],
    response:
      "Happy to help! Is there anything else I can handle for you while we're connected?"
  },
  {
    intent: "fallback",
    phrases: [],
    response:
      "I'm on it. Could you share a bit more detail or the order ID so I can get you the right answer?"
  }
];

function lookupOrder(orderId) {
  if (!orderId) return null;
  return orders.find((order) => order.id.toLowerCase() === orderId.toLowerCase()) || null;
}

function lookupCustomer(email) {
  if (!email) return null;
  return (
    customers.find(
      (customer) => customer.email.toLowerCase() === email.trim().toLowerCase()
    ) || null
  );
}

function createSupportTicket(payload) {
  const id = `T-${Date.now()}`;
  const ticket = {
    id,
    created_at: new Date().toISOString(),
    ...payload
  };
  tickets.push(ticket);
  persistJson(TICKET_STORE, tickets);
  return ticket;
}

const ORDER_ID_REGEX = /SW-\d{3,}/gi;
const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const TICKET_KEYWORDS = ["ticket", "escalate", "agent", "manager", "support case", "follow up"];

function extractOrderIds(text) {
  if (!text) return [];
  const matches = text.match(ORDER_ID_REGEX) || [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}

function extractEmail(text) {
  if (!text) return null;
  const match = text.match(EMAIL_REGEX);
  return match ? match[0] : null;
}

function detectTicketRequest(text) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return TICKET_KEYWORDS.some((keyword) => lower.includes(keyword));
}

function formatDate(dateString) {
  if (!dateString) return null;
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatDateTime(dateString) {
  if (!dateString) return null;
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatOrderSummary(order) {
  if (!order) return "";
  const fragments = [];
  if (order.status) {
    fragments.push(`Order ${order.id} is ${order.status.toLowerCase()}.`);
  }
  if (order.estimated_delivery) {
    fragments.push(`Estimated delivery ${formatDate(order.estimated_delivery)}.`);
  }
  if (order.last_update) {
    fragments.push(`Latest update ${formatDateTime(order.last_update)}.`);
  }
  if (order.carrier) {
    if (order.tracking_number) {
      fragments.push(`Carrier ${order.carrier}, tracking ${order.tracking_number}.`);
    } else {
      fragments.push(`Carrier ${order.carrier} will share a tracking number shortly.`);
    }
  }
  return fragments.join(" ");
}

function composeProfessionalReply(meta, segments) {
  const paragraphs = [];

  if (segments.length > 0) {
    paragraphs.push(segments.join(" "));
  }

  if (meta.matched_orders.length > 0) {
    const orderLines = meta.matched_orders
      .map((orderMeta) => {
        const order = lookupOrder(orderMeta.id);
        return `• ${orderMeta.id}: ${formatOrderSummary(order)}`;
      })
      .join("\n");
    paragraphs.push(`Order overview:\n${orderLines}`);
  }

  if (meta.ticket_requested) {
    paragraphs.push(
      "I can open a support ticket and share the summary with our specialists as soon as you confirm the best contact email."
    );
  }

  paragraphs.push("Is there anything else you'd like me to handle for you?");

  return paragraphs.join("\n\n");
}

function matchKnowledgeBase(text, knowledgeBase) {
  if (!Array.isArray(knowledgeBase)) return null;
  const lower = text.toLowerCase();
  let bestScore = 0;
  let bestEntry = null;
  (knowledgeBase || []).forEach((entry) => {
    if (!entry || !Array.isArray(entry.phrases)) return;
    let entryScore = 0;
    entry.phrases.forEach((phrase) => {
      const candidate = String(phrase || "").toLowerCase();
      if (!candidate) return;
      if (lower.includes(candidate)) {
        entryScore = Math.max(entryScore, candidate.length);
      }
    });
    if (entryScore > bestScore) {
      bestScore = entryScore;
      bestEntry = entry;
    }
  });
  return bestEntry;
}

function ruleBasedAssist(userText, knowledgeBase) {
  const meta = {
    matched_orders: [],
    matched_customer: null,
    ticket_requested: false,
    knowledge_intent: null
  };

  const trimmed = (userText || "").trim();
  if (!trimmed) {
    return {
      reply: "I'm ready whenever you are. What can I help you with?",
      meta
    };
  }

  const orderIds = extractOrderIds(trimmed);
  if (orderIds.length > 0) {
    orderIds.forEach((orderId) => {
      const order = lookupOrder(orderId);
      if (order) {
        meta.matched_orders.push({
          id: order.id,
          status: order.status,
          estimated_delivery: order.estimated_delivery
        });
      }
    });
  }

  const email = extractEmail(trimmed);
  if (email) {
    const customer = lookupCustomer(email);
    if (customer) {
      meta.matched_customer = {
        email: customer.email,
        name: customer.name,
        loyalty_tier: customer.loyalty_tier
      };
    }
  }

  meta.ticket_requested = detectTicketRequest(trimmed);

  let knowledgeMatch = matchKnowledgeBase(trimmed, knowledgeBase);
  if (!knowledgeMatch) {
    knowledgeMatch = matchKnowledgeBase(trimmed, DEFAULT_RULEBOOK);
  }
  if (knowledgeMatch) {
    meta.knowledge_intent = knowledgeMatch.intent || null;
  }

  const fallbackEntry =
    (Array.isArray(knowledgeBase)
      ? knowledgeBase.find((entry) => entry && entry.intent === "fallback" && entry.response)
      : null) ||
    DEFAULT_RULEBOOK.find((entry) => entry.intent === "fallback" && entry.response) ||
    null;

  const replySegments = [];

  if (meta.matched_customer) {
    replySegments.push(
      `I have ${meta.matched_customer.name}'s profile (${meta.matched_customer.loyalty_tier || "Standard"} tier) ready. Please confirm that's the right account before I share anything private.`
    );
  } else if (email && !meta.matched_customer) {
    replySegments.push(`I couldn't find an account for ${email}. Could you double-check it or give me the StellarWave order ID instead?`);
  }

  if (meta.matched_orders.length > 0) {
    replySegments.push("I've pulled up the latest shipping details for you.");
  }

  if (knowledgeMatch && knowledgeMatch.intent && knowledgeMatch.intent !== "fallback" && knowledgeMatch.response) {
    replySegments.push(knowledgeMatch.response);
  }

  if (replySegments.length === 0) {
    if (knowledgeMatch && knowledgeMatch.response) {
    replySegments.push(knowledgeMatch.response);
  } else if (fallbackEntry) {
    replySegments.push(fallbackEntry.response);
  } else {
    replySegments.push(
      "I can help with shipping updates, returns, and membership perks. Share the email on the order or the StellarWave order ID and I'll pull everything up for you."
    );
  }
  }

  if (meta.ticket_requested) {
    replySegments.push(
      "Happy to raise a support ticket. Just confirm the best contact email and a short summary of what you'd like us to handle."
    );
  }

  return {
    reply: composeProfessionalReply(meta, replySegments),
    meta
  };
}
const functionDefinitions = [
  {
    name: "lookup_customer",
    description: "Retrieve CRM profile data for a customer by email address.",
    parameters: {
      type: "object",
      properties: {
        email: { type: "string", description: "The customer's email on file." }
      },
      required: ["email"]
    }
  },
  {
    name: "get_order_status",
    description: "Get shipping and status information for a specific order ID.",
    parameters: {
      type: "object",
      properties: {
        order_id: { type: "string", description: "StellarWave order ID (e.g. SW-1045)." }
      },
      required: ["order_id"]
    }
  },
  {
    name: "create_support_ticket",
    description: "Create a support ticket with reason and summary for manual follow-up.",
    parameters: {
      type: "object",
      properties: {
        customer_email: {
          type: "string",
          description: "Email address associated with the customer."
        },
        subject: { type: "string", description: "Short headline for the issue." },
        summary: { type: "string", description: "Detailed description of the problem." },
        priority: {
          type: "string",
          enum: ["low", "medium", "high"],
          description: "Priority for the follow-up queue."
        }
      },
      required: ["customer_email", "subject", "summary"]
    }
  }
];

function buildSystemPrompt(systemPrompt, knowledgeBase) {
  const base =
    systemPrompt ||
    `You are Aurora, the voice concierge for StellarWave, an ecommerce brand for consumer electronics accessories.
- Channel: Web support widget with microphone and speaker, live on checkout and order tracking pages.
- Goals: resolve shipping, returns, and membership questions without escalating; create support tickets when needed; provide accurate order updates.
- Tone: upbeat, knowledgeable, proactive. Keep replies under 80 words unless clarifying.`;

  const kbSection = Array.isArray(knowledgeBase)
    ? knowledgeBase
        .map(
          (entry) =>
            `Intent: ${entry.intent || "general"}\nKey phrases: ${(entry.phrases || []).join(
              ", "
            )}\nResponse pattern: ${entry.response || ""}`
        )
        .join("\n\n")
    : "";

  return `${base}

Company reference data:
${kbSection}

You can call the functions lookup_customer, get_order_status, and create_support_ticket when helpful.
Always confirm the customer's identity (name or email) before sharing private order data.
If information is unavailable, say so and offer next steps. If you create a ticket, summarize what will happen next.`;
}

async function dispatchTool(name, args) {
  let parsedArgs = {};
  try {
    parsedArgs = JSON.parse(args || "{}");
  } catch (error) {
    return { success: false, message: `Invalid arguments for ${name}: ${error.message}` };
  }

  switch (name) {
    case "lookup_customer": {
      const customer = lookupCustomer(parsedArgs.email);
      if (!customer) {
        return { success: false, message: "Customer not found.", email: parsedArgs.email };
      }
      return { success: true, customer };
    }
    case "get_order_status": {
      const order = lookupOrder(parsedArgs.order_id);
      if (!order) {
        return { success: false, message: "Order not located.", order_id: parsedArgs.order_id };
      }
      return { success: true, order };
    }
    case "create_support_ticket": {
      const ticket = createSupportTicket({
        customer_email: parsedArgs.customer_email,
        subject: parsedArgs.subject,
        summary: parsedArgs.summary,
        priority: parsedArgs.priority || "medium",
        channel: "web-widget"
      });
      return { success: true, ticket };
    }
    default:
      return { success: false, message: `Unknown tool: ${name}` };
  }
}

async function runLLMConversation({ history, systemPrompt, knowledgeBase }) {
  if (!openai) {
    throw new Error("OpenAI client not configured. Set OPENAI_API_KEY.");
  }

  const messages = [];
  messages.push({
    role: "system",
    content: buildSystemPrompt(systemPrompt, knowledgeBase)
  });

  (history || []).forEach((turn) => {
    if (!turn.role || !turn.content) return;
    const role = turn.role === "assistant" ? "assistant" : "user";
    messages.push({ role, content: turn.content });
  });

  const callHistory = [];
  let attempts = 0;

  while (attempts < 4) {
    attempts += 1;

    const completion = await openai.chat.completions.create({
      model: MODEL,
      temperature: 0.4,
      messages,
      functions: functionDefinitions,
      function_call: "auto"
    });

    const choice = completion.choices[0];
    const message = choice.message;

    if (message.function_call) {
      const { name, arguments: argumentString } = message.function_call;
      let parsedArgs = {};
      try {
        parsedArgs = JSON.parse(argumentString || "{}");
      } catch (error) {
        parsedArgs = { __parse_error: error.message };
      }
      const toolPayload = await dispatchTool(name, argumentString);
      callHistory.push({ name, arguments: parsedArgs, result: toolPayload });

      messages.push({
        role: "assistant",
        content: null,
        function_call: message.function_call
      });
      messages.push({
        role: "function",
        name,
        content: JSON.stringify(toolPayload)
      });
      continue;
    }

    return {
      reply: message.content || "",
      usage: completion.usage,
      callHistory
    };
  }

  throw new Error("Exceeded tool call iterations without a final answer.");
}

function buildFallbackReply(userText, knowledgeBase) {
  const result = ruleBasedAssist(
    userText,
    Array.isArray(knowledgeBase) && knowledgeBase.length > 0 ? knowledgeBase : DEFAULT_RULEBOOK
  );
  return result;
}

/**
 * Routes
 */
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    apiKeyLoaded: hasApiKey,
    model: MODEL,
    customerCount: customers.length,
    orderCount: orders.length,
    ticketsCreated: tickets.length
  });
});

app.get("/orders/:orderId", (req, res) => {
  const order = lookupOrder(req.params.orderId);
  if (!order) {
    return res.status(404).json({ error: "Order not found." });
  }
  res.json(order);
});

app.get("/customers/:email", (req, res) => {
  const customer = lookupCustomer(req.params.email);
  if (!customer) {
    return res.status(404).json({ error: "Customer not found." });
  }
  res.json(customer);
});

app.post("/tickets", (req, res) => {
  const { customer_email, subject, summary, priority = "medium" } = req.body || {};
  if (!customer_email || !subject || !summary) {
    return res.status(400).json({ error: "Missing required ticket fields." });
  }
  const ticket = createSupportTicket({ customer_email, subject, summary, priority, channel: "web-widget" });
  res.status(201).json(ticket);
});

app.post("/chat", async (req, res) => {
  const {
    history = [],
    system_prompt: systemPrompt,
    knowledge_base: knowledgeBase,
    user_input: userInput
  } = req.body || {};

  if (!Array.isArray(history)) {
    return res.status(400).json({ error: "Conversation history must be an array." });
  }

  if (history.length === 0 && !userInput) {
    return res.status(400).json({ error: "Provide either conversation history or user_input." });
  }

  if (openai) {
    try {
      const result = await runLLMConversation({ history, systemPrompt, knowledgeBase });
      return res.json({
        reply: result.reply,
        debug: {
          source: "openai",
          usage: result.usage,
          tool_calls: result.callHistory
        }
      });
    } catch (error) {
      console.error("LLM error:", error);
      const latestInput = history[history.length - 1]?.content || userInput;
      const fallback = buildFallbackReply(latestInput, knowledgeBase);
      return res.status(500).json({
        reply: fallback.reply,
        debug: { source: "fallback", error: error.message, meta: fallback.meta }
      });
    }
  }

  const latestInput = history[history.length - 1]?.content || userInput;
  const fallback = buildFallbackReply(latestInput, knowledgeBase);
  return res.json({
    reply: fallback.reply,
    debug: { source: "rule-based", meta: fallback.meta }
  });
});

app.listen(PORT, () => {
  console.log(`Voice assistant API listening on http://localhost:${PORT}`);
  if (!hasApiKey) {
    console.warn("OPENAI_API_KEY not set. The assistant will use rule-based replies only.");
  }
});



