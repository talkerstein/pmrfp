// Agent registry: reads ops/agents/registry.yaml (the one source of truth for
// who the logical agent roles are) and checks it is internally consistent.
//
// The file is a deliberately simple YAML subset: top-level scalars, a
// `defaults` map, a `workflows` list and an `agents` list of flat maps. This
// parser handles exactly that shape so the app needs no YAML dependency.

export const WORKFLOWS = [
  "intelligence",
  "activation",
  "marketplace",
  "engineering_quality",
  "executive_measurement",
] as const;
export type WorkflowId = (typeof WORKFLOWS)[number];

export type AgentRole = {
  id: string;
  name: string;
  reports_to: string;
  kind: "executive" | "specialist";
  workflow: WorkflowId;
  proposed_cadence?: string;
  mandate?: string;
  inputs?: string;
  job?: string;
  acceptance?: string;
  kpi?: string;
};

export type Registry = {
  version: string;
  status: string;
  timezone: string;
  defaults: Record<string, string>;
  workflows: string[];
  agents: AgentRole[];
};

function scalar(raw: string): string {
  const v = raw.trim();
  if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) {
    return v.slice(1, -1);
  }
  return v;
}

function keyValue(line: string): [string, string] | null {
  const at = line.indexOf(":");
  if (at < 1) return null;
  return [line.slice(0, at).trim(), scalar(line.slice(at + 1))];
}

export function parseRegistry(text: string): Registry {
  const top: Record<string, string> = {};
  const defaults: Record<string, string> = {};
  const workflows: string[] = [];
  const agents: Record<string, string>[] = [];
  let section = "";

  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trimStart().startsWith("#")) continue;
    const indented = raw.startsWith(" ");
    const item = raw.startsWith("- ");

    if (!indented && !item) {
      const kv = keyValue(raw);
      if (!kv) throw new Error(`registry: cannot read line "${raw}"`);
      if (kv[1] === "") section = kv[0];
      else {
        section = "";
        top[kv[0]] = kv[1];
      }
      continue;
    }

    if (section === "defaults" && indented) {
      const kv = keyValue(raw.trim());
      if (kv) defaults[kv[0]] = kv[1];
    } else if (section === "workflows" && item) {
      workflows.push(scalar(raw.slice(2)));
    } else if (section === "agents") {
      const kv = keyValue(item ? raw.slice(2) : raw.trim());
      if (!kv) throw new Error(`registry: cannot read line "${raw}"`);
      if (item) agents.push({});
      const current = agents[agents.length - 1];
      if (!current) throw new Error("registry: agent field before first agent");
      current[kv[0]] = kv[1];
    } else {
      throw new Error(`registry: unexpected line "${raw}"`);
    }
  }

  return {
    version: top.version ?? "",
    status: top.status ?? "",
    timezone: top.timezone ?? "",
    defaults,
    workflows,
    agents: agents as unknown as AgentRole[],
  };
}

/** Returns a list of problems; an empty list means the registry is sound. */
export function validateRegistry(reg: Registry): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const a of reg.agents) {
    if (!a.id) problems.push("agent without id");
    if (ids.has(a.id)) problems.push(`duplicate id ${a.id}`);
    ids.add(a.id);
  }
  for (const a of reg.agents) {
    if (a.kind !== "executive" && a.kind !== "specialist") problems.push(`${a.id}: bad kind`);
    if (!(WORKFLOWS as readonly string[]).includes(a.workflow)) problems.push(`${a.id}: unknown workflow ${a.workflow}`);
    if (a.reports_to !== "FOUNDER" && !ids.has(a.reports_to)) problems.push(`${a.id}: reports to unknown ${a.reports_to}`);
    if (a.kind === "executive" && !a.mandate) problems.push(`${a.id}: executive without mandate`);
    if (a.kind === "specialist") {
      for (const f of ["inputs", "job", "acceptance", "kpi"] as const) {
        if (!a[f]) problems.push(`${a.id}: specialist without ${f}`);
      }
      const boss = reg.agents.find((b) => b.id === a.reports_to);
      if (boss && boss.kind !== "executive") problems.push(`${a.id}: must report to an executive`);
    }
  }
  if (reg.defaults.enabled !== "false") problems.push("defaults.enabled must stay false until the founder enables agents");
  for (const w of reg.workflows) {
    if (!(WORKFLOWS as readonly string[]).includes(w)) problems.push(`unknown workflow ${w}`);
  }
  return problems;
}

export function agentsByWorkflow(reg: Registry): Record<WorkflowId, AgentRole[]> {
  const out = Object.fromEntries(WORKFLOWS.map((w) => [w, [] as AgentRole[]])) as Record<WorkflowId, AgentRole[]>;
  for (const a of reg.agents) out[a.workflow]?.push(a);
  return out;
}
