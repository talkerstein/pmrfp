import "./collaborations.css";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { growthAvailable } from "@/lib/growth/member-tables";
import { publicCollaborations, type PublicCollaboration } from "@/lib/collaborators/store";
import { getT } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { localizePath, type Locale } from "@/i18n/config";

export interface ProfileCollaborationData {
  onOwn: PublicCollaboration[];
  workedOn: PublicCollaboration[];
}

/**
 * Confirmed collaborations for a public profile (lib/collaborators/store
 * publicCollaborations: confirmed rows on public projects, links only to
 * approved active listings). Empty before member-growth.sql, or on error.
 */
export async function loadProfileCollaborations(organizationId: string): Promise<ProfileCollaborationData> {
  try {
    if (await growthAvailable()) return await publicCollaborations(vpsAppDatabase(), organizationId);
  } catch {
    // Never break the profile for this section.
  }
  return { onOwn: [], workedOn: [] };
}

/** "Worked with" on a company's public profile. Renders nothing when there is nothing to show. */
export function ProfileCollaborations({ data, name, lang }: { data: ProfileCollaborationData; name: string; lang: Locale }) {
  if (!data.onOwn.length && !data.workedOn.length) return null;
  const t = getT("collab").profile;
  const L = (p: string) => localizePath(p, lang);
  const org = (c: PublicCollaboration) => (c.orgSlug ? <a href={L(`/directory/${c.orgSlug}`)}>{c.orgName}</a> : c.orgName);

  // The company's own projects: one line each, "Project: A (role), B (role)".
  const byProject = new Map<string, { title: string; people: PublicCollaboration[] }>();
  for (const c of data.onOwn) {
    const entry = byProject.get(c.projectSlug) ?? { title: c.projectTitle, people: [] };
    entry.people.push(c);
    byProject.set(c.projectSlug, entry);
  }

  return (
    <section aria-labelledby="collab-h">
      <div className="v3-eyebrow">{t.eyebrow}</div>
      <h2 id="collab-h" className="v3-cp-h2">{t.heading}</h2>
      <div className="v3-collab">
        {byProject.size > 0 && (
          <div>
            <p className="k">{fmt(t.onOwn, { name })}</p>
            <ul>
              {[...byProject].map(([slug, p]) => (
                <li key={slug}>
                  <a href={L(`/case-studies/${slug}`)} className="t">{p.title}</a>
                  {": "}
                  {p.people.map((c, i) => (
                    <span key={`${slug}-${c.orgSlug}`}>
                      {i > 0 && ", "}
                      {org(c)} ({c.role})
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.workedOn.length > 0 && (
          <div>
            <p className="k">{fmt(t.workedOn, { name })}</p>
            <ul>
              {data.workedOn.map((c) => (
                <li key={`${c.projectSlug}-${c.orgSlug}`}>
                  <a href={L(`/case-studies/${c.projectSlug}`)} className="t">{c.projectTitle}</a>{" "}
                  {fmt(t.withOrg, { org: "" })}
                  {org(c)}, {fmt(t.asRole, { role: c.role })}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
