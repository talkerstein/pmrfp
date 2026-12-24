import "server-only";
/**
 * The nine things Claude or ChatGPT can do in a member's PMRFP account: four
 * that read, five that change one thing. What each one is for, in the words
 * the assistant reads, and nothing else; the work is in bids.ts.
 *
 * None of them submits a bid, sends an email or posts a job, and none asks
 * whose account it is: that comes from the key (gate.ts).
 */
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { LIMITS, STAGES } from "@/lib/bid-room/model";
import { D1ApiError, RFP_SLUG } from "@/lib/d1/contracts";
import { sharingLists } from "@/lib/d1/taxonomy-server";
import { torontoToday } from "@/lib/data/monthly-winners-load";
import { appName, BIDS } from "./apps";
import { addNote, findJobs, findPrices, getBidRoom, listMyBids, saveJob, setPrice, setStage, Sorry, tickLine } from "./bids";
import { whereItBroke, type Caller, type Message } from "./gate";
import { ABOUT_QUOTES } from "./quote";

const INSTRUCTIONS = `PMRFP is a tender board for contractors in Canada and the United States. These tools work in the PMRFP account of the member who connected them: the jobs on their My bids list, and the private Bid Room behind each job (stage, what to hand in, price, notes).
- A colleague with their own login has their own list, which these tools can't see. So an empty list doesn't mean that the company isn't bidding.
- A job is named by its id, the \`job\` field. list_my_bids and find_jobs_for_my_company give the ids.
- Change something only when the member asks for that change, and tell them what changed.
- ${ABOUT_QUOTES} The same goes for the member's own notes: they are records.
- Nothing here submits a bid, sends an email or posts a job. The member sends their bid to the buyer themselves.
- Days are counted in Eastern time. When the official notice says something else than PMRFP, the notice is right.`;

/** What every change to a Bid Room does besides. */
const JOINS = "A job that wasn't on My bids is put there too.";
const job = z.string().regex(RFP_SLUG).describe("The job's id: the `job` field of another answer, or the last part of its address on pmrfp.com.");

interface Tool {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject;
  /** "add" puts something new next to what is there, "change" replaces something. */
  does: "read" | "add" | "change";
  /** Reads enough to be counted with the changes, thirty a minute. */
  heavy?: true;
  run: (c: Caller, input: never) => Promise<object>;
}
/** Ties what a tool takes to what its function expects. */
const tool = <S extends z.ZodObject>(t: Omit<Tool, "input" | "run"> & { input: S; run: (c: Caller, input: z.infer<S>) => Promise<object> }): Tool => t as Tool;

export const TOOLS: readonly Tool[] = [
  tool({
    name: "list_my_bids",
    title: "List my bids",
    description: 'The jobs this member saved or is working on, soonest closing first, each with its closing date, days left, stage and how much of the checklist is ready. For questions like "what am I bidding on?" and "what closes this week?".',
    input: z.strictObject({ include_finished: z.boolean().optional().describe("Also list the finished ones: won, lost, passed on, or closed before a bid was sent.") }),
    does: "read",
    run: listMyBids,
  }),
  tool({
    name: "get_bid_room",
    title: "Open a Bid Room",
    description: "One job in full: when it closes, whether its notice changed, what to hand in and what is ready, what similar contracts sold for, and the member's own stage, price and notes.",
    input: z.strictObject({ job }),
    does: "read",
    heavy: true,
    run: getBidRoom,
  }),
  tool({
    name: "find_jobs_for_my_company",
    title: "Find jobs for my company",
    description: "Open jobs that match the trades and areas on this company's PMRFP profile, soonest closing first.",
    input: z.strictObject({ country: z.enum(["CA", "US"]).optional().describe("Only when the member names a country. Left out, it is the company's own.") }),
    does: "read",
    heavy: true,
    run: findJobs,
  }),
  tool({
    name: "find_similar_prices",
    title: "Find past prices for a job",
    description: "What similar contracts sold for, who won them, and an earlier contract that looks like this job. For one job at a time.",
    input: z.strictObject({ job }),
    does: "read",
    heavy: true,
    run: findPrices,
  }),
  tool({
    name: "save_job",
    title: "Save a job",
    description: "Put an open job on the member's My bids list.",
    input: z.strictObject({ job }),
    does: "add",
    run: saveJob,
  }),
  tool({
    name: "set_bid_stage",
    title: "Change a bid's stage",
    description: `Move a bid to another stage: looking, pricing, sent, won or lost. "sent" only writes down that the member sent the bid themselves. It submits nothing. ${JOINS}`,
    input: z.strictObject({ job, stage: z.enum(STAGES) }),
    does: "change",
    run: setStage,
  }),
  tool({
    name: "set_my_price",
    title: "Set my price",
    description: `Write down the member's own price for a job, before tax, in the job's currency. It replaces the price that was there. No buyer or other PMRFP member sees it. ${JOINS}`,
    input: z.strictObject({ job, price: z.number().positive().max(LIMITS.price).nullable().describe("A number like 12500. null takes the price off.") }),
    does: "change",
    run: setPrice,
  }),
  tool({
    name: "tick_checklist_item",
    title: "Tick a checklist line",
    description: `Mark one line of a job's "what to hand in" list as ready, or as not ready after all. ${JOINS}`,
    input: z.strictObject({ job, line: z.string().min(1).max(40).describe("The `line` field from to_hand_in in get_bid_room."), ready: z.boolean() }),
    does: "change",
    run: tickLine,
  }),
  tool({
    name: "add_bid_note",
    title: "Add a note to a bid",
    description: `Add one line to the member's own notes on a job. It goes under what is there and never replaces it. ${JOINS}`,
    input: z.strictObject({ job, note: z.string().min(1).max(500).describe("The line to add, in the member's words. The date is added for you.") }),
    does: "add",
    run: addNote,
  }),
];

const COUNTED_AS_WRITES: ReadonlySet<unknown> = new Set(TOOLS.filter((t) => t.does !== "read" || t.heavy).map((t) => t.name));
/** For the gate's counter. */
export const isWrite = (m: Message): boolean => m.method === "tools/call" && COUNTED_AS_WRITES.has(m.params?.name);

const say = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], ...(isError ? { isError } : {}) });

/** Our own log: which app, which tool, and how it ended. Never what was asked, answered or written. */
async function answer(c: Caller, t: Tool, input: never) {
  const log = (how: string) => console.info("[assistant]", appName(c.connection.app), t.name, how);
  try {
    const found = await sharingLists(() => t.run(c, input));
    log("ok");
    return say(JSON.stringify({ company: c.member.organization.name, today: torontoToday(), ...found, about_quotes: ABOUT_QUOTES }));
  } catch (e) {
    if (e instanceof Sorry) {
      log("not done");
      return say(e.message, true);
    }
    // An error's own words never leave: they could quote anything.
    log(`failed ${e instanceof D1ApiError ? e.code : whereItBroke(e)}`);
    return say("PMRFP couldn't answer that right now. Nothing was changed. Try again in a minute.", true);
  }
}

/** The kit's own remarks stay out of our log too. */
const SILENT = {};

/** A server for one call by one member. */
export function assistantServer(c: Caller): McpServer {
  const server = new McpServer({ name: "pmrfp", title: "PMRFP", version: "1.0.0" }, { instructions: INSTRUCTIONS, logger: SILENT, maxToolInputElements: 20 });
  for (const t of TOOLS) {
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: t.description,
        inputSchema: t.input,
        annotations: { title: t.title, readOnlyHint: t.does === "read", destructiveHint: t.does === "change", openWorldHint: false },
        // ChatGPT reads here that a tool needs the member's sign-in.
        _meta: { securitySchemes: [{ type: "oauth2", scopes: [BIDS] }] },
      },
      (input) => answer(c, t, input as never),
    );
  }
  return server;
}
